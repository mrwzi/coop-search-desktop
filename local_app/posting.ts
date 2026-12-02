const localHosts = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]);

export function externalPostingUrl(value: unknown): string | null {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    if (url.username || url.password || localHosts.has(url.hostname) || url.hostname.endsWith(".localhost")) return null;
    if (url.pathname === "/" && !url.searchParams.has("gh_jid")) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function postingLink(job: { url?: unknown; sourcePortal?: string; id?: unknown }) {
  const direct = externalPostingUrl(job.url);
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

export function postingFacts(description: string) {
  const lines = description.split(/\n+/).map(line => line.trim()).filter(Boolean);
  const positionsLine = lines.find(line => /^(?:positions? available|number of (?:positions|openings)|openings)\s*:/i.test(line));
  const count = positionsLine && /:\s*(\d{1,3})\b/.exec(positionsLine);
  const deadline = lines.map(line => /\b(?:applications? will be accepted until|application deadline\s*:|apply by\s*:?)\s*(.+)$/i.exec(line)?.[1])
    .find(Boolean);
  const salaryLine = lines.find(line => /^(?:salary range|salary|pay rate|hourly rate)\s*:/i.test(line));
  return {
    positionsAvailable: count ? Number(count[1]) : null,
    applicationDeadline: deadline?.replace(/\.$/, "").slice(0, 120) || null,
    salary: salaryLine?.replace(/^[^:]+:\s*/, "").slice(0, 100) || null,
  };
}
