import { describe, expect, test } from "bun:test";
import { readSecondPage } from "./searchPages.ts";

describe("readSecondPage", () => {
  test("loads the next page when the first one is full", async () => {
    const calls: number[] = [];
    const result = await readSecondPage(2, async page => {
      calls.push(page);
      return { results: page === 1 ? ["a", "b"] : ["c"] };
    });
    expect(calls).toEqual([1, 2]);
    expect(result.results).toEqual(["a", "b", "c"]);
    expect(result.pages).toBe(2);
    expect(result.failedPages).toBe(0);
  });

  test("does not request a second page when page one is short", async () => {
    const result = await readSecondPage(3, async () => ({ results: ["a"] }));
    expect(result.pages).toBe(1);
    expect(result.failedPages).toBe(0);
  });

  test("keeps page one if page two fails", async () => {
    const result = await readSecondPage(1, async page => {
      if (page === 2) throw new Error("temporarily unavailable");
      return { results: ["a"] };
    });
    expect(result.results).toEqual(["a"]);
    expect(result.pages).toBe(1);
    expect(result.failedPages).toBe(1);
  });
});
