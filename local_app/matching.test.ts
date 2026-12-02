import { expect, test } from "bun:test";
import { alignedTargetRoles, hasCountry, isKnownPostingDate, isRecentPosting, missingRequiredGraduateDegree, missingRequiredTechnicalProgram, roleRelevanceScore, samePosting, titleSeasonSignal } from "./matching.ts";
import { normalizeProfile, postingSkillRequirements, profileEvidence } from "./profile.ts";

test("matches related job titles across different employer wording", () => {
  expect(alignedTargetRoles("Treasury & Payment Solutions Strategy Internship", ["payments analyst"])).toEqual(["payments analyst"]);
  expect(alignedTargetRoles("Business Systems Engineer Intern", ["business analyst"])).toEqual(["business analyst"]);
  expect(alignedTargetRoles("Service Desk Co-op", ["IT support"])).toEqual(["IT support"]);
  expect(alignedTargetRoles("Client Support Intern", ["customer success"])).toEqual(["customer success"]);
  expect(alignedTargetRoles("Design Intern", ["payments analyst"])).toEqual([]);
  expect(alignedTargetRoles("Private Client Service Intern", ["IT support"])).toEqual([]);
  expect(alignedTargetRoles("Business Operations Intern", ["business analyst"])).toEqual([]);
});

test("role similarity scores title evidence separately from broad career-path matches", () => {
  expect(roleRelevanceScore("Business Analyst Intern", ["business analyst"])).toBeGreaterThan(85);
  expect(roleRelevanceScore("Business Systems Engineer Intern", ["business analyst"])).toBeGreaterThan(55);
  expect(roleRelevanceScore("Design Intern", ["payments analyst"])).toBe(0);
});

test("recognizes country facets regardless of case", () => {
  expect(hasCountry({ countries: ["ca"] }, "CA")).toBe(true);
  expect(hasCountry({ countries: ["US"] }, "CA")).toBe(false);
});

test("date windows exclude missing, malformed, and invalid dates", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  expect(isRecentPosting("2026-11-26", 1, now)).toBe(true);
  expect(isRecentPosting("2026-11-20", 1, now)).toBe(false);
  expect(isRecentPosting("2026-11-20", 14, now)).toBe(true);
  expect(isKnownPostingDate("2026-11-26T09:00:00Z")).toBe(true);
  expect(isRecentPosting(null, 1, now)).toBe(false);
  expect(isRecentPosting("date unavailable", 14, now)).toBe(false);
  expect(isRecentPosting("2026-02-30", 14, now)).toBe(false);
});

test("matches skill phrases and aliases without substring false positives", () => {
  const profile = normalizeProfile({ skills: ["IT support", "JavaScript", "Power BI", "API"] });
  expect(profileEvidence(profile, "Technical support includes JavaScript, PowerBI and API integrations.")).toEqual(["IT support", "JavaScript", "Power BI", "API"]);
  expect(profileEvidence(profile, "This role is a rapid route to building a nice site.")).toEqual([]);
});

test("separates explicitly required skills from preferred skills", () => {
  expect(postingSkillRequirements("Excel and SQL are required. Power BI is preferred.")).toEqual({
    required: ["Excel", "SQL"], preferred: ["Power BI"],
  });
});

test("a named summer role conflicts with a winter search even without a year", () => {
  expect(titleSeasonSignal("Full Stack Developer Summer Intern", "winter").conflicts).toBe(true);
  expect(titleSeasonSignal("Winter Internship", "winter").conflicts).toBe(false);
  expect(titleSeasonSignal("Spring / Summer Co-op", "summer").conflicts).toBe(false);
});

test("recognizes the same detailed posting across providers without merging different cities", () => {
  const body = "Collaborate with analysts and engineers to improve payment systems. ".repeat(12);
  const a = { title: "Business Systems Analyst Intern", location: "Mississauga, Ontario, Canada", description: `Position type: full time. ${body}` };
  const b = { title: "Business Systems Analyst Intern", location: "CAN TRNT Virtual", description: body };
  const c = { ...b, location: "Ottawa, Ontario, Canada" };
  expect(samePosting(a, b)).toBe(true);
  expect(samePosting(a, c)).toBe(false);
  expect(samePosting({ ...a, location: "1105 Fountain Street North, Cambridge, ON" }, { ...b, location: "Cambridge, Ontario, Canada" })).toBe(true);
});

test("filters mandatory graduate programs while retaining preferred ones", () => {
  const required = ["Must be currently enrolled in full-time MBA or IT related master’s programs"];
  expect(missingRequiredGraduateDegree(required, "Bachelor of Arts, Business and Economics")).toBe(true);
  expect(missingRequiredGraduateDegree(required, "MBA candidate")).toBe(false);
  expect(missingRequiredGraduateDegree(["Master's degree preferred"], "Bachelor of Arts")).toBe(false);
});

test("flags a required CS study field when the candidate studies economics", () => {
  const description = "Currently enrolled in a college diploma or university degree in the field of computer science, programmer analyst, software testing, etc.";
  expect(missingRequiredTechnicalProgram(description, "Bachelor of Arts, Business and Economics")).toBe(true);
  expect(missingRequiredTechnicalProgram(description, "Bachelor of Computer Science")).toBe(false);
  expect(missingRequiredTechnicalProgram("Computer science experience is preferred.", "Bachelor of Arts, Business and Economics")).toBe(false);
  expect(missingRequiredTechnicalProgram("Currently enrolled in a university degree program.\nStudies in computer science or software testing are required.", "Bachelor of Arts, Business and Economics")).toBe(true);
});
