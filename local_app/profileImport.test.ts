import { expect, test } from "bun:test";
import { profileFromLinkedInText } from "./profileImport.ts";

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
