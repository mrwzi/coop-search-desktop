import { countryCodeForLocation, suggestedSkills, type SearchProfile } from "./profile.ts";

const sectionAliases: Record<string, string[]> = {
  contact: ["contact", "informazioni di contatto", "contatti"],
  "top skills": ["top skills", "competenze principali"],
  skills: ["skills", "core competencies", "competenze"],
  languages: ["languages", "lingue"],
  certifications: ["certifications", "certificazioni"],
  "licenses & certifications": ["licenses & certifications", "licenze e certificazioni"],
  summary: ["summary", "about", "informazioni", "profilo"],
  about: ["summary", "about", "informazioni", "profilo"],
  experience: ["experience", "professional experience", "work experience", "esperienza", "esperienze"],
  education: ["education", "formazione", "istruzione"],
  "honors & awards": ["honors & awards", "onori e premi"],
  projects: ["projects", "selected projects", "progetti"],
  featured: ["featured"],
  "volunteer experience": ["volunteer experience", "volontariato"],
  activity: ["activity", "attività", "attivita"],
  recommendations: ["recommendations", "raccomandazioni"],
  interests: ["interests", "interessi"],
  "profile language": ["profile language"],
  "public profile & url": ["public profile & url"],
  "who your viewers also viewed": ["who your viewers also viewed"],
  "people you may know": ["people you may know"],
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
  [/backend developer|backend engineer|server-side|microservices|api development|sviluppatore backend/i, "backend developer"],
  [/software engineer|software developer|software development intern/i, "software engineer"],
  [/data analy|data science|business intelligence/i, "data analyst"],
  [/full[- ]?stack|javascript|react|web platform|web developer|sviluppatore web|programmatore web|sviluppo web/i, "web developer"],
  [/finance|economics|financial service/i, "finance analyst"],
  [/research analyst|market analyst/i, "research analyst"],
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

const profileChrome = new Set([
  "linkedin", "search", "home", "my network", "jobs", "messaging", "notifications", "me",
  "for business", "advertise", "cover photo", "open to", "add section", "enhance profile",
  "resources", "contact info", "suggested for you", "private to you", "analytics", "show all",
  "view analytics", "profile language", "public profile & url", "accessibility", "privacy & terms",
]);

function splitSkillLines(lines: string[]) {
  return [...new Set(lines.flatMap(line => line.split(/[•·|,;\n]+/).map(clean)))]
    .filter(line => line && line.length < 90 && !/^(?:page \d|www\.|https?:|@|show all|endorse|see all|link|post|featured)$/i.test(line));
}

export function profileFromLinkedInText(rawText: string, linkedinUrl = ""): Partial<SearchProfile> {
  const lines = rawText.split(/\r?\n/).map(clean).filter(Boolean);
  const headlineIndex = lines.findIndex(line => /\s@\s/.test(line) && /\s\|\s/.test(line)
    && /\b(?:student|developer|engineer|analyst|fintech|payments|business)\b/i.test(line));
  const isName = (line: string) => /^[\p{L}][\p{L}'’.-]+(?:\s+[\p{L}][\p{L}'’.-]+){1,3}$/u.test(line)
    && !profileChrome.has(line.toLowerCase())
    && !/^(?:he\/him|she\/her|they\/them|your name|name|education|experience)$/i.test(line)
    && !/\b(linkedin|profile|sign in|join now|connections|university|college|followers)\b/i.test(line);
  let identityIndex = -1;
  if (headlineIndex >= 0) {
    for (let index = headlineIndex - 1; index >= Math.max(0, headlineIndex - 6); index--) {
      if (isName(lines[index])) { identityIndex = index; break; }
    }
  }
  const start = identityIndex >= 0 ? identityIndex : headlineIndex >= 0 ? headlineIndex : 0;
  const end = lines.findIndex((line, index) => index > start && sectionMatches(line,
    "profile language", "public profile & url", "who your viewers also viewed", "people you may know"));
  const profileLines = lines.slice(start, end < 0 ? undefined : end);
  const firstSection = profileLines.findIndex(line => sectionMatches(line, "summary", "experience", "education"));
  const header = profileLines.slice(0, firstSection < 0 ? Math.min(profileLines.length, 30) : firstSection);
  const headline = headlineIndex >= start ? lines[headlineIndex] : header.find(line => /\s@\s|\s\|\s/.test(line)) || "";
  const name = (identityIndex >= 0 ? lines[identityIndex] : "") || header.find(isName) || "";
  const location = header.find(line => line.includes(",") && Boolean(countryCodeForLocation(line)))
    || header.find(line => /,[^,]{2,40},\s*(?:Canada|United States|UK|Australia|India)$/i.test(line))
    || header.find(line => /^[\p{L} .-]+,\s*(?:Ontario|Quebec|British Columbia|Alberta|New York|California)$/iu.test(line)) || "";
  const summary = section(profileLines, "Summary", "About").join(" ");
  const educationLines = section(profileLines, "Education");
  const education = educationLines.flatMap((line, index) => {
    if (/^(?:bachelor|master|doctor|associate|diploma|certificate|ontario secondary school diploma)\b/i.test(line)) return [];
    if (!/university|college|institute|school|politecnico|universit[aà]|universidad|universität|hochschule|école/i.test(line) || /\bthe school\b/i.test(line)) return [];
    const degree = educationLines[index + 1] || "";
    return [[degree, line].filter(Boolean).join(" — ")];
  }).join("; ").slice(0, 500) || (() => {
    const studying = headline.match(/\b([\p{L}][\p{L} &'-]{1,45}?)\s+Student\s*@\s*([^|]+)/iu);
    if (!studying) return "";
    const program = studying[1].trim();
    const school = studying[2].trim();
    const honors = headline.match(/\b(Honou?rs?\s+Arts\s*&\s*Business)\b/i)?.[1];
    return `${program}${honors ? `, ${honors}` : ""} — ${school} (in progress)`;
  })();
  const topSkills = splitSkillLines(section(profileLines, "Top Skills", "Skills"));
  const experience = section(profileLines, "Experience");
  const sectionContent = (values: string[]) => values.filter(line => !profileChrome.has(line.toLowerCase()) && !/^(?:post|comments|videos|images|documents|view analytics|show all)$/i.test(line));
  const projects = sectionContent([...section(profileLines, "Projects"), ...section(profileLines, "Featured")]);
  const credentials = sectionContent([
    ...section(profileLines, "Certifications", "Licenses & Certifications"),
    ...section(profileLines, "Honors & Awards"),
    ...section(profileLines, "Volunteer Experience"),
    ...section(profileLines, "Languages"),
  ]);
  const profileText = [headline, summary, ...experience, ...projects, ...educationLines, ...topSkills, ...credentials].join("\n").slice(0, 30000);
  const skillMap = new Map<string, string>();
  for (const skill of [...topSkills, ...suggestedSkills(profileText)]) if (!skillMap.has(skill.toLowerCase())) skillMap.set(skill.toLowerCase(), skill);
  const skills = [...skillMap.values()].slice(0, 30);
  const evidence = `${headline} ${summary} ${experience.join(" ")} ${projects.join(" ")} ${education} ${topSkills.join(" ")}`;
  const targetRoles = roleSignals.filter(([pattern]) => pattern.test(evidence)).map(([, role]) => role).slice(0, 12);
  return { linkedinUrl, name, location, country: countryCodeForLocation(location), education, skills, targetRoles, profileText };
}

export function profileFromResumeText(rawText: string): Partial<SearchProfile> {
  const lines = rawText.replace(/([\p{Ll}])-\r?\n([\p{Ll}])/gu, "$1$2").split(/\r?\n/);
  const first = clean(lines[0] || "");
  // PDF extraction sometimes joins a name and city without a space.
  const joinedHeader = first.match(/^([\p{L}'’-]+(?:\s+[\p{L}'’-]+){1,3}?)([\p{Lu}][\p{Ll}]+,\s*[\p{L} .'-]+(?:,\s*[\p{L} .'-]+)?)$/u);
  if (joinedHeader) lines.splice(0, 1, joinedHeader[1], joinedHeader[2]);
  let competencies = false;
  for (let index = 0; index < lines.length; index++) {
    if (/^Core Competencies$/i.test(lines[index].trim())) { competencies = true; continue; }
    if (competencies && /^(?:Professional Experience|Work Experience|Education|Selected Projects|Certifications)$/i.test(lines[index].trim())) competencies = false;
    if (competencies) lines[index] = lines[index].replace(/^[^:\n]{1,65}:\s*/, "").replace(/^[\s•🟤-]+/u, "");
  }
  const profile = profileFromLinkedInText(lines.join("\n"));
  if (!profile.name || /^(?:core competencies|professional experience|selected projects)$/i.test(profile.name)) profile.name = "";
  return profile;
}
