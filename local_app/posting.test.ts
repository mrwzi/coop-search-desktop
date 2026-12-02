import { expect, test } from "bun:test";
import { externalPostingUrl, postingFacts, postingLink, studentTitle, workTermDuration } from "./posting";

test("empty, relative, local and invalid posting links cannot open the dashboard", () => {
  for (const url of ["", "/", "/api/match", "//example.com/job/1", "http://127.1:3210/job", "http://localhost:3210/job", "javascript:alert(1)"]) {
    expect(externalPostingUrl(url)).toBeNull();
  }
  expect(postingLink({ sourcePortal: "AutoJob", url: "" }).postingUrl).toBeNull();
});

test("keeps employer links and supplies identifiable source fallbacks", () => {
  expect(postingLink({ sourcePortal: "FreeHire", url: "https://boards.example.com/jobs/123" }))
    .toEqual({ postingUrl: "https://boards.example.com/jobs/123", linkKind: "source" });
  expect(postingLink({ sourcePortal: "FreeHire", url: "", id: "it-intern-acme-abc123" }))
    .toEqual({ postingUrl: "https://freehire.me/jobs/it-intern-acme-abc123", linkKind: "listing" });
  expect(postingLink({ sourcePortal: "FreeHire", url: "https://jobleads.com/ca/job/123", id: "it-intern-acme-abc123" }))
    .toEqual({ postingUrl: "https://freehire.me/jobs/it-intern-acme-abc123", linkKind: "listing" });
  expect(postingLink({ sourcePortal: "LinkedIn", id: "1234567890" }).postingUrl)
    .toBe("https://www.linkedin.com/jobs/view/1234567890");
});

test("term screens distinguish student roles and four-month availability", () => {
  expect(studentTitle("Technical Support Co‑op")).toBe(true);
  expect(studentTitle("Senior International Operations Manager")).toBe(false);
  expect(workTermDuration("Help Desk Co-op", "Work term: 4 or 8 months")).toBe("unknown");
  expect(workTermDuration("Help Desk Co-op", "Work term: 4–8 months")).toBe("unknown");
  expect(workTermDuration("IT Intern — 4-month term", "")).toBe("four-month");
  expect(workTermDuration("Project Delivery Co-op", "Term length: 8–12 months")).toBe("longer");
  expect(workTermDuration("Operations Student", "Prior experience: 8 months of retail experience")).toBe("unknown");
});

test("extracts hiring count and deadline from a full posting", () => {
  const facts = postingFacts(`Employment Status: Full-time temporary placement\nDuration: 4 months\nPositions Available: 2\nSalary Range: $27 per hour\nIf you are interested in applying, visit our website. Applications will be accepted until November 29, 2026 at 11:55 PM.`);
  expect(facts).toEqual({ positionsAvailable: 2, applicationDeadline: "November 29, 2026 at 11:55 PM", salary: "$27 per hour" });
  expect(postingFacts("Work with our team to build useful software.").positionsAvailable).toBeNull();
});
