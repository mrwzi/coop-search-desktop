import { expect, test } from "bun:test";
import { normalizeProfile, postingSkillRequirements, profileEvidence, profileQueries, suggestedSkills } from "./profile.ts";

test("profile queries cover each configured role without a duplicate intern/co-op request", () => {
  const profile = normalizeProfile({
    targetRoles: ["Business Analyst", "IT Support", "Business Analyst"],
  });
  expect(profileQueries(profile)).toEqual(["Business Analyst", "IT Support"]);
});

test("profile normalization drops LinkedIn navigation labels accidentally saved as candidate details", () => {
  const profile = normalizeProfile({
    name: "My Network",
    location: "Waterloo, Ontario, Canada",
    targetRoles: ["business analyst", "Jobs", "payments analyst"],
    skills: ["Python", "Featured", "View my verified achievement from Coursera."],
  });

  expect(profile.name).toBe("");
  expect(profile.targetRoles).toEqual(["business analyst", "payments analyst"]);
  expect(profile.skills).toEqual(["Python"]);
});

test("profile evidence handles useful aliases without substring matches", () => {
  const profile = normalizeProfile({ skills: ["SQL", "JavaScript", "Power BI", "Customer Service"] });
  expect(profileEvidence(profile, "Use PostgreSQL, JS, PowerBI and client support tools."))
    .toEqual(["JavaScript", "Power BI", "Customer Service"]);
});

test("recognizes a Go language skill without treating lowercase everyday 'go' as evidence", () => {
  expect(suggestedSkills("I use Go to build APIs.")).toContain("Go");
  expect(suggestedSkills("I go to the office each day.")).not.toContain("Go");
  const profile = normalizeProfile({ skills: ["Go"] });
  expect(profileEvidence(profile, "Go is required.")).toContain("Go");
  expect(profileEvidence(profile, "You must go to the office.")).not.toContain("Go");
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
