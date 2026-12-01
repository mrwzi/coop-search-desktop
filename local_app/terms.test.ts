import { expect, test } from "bun:test";
import { academicTerms, mentionedTerms, onlyPastTermInTitle, termEvidence } from "./terms.ts";

test("shows only upcoming Waterloo work terms across year boundaries", () => {
  expect(academicTerms(new Date("2026-11-28T12:00:00Z")).map(term => term.key))
    .toEqual(["winter-2027", "summer-2027", "fall-2027", "winter-2028"]);
  expect(academicTerms(new Date("2026-11-28T12:00:00Z"))[1]).toMatchObject({
    label: "Summer 2027", months: "May–August 2027", queries: ["Spring 2027", "Summer 2027"],
  });
  expect(academicTerms(new Date("2027-01-01T02:00:00Z"))[0].key).toBe("winter-2027");
  expect(academicTerms(new Date("2027-01-01T06:00:00Z"))[0].key).toBe("summer-2027");
  expect(academicTerms(new Date("2027-05-01T05:00:00Z"))[0].key).toBe("fall-2027");
});

test("keeps upcoming jobs while excluding titles only for old terms", () => {
  const now = new Date("2026-11-28T12:00:00Z");
  expect(onlyPastTermInTitle("Business Analyst, Fall 2026 Co-op", now)).toBe(true);
  expect(onlyPastTermInTitle("Business Analyst, Winter 2027 Co-op", now)).toBe(false);
  expect(onlyPastTermInTitle("Fall 2026 / Winter 2027 Co-op", now)).toBe(false);
  expect(onlyPastTermInTitle("Business Analyst Intern", now)).toBe(false);
});

test("recognizes a different year when a role title puts words between season and year", () => {
  const winter2028 = academicTerms(new Date("2026-11-28T12:00:00Z"))[3];
  expect(winter2028.pattern.test("Winter Co-op 2028 - Software Engineering")).toBe(true);
  expect(winter2028.rejectPattern.test("Winter Co-op 2027 - Software Engineering")).toBe(true);
});

test("confirms only the selected term when the listing names a season and year", () => {
  expect(termEvidence("Winter Co-op 2027 - Software Engineering", "", "winter-2028"))
    .toEqual({ matched: false, conflicts: true });
  expect(termEvidence("2028 Winter Business Analyst Co-op", "", "winter-2028"))
    .toEqual({ matched: true, conflicts: false });
  expect(termEvidence("Winter Intern", "Work term: January - April 2028", "winter-2028"))
    .toEqual({ matched: true, conflicts: false });
  expect(termEvidence("Summer Intern", "Work term: January - April 2028", "winter-2028"))
    .toEqual({ matched: false, conflicts: true });
  expect(termEvidence("Winter Intern", "", "winter-2028"))
    .toEqual({ matched: false, conflicts: false });
  expect(mentionedTerms("Winter 2027 / Summer 2028")).toEqual(["winter-2027", "summer-2028"]);
  expect(onlyPastTermInTitle("Winter Co-op 2026", new Date("2026-11-28T12:00:00Z"))).toBe(true);
});
