import { expect, test } from "bun:test";
import { alignedTargetRoles, hasCountry, hasPrecisePostingTime, isCanadianListing, isKnownPostingDate, isRecentPosting, isWithinPostingMinutes, matchesHomeCity, missingRequiredGraduateDegree, missingRequiredStudyField, missingRequiredTechnicalProgram, roleRelevanceScore, samePosting, titleSeasonSignal } from "./matching.ts";

test("matches related job titles across different employer wording", () => {
  expect(alignedTargetRoles("Treasury & Payment Solutions Strategy Internship", ["payments analyst"])).toEqual(["payments analyst"]);
  expect(alignedTargetRoles("Business Systems Engineer Intern", ["business analyst"])).toEqual(["business analyst"]);
  expect(alignedTargetRoles("Service Desk Co-op", ["IT support"])).toEqual(["IT support"]);
  expect(alignedTargetRoles("Client Support Intern", ["customer success"])).toEqual(["customer success"]);
  expect(alignedTargetRoles("Design Intern", ["payments analyst"])).toEqual([]);
  expect(alignedTargetRoles("Private Client Service Intern", ["IT support"])).toEqual([]);
  expect(alignedTargetRoles("Business Operations Intern", ["business analyst"])).toEqual([]);
  expect(roleRelevanceScore("Business Operations Intern", ["business analyst"])).toBeGreaterThanOrEqual(48);
  expect(roleRelevanceScore("Mechanical Design Intern", ["business analyst"])).toBe(0);
});

test("recognizes country facets regardless of case", () => {
  expect(hasCountry({ countries: ["ca"] }, "CA")).toBe(true);
  expect(hasCountry({ countries: ["US"] }, "CA")).toBe(false);
});

test("Canada-wide search includes provinces and country facets but excludes US-only locations", () => {
  expect(isCanadianListing({ location: "Vancouver, British Columbia" })).toBe(true);
  expect(isCanadianListing({ location: "Montreal, QC" })).toBe(true);
  expect(isCanadianListing({ countries: ["CA"] })).toBe(true);
  expect(isCanadianListing({ location: "Seattle, WA" })).toBe(false);
  expect(isCanadianListing({ location: "Arlington, Virginia, USA", countries: ["CA", "US"] })).toBe(false);
  expect(isCanadianListing({ location: "Remote in Canada and the United States", countries: ["CA", "US"] })).toBe(true);
});

test("matches common localized city names across profile and posting languages", () => {
  expect(matchesHomeCity("Torino, Piemonte, Italia", "Turin, Italy")).toBe(true);
  expect(matchesHomeCity("München, Germany", "Munich, Germany")).toBe(true);
  expect(matchesHomeCity("Torino, Piemonte, Italia", "Rome, Italy")).toBe(false);
});

test("date-window filters exclude missing and malformed dates", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  expect(isKnownPostingDate("2026-11-26")).toBe(true);
  expect(isKnownPostingDate("2026-02-31")).toBe(false);
  expect(isKnownPostingDate(undefined)).toBe(false);
  expect(isRecentPosting("2026-11-26", 1, now)).toBe(true);
  expect(isRecentPosting("2026-11-20", 1, now)).toBe(false);
  expect(isRecentPosting("2026-11-20", 14, now)).toBe(true);
  expect(isRecentPosting(null, 1, now)).toBe(false);
  expect(isRecentPosting("not-a-date", 7, now)).toBe(false);
  expect(isRecentPosting("2026-02-31", 30, now)).toBe(false);
});

test("minute freshness accepts only precise timestamps and respects the selected live window", () => {
  const now = new Date("2026-12-05T15:00:00Z");
  expect(hasPrecisePostingTime("2026-12-05T14:55:00Z")).toBe(true);
  expect(hasPrecisePostingTime("2026-12-05T00:00:00-05:00")).toBe(false);
  expect(isWithinPostingMinutes("2026-12-05T14:55:00Z", 15, now)).toBe(true);
  expect(isWithinPostingMinutes("2026-12-05T14:20:00Z", 15, now)).toBe(false);
  expect(isWithinPostingMinutes("2026-12-05T00:00:00Z", 60, now)).toBe(false);
  expect(isWithinPostingMinutes("2026-12-05", 60, now)).toBe(false);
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
  expect(missingRequiredStudyField("Currently enrolled in a finance degree program.", "Bachelor of Arts in English")).toBe(true);
  expect(missingRequiredStudyField("Finance degree preferred.", "Bachelor of Arts, Business and Economics")).toBe(false);
  expect(missingRequiredStudyField("Currently enrolled in a business or economics program.", "Bachelor of Arts, Economics")).toBe(false);
});
