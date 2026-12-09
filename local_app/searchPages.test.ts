import { describe, expect, test } from "bun:test";
import { readPages } from "./searchPages.ts";

describe("readPages", () => {
  test("loads further pages while full and stops on a short page", async () => {
    const calls: number[] = [];
    const result = await readPages(2, async page => {
      calls.push(page);
      return { results: page < 3 ? [String(page * 2 - 1), String(page * 2)] : ["5"] };
    }, { maxPages: 4, pacingMs: 0 });
    expect(calls).toEqual([1, 2, 3]);
    expect(result.results).toEqual(["1", "2", "3", "4", "5"]);
    expect(result.pages).toBe(3);
    expect(result.failedPages).toBe(0);
  });

  test("does not request another page when a result page is short", async () => {
    const calls: number[] = [];
    const result = await readPages(3, async page => {
      calls.push(page);
      return { results: ["a"] };
    }, { pacingMs: 0 });
    expect(calls).toEqual([1]);
    expect(result.pages).toBe(1);
    expect(result.failedPages).toBe(0);
  });

  test("keeps successful results and reports a later page failure", async () => {
    const result = await readPages(1, async page => {
      if (page === 3) throw new Error("temporarily unavailable");
      return { results: [String(page)] };
    }, { maxPages: 4, pacingMs: 0 });
    expect(result.results).toEqual(["1", "2"]);
    expect(result.pages).toBe(2);
    expect(result.failedPages).toBe(1);
  });

  test("enforces the hard maximum page cap", async () => {
    const calls: number[] = [];
    const result = await readPages(1, async page => {
      calls.push(page);
      return { results: [String(page)] };
    }, { maxPages: 99, pacingMs: 0 });
    expect(calls).toEqual([1, 2, 3, 4, 5]);
    expect(result.pages).toBe(5);
  });
});
