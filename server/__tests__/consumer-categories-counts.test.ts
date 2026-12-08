/**
 * GET /api/consumer-categories/counts must not write a response after the
 * timeout middleware already sent a 504, and concurrent cache misses must
 * share one computation instead of each running the full query set.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const state = vi.hoisted(() => ({ queries: 0, hubCalls: 0, delayMs: 0 }));

vi.mock("../db", () => {
  const pool = {
    query: async () => {
      state.queries++;
      if (state.delayMs) await new Promise((r) => setTimeout(r, state.delayMs));
      return { rows: [], rowCount: 0, fields: [] };
    },
  };
  return { db: {}, pool, migrationDb: {} };
});

vi.mock("../middleware/seo-body-renderer", () => ({
  getBodySystemHubCounts: async () => {
    state.hubCalls++;
    return {};
  },
}));

vi.mock("../services/ai-provider", () => ({
  ai: { generateText: vi.fn(), generateJSON: vi.fn(), getProviderStatus: () => ({ primary: "none" }) },
  MODELS: {},
}));

vi.mock("../auth", () => ({
  requireAdmin: (_req: any, _res: any, next: any) => next(),
  isElevatedRequest: async () => false,
}));

async function buildApp(timeoutMs?: number) {
  vi.resetModules();
  const { default: routes } = await import("../routes/consumer-categories-routes");
  const app = express();
  if (timeoutMs !== undefined) {
    app.use((req, res, next) => {
      const timer = setTimeout(() => {
        if (!res.headersSent) res.status(504).json({ success: false, message: "Request timeout" });
      }, timeoutMs);
      res.on("finish", () => clearTimeout(timer));
      res.on("close", () => clearTimeout(timer));
      next();
    });
  }
  app.use("/api/consumer-categories", routes);
  return app;
}

describe("GET /api/consumer-categories/counts", () => {
  beforeEach(() => {
    state.queries = 0;
    state.hubCalls = 0;
    state.delayMs = 0;
  });

  it("does not try to respond again after the timeout already sent a 504", async () => {
    state.delayMs = 50;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const app = await buildApp(5);
    const res = await request(app).get("/api/consumer-categories/counts");
    expect(res.status).toBe(504);
    // Let the slow computation finish after the 504.
    await vi.waitFor(() => expect(warn).toHaveBeenCalled(), { timeout: 3000 });
    expect(err).not.toHaveBeenCalled();
    warn.mockRestore();
    err.mockRestore();
  });

  it("shares one computation across concurrent cache misses and caches it", async () => {
    state.delayMs = 20;
    const app = await buildApp();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => request(app).get("/api/consumer-categories/counts")),
    );
    for (const r of responses) {
      expect(r.status).toBe(200);
      expect(r.body.success).toBe(true);
    }
    expect(state.hubCalls).toBe(1);
    const queriesAfterBurst = state.queries;
    const again = await request(app).get("/api/consumer-categories/counts");
    expect(again.status).toBe(200);
    expect(state.queries).toBe(queriesAfterBurst);
  });
});
