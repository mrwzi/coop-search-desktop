import { describe, expect, test } from "bun:test";
import { buildSearchTerms } from "./searchPlan.ts";

describe("buildSearchTerms", () => {
  test("searches each career path with co-op and internship wording", () => {
    const terms = buildSearchTerms(["business analyst", "IT support"], "Winter 2027 · Jan–Apr");
    expect(terms).toContain("Winter 2027 business analyst co-op");
    expect(terms).toContain("2027 business analyst internship");
    expect(terms).toContain("Winter 2027 IT support co-op");
    expect(terms).toContain("2027 IT support internship");
  });

  test("covers both spring and summer and caps provider load", () => {
    const terms = buildSearchTerms(Array.from({ length: 12 }, (_, index) => `role ${index}`), "Spring / Summer 2027 · May–Aug");
    expect(terms).toContain("2027 role 0 co-op");
    expect(terms).toContain("2027 role 11 internship");
    expect(terms.length).toBeLessThanOrEqual(24);
  });

  test("uses student-specific wording when no work term is selected", () => {
    expect(buildSearchTerms(["finance analyst"], null)).toEqual([
      "finance analyst co-op", "finance analyst internship", "finance analyst",
    ]);
  });
});
