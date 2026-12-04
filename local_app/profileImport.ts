import { countryCodeForLocation, suggestedSkills, type SearchProfile } from "./profile.ts";

const sectionAliases: Record<string, string[]> = {
  contact: ["contact", "informazioni di contatto", "contatti"],
  "top skills": ["top skills", "competenze principali"],
  skills: ["skills", "competenze"],
  languages: ["languages", "lingue"],
  certifications: ["certifications", "certificazioni"],
  "licenses & certifications": ["licenses & certifications", "licenze e certificazioni"],
  summary: ["summary", "about", "informazioni", "profilo"],
  about: ["summary", "about", "informazioni", "profilo"],
  experience: ["experience", "esperienza", "esperienze"],
  education: ["education", "formazione", "istruzione"],
  "honors & awards": ["honors & awards", "onori e premi"],
  projects: ["projects", "progetti"],
  "volunteer experience": ["volunteer experience", "volontariato"],
  activity: ["activity", "attività", "attivita"],
  recommendations: ["recommendations", "raccomandazioni"],
  interests: ["interests", "interessi"],
};
const sectionNames = new Set(Object.values(sectionAliases).flat());
const sectionMatches = (line: string, ...names: string[]) => names
  .flatMap(name => sectionAliases[name.toLowerCase()] || [name.toLowerCase()])
  .includes(line.toLowerCase());
const roleSignals: [RegExp, string][] = [
  [/account(?:ing|ant)|bookkeep|payroll|accounts payable|accounts receivable/i, "accounting analyst"],
  [/supply chain|logistics|procurement|inventory management/i, "supply chain analyst"],
  [/human resources|\bhr\b|recruit(?:ment|ing)|talent acquisition/i, "human resources"],
  [/digital marketing|marketing campaign|seo|social media|brand marketing/i, "marketing coordinator"],
  [/communications|content writing|copywriting|public relations/i, "communications coordinator"],
  [/user experience|\bux\b|\bui design|product design/i, "UX/UI designer"],
  [/cyber ?security|information security|security operations|penetration test/i, "cybersecurity analyst"],
  [/quality assurance|\bqa testing|software testing|test automation/i, "quality assurance analyst"],
  [/system administrator|systems administration|network administrator/i, "systems administrator"],
  [/project coordinator|project management|program coordination/i, "project coordinator"],
  [/business development|account executive|sales representative|sales operations/i, "sales and business development"],
  [/management consult|strategy consult|strategy analyst/i, "consulting analyst"],
  [/payment|stripe|paypal|fintech/i, "payments analyst"],
  [/business analys|business process/i, "business analyst"],
  [/operations|process improvement/i, "operations analyst"],
  [/it support|troubleshoot|networking|operating systems/i, "IT support"],
  [/customer support|customer service|customer success/i, "customer success"],
  [/technology analyst|technical analyst|systems analyst|business systems/i, "technology analyst"],
  [/technical sales|sales engineer|solutions consultant/i, "technical sales"],
  [/product analyst|product management|product operations/i, "product analyst"],
  [/data engineer|data engineering|data pipeline/i, "data engineer"],
  [/machine learning|deep learning|ml engineer|intelligenza artificiale/i, "machine learning engineer"],
  [/platform engineer|devops|site reliability|infrastructure engineer/i, "platform engineer"],
  [/developer tool|tooling|software infrastructure/i, "developer tools engineer"],
  [/backend|server-side|microservices|api development/i, "backend developer"],
  [/software engineer|software development/i, "software engineer"],
  [/data analy|data science|business intelligence/i, "data analyst"],
  [/full[- ]?stack|javascript|react|web platform|web developer|sviluppatore web|programmatore web|sviluppo web/i, "web developer"],
  [/finance|economics|financial service/i, "finance analyst"],
  [/research|market analy/i, "research analyst"],
  [/implementation|integration|automation/i, "implementation analyst"],
];

function clean(value: string) {
  return value.replace(/\uFFFD/g, " ").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();
}

function section(lines: string[], ...names: string[]) {
  const start = lines.findIndex(line => sectionMatches(line, ...names));
  if (start < 0) return [];
  const end = lines.findIndex((line, index) => index > start && sectionNames.has(line.toLowerCase()));
  return lines.slice(start + 1, end < 0 ? undefined : end).filter(line => !/^Page \d+ of \d+$/i.test(line));
}

export function profileFromLinkedInText(rawText: string, linkedinUrl = ""): Partial<SearchProfile> {
  const profileText = clean(rawText).slice(0, 30000);
  const lines = rawText.split(/\r?\n/).map(clean).filter(Boolean);
  const firstSection = lines.findIndex(line => sectionMatches(line, "summary", "experience", "education"));
  const header = lines.slice(0, firstSection < 0 ? Math.min(lines.length, 30) : firstSection);
  const headlineStart = header.findIndex((line, index) => index > 2 && /\s@\s|\s\|\s|\b(?:student|developer|engineer|analyst|sviluppatore|programmatore|ingegnere)\b/i.test(line));
  const nameCandidates = [header[headlineStart - 1], ...header.slice(0, 8)];
  const name = nameCandidates.find(line => line && /^[\p{L}][\p{L}' .-]{2,100}$/u.test(line)
    && line.trim().split(/\s+/).length >= 2 && !/\b(linkedin|profile|sign in|join now|connections|university|college)\b/i.test(line)) || "";
  const location = header.find(line => line.includes(",") && Boolean(countryCodeForLocation(line)))
    || header.find(line => /,[^,]{2,40},\s*(?:Canada|United States|UK|Australia|India)$/i.test(line))
    || header.find(line => /^[\p{L} .-]+,\s*(?:Ontario|Quebec|British Columbia|Alberta|New York|California)$/iu.test(line)) || "";
  const summary = section(lines, "Summary", "About").join(" ");
  const educationLines = section(lines, "Education");
  const education = educationLines.flatMap((line, index) => {
    if (/^(?:bachelor|master|doctor|associate|diploma|certificate|ontario secondary school diploma)\b/i.test(line)) return [];
    if (!/university|college|institute|school|politecnico|universit[aà]|universidad|universität|hochschule|école/i.test(line)) return [];
    const degree = educationLines[index + 1] || "";
    return [[degree, line].filter(Boolean).join(" — ")];
  }).join("; ").slice(0, 500);
  const topSkills = section(lines, "Top Skills", "Skills").filter(line => !/^(?:Page \d|www\.|http|@|Show all|Endorse|See all)/i.test(line) && line.length < 90);
  const skills = [...new Set([...topSkills, ...suggestedSkills(profileText)])].slice(0, 30);
  const evidence = `${header.join(" ")} ${summary} ${section(lines, "Experience").join(" ")} ${section(lines, "Projects").join(" ")} ${education} ${skills.join(" ")}`;
  const targetRoles = roleSignals.filter(([pattern]) => pattern.test(evidence)).map(([, role]) => role).slice(0, 12);
  return { linkedinUrl, name, location, country: countryCodeForLocation(location), education, skills, targetRoles, profileText };
}
