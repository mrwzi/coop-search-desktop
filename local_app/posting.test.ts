import { expect, test } from "bun:test";
import { applicationDeadlineStatus, externalPostingUrl, postingFacts, postingLink, postingLinkTrust, studentTitle, workTermDuration } from "./posting";

test("empty, relative, local and invalid posting links cannot open the dashboard", () => {
  for (const url of ["", "/", "/api/match", "//example.com/job/1", "http://127.1:3210/job", "http://localhost:3210/job", "javascript:alert(1)"]) {
    expect(externalPostingUrl(url)).toBeNull();
  }
  expect(postingLink({ sourcePortal: "AutoJob", url: "" }).postingUrl).toBeNull();
  expect(externalPostingUrl("http://careers.example.com/jobs/1")).toBeNull();
  expect(postingLink({ sourcePortal: "Unknown", url: "http://careers.example.com/jobs/1" }))
    .toEqual({ postingUrl: null, linkKind: "insecure" });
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
  expect(postingLinkTrust("https://jobs.lever.co/acme/123", "FreeHire", "source").kind).toBe("hosted-application");
  expect(postingLinkTrust("https://freehire.me/jobs/analyst-acme-abc123", "FreeHire", "listing").kind).toBe("aggregator");
  expect(postingLinkTrust("https://random.example/jobs/123", "FreeHire", "source").kind).toBe("external");
  expect(postingLinkTrust(null, "FreeHire", "insecure").kind).toBe("insecure");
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
  const facts = postingFacts(`Employment Status: Full-time temporary placement\nDuration: 4 months\nPositions Available: 2\nSalary Range: $27 per hour\nIf you are interested in applying, visit our website. Applications will be accepted until November 29, 2026 at 11:55 PM.`, new Date("2026-11-28T12:00:00Z"));
  expect(facts).toEqual({ positionsAvailable: 2, applicationDeadline: "November 29, 2026 at 11:55 PM", applicationDeadlineStatus: "open", salary: "$27 per hour" });
  expect(postingFacts("Work with our team to build useful software.").positionsAvailable).toBeNull();
});

test("recognizes employer deadline wording, salary wording, and deadline state", () => {
  const facts = postingFacts("DEADLINE TO APPLY: December 11, 2026\nThe hourly rate for this position is $22.50", new Date("2026-12-06T12:00:00Z"));
  expect(facts.applicationDeadline).toBe("December 11, 2026");
  expect(facts.applicationDeadlineStatus).toBe("open");
  expect(facts.salary).toContain("$22.50");
  expect(applicationDeadlineStatus("2026-12-05", new Date("2026-12-06T12:00:00Z"))).toBe("expired");
  expect(applicationDeadlineStatus("2026-12-06", new Date("2026-12-06T12:00:00Z"))).toBe("open");
  expect(applicationDeadlineStatus("Contact the recruiter for details", new Date("2026-12-06T12:00:00Z"))).toBe("unknown");
  expect(postingFacts("Applications accepted until December 12, 2026.", new Date("2026-12-06T12:00:00Z")).applicationDeadline)
    .toBe("December 12, 2026");
});
