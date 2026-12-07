const localHosts = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]);
const hostedApplicationDomains = [
  "myworkdayjobs.com", "greenhouse.io", "lever.co", "ashbyhq.com", "smartrecruiters.com",
  "workable.com", "icims.com", "successfactors.com", "ultipro.com", "ukg.com", "jobvite.com",
  "taleo.net", "oraclecloud.com", "adp.com", "teamtailor.com", "bamboohr.com", "dayforcehcm.com",
  "paylocity.com", "breezy.hr", "recruitee.com", "personio.com",
];

function hostIs(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`);
}

export function externalPostingUrl(value: unknown): string | null {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || localHosts.has(url.hostname) || url.hostname.endsWith(".localhost")) return null;
    if (url.pathname === "/" && !url.searchParams.has("gh_jid")) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function postingLinkTrust(value: unknown, sourcePortal?: string, linkKind?: string) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (linkKind === "insecure" || (/^http:\/\//i.test(raw))) {
    return { kind: "insecure", label: "Insecure link hidden", host: "" };
  }
  const safe = externalPostingUrl(raw);
  if (!safe) return { kind: "missing", label: "Posting link unavailable", host: "" };
  const url = new URL(safe);
  const host = url.hostname.replace(/^www\./i, "");
  if (hostIs(url.hostname, "linkedin.com")) {
    return { kind: "job-board", label: "LinkedIn listing · confirm employer details", host };
  }
  if (hostIs(url.hostname, "freehire.me") || (sourcePortal === "FreeHire" && linkKind === "listing")) {
    return { kind: "aggregator", label: "Aggregator listing · confirm on employer site", host };
  }
  if (hostedApplicationDomains.some(domain => hostIs(url.hostname, domain))) {
    return { kind: "hosted-application", label: "Hosted application · confirm company name", host };
  }
  return { kind: "external", label: "External site · verify employer domain", host };
}

export function postingLink(job: { url?: unknown; sourcePortal?: string; id?: unknown }) {
  const raw = typeof job.url === "string" ? job.url.trim() : "";
  const insecure = /^http:\/\//i.test(raw);
  const direct = externalPostingUrl(raw);
  const id = String(job.id ?? "");
  if (direct && job.sourcePortal === "FreeHire" && /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(id)
    && /(?:^|\.)(?:jobleads\.com|whatjobs\.com)$/.test(new URL(direct).hostname)) {
    return { postingUrl: `https://freehire.me/jobs/${id}`, linkKind: "listing" };
  }
  if (direct) return { postingUrl: direct, linkKind: "source" };
  if (job.sourcePortal === "LinkedIn" && /^\d{6,}$/.test(id)) {
    return { postingUrl: `https://www.linkedin.com/jobs/view/${id}`, linkKind: "source" };
  }
  if (job.sourcePortal === "FreeHire" && /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(id)) {
    return { postingUrl: `https://freehire.me/jobs/${id}`, linkKind: "listing" };
  }
  if (insecure) return { postingUrl: null, linkKind: "insecure" };
  return { postingUrl: null, linkKind: null };
}

export function studentTitle(title: string) {
  return /\b(?:intern(?:ship)?|co[\s\u2010-\u2013-]?op|student|stagiaire|stage|work placement)\b/i.test(title)
    && !/\b(?:former|past) (?:intern|student)\b/i.test(title);
}

export function workTermDuration(title: string, description: string) {
  const schedulingLines = description.split(/\n+/).filter(line =>
    /\b(?:duration|work term|term length|placement length|internship|co[\s-]?op|available for|commit to)\b/i.test(line)
  );
  const durations = [title, ...schedulingLines].flatMap(line => [...line.matchAll(
    /\b(4|four|8|eight|12|twelve|16|sixteen)(?:\s*[,/–-]\s*|\s+(?:to|or|and)\s+)?(?:(4|four|8|eight|12|twelve|16|sixteen)\s*)?[-– ]*months?\b/gi
  )].flatMap(match => match.slice(1).filter(Boolean).map(value => value.toLowerCase())));
  const normalizeDuration = (value: string) => ({ four: "4", eight: "8", twelve: "12", sixteen: "16" }[value] || value);
  const uniqueDurations = new Set(durations.map(normalizeDuration));
  if (uniqueDurations.size > 1 && uniqueDurations.has("4")) return "unknown";
  if (uniqueDurations.has("4")) return "four-month";
  return durations.length ? "longer" : "unknown";
}

export function applicationDeadlineStatus(value: unknown, now = new Date()): "open" | "expired" | "unknown" {
  if (typeof value !== "string" || !value.trim()) return "unknown";
  const text = value.trim().replace(/\bat\s+(?=\d{1,2}:?\d{0,2}\s*(?:am|pm))/i, " ");
  const isoDate = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(text);
  const torontoDay = (date: Date) => new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
  if (isoDate && !/[T ]\d{1,2}:\d{2}/.test(text)) {
    const date = new Date(`${isoDate[1]}-${isoDate[2]}-${isoDate[3]}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== `${isoDate[1]}-${isoDate[2]}-${isoDate[3]}`) return "unknown";
    return `${isoDate[1]}-${isoDate[2]}-${isoDate[3]}` < torontoDay(now) ? "expired" : "open";
  }
  const parsed = Date.parse(text);
  if (!Number.isFinite(parsed)) return "unknown";
  const hasTime = /\b\d{1,2}:\d{2}\s*(?:am|pm)?\b|\b\d{1,2}\s*(?:am|pm)\b/i.test(text);
  if (!hasTime) {
    return torontoDay(new Date(parsed)) < torontoDay(now) ? "expired" : "open";
  }
  return parsed < now.getTime() ? "expired" : "open";
}

export function postingFacts(description: string, now = new Date()) {
  const lines = description.split(/\n+/).map(line => line.trim()).filter(Boolean);
  const positionsLine = lines.find(line => /\b(?:positions? available|number of (?:positions|openings)|openings)\s*:/i.test(line));
  const count = positionsLine && /\b(?:positions? available|number of (?:positions|openings)|openings)\s*:\s*(\d{1,3})\b/i.exec(positionsLine);
  const deadlineLine = lines.find(line => /\b(?:applications? (?:(?:will be )?accepted )?until|applications? close(?: on)?|application deadline|deadline to apply|apply by|closing date)\b/i.test(line));
  const deadlineMatch = deadlineLine?.match(/\b(?:applications? (?:(?:will be )?accepted )?until|applications? close(?: on)?|application deadline|deadline to apply|apply by|closing date)\b\s*:?\s*(?:is\s*)?(.*)$/i);
  const deadline = deadlineMatch?.[1]?.trim().replace(/^[:–—-]\s*/, "").replace(/\.$/, "").slice(0, 120) || null;
  const salaryLine = lines.find(line => /\b(?:salary range|salary|pay rate|hourly rate|hourly wage|compensation)\b/i.test(line)
    && /\$|\b(?:CAD|USD|per hour|hourly|annual|yearly)\b/i.test(line));
  return {
    positionsAvailable: count ? Number(count[1]) : null,
    applicationDeadline: deadline,
    applicationDeadlineStatus: applicationDeadlineStatus(deadline, now),
    salary: salaryLine?.replace(/^[^:]+:\s*/, "").slice(0, 100) || null,
  };
}
