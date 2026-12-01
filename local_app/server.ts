import { join } from "node:path";
import { extractText } from "unpdf";
import { postingFacts, postingLink, studentTitle, workTermDuration } from "./posting.ts";
import { normalizeProfile, profileEvidence, profileQueries, type SearchProfile } from "./profile.ts";
import { profileFromLinkedInText } from "./profileImport.ts";
import { alignedTargetRoles, careerPathFor, hasCountry, isRecentPosting, missingRequiredGraduateDegree, missingRequiredTechnicalProgram, samePosting } from "./matching.ts";
import { academicTerms, onlyPastTermInTitle, termEvidence } from "./terms.ts";
import { authAllowed, changePassword, clearSessionCookie, createAccount, currentAccount, deleteAccount, endSession, getLocalProfile, getProfile, putLocalProfile, putProfile, recoverAccount, rotateRecoveryCode, secureCookie, startSession, verifyAccount } from "./auth.ts";

const root = join(import.meta.dir, "..");
const cli = join(root, ".agents", "skills", "linkedin-search", "cli", "src", "cli.ts");
const freehireCli = join(root, ".agents", "skills", "freehire-search", "cli", "src", "cli.ts");
const html = Bun.file(join(import.meta.dir, "index.html"));
const dashboardAssets = new Map([
  ["/dashboard.css", Bun.file(join(import.meta.dir, "dashboard.css"))],
  ["/dashboard.js", Bun.file(join(import.meta.dir, "dashboard.js"))],
]);
const publicMode = process.env.JOB_ENGINE_PUBLIC === "1";
const localMode = process.env.JOB_ENGINE_LOCAL === "1";
const hostname = process.env.JOB_ENGINE_HOST || "127.0.0.1";
if (localMode && !["127.0.0.1", "localhost", "::1"].includes(hostname)) {
  throw new Error("No-account local mode must listen on this computer only.");
}
const publicOrigin = process.env.JOB_ENGINE_ORIGIN || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "");
if (publicMode && !["127.0.0.1", "localhost", "::1"].includes(process.env.JOB_ENGINE_HOST || "127.0.0.1") &&
  (process.env.JOB_ENGINE_HTTPS !== "1" || !/^https:\/\/[^/]+\/?$/.test(publicOrigin))) {
  throw new Error("Public hosting requires HTTPS, JOB_ENGINE_HTTPS=1, and JOB_ENGINE_ORIGIN=https://your-domain.");
}

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });
}

async function importPdf(file: File, linkedinUrl = "") {
  if (file.size > 8 * 1024 * 1024) throw new Error("Use a PDF smaller than 8 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Error("Choose a LinkedIn PDF profile export.");
  const { text } = await extractText(bytes, { mergePages: true });
  if (typeof text !== "string" || text.trim().length < 80) throw new Error("This PDF has no readable profile text. Export a text-based LinkedIn PDF.");
  const profile = profileFromLinkedInText(text, linkedinUrl);
  if (!profile.name && !profile.education && !profile.skills?.length) throw new Error("Could not identify profile details in this PDF. Try a LinkedIn profile export.");
  return profile;
}

const providerStatus = { LinkedIn: "ready", FreeHire: "ready" };

async function inBatches<T, R>(items: T[], operation: (item: T) => Promise<R>) {
  const outcomes: PromiseSettledResult<R>[] = [];
  for (let start = 0; start < items.length; start += 5) {
    outcomes.push(...await Promise.allSettled(items.slice(start, start + 5).map(operation)));
  }
  return outcomes;
}

async function runLinkedIn(args: string[]) {
  const proc = Bun.spawn(["bun", "run", cli, ...args, "--format", "json"], { cwd: root, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (exitCode !== 0) throw new Error(stderr.trim() || "LinkedIn search failed");
  return JSON.parse(stdout);
}

async function runFreeHire(args: string[]) {
  const proc = Bun.spawn(["bun", "run", freehireCli, ...args, "--format", "json"], { cwd: root, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (exitCode !== 0) throw new Error(stderr.trim() || "FreeHire search failed");
  return JSON.parse(stdout);
}

const matchCache = new Map<string, { at: number; value: unknown }>();

function inOntarioMarket(job: any) {
  const place = String(job.location || "");
  const remote = job.work_mode === "remote" || /\bremote\b/i.test(place);
  const canadian = /\bcanada\b/i.test(place) || hasCountry(job, "CA");
  if (/\bunited states\b|\busa\b/i.test(place) && !/\bcanada\b/i.test(place)) return false;
  if (/\b(?:ontario|waterloo|kitchener|cambridge|toronto|mississauga|guelph|oakville|brampton|markham|ottawa|hamilton|caledon|richmond hill|burlington)\b/i.test(place) || /,\s*ON\b/.test(place)) return true;
  return canadian && (remote || /^\s*canada\s*$/i.test(place));
}

function inProfileMarket(job: any, profile: SearchProfile) {
  if (profile.location.toLowerCase().includes("ontario")) return inOntarioMarket(job);
  const place = String(job.location || "").toLowerCase();
  const city = profile.location.split(",")[0].trim().toLowerCase();
  return Boolean(city && place.includes(city)) || (Boolean(profile.country) && job.work_mode === "remote" && hasCountry(job, profile.country));
}

function evaluateJob(job: any, fullDetail: boolean, targetTerm: ReturnType<typeof academicTerms>[number] | undefined, profile: SearchProfile) {
  const text = `${job.title || ""}\n${job.description || ""}`.toLowerCase();
  const titleText = (job.title || "").toLowerCase();
  const studentRole = studentTitle(titleText);
  const place = (job.location || "").toLowerCase();
  const matched: string[] = [];
  const gaps: string[] = [];
  const flags: string[] = [];
  const evidence = profileEvidence(profile, text);
  const alignedRoles = alignedTargetRoles(titleText, profile.targetRoles);
  const roleMatch = alignedRoles.length > 0;
  let technical = 35, experience = 40, behavioral = 65, career = 45;
  const profileClaims = `${profile.education}\n${profile.skills.join(" ")}\n${profile.profileText}`.toLowerCase();
  const hit = (pattern: RegExp, profilePattern: RegExp, points: [number, number, number, number], label: string) => {
    if (!pattern.test(text) || !profilePattern.test(profileClaims)) return;
    technical += points[0]; experience += points[1]; behavioral += points[2]; career += points[3]; matched.push(label);
  };

  hit(/business analys|business systems|market research|competitive analys|dashboard|reporting/, /business analys|business systems|market research|reporting/, [18, 14, 2, 18], "Business analysis, research or reporting alignment");
  hit(/fintech|payment|banking|financial service|insurance|treasury/, /fintech|payment|banking|financial service|treasury/, [10, 12, 0, 22], "Fintech or financial-services alignment");
  hit(/operations|process improvement|governance|implementation|project coordination/, /operations|process improvement|implementation|project coordination/, [10, 16, 4, 14], "Operations and implementation alignment");
  hit(/customer success|customer service|client support|stakeholder/, /customer success|customer service|client support|stakeholder/, [6, 16, 8, 8], "Customer and stakeholder alignment");
  hit(/javascript|html|python|react|api|database|sql|web|seo|authentication/, /javascript|html|python|react|api|database|sql|web|authentication/, [18, 10, 0, 8], "Supported technical or web skills");
  hit(/it support|technical support|troubleshoot|technology operations|service desk/, /it support|technical support|troubleshoot|networking|operating systems/, [16, 12, 2, 12], "IT support and troubleshooting alignment");
  hit(/initiative|self-motivated|ownership|problem.solv|fast-paced|prioritize/, /founder|shift leader|ownership|initiative|problem.solv/, [0, 4, 18, 4], "Ownership and practical problem solving");
  hit(/collaborat|team player|communication/, /collaborat|team|communication/, [0, 4, 12, 2], "Teamwork and communication alignment");
  if (roleMatch) { career += 25; experience += 10; matched.unshift(`Target role: ${alignedRoles[0]}`); }
  if (studentRole) { experience += 12; career += 12; matched.push("Student-level opportunity"); }
  const description = String(job.description || "");
  const hiring = postingFacts(description);
  const schedule = description.split(/\n+/).filter(line =>
    /\b(?:work term|start(?:ing| date|s)?|internship|co[\s-]?op|placement|available)\b/i.test(line)
    && !/\b(?:graduate|graduation|application deadline|apply by)\b/i.test(line)
  ).join("\n");
  const timing = targetTerm ? termEvidence(titleText, schedule, targetTerm.key) : { matched: false, conflicts: false };
  const targetTermMatch = timing.matched;
  const termConflict = timing.conflicts;
  const duration = workTermDuration(titleText, description);
  if (targetTermMatch && targetTerm) { career += 14; matched.push(`Exact ${targetTerm.label} timing`); }
  if (evidence.length) {
    technical += Math.min(24, evidence.length * 4);
    experience += Math.min(12, evidence.length * 2);
    matched.unshift(...evidence.map(skill => `Profile skill: ${skill}`));
  }
  if (targetTerm && !targetTermMatch && !termConflict) flags.push("Start term needs confirmation");
  if (targetTerm && duration === "unknown") flags.push("Four-month availability needs confirmation");

  if (/tableau/.test(text) && !/tableau/.test(profileClaims)) gaps.push("Tableau is not evidenced in the profile");
  if (!studentRole) { career -= 25; flags.push("Role is not clearly designated for a student, intern or co-op candidate"); }
  if (/power bi/.test(text) && !/power bi/.test(profileClaims)) gaps.push("Power BI is not evidenced in the profile");
  if (/advanced excel|vlookup|sumifs|pivot table|excel vba/.test(text) && !/advanced excel|vlookup|sumifs|pivot table|excel vba/.test(profileClaims)) gaps.push("Advanced Excel proficiency needs confirmation");
  if (/cpa|chartered professional accountant/.test(text) && !/\bcpa\b|chartered professional accountant/.test(profileClaims)) gaps.push("CPA/accounting credential needs confirmation");
  if (/3\+ years|three years|5\+ years|five years|senior-level/.test(text)) gaps.push("Required experience may exceed current early-career experience");
  const technicalProgramMismatch = missingRequiredTechnicalProgram(description, profile.education);
  if (technicalProgramMismatch) gaps.push("Required CS/software study field is not shown in the saved education");

  let eligibilityVerdict = "PASS";
  const eligibilityNotes: string[] = [];
  const requirements = description.split(/\n+/).map(line => line.trim())
    .filter(line => /\b(?:required|must|enrolled|pursuing|eligib\w*|graduat\w*|work term|months?|degree|preferred)\b/i.test(line));
  if (technicalProgramMismatch) {
    eligibilityVerdict = "FLAG"; eligibilityNotes.push("Confirm whether the employer accepts your program; the posting asks for CS/software-related studies");
  }
  if (missingRequiredGraduateDegree(requirements, profile.education)) {
    eligibilityVerdict = "FAIL"; eligibilityNotes.push("A required graduate degree or graduate program is not shown in the profile");
  }
  if (job.isActive === false) { eligibilityVerdict = "FAIL"; eligibilityNotes.push("Posting is no longer accepting applications"); }
  if (/must be (a )?canadian citizen|canadian citizenship required|permanent resident required|security clearance required/.test(text)) {
    if (eligibilityVerdict !== "FAIL") eligibilityVerdict = "FLAG";
    eligibilityNotes.push("Confirm citizenship, permanent residency or security-clearance eligibility");
  }
  if (/completed at least (two|2) years|third.?year|fourth.?year|3rd year|4th year/.test(text)) {
    if (eligibilityVerdict !== "FAIL") eligibilityVerdict = "FLAG";
    eligibilityNotes.push("Posting may require more completed university study; check the saved education against this requirement");
  }
  if (/accredited co-op program|registered co-op program|co-op program required/.test(text)) {
    if (eligibilityVerdict !== "FAIL") eligibilityVerdict = "FLAG";
    eligibilityNotes.push("Official University of Waterloo co-op enrollment is not confirmed in the profile");
  }
  if (/legally (eligible|authorized) to work|legal authorization to work|valid work permit|work authorization/.test(text)) {
    if (eligibilityVerdict !== "FAIL") eligibilityVerdict = "FLAG";
    eligibilityNotes.push("Canadian work authorization is not confirmed in the profile");
  }
  if (/bachelor.{0,40}(business|economics|marketing|finance)|degree program in (business|economics|marketing|finance)/.test(text)) matched.push("Business/Economics degree alignment");

  let locationVerdict = "FLAG", locationNote = "Commute and work arrangement need confirmation";
  let locationScore = 45;
  const homeCity = profile.location.split(",")[0]?.trim().toLowerCase();
  if ((homeCity && place.includes(homeCity)) || (homeCity === "waterloo" && /kitchener|cambridge/.test(place))) {
    locationVerdict = "PASS"; locationNote = `${homeCity === "waterloo" ? "Waterloo Region" : "Target city"}`; locationScore = 95;
  }
  else if (profile.country && (job.work_mode === "remote" || /remote/.test(place) || /fully remote|remote within (ontario|canada)/.test(text))
    && (hasCountry(job, profile.country) || place.includes(profile.country.toLowerCase()) || (profile.country === "CA" && /canada/.test(place)))) {
    locationVerdict = "PASS"; locationNote = "Remote in target country"; locationScore = 90;
  }
  else if (/toronto|mississauga|oakville|welland|guelph|georgetown|caledon/.test(place)) {
    locationVerdict = "FLAG"; locationNote = /hybrid|in.office|on-site|onsite/.test(text) ? "Ontario role requires commute/on-site confirmation" : "Ontario location; workplace arrangement not verified"; locationScore = 45;
  }

  technical = Math.min(100, technical); experience = Math.min(100, experience); behavioral = Math.min(100, behavioral); career = Math.min(100, career);
  let score = Math.round(technical * .30 + experience * .25 + behavioral * .15 + career * .30);
  if (eligibilityVerdict === "FAIL") score = Math.min(score, 39);
  else if (eligibilityVerdict === "FLAG") score = Math.min(score, 74);
  if (technicalProgramMismatch) score = Math.min(score, 49);
  if (locationVerdict === "FLAG") score = Math.min(score, 74);
  if (targetTerm && !targetTermMatch) score = Math.min(score, 74);
  if (targetTerm && duration === "unknown") score = Math.min(score, 84);
  if (!fullDetail) { score = Math.min(score, 69); flags.push("Full posting details could not be inspected; score is provisional"); }
  if (!studentRole) score = Math.min(score, 59);
  if (!roleMatch) score = Math.min(score, evidence.length >= 2 ? 54 : 35);
  if (!job.date) flags.push("Posting date unavailable");
  if (eligibilityNotes.length) flags.push(...eligibilityNotes);
  flags.push(locationNote);
  const verdict = eligibilityVerdict === "FAIL" ? "Not eligible / verify" : score >= 75 ? "Strong fit" : score >= 60 ? "Good fit" : score >= 45 ? "Possible fit" : "Weak fit";
  return {
    score, verdict, studentRole, roleMatch, fullDetail, eligibilityVerdict, locationVerdict, targetTermMatch, termConflict, duration, hiring,
    requirements: requirements.slice(0, 8),
    dimensions: { technical, experience, behavioral, career, location: locationScore },
    reasons: [...new Set(matched)].slice(0, 6), gaps: [...new Set(gaps)].slice(0, 5), flags: [...new Set(flags)].slice(0, 6),
  };
}

const server = Bun.serve({
  hostname,
  port: Number(process.env.JOB_ENGINE_PORT || process.env.PORT || 3210),
  idleTimeout: 120,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/") return new Response(html, { headers: { "Cache-Control": "no-store", "Content-Type": "text/html; charset=utf-8", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" } });
    const asset = dashboardAssets.get(url.pathname);
    if (asset) return new Response(asset, { headers: { "Cache-Control": "no-store", "Content-Type": asset.type, "X-Content-Type-Options": "nosniff" } });
    if (!url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
    if (!["GET", "POST", "PUT", "DELETE"].includes(request.method)) return json({ error: "Method not allowed" }, 405);
    if (!["GET", "HEAD"].includes(request.method)) {
      const origin = request.headers.get("origin");
      const expectedOrigin = publicOrigin ? new URL(publicOrigin).origin : url.origin;
      if (!origin || origin !== expectedOrigin || request.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Request origin was rejected." }, 403);
      if (Number(request.headers.get("content-length") || 0) > 9 * 1024 * 1024) return json({ error: "Request is too large." }, 413);
    }
    if (url.pathname === "/api/health") return json({ ok: true, engine: "job-search", mode: localMode ? "local" : "accounts", accounts: !localMode });
    const account = localMode ? { id: "local", email: "" } : currentAccount(request);
    const savedProfile = () => localMode ? getLocalProfile() : getProfile(account!.id);
    const client = process.env.JOB_ENGINE_TRUST_PROXY === "1"
      ? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
      : server.requestIP(request)?.address || "unknown";
    const body = async () => await request.json().catch(() => ({})) as Record<string, unknown>;
    if (url.pathname === "/api/auth/me" && request.method === "GET") return json({ account, localMode, publicMode, secure: secureCookie(request) });
    if (localMode && url.pathname.startsWith("/api/auth/")) return json({ error: "Accounts are disabled in local mode." }, 404);
    if (url.pathname === "/api/auth/signup" && request.method === "POST") {
      if (!authAllowed(`signup:${client}`, 5)) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
      try {
        const data = await body();
        const created = await createAccount(data.email, data.password);
        return json({ account: created.account, recoveryCode: created.recoveryCode }, 201, { "Set-Cookie": startSession(request, created.account.id) });
      } catch (error) { return json({ error: error instanceof Error ? error.message : "Account creation failed." }, 400); }
    }
    if (url.pathname === "/api/auth/login" && request.method === "POST") {
      const data = await body();
      if (!authAllowed(`login:${client}:${String(data.email || "").toLowerCase()}`)) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
      const verified = await verifyAccount(data.email, data.password);
      if (!verified) return json({ error: "Email or password is incorrect." }, 401);
      return json({ account: verified }, 200, { "Set-Cookie": startSession(request, verified.id) });
    }
    if (url.pathname === "/api/auth/recover" && request.method === "POST") {
      const data = await body();
      if (!authAllowed(`recover:${client}:${String(data.email || "").toLowerCase()}`, 5)) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
      try { return json(await recoverAccount(data.email, data.recoveryCode, data.newPassword)); }
      catch (error) { return json({ error: error instanceof Error ? error.message : "Recovery failed." }, 400); }
    }
    if (url.pathname === "/api/auth/logout" && request.method === "POST") {
      endSession(request);
      return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie(request) });
    }
    if (url.pathname === "/api/terms") return json(academicTerms().map(({ key, label, months }) => ({ key, label, months })));
    if (!account) return json({ error: "Sign in to continue." }, 401);
    if (url.pathname === "/api/auth/password" && request.method === "POST") {
      if (!account) return json({ error: "Sign in to continue." }, 401);
      try { const data = await body(); await changePassword(account.id, data.currentPassword, data.newPassword);
        return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie(request) }); }
      catch (error) { return json({ error: error instanceof Error ? error.message : "Password change failed." }, 400); }
    }
    if (url.pathname === "/api/auth/recovery-code" && request.method === "POST") {
      try { return json(await rotateRecoveryCode(account.id, (await body()).password)); }
      catch (error) { return json({ error: error instanceof Error ? error.message : "Could not replace the recovery code." }, 400); }
    }
    if (url.pathname === "/api/auth/account" && request.method === "DELETE") {
      if (!account) return json({ error: "Sign in to continue." }, 401);
      const data = await body();
      if (!await verifyAccount(account.email, data.password)) return json({ error: "Password is incorrect." }, 401);
      deleteAccount(account.id);
      return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie(request) });
    }
    if (url.pathname === "/api/providers") {
      return json({
        providers: [
          { name: "LinkedIn", status: providerStatus.LinkedIn },
          { name: "FreeHire", status: providerStatus.FreeHire },
        ],
      });
    }
    if (url.pathname === "/api/linkedin-import" && request.method === "POST") {
      const data = await request.json().catch(() => ({})) as { url?: unknown };
      const profile = normalizeProfile({ linkedinUrl: data.url });
      if (!profile.linkedinUrl) return json({ error: "Enter a valid linkedin.com/in/ profile link." }, 400);
      try {
        const response = await fetch(profile.linkedinUrl, { signal: AbortSignal.timeout(8000), redirect: "error", headers: { "User-Agent": "Mozilla/5.0 (compatible; JobProfileImport/1.0)" } });
        if (!response.ok) throw new Error("LinkedIn did not provide a public profile");
        const html = (await response.text()).slice(0, 300000);
        const unescape = (value: string) => value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
        const metadata = [...html.matchAll(/<meta\s+[^>]*>/gi)].map(match => match[0]);
        const meta = (key: string) => {
          const tag = metadata.find(value => new RegExp(`(?:name|property)=["']${key}["']`, "i").test(value));
          return unescape(tag && /content=["']([^"']*)["']/i.exec(tag)?.[1] || "");
        };
        const title = meta("og:title") || unescape(/<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1] || "");
        const summary = meta("og:description") || meta("description");
        if (!summary && !title) throw new Error("No public profile details available");
        const name = title.split(/\s[-|]\s/)[0]?.trim() || "";
        const imported = profileFromLinkedInText([name, title, summary].join("\n"), profile.linkedinUrl);
        if (name && !/^LinkedIn$/i.test(name)) imported.name = name;
        return json({ profile: imported, source: "public LinkedIn preview", complete: false, message: "LinkedIn shared only a public preview. Copy your profile text below to include your experience, education, and skills." });
      } catch {
        return json({ profile: { linkedinUrl: profile.linkedinUrl }, complete: false, source: "link only", message: "LinkedIn did not share full details from this link. Copy your profile text below to finish setup." });
      }
    }
    if (url.pathname === "/api/profile-text-import" && request.method === "POST") {
      const data = await request.json().catch(() => ({})) as { text?: unknown; linkedinUrl?: unknown };
      if (typeof data.text !== "string" || data.text.trim().length < 80 || data.text.length > 50000) {
        return json({ error: "Paste at least 80 characters of LinkedIn profile text (maximum 50,000)." }, 400);
      }
      const linkedinUrl = normalizeProfile({ linkedinUrl: data.linkedinUrl }).linkedinUrl;
      const profile = profileFromLinkedInText(data.text, linkedinUrl);
      if (!profile.name && !profile.education && !profile.skills?.length && !profile.targetRoles?.length) {
        return json({ error: "Could not identify profile details. Copy your name, headline, About, experience, education, and skills from your LinkedIn profile." }, 400);
      }
      const complete = Boolean(profile.name && profile.location && profile.targetRoles?.length);
      return json({ profile, source: "pasted LinkedIn text", complete,
        message: complete ? "Profile details imported. Review them before searching." : "Some details were not found. Review your name, location, and career paths before searching." });
    }
    if (url.pathname === "/api/profile-pdf-import" && request.method === "POST") {
      try {
        const form = await request.formData();
        const file = form.get("file");
        if (!(file instanceof File)) return json({ error: "Choose a LinkedIn PDF profile export." }, 400);
        const linkedinUrl = normalizeProfile({ linkedinUrl: form.get("linkedinUrl") }).linkedinUrl;
        const profile = await importPdf(file, linkedinUrl);
        return json({ profile, source: "uploaded LinkedIn PDF", complete: true });
      } catch (error) { return json({ error: error instanceof Error ? error.message : "Could not read the PDF." }, 400); }
    }
    if (url.pathname === "/api/profile") {
      if (request.method === "PUT") {
        try { return json(localMode ? putLocalProfile(await body()) : putProfile(account.id, await body())); }
        catch (error) { return json({ error: error instanceof Error ? error.message : "Could not save profile." }, 400); }
      }
      if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
      const saved = savedProfile();
      return json(saved ? { ...saved.profile, updatedAt: saved.updatedAt } : { profileRequired: true });
    }
    if (url.pathname === "/api/match") {
      if (!authAllowed(`match:${account.id}`, 30)) return json({ error: "Search limit reached. Try again in 15 minutes." }, 429);
      try {
        const profile = savedProfile()?.profile;
        if (!profile) return json({ error: "Add your career interests and profile before searching." }, 400);
        const baseTerms = [...new Set(profileQueries(profile))].slice(0, 20);
        const requestedTerm = url.searchParams.get("term");
        const availableTerms = academicTerms();
        const targetTerm = requestedTerm === "next" ? availableTerms[0] : availableTerms.find(term => term.key === requestedTerm);
        if (requestedTerm && !targetTerm) return json({ error: "Choose an available work term." }, 400);
        const requestedDays = url.searchParams.get("days") || "all";
        if (!["all", "1", "7", "14", "30"].includes(requestedDays)) return json({ error: "Choose a valid posting-date window." }, 400);
        const source = url.searchParams.get("source") || "all";
        if (!["all", "linkedin", "other"].includes(source)) return json({ error: "Choose a valid job-site option." }, 400);
        const useLinkedIn = source !== "other";
        const useOther = source !== "linkedin";
        if (source === "other" && !profile.country) return json({ error: "Other job sites need a supported country in your profile." }, 400);
        const forceFresh = requestedDays === "1" || url.searchParams.get("fresh") === "1";
        const age = forceFresh ? "1" : requestedDays;
        const termYear = targetTerm?.label.match(/\d{4}/)?.[0];
        const termTerms = targetTerm ? [...targetTerm.queries.flatMap(query => [`${query} Co-op`, `${query} Intern`]), `${targetTerm.months.split("–")[0]} ${termYear} Intern`] : [];
        const terms = [...baseTerms, ...termTerms];
        const cacheKey = `${account.id}:${targetTerm?.key || "default"}:${age}:${source}:${Bun.hash(JSON.stringify(profile))}`;
        const cached = matchCache.get(cacheKey);
        if (!forceFresh && cached && Date.now() - cached.at < 15 * 60 * 1000) {
          const value = cached.value as { meta: Record<string, unknown>; results: unknown[] };
          return json({ ...value, meta: { ...value.meta, cached: true } });
        }
        const linkedinSearches = [
          ...terms.map(query => ({ query, location: "Ontario, Canada" })),
        ];
        const [searches, freehireRuns] = await Promise.all([
          useLinkedIn ? inBatches(linkedinSearches, ({ query, location }) => runLinkedIn(["search", "--query", query, "--location", location === "Ontario, Canada" ? profile.location : location, ...(age === "all" ? [] : ["--jobage", age]), "--limit", "10"])) : Promise.resolve([]),
          useOther && profile.country ? inBatches(terms, query => runFreeHire(["search", "--query", query, "--country", profile.country, ...(age === "all" ? [] : ["--jobage", age]), "--limit", "15", "--description-format", "text"])) : Promise.resolve([]),
        ]);
        const failures = { LinkedIn: searches.filter(run => run.status === "rejected").length, FreeHire: freehireRuns.filter(run => run.status === "rejected").length };
        const totals = { LinkedIn: searches.length, FreeHire: freehireRuns.length };
        for (const name of ["LinkedIn", "FreeHire"] as const) {
          providerStatus[name] = !totals[name] ? (name === "FreeHire" && useOther ? "unsupported location" : "not selected")
            : failures[name] === totals[name] ? "unavailable" : failures[name] ? "partial results" : "responding";
        }
        const found: any[] = [];
        searches.forEach(run => {
          if (run.status === "fulfilled") found.push(...(run.value.results || []).map((job: any) => ({ ...job, sourcePortal: "LinkedIn" })));
        });
        freehireRuns.forEach(run => {
          if (run.status === "fulfilled") found.push(...(run.value.results || []).map((job: any) => ({ ...job, sourcePortal: "FreeHire" })));
        });
        if ((totals.LinkedIn || totals.FreeHire) && failures.LinkedIn === totals.LinkedIn && failures.FreeHire === totals.FreeHire && !found.length) {
          return json({ error: "The selected job sites did not respond. Try again shortly." }, 502);
        }
        const normalizeKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const uniqueByRole = new Map<string, any>();
        for (const job of found.filter(item => inProfileMarket(item, profile) && (age === "all" || isRecentPosting(item.date, Number(age))))) {
          if (!job.title || job.isActive === false || onlyPastTermInTitle(job.title) || (targetTerm && !studentTitle(job.title))) continue;
          const withLink = { ...job, ...postingLink(job), careerPath: careerPathFor(job.title) };
          const key = [job.company, job.title, job.location?.split(",")[0]].map(value => normalizeKey(value || "")).join("|");
          const prior = uniqueByRole.get(key);
          const strength = (item: any) => Number(item.linkKind === "source") * 4 + Number(Boolean(item.description)) * 2 + Number(Boolean(item.postingUrl));
          if (!prior || strength(withLink) > strength(prior)) uniqueByRole.set(key, withLink);
        }
        const unique = [...uniqueByRole.values()];
        const suitable = (job: any) => job.isActive !== false
          && job.match.roleMatch
          && (!targetTerm || (
          !job.match.termConflict && job.match.duration !== "longer" && job.match.eligibilityVerdict !== "FAIL"
        ));
        const compareDate = (a: any, b: any) => (b.date || "").localeCompare(a.date || "");
        const confidence = (job: any) => Number(job.match.targetTermMatch) * 4 + Number(job.match.duration === "four-month");
        const compare = (a: any, b: any) => confidence(b) - confidence(a)
          || Number(Boolean(b.postingUrl)) - Number(Boolean(a.postingUrl))
          || (forceFresh ? compareDate(a, b) : 0)
          || b.match.score - a.match.score
          || b.match.dimensions.location - a.match.dimensions.location
          || compareDate(a, b);
        const evaluated = unique.map(job => ({ ...job, match: evaluateJob(job, Boolean(job.description), targetTerm, profile) })).filter(suitable).sort(compare);
        const shortlistPool = [
          ...[...new Set(evaluated.map(job => job.careerPath))].flatMap(path => evaluated.filter(job => job.careerPath === path).slice(0, 2)),
          ...evaluated.filter(job => job.match.targetTermMatch).slice(0, 10),
          ...evaluated.slice(0, 20),
          ...evaluated.filter(job => job.sourcePortal === "LinkedIn").slice(0, 10),
          ...evaluated.filter(job => job.sourcePortal === "FreeHire").slice(0, 10),
          ...evaluated.filter(job => job.sourcePortal === "AutoJob").slice(0, 10),
        ];
        const shortlist = [...new Set(shortlistPool)].slice(0, 60);
        let linkedinDetailCount = 0;
        const detailPlan = shortlist.map(job => ({ job, fetchDetail: job.sourcePortal === "LinkedIn" && linkedinDetailCount++ < 20 }));
        const detailRuns = await inBatches(detailPlan, async ({ job, fetchDetail }) => {
          if (!fetchDetail) return job;
          try {
            const detail = await runLinkedIn(["detail", String(job.id)]);
            const merged = { ...job, ...detail, date: detail.date || job.date, url: detail.url || job.url };
            return { ...merged, ...postingLink(merged), match: evaluateJob(merged, Boolean(merged.description), targetTerm, profile) };
          } catch { return job; }
        });
        const evaluatedDetails = detailRuns.flatMap(run => run.status === "fulfilled" ? [run.value] : [])
          .filter(suitable).sort(compare);
        const ranked: any[] = [];
        const directEmployerLink = (job: any) => {
          try { return !/(?:^|\.)linkedin\.com$|(?:^|\.)freehire\.me$/.test(new URL(job.postingUrl).hostname) ? 1 : 0; }
          catch { return 0; }
        };
        for (const job of evaluatedDetails) {
          const duplicate = ranked.findIndex(existing => samePosting(existing, job));
          if (duplicate < 0) ranked.push(job);
          else if (directEmployerLink(job) > directEmployerLink(ranked[duplicate])) ranked[duplicate] = job;
          if (ranked.length >= 60) break;
        }
        ranked.sort(compare);
        const sourceCounts = ranked.reduce((acc: Record<string, number>, job: any) => { acc[job.sourcePortal] = (acc[job.sourcePortal] || 0) + 1; return acc; }, {});
        const sources = [...new Set(found.map((job: any) => job.sourcePortal).filter(Boolean))];
        const detailedCount = ranked.filter(job => job.match.fullDetail).length;
        const unknownDateCount = ranked.filter(job => !job.date).length;
        const value = { meta: { count: ranked.length, searchedTerms: totals.LinkedIn + totals.FreeHire, rawFound: found.length, uniqueFound: unique.length, detailedCount, unknownDateCount, sources, sourceCounts, failures, sourceSelection: source, postingWindow: age, targetTerm: targetTerm ? { key: targetTerm.key, label: targetTerm.label, months: targetTerm.months } : null, fresh: forceFresh, cached: false }, results: ranked };
        if (!forceFresh) matchCache.set(cacheKey, { at: Date.now(), value });
        return json(value);
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : String(error) }, 502);
      }
    }
    if (url.pathname !== "/api/search") return json({ error: "Not found" }, 404);
    if (account && !authAllowed(`search:${account.id}`, 30)) return json({ error: "Search limit reached. Try again in 15 minutes." }, 429);

    const query = (url.searchParams.get("query") || "").trim();
    const location = (url.searchParams.get("location") || savedProfile()?.profile.location || "").trim();
    const days = url.searchParams.get("days") || "all";
    const source = url.searchParams.get("source") || "all";
    const limit = Number(url.searchParams.get("limit") || "20");
    if (!query || !location) return json({ error: "Query and location are required." }, 400);
    if (!["all", "1", "7", "14", "30"].includes(days)) return json({ error: "Choose a valid posting-date window." }, 400);
    if (!["all", "linkedin", "other"].includes(source)) return json({ error: "Choose a valid job-site option." }, 400);
    if (!Number.isInteger(limit) || limit < 1 || limit > 20) return json({ error: "Limit must be between 1 and 20." }, 400);

    try {
      const market = normalizeProfile({ location });
      if (source === "other" && !market.country) return json({ error: "Other job sites need a supported country in the search location." }, 400);
      const ageFlag = days === "all" ? [] : ["--jobage", days];
      const runs = await Promise.allSettled([
        source !== "other" ? runLinkedIn(["search", "--query", query, "--location", location, ...ageFlag, "--limit", String(limit)]) : Promise.resolve(null),
        source !== "linkedin" && market.country ? runFreeHire(["search", "--query", query, "--country", market.country, ...ageFlag, "--limit", String(limit), "--description-format", "text"]) : Promise.resolve(null),
      ]);
      const linkedin = runs[0], freehire = runs[1];
      providerStatus.LinkedIn = source === "other" ? "not selected" : linkedin.status === "fulfilled" ? "responding" : "unavailable";
      providerStatus.FreeHire = source === "linkedin" ? "not selected" : !market.country ? "unsupported location" : freehire.status === "fulfilled" ? "responding" : "unavailable";
      const found = [
        ...(linkedin.status === "fulfilled" && linkedin.value ? (linkedin.value.results || []).map((job: any) => ({ ...job, sourcePortal: "LinkedIn" })) : []),
        ...(freehire.status === "fulfilled" && freehire.value ? (freehire.value.results || []).map((job: any) => ({ ...job, sourcePortal: "FreeHire" })) : []),
      ];
      if (!found.length && (source === "other" || linkedin.status === "rejected") && (source === "linkedin" || freehire.status === "rejected")) {
        throw new Error("The selected job sites did not respond. Try again shortly.");
      }
      const unique = new Map<string, any>();
      for (const job of found) {
        if (!job.title || onlyPastTermInTitle(job.title) || !inProfileMarket(job, market) || (days !== "all" && !isRecentPosting(job.date, Number(days)))) continue;
        const result = { ...job, ...postingLink(job), careerPath: careerPathFor(job.title) };
        const key = [job.company, job.title, job.location?.split(",")[0]].map(value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()).join("|");
        const prior = unique.get(key);
        if (!prior || (result.linkKind === "source" && prior.linkKind !== "source")) unique.set(key, result);
      }
      const results = [...unique.values()].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      const sourceCounts = results.reduce((counts: Record<string, number>, job: any) => {
        counts[job.sourcePortal] = (counts[job.sourcePortal] || 0) + 1;
        return counts;
      }, {});
      return json({ meta: { count: results.length, rawFound: found.length, uniqueFound: unique.size, sourceCounts, sourceSelection: source,
        failures: { LinkedIn: Number(linkedin.status === "rejected"), FreeHire: Number(freehire.status === "rejected") }, postingWindow: days }, results });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Search engine failed." }, 502);
    }
  },
});

console.log(`AI Job Search dashboard: ${server.url}`);

