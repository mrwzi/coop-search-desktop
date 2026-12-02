import { test, expect } from "bun:test";
import { evaluateJob } from "./evaluation.ts";
import { normalizeProfile } from "./profile.ts";
import { academicTerms } from "./terms.ts";

const term = () => academicTerms(new Date("2026-12-02T12:00:00Z")).find(item => item.key === "winter-2027")!;
const profile = normalizeProfile({
  name: "Test Student",
  location: "Waterloo, Ontario, Canada",
  education: "Bachelor of Arts in Economics, University of Waterloo",
  targetRoles: ["Business Analyst"],
  skills: ["Excel", "SQL", "customer service"],
  profileText: "Operations assistant with reporting and customer service experience.",
});

test("ranks aligned student postings with explicit term and duration evidence", () => {
  const match = evaluateJob({
    title: "Business Analyst Co-op, Winter 2027",
    location: "Waterloo, Ontario, Canada",
    description: "Four-month work term January to April 2027. Use Excel and SQL for business reporting. Currently enrolled in business, economics, or a related program.\nPositions Available: 2",
  }, true, term(), profile);

  expect(match.roleMatch).toBe(true);
  expect(match.targetTermMatch).toBe(true);
  expect(match.duration).toBe("four-month");
  expect(match.hiring.positionsAvailable).toBe(2);
  expect(match.score).toBeGreaterThanOrEqual(75);
});

test("caps unrelated roles and marks uncertain dates and requirements for review", () => {
  const unrelated = evaluateJob({
    title: "Mechanical Design Intern",
    location: "Waterloo, Ontario, Canada",
    description: "Work term length is 4 months. Applicants should be enrolled in mechanical engineering.",
  }, true, term(), profile);

  expect(unrelated.roleMatch).toBe(false);
  expect(unrelated.score).toBeLessThanOrEqual(34);
  expect(unrelated.targetTermMatch).toBe(false);
  expect(unrelated.flags).toContain("Start term needs confirmation");
});

test("scores required-skill coverage and calls out missing profile evidence", () => {
  const partialProfile = normalizeProfile({ ...profile, skills: ["Excel"], profileText: "Operations assistant with Excel reporting experience." });
  const match = evaluateJob({
    title: "Business Analyst Co-op, Winter 2027",
    location: "Waterloo, Ontario, Canada",
    description: "Four-month work term January to April 2027. Excel and SQL are required. Power BI is preferred.",
  }, true, term(), partialProfile);

  expect(match.dimensions.skills).toBe(50);
  expect(match.gaps).toContain("Required skill not found in saved profile: SQL");
});
