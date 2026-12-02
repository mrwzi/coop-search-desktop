import { expect, test } from "bun:test";
import { normalizeProfile, postingSkillRequirements, profileEvidence, profileQueries } from "./profile.ts";

test("profile queries cover each configured role without a duplicate intern/co-op request", () => {
  const profile = normalizeProfile({
    targetRoles: ["Business Analyst", "IT Support", "Business Analyst"],
  });
  expect(profileQueries(profile)).toEqual(["Business Analyst", "IT Support"]);
});

test("profile evidence handles useful aliases without substring matches", () => {
  const profile = normalizeProfile({ skills: ["SQL", "JavaScript", "Power BI", "Customer Service"] });
  expect(profileEvidence(profile, "Use PostgreSQL, JS, PowerBI and client support tools."))
    .toEqual(["JavaScript", "Power BI", "Customer Service"]);
});

test("required skills are separated from preferred skills", () => {
  const requirements = postingSkillRequirements(
    "Required: Excel and SQL.\nPython is preferred.\nKnowledge of Power BI is an asset.",
  );
  expect(requirements.required).toContain("Excel");
  expect(requirements.required).toContain("SQL");
  expect(requirements.preferred).toContain("Python");
  expect(requirements.preferred).toContain("Power BI");
  expect(requirements.required).not.toContain("Power BI");
});

test("required-skill detection includes skills supplied by each user's profile", () => {
  expect(postingSkillRequirements("Knowledge of econometrics is required.", ["Econometrics"]).required)
    .toContain("Econometrics");
});
