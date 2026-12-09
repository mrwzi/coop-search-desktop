import { expect, test } from "bun:test";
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

test("ranks an aligned student role highly only with confirmed term and four-month evidence", () => {
  const match = evaluateJob({
    title: "Business Analyst Co-op, Winter 2027",
    location: "Waterloo, Ontario, Canada",
    description: "Four-month work term January to April 2027. Excel and SQL are required. Currently enrolled in business, economics, or a related program.",
  }, true, term(), profile);
  expect(match.roleMatch).toBe(true);
  expect(match.targetTermMatch).toBe(true);
  expect(match.duration).toBe("four-month");
  expect(match.score).toBeGreaterThanOrEqual(75);
});

test("related operations role remains visible without being treated as an exact title match", () => {
  const match = evaluateJob({
    title: "Business Operations Intern",
    location: "Waterloo, Ontario, Canada",
    description: "Winter 2027 student work term, four months. Support reporting and process improvement.",
  }, true, term(), profile);
  expect(match.roleMatch).toBe(true);
  expect(match.reasons).toContain("Related career path; title wording differs from target role");
});

test("unrelated roles and missing required skills lower the score and show the gap", () => {
  const unrelated = evaluateJob({
    title: "Mechanical Design Intern",
    location: "Waterloo, Ontario, Canada",
    description: "Four-month Winter 2027 placement. Currently enrolled in mechanical engineering.",
  }, true, term(), profile);
  expect(unrelated.score).toBeLessThanOrEqual(34);

  const partial = evaluateJob({
    title: "Business Analyst Co-op, Winter 2027",
    location: "Waterloo, Ontario, Canada",
    description: "Four-month Winter 2027 work term. Excel and Python are required.",
  }, true, term(), profile);
  expect(partial.gaps).toContain("Required skill not found in saved profile: Python");
});

test("Canada-wide general search recognizes Canadian locations without claiming an exact commute", () => {
  const canadaProfile = normalizeProfile({ location: "Canada", targetRoles: ["Customer support"] });
  const match = evaluateJob({
    title: "Customer Support Representative",
    location: "Vancouver, British Columbia, Canada",
    description: "Provide customer support and resolve account questions.",
    countries: ["CA"],
  }, true, undefined, canadaProfile);
  expect(match.locationVerdict).toBe("PASS");
  expect(match.dimensions.location).toBe(78);
  expect(match.flags).toContain("Within Canada-wide search area");
});

test("a Canadian home city allows Canada-wide roles when discovery is country-wide", () => {
  const match = evaluateJob({
    title: "Business Analyst Co-op, Winter 2027",
    location: "Vancouver, British Columbia, Canada",
    description: "Four-month Winter 2027 work term. Excel and SQL are required.",
    countries: ["CA"],
  }, true, term(), profile);
  expect(match.locationVerdict).toBe("PASS");
  expect(match.dimensions.location).toBe(78);
  expect(match.flags).toContain("Within Canada-wide search area");
});

test("explicitly closed deadlines and zero openings are not eligible active jobs", () => {
  const expired = evaluateJob({
    title: "Business Analyst Co-op, Winter 2027",
    location: "Waterloo, Ontario, Canada",
    description: "Four-month Winter 2027 term. Application deadline: January 1, 2020.",
  }, true, term(), profile);
  expect(expired.eligibilityVerdict).toBe("FAIL");
  expect(expired.flags.some(flag => flag.includes("deadline has passed"))).toBe(true);

  const filled = evaluateJob({
    title: "Business Analyst Co-op, Winter 2027",
    location: "Waterloo, Ontario, Canada",
    description: "Four-month Winter 2027 term. Positions Available: 0.",
  }, true, term(), profile);
  expect(filled.eligibilityVerdict).toBe("FAIL");
  expect(filled.flags).toContain("The posting explicitly lists zero available positions");
});
