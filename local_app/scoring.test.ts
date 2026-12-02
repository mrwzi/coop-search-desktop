import { expect, test } from "bun:test";
import { applyMatchCaps, skillCoverageScore, weightedMatchScore } from "./scoring.ts";

test("weights distinct match evidence and rewards stronger role, skill, and term evidence", () => {
  const base = { role: 60, skills: 40, experience: 50, timing: 40, location: 80, eligibility: 100, detail: 100 };
  const better = { ...base, role: 90, skills: 80, timing: 100 };
  expect(weightedMatchScore(better)).toBeGreaterThan(weightedMatchScore(base));
});

test("skill coverage is bounded and neutral when a profile has no skills", () => {
  expect(skillCoverageScore(["Excel", "Excel"], 4)).toBe(25);
  expect(skillCoverageScore(["Excel", "SQL", "API"], 2)).toBe(100);
  expect(skillCoverageScore([], 0)).toBe(50);
});

test("hard eligibility and incomplete evidence cap a high raw score", () => {
  const base = { eligibility: "PASS" as const, technicalProgramMismatch: false, locationNeedsReview: false,
    termNeedsConfirmation: false, durationNeedsConfirmation: false, fullDetail: true, studentRole: true, roleMatch: true };
  expect(applyMatchCaps(96, { ...base, eligibility: "FAIL" })).toBe(24);
  expect(applyMatchCaps(96, { ...base, fullDetail: false })).toBe(59);
  expect(applyMatchCaps(96, { ...base, termNeedsConfirmation: true })).toBe(68);
  expect(applyMatchCaps(96, base)).toBe(96);
});
