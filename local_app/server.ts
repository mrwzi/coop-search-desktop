import { join } from "node:path";
import { extractText } from "unpdf";
import { postingFacts, postingLink, postingLinkTrust, studentTitle, workTermDuration } from "./posting.ts";
import { normalizeProfile, profileEvidence, profileQueries, type SearchProfile } from "./profile.ts";
import { profileFromLinkedInText, profileFromResumeText } from "./profileImport.ts";
import { careerPathFor, hasCountry, hasPrecisePostingTime, isCanadianListing, isKnownPostingDate, isRecentPosting, isWithinPostingMinutes, matchesHomeCity, samePosting } from "./matching.ts";
import { academicTerms, onlyPastTermInTitle, termEvidence } from "./terms.ts";
import { authAllowed, changePassword, clearSessionCookie, createAccount, currentAccount, deleteAccount, endSession, getLocalProfile, getProfile, putLocalProfile, putProfile, recoverAccount, rotateRecoveryCode, secureCookie, startSession, verifyAccount } from "./auth.ts";
import { evaluateJob } from "./evaluation.ts";
import { buildSearchTerms } from "./searchPlan.ts";
import { readSecondPage } from "./searchPages.ts";

const root = join(import.meta.dir, "..");
const packageMetadata = await Bun.file(join(import.meta.dir, "package.json")).json();
const appVersion = String(packageMetadata.version || "dev");
const packagedEngine = await Bun.file(join(root, "engine", "skills", "linkedin-search", "cli", "src", "cli.ts")).exists();
const skillsRoot = packagedEngine ? join(root, "engine", "skills") : join(root, ".agents", "skills");
const cli = join(skillsRoot, "linkedin-search", "cli", "src", "cli.ts");
const freehireCli = join(skillsRoot, "freehire-search", "cli", "src", "cli.ts");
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
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Error("Choose a résumé PDF.");
  const { text } = await extractText(bytes, { mergePages: true });
  if (typeof text !== "string" || text.trim().length < 80) throw new Error("This PDF has no readable text. Choose a text-based résumé PDF.");
  const profile = profileFromResumeText(text);
  if (linkedinUrl) profile.linkedinUrl = linkedinUrl;
  if (!profile.name && !profile.education && !profile.skills?.length) throw new Error("Could not identify profile details in this résumé. Review the fields manually.");
  return profile;
}

const providerStatus = { LinkedIn: "ready", FreeHire: "ready" };

function decodeHtml(value: string) {
  return value.replace(/&#(?:x([\da-f]+)|(\d+));/gi, (_match, hex, decimal) => {
    const code = Number.parseInt(hex || decimal, hex ? 16 : 10);
    return Number.isFinite(code) && code >= 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      ? String.fromCodePoint(code) : " ";
  }).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
}

function readTagAttributes(tag: string) {
  const attributes: Record<string, string> = {};
  for (const match of tag.matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attributes[match[1].toLowerCase()] = decodeHtml(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

function linkedinPublicProfile(html: string, profileUrl: string) {
  const meta = new Map<string, string>();
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = readTagAttributes(match[0]);
    const key = (attributes.property || attributes.name || "").toLowerCase();
    if (key && attributes.content && !meta.has(key)) meta.set(key, attributes.content);
  }
  const structured: Record<string, string[]> = { name: [], headline: [], description: [], location: [], education: [], experience: [], skills: [] };
  const asText = (value: unknown): string[] => {
    if (typeof value === "string") return [decodeHtml(value)];
    if (Array.isArray(value)) return value.flatMap(asText);
    if (value && typeof value === "object") {
      const item = value as Record<string, unknown>;
      return asText(item.name ?? item.addressLocality ?? item.addressRegion ?? item.addressCountry ?? item.jobTitle ?? item.description);
    }
    return [];
  };
  const visit = (value: unknown) => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== "object") return;
    const item = value as Record<string, unknown>;
    const types = asText(item["@type"]).join(" ").toLowerCase();
    if (types.includes("person") || item.jobTitle || item.alumniOf || item.knowsAbout) {
      structured.name.push(...asText(item.name));
      structured.headline.push(...asText(item.headline), ...asText(item.jobTitle));
      structured.description.push(...asText(item.description));
      const address = item.address;
      if (address && typeof address === "object" && !Array.isArray(address)) {
        const fields = address as Record<string, unknown>;
        const parts = [fields.addressLocality, fields.addressRegion, fields.addressCountry]
          .flatMap(asText).filter(Boolean);
        structured.location.push(parts.join(", "));
      } else structured.location.push(...asText(address));
      structured.education.push(...asText(item.alumniOf));
      structured.experience.push(...asText(item.worksFor));
      structured.skills.push(...asText(item.knowsAbout));
    }
    for (const child of Object.values(item)) visit(child);
  };
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visit(JSON.parse(match[1])); } catch { /* Ignore malformed public structured data. */ }
  }
  const pageTitle = decodeHtml(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || "");
  const title = meta.get("og:title") || meta.get("twitter:title") || pageTitle;
  const description = meta.get("og:description") || meta.get("description") || meta.get("twitter:description") || "";
  const titleName = title.replace(/\s*[|·-]\s*LinkedIn.*$/i, "").replace(/^View\s+(.+?)['’]s profile.*$/i, "$1").split(/\s+[|·-]\s+/)[0].trim();
  const name = structured.name[0] || titleName;
  const publicText = [title, description, ...structured.description].join("\n");
  const locationMatch = [...publicText.matchAll(/\b([\p{L}][\p{L}\p{M}.'’ -]{1,45},\s*(?:[\p{L}][\p{L}\p{M}.'’ -]{1,35},\s*)?(?:Canada|United States|United Kingdom|Australia|India|Germany|France|Netherlands|Ireland|Singapore|New Zealand|United Arab Emirates))\b/giu)].at(-1);
  const profileText = [...new Set([
    ...structured.headline, title, description, ...structured.description,
    ...structured.experience, ...structured.education, ...structured.skills,
  ].map(decodeHtml).filter(value => value && !/^LinkedIn$/i.test(value)))].join("\n").slice(0, 30000);
  const profile = profileFromLinkedInText([name, ...structured.headline, description, ...structured.experience,
    "Education", ...structured.education, "Top Skills", ...structured.skills].join("\n"), profileUrl);
  if ((!profile.name || /^LinkedIn$/i.test(profile.name)) && !profileText) throw new Error("No public profile details available");
  if (name && !/^LinkedIn$/i.test(name)) profile.name = name;
  if (structured.location.some(Boolean)) profile.location = [...new Set(structured.location.filter(Boolean))].join(", ").slice(0, 120);
  else if (locationMatch?.[1]) profile.location = locationMatch[1].trim().slice(0, 120);
  if (structured.education.length) profile.education = [...new Set(structured.education)].join("; ").slice(0, 500);
  if (structured.skills.length) profile.skills = [...new Set([...(profile.skills || []), ...structured.skills])].slice(0, 30);
  profile.profileText = profileText;
  return profile;
}

async function inBatches<T, R>(items: T[], operation: (item: T) => Promise<R>) {
  const outcomes: PromiseSettledResult<R>[] = [];
  for (let start = 0; start < items.length; start += 5) {
    outcomes.push(...await Promise.allSettled(items.slice(start, start + 5).map(operation)));
  }
  return outcomes;
}

async function runLinkedIn(args: string[]) {
  const proc = Bun.spawn([process.execPath, "run", cli, ...args, "--format", "json"], { cwd: root, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (exitCode !== 0) throw new Error(stderr.trim() || "LinkedIn search failed");
  return JSON.parse(stdout);
}

async function runFreeHire(args: string[]) {
  const proc = Bun.spawn([process.execPath, "run", freehireCli, ...args, "--format", "json"], { cwd: root, stdout: "pipe", stderr: "pipe" });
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
  const requested = profile.location.trim().toLowerCase();
  const place = String(job.location || "").toLowerCase();
  // A Canadian co-op search is country-wide; the profile city remains useful for
  // match scoring, but should not hide listings elsewhere in Canada at discovery.
  if (profile.country === "CA") return isCanadianListing(job);
  if (["canada", "canada-wide", "all canada"].includes(requested)) {
    return isCanadianListing(job);
  }
  if (profile.location.toLowerCase().includes("ontario")) return inOntarioMarket(job);
  return matchesHomeCity(profile.location, place) || (Boolean(profile.country) && job.work_mode === "remote" && hasCountry(job, profile.country));
}

const options = {
  hostname,
  idleTimeout: 120,
  async fetch(request: Request, server: Bun.Server<undefined>) {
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
    if (url.pathname === "/api/health") return json({ ok: true, engine: "job-search", version: appVersion, mode: localMode ? "local" : "accounts", accounts: !localMode, instance: localMode ? process.env.JOB_ENGINE_INSTANCE : undefined });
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
        const response = await fetch(profile.linkedinUrl, { signal: AbortSignal.timeout(8000), redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (compatible; JobProfileImport/1.0)" } });
        const finalHost = new URL(response.url).hostname;
        if (finalHost !== "linkedin.com" && !finalHost.endsWith(".linkedin.com")) throw new Error("LinkedIn redirected outside its site");
        if (!response.ok) throw new Error("LinkedIn did not provide a public profile");
        const html = (await response.text()).slice(0, 300000);
        const imported = normalizeProfile(linkedinPublicProfile(html, profile.linkedinUrl));
        const complete = Boolean(imported.location && imported.targetRoles?.length);
        const missing = [!imported.location && "your city or preferred job location", !imported.targetRoles?.length && "career paths to explore"].filter(Boolean);
        return json({
          profile: imported,
          source: "public LinkedIn profile",
          complete,
          missing,
          message: complete
            ? "Imported the public profile details available from LinkedIn. Review your suggested career paths."
            : `LinkedIn only shared public profile details. Add ${missing.join(" and ")} below to start matching. A résumé or LinkedIn PDF is optional for a fuller import.`,
        });
      } catch {
        return json({ profile: { linkedinUrl: profile.linkedinUrl }, complete: false, source: "link only", missing: ["your city or preferred job location", "career paths to explore"], message: "LinkedIn did not make profile details public to this request. Your link is saved; add your location and career paths below. You can optionally upload a résumé or LinkedIn PDF for a fuller import." });
      }
    }
    if (url.pathname === "/api/profile-text-import" && request.method === "POST") {
      const data = await request.json().catch(() => ({})) as { text?: unknown; linkedinUrl?: unknown };
      if (typeof data.text !== "string" || data.text.trim().length < 80 || data.text.length > 50000) return json({ error: "Paste at least 80 characters of profile text (maximum 50,000)." }, 400);
      const linkedinUrl = normalizeProfile({ linkedinUrl: data.linkedinUrl }).linkedinUrl;
      const profile = normalizeProfile(profileFromLinkedInText(data.text, linkedinUrl));
      return json({ profile, complete: Boolean(profile.name && profile.location && profile.targetRoles?.length) });
    }
    if (url.pathname === "/api/profile-pdf-import" && request.method === "POST") {
      try {
        const form = await request.formData();
        const file = form.get("file");
        if (!(file instanceof File)) return json({ error: "Choose a résumé PDF." }, 400);
        const linkedinUrl = normalizeProfile({ linkedinUrl: form.get("linkedinUrl") }).linkedinUrl;
        const profile = await importPdf(file, linkedinUrl);
        return json({ profile, source: "uploaded résumé PDF", complete: Boolean(profile.name && profile.location && profile.targetRoles?.length) });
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
        const saved = savedProfile()?.profile;
        if (!saved) return json({ error: "Add a profile to search your co-op career paths, or search for a co-op title." }, 400);
        const mode = url.searchParams.get("mode") || "coop";
        if (!["coop", "general"].includes(mode)) return json({ error: "Choose a valid search type." }, 400);
        const requestedQuery = (url.searchParams.get("query") || "").trim().slice(0, 120);
        const requestedLocation = (url.searchParams.get("location") || "").trim().slice(0, 120);
        const profile = mode === "general" && (requestedLocation || requestedQuery)
          ? normalizeProfile({ ...saved, ...(requestedLocation ? { location: requestedLocation } : {}), ...(requestedQuery ? { targetRoles: [requestedQuery] } : {}) })
          : saved;
        if (!profile.location) return json({ error: "Add your city and country in your profile before searching." }, 400);
        const baseTerms = [...new Set(requestedQuery ? [requestedQuery] : profileQueries(profile))].slice(0, 12);
        if (mode === "general" && !requestedQuery && !baseTerms.length) return json({ error: "Enter a role or skill, or add career paths to your saved profile." }, 400);
        const requestedTerm = mode === "general" ? null : url.searchParams.get("term");
        const availableTerms = academicTerms();
        const targetTerm = requestedTerm === "next" ? availableTerms[0] : availableTerms.find(term => term.key === requestedTerm);
        if (requestedTerm && !targetTerm) return json({ error: "Choose an available work term." }, 400);
        const requestedDays = url.searchParams.get("days") || "all";
        if (!["all", "15m", "60m", "1", "7", "14", "30"].includes(requestedDays)) return json({ error: "Choose a valid posting-date window." }, 400);
        const watchMode = url.searchParams.get("watch") === "1";
        if (url.searchParams.has("watch") && !["0", "1"].includes(url.searchParams.get("watch") || "")) return json({ error: "Choose a valid fresh-check option." }, 400);
        const source = url.searchParams.get("source") || "all";
        if (!["all", "linkedin", "other"].includes(source)) return json({ error: "Choose a valid job-site option." }, 400);
        const useLinkedIn = source !== "other";
        const useOther = source !== "linkedin";
        if (source === "other" && !profile.country) return json({ error: "Other job sites need a supported country in your profile." }, 400);
        const forceFresh = watchMode || requestedDays === "1" || requestedDays === "15m" || requestedDays === "60m" || url.searchParams.get("fresh") === "1";
        // Bypass cache on a fresh scan without narrowing the selected date window.
        const age = requestedDays;
        const minuteWindow = age === "15m" ? 15 : age === "60m" ? 60 : null;
        const linkedinAge = minuteWindow ? ["--jobage-minutes", String(minuteWindow)] : age === "all" ? [] : ["--jobage", age];
        const otherAge = age === "all" ? [] : ["--jobage", minuteWindow ? "1" : age];
        const terms = buildSearchTerms(baseTerms, targetTerm?.label);
        const cacheKey = `${account.id}:${mode}:${requestedQuery}:${profile.location}:${targetTerm?.key || "default"}:${age}:${source}:${Bun.hash(JSON.stringify(profile))}`;
        const cached = matchCache.get(cacheKey);
        if (!forceFresh && cached && Date.now() - cached.at < 15 * 60 * 1000) {
          const value = cached.value as { meta: Record<string, unknown>; results: unknown[] };
          return json({ ...value, meta: { ...value.meta, cached: true } });
        }
        const searchLocation = profile.country === "CA" ? "Canada" : profile.location;
        const linkedinSearches = terms.map(query => ({ query, location: searchLocation }));
        const [searches, freehireRuns] = await Promise.all([
          useLinkedIn ? inBatches(linkedinSearches, ({ query, location }) => readSecondPage(10, page =>
            runLinkedIn(["search", "--query", query, "--location", location, ...linkedinAge, "--page", String(page), "--limit", "10"]))) : Promise.resolve([]),
          useOther && profile.country ? inBatches(terms, query => readSecondPage(25, page =>
            runFreeHire(["search", "--query", query, "--country", profile.country, ...otherAge, "--page", String(page), "--limit", "25", "--description-format", "text"]))) : Promise.resolve([]),
        ]);
        const failures = { LinkedIn: searches.filter(run => run.status === "rejected").length, FreeHire: freehireRuns.filter(run => run.status === "rejected").length };
        const failedPages = {
          LinkedIn: searches.reduce((count, run) => count + (run.status === "fulfilled" ? run.value.failedPages : 0), 0),
          FreeHire: freehireRuns.reduce((count, run) => count + (run.status === "fulfilled" ? run.value.failedPages : 0), 0),
        };
        const searchedPages = {
          LinkedIn: searches.reduce((count, run) => count + (run.status === "fulfilled" ? run.value.pages : 0), 0),
          FreeHire: freehireRuns.reduce((count, run) => count + (run.status === "fulfilled" ? run.value.pages : 0), 0),
        };
        const totals = { LinkedIn: searches.length, FreeHire: freehireRuns.length };
        for (const name of ["LinkedIn", "FreeHire"] as const) {
          providerStatus[name] = !totals[name] ? (name === "FreeHire" && useOther ? "unsupported location" : "not selected")
            : failures[name] === totals[name] ? "unavailable" : failures[name] || failedPages[name] ? "partial results" : "responding";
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
        const marketFound = found.filter(item => inProfileMarket(item, profile));
        const unknownDateCount = marketFound.filter(item => minuteWindow
          ? !hasPrecisePostingTime(item.postedAt || item.date)
          : !isKnownPostingDate(item.date)).length;
        const withinDateWindow = marketFound.filter(item => minuteWindow
          ? isWithinPostingMinutes(item.postedAt || item.date, minuteWindow)
          : age === "all" || isRecentPosting(item.date, Number(age)));
        const uniqueByRole = new Map<string, any>();
        for (const job of withinDateWindow) {
          if (!job.title || job.isActive === false || onlyPastTermInTitle(job.title) || (targetTerm && !studentTitle(job.title)) || (mode === "general" && studentTitle(job.title))) continue;
          const path = careerPathFor(job.title);
          const link = postingLink(job);
          const withLink = { ...job, ...link, sourceTrust: postingLinkTrust(link.postingUrl, job.sourcePortal, link.linkKind), careerPath: mode === "general" && path === "General student roles" ? "General jobs" : path };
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
        const compareDate = (a: any, b: any) => (b.postedAt || b.date || "").localeCompare(a.postedAt || a.date || "");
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
        const detailPlan = shortlist.map(job => ({ job, fetchDetail: job.sourcePortal === "LinkedIn" && linkedinDetailCount++ < (watchMode ? 5 : 20) }));
        const detailRuns = await inBatches(detailPlan, async ({ job, fetchDetail }) => {
          if (!fetchDetail) return job;
          try {
            const detail = await runLinkedIn(["detail", String(job.id)]);
            const merged = { ...job, ...detail, date: detail.date || job.date, url: detail.url || job.url };
            const link = postingLink(merged);
            return { ...merged, ...link, sourceTrust: postingLinkTrust(link.postingUrl, merged.sourcePortal, link.linkKind), match: evaluateJob(merged, Boolean(merged.description), targetTerm, profile) };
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
        const value = { meta: { count: ranked.length, searchMode: mode, searchedTerms: totals.LinkedIn + totals.FreeHire, searchedPages: searchedPages.LinkedIn + searchedPages.FreeHire, failedPages, rawFound: found.length, uniqueFound: unique.length, detailedCount, unknownDateCount, sources, sourceCounts, failures, sourceSelection: source, marketScope: profile.country === "CA" ? "Canada-wide" : profile.location, postingWindow: age, targetTerm: targetTerm ? { key: targetTerm.key, label: targetTerm.label, months: targetTerm.months } : null, fresh: forceFresh, watchScan: watchMode, cached: false }, results: ranked };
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
    if (!["all", "15m", "60m", "1", "7", "14", "30"].includes(days)) return json({ error: "Choose a valid posting-date window." }, 400);
    if (!["all", "linkedin", "other"].includes(source)) return json({ error: "Choose a valid job-site option." }, 400);
    if (!Number.isInteger(limit) || limit < 1 || limit > 20) return json({ error: "Limit must be between 1 and 20." }, 400);

    try {
      const market = normalizeProfile({ location });
      if (source === "other" && !market.country) return json({ error: "Other job sites need a supported country in the search location." }, 400);
      const minuteWindow = days === "15m" ? 15 : days === "60m" ? 60 : null;
      const linkedInAgeFlag = minuteWindow ? ["--jobage-minutes", String(minuteWindow)] : days === "all" ? [] : ["--jobage", days];
      const otherAgeFlag = days === "all" ? [] : ["--jobage", minuteWindow ? "1" : days];
      const runs = await Promise.allSettled([
        source !== "other" ? runLinkedIn(["search", "--query", query, "--location", location, ...linkedInAgeFlag, "--limit", String(limit)]) : Promise.resolve(null),
        source !== "linkedin" && market.country ? runFreeHire(["search", "--query", query, "--country", market.country, ...otherAgeFlag, "--limit", String(limit), "--description-format", "text"]) : Promise.resolve(null),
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
      const marketFound = found.filter((job: any) => inProfileMarket(job, market));
      const unknownDateCount = marketFound.filter((job: any) => minuteWindow
        ? !hasPrecisePostingTime(job.postedAt || job.date)
        : !isKnownPostingDate(job.date)).length;
      const unique = new Map<string, any>();
      for (const job of marketFound) {
        if (!job.title || onlyPastTermInTitle(job.title) || (minuteWindow
          ? !isWithinPostingMinutes(job.postedAt || job.date, minuteWindow)
          : days !== "all" && !isRecentPosting(job.date, Number(days)))) continue;
        const path = careerPathFor(job.title);
        const link = postingLink(job);
        const result = { ...job, ...link, sourceTrust: postingLinkTrust(link.postingUrl, job.sourcePortal, link.linkKind), careerPath: url.searchParams.get("mode") === "general" && path === "General student roles" ? "General jobs" : path };
        const key = [job.company, job.title, job.location?.split(",")[0]].map(value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()).join("|");
        const prior = unique.get(key);
        if (!prior || (result.linkKind === "source" && prior.linkKind !== "source")) unique.set(key, result);
      }
      const results = [...unique.values()].sort((a, b) => (b.postedAt || b.date || "").localeCompare(a.postedAt || a.date || ""));
      const sourceCounts = results.reduce((counts: Record<string, number>, job: any) => {
        counts[job.sourcePortal] = (counts[job.sourcePortal] || 0) + 1;
        return counts;
      }, {});
      return json({ meta: { count: results.length, searchMode: url.searchParams.get("mode") === "general" ? "general" : "role", rawFound: found.length, uniqueFound: unique.size, unknownDateCount, sourceCounts, sourceSelection: source,
        failures: { LinkedIn: Number(linkedin.status === "rejected"), FreeHire: Number(freehire.status === "rejected") }, postingWindow: days }, results });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Search engine failed." }, 502);
    }
  },
};

export function startServer(port: number) {
  return Bun.serve({ ...options, port });
}

if (import.meta.main) {
  const server = startServer(Number(process.env.JOB_ENGINE_PORT || process.env.PORT || 3210));
  console.log(`AI Job Search dashboard: ${server.url}`);
}

