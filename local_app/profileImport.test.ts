import { expect, test } from "bun:test";
import { profileFromLinkedInText } from "./profileImport.ts";
import { normalizeProfile, profileQueries } from "./profile.ts";

test("imports a copied LinkedIn profile without a PDF", () => {
  const profile = profileFromLinkedInText(`
LinkedIn
Jordan Lee
Technology Analyst | Customer Success | Payments
Kitchener, Ontario, Canada
About
I support payment integrations and help customers troubleshoot technical issues.
Experience
Implementation Intern
Example Company
Worked with APIs and improved operations.
Education
University of Waterloo
Bachelor of Arts - BA, Economics
Skills
SQL
Customer Service
Payments
`, "https://www.linkedin.com/in/jordan-lee");

  expect(profile.name).toBe("Jordan Lee");
  expect(profile.location).toBe("Kitchener, Ontario, Canada");
  expect(profile.education).toContain("Bachelor of Arts - BA, Economics — University of Waterloo");
  expect(profile.skills).toContain("SQL");
  expect(profile.skills).toContain("Payments");
  expect(profile.targetRoles).toContain("payments analyst");
  expect(profile.targetRoles).toContain("customer success");
  expect(profile.profileText).toContain("payment integrations");
});

test("keeps LinkedIn PDF summary and top skills readable", () => {
  const profile = profileFromLinkedInText(`
Alex Morgan
Business Analyst | Operations
Toronto, Ontario, Canada
Contact
alex@example.com
Top Skills
Excel
Business Analysis
Summary
Student with experience in business analysis and process improvement.
Experience
Operations Intern
Education
Example College
Diploma, Business
`);

  expect(profile.name).toBe("Alex Morgan");
  expect(profile.skills).toContain("Excel");
  expect(profile.targetRoles).toContain("business analyst");
  expect(profile.education).toContain("Example College");
});

test("imports an Italian-language technical profile without inventing a Canadian location", () => {
  const imported = profileFromLinkedInText(`
Test Candidate
Ingegnere software backend
Torino, Piemonte, Italia
Informazioni
Sviluppatore backend con esperienza in sistemi distribuiti e API.
Esperienza
Sviluppatore backend
Example Commerce
Formazione
Politecnico di Torino
Laurea in Ingegneria Informatica
Competenze
Go
Rust
Python
TypeScript
Progetti
Sistema di storage distribuito e strumenti per sviluppatori.
`);
  const profile = normalizeProfile(imported);

  expect(imported.name).toBe("Test Candidate");
  expect(profile.location).toBe("Torino, Piemonte, Italia");
  expect(profile.country).toBe("IT");
  expect(imported.country).toBe("IT");
  expect(profile.education).toContain("Laurea in Ingegneria Informatica — Politecnico di Torino");
  expect(profile.targetRoles).toContain("backend developer");
  expect(profile.targetRoles).not.toContain("web developer");
  expect(profile.skills).toContain("Go");
  expect(profile.skills).toContain("Rust");
  expect(profile.skills).toContain("TypeScript");
  expect(profileQueries(profile)).toContain("backend developer");
});

test("does not silently assign the default Canadian market when location is missing", () => {
  const profile = normalizeProfile({ name: "No Location", targetRoles: ["software engineer"] });
  expect(profile.location).toBe("");
  expect(profile.country).toBe("");
});
