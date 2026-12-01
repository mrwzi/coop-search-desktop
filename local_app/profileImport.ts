import { suggestedSkills, type SearchProfile } from "./profile.ts";

const sectionNames = new Set(["contact", "top skills", "skills", "languages", "certifications", "licenses & certifications", "summary", "about", "experience", "education", "honors & awards", "projects", "volunteer experience", "activity", "recommendations", "interests"]);
const roleSignals: [RegExp, string][] = [
  [/payment|stripe|paypal|fintech/i, "payments analyst"],
  [/business analys|business process/i, "business analyst"],
  [/operations|process improvement/i, "operations analyst"],
  [/it support|troubleshoot|networking|operating systems/i, "IT support"],
  [/customer support|customer service|customer success/i, "customer success"],
  [/technology analyst|technical analyst|systems analyst|business systems/i, "technology analyst"],
  [/technical sales|sales engineer|solutions consultant/i, "technical sales"],
  [/product analyst|product management|product operations/i, "product analyst"],
  [/data analy|data science|business intelligence/i, "data analyst"],
  [/backend|javascript|react|python|web platform|developer/i, "web developer"],
  [/finance|economics|financial service/i, "finance analyst"],
  [/research|market analy/i, "research analyst"],
  [/implementation|integration|automation/i, "implementation analyst"],
];

function clean(value: string) {
  return value.replace(/\uFFFD/g, " ").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();
}

function section(lines: string[], ...names: string[]) {
  const start = lines.findIndex(line => names.some(name => line.toLowerCase() === name.toLowerCase()));
  if (start < 0) return [];
  const end = lines.findIndex((line, index) => index > start && sectionNames.has(line.toLowerCase()));
  return lines.slice(start + 1, end < 0 ? undefined : end).filter(line => !/^Page \d+ of \d+$/i.test(line));
}

export function profileFromLinkedInText(rawText: string, linkedinUrl = ""): Partial<SearchProfile> {
  const profileText = clean(rawText).slice(0, 30000);
  const lines = rawText.split(/\r?\n/).map(clean).filter(Boolean);
  const firstSection = lines.findIndex(line => /^(?:summary|about|experience|education)$/i.test(line));
  const header = lines.slice(0, firstSection < 0 ? Math.min(lines.length, 30) : firstSection);
  const headlineStart = header.findIndex((line, index) => index > 2 && /\s@\s|\s\|\s|\b(?:student|developer|engineer|analyst)\b/i.test(line));
  const nameCandidates = [header[headlineStart - 1], ...header.slice(0, 8)];
  const name = nameCandidates.find(line => line && /^[\p{L}][\p{L}' .-]{2,100}$/u.test(line)
    && line.trim().split(/\s+/).length >= 2 && !/\b(linkedin|profile|sign in|join now|connections|university|college)\b/i.test(line)) || "";
  const location = header.find(line => /,[^,]{2,40},\s*(?:Canada|United States|UK|Australia|India)$/i.test(line))
    || header.find(line => /^[\p{L} .-]+,\s*(?:Ontario|Quebec|British Columbia|Alberta|New York|California)$/iu.test(line)) || "";
  const summary = section(lines, "Summary", "About").join(" ");
  const educationLines = section(lines, "Education");
  const education = educationLines.flatMap((line, index) => {
    if (/^(?:bachelor|master|doctor|associate|diploma|certificate|ontario secondary school diploma)\b/i.test(line)) return [];
    if (!/university|college|institute|school/i.test(line)) return [];
    const degree = educationLines[index + 1] || "";
    return [[degree, line].filter(Boolean).join(" — ")];
  }).join("; ").slice(0, 500);
  const topSkills = section(lines, "Top Skills", "Skills").filter(line => !/^(?:Page \d|www\.|http|@|Show all|Endorse|See all)/i.test(line) && line.length < 90);
  const skills = [...new Set([...topSkills, ...suggestedSkills(profileText)])].slice(0, 30);
  const evidence = `${header.join(" ")} ${summary} ${section(lines, "Experience").join(" ")} ${skills.join(" ")}`;
  const targetRoles = roleSignals.filter(([pattern]) => pattern.test(evidence)).map(([, role]) => role).slice(0, 12);
  return { linkedinUrl, name, location, education, skills, targetRoles, profileText };
}
