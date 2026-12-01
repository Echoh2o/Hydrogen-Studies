/**
 * GA4 sync date windowing (HYDROGEN-STUDIES-SERVER-D): the 90-day first-run
 * backfill used to be one runReport call that exceeded the 30s timeout.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("../db", () => ({ db: {}, pool: {} }));

import { splitDateRange } from "../services/ga4-service";

describe("splitDateRange", () => {
  it("splits a 90-day range into contiguous 7-day windows", () => {
    const wins = splitDateRange("2026-09-02", "2026-11-30");
    expect(wins).toHaveLength(13);
    expect(wins[0]).toEqual({ startDate: "2026-09-02", endDate: "2026-09-08" });
    expect(wins[wins.length - 1].endDate).toBe("2026-11-30");
    let days = 0;
    for (let i = 0; i < wins.length; i++) {
      const s = Date.parse(`${wins[i].startDate}T00:00:00Z`);
      const e = Date.parse(`${wins[i].endDate}T00:00:00Z`);
      expect(e).toBeGreaterThanOrEqual(s);
      days += (e - s) / 86400000 + 1;
      if (i > 0) {
        const prevEnd = Date.parse(`${wins[i - 1].endDate}T00:00:00Z`);
        expect(s - prevEnd).toBe(86400000);
      }
    }
    expect(days).toBe(90);
  });

  it("returns a single window for the 3-day incremental range", () => {
    expect(splitDateRange("2026-11-28", "2026-11-30")).toEqual([
      { startDate: "2026-11-28", endDate: "2026-11-30" },
    ]);
  });

  it("handles a single day and invalid ranges", () => {
    expect(splitDateRange("2026-11-30", "2026-11-30")).toEqual([
      { startDate: "2026-11-30", endDate: "2026-11-30" },
    ]);
    expect(splitDateRange("2026-12-01", "2026-11-30")).toEqual([]);
  });
});
