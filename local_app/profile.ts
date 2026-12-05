export type SearchProfile = {
  name: string;
  linkedinUrl: string;
  location: string;
  country: string;
  education: string;
  skills: string[];
  targetRoles: string[];
  profileText: string;
};

const countryCodes: Record<string, string> = {
  canada: "CA", "united states": "US", "united states of america": "US", usa: "US", us: "US",
  uk: "GB", "united kingdom": "GB", gb: "GB", australia: "AU", au: "AU",
  germany: "DE", deutschland: "DE", de: "DE", france: "FR", fr: "FR", india: "IN",
  netherlands: "NL", nederland: "NL", nl: "NL", italy: "IT", italia: "IT", italien: "IT", italie: "IT", it: "IT",
  spain: "ES", espana: "ES", españa: "ES", es: "ES", portugal: "PT", pt: "PT", switzerland: "CH", schweiz: "CH", ch: "CH",
  austria: "AT", österreich: "AT", at: "AT", ireland: "IE", ie: "IE", belgium: "BE", belgie: "BE", belgique: "BE", be: "BE",
  poland: "PL", polska: "PL", pl: "PL", czechia: "CZ", "czech republic": "CZ", cz: "CZ", sweden: "SE", se: "SE",
  norway: "NO", no: "NO", denmark: "DK", dk: "DK", finland: "FI", fi: "FI", japan: "JP", jp: "JP",
  singapore: "SG", sg: "SG", brazil: "BR", brasil: "BR", br: "BR", mexico: "MX", mx: "MX",
  "new zealand": "NZ", nz: "NZ", "united arab emirates": "AE", ae: "AE", turkey: "TR", türkiye: "TR", tr: "TR",
};

export function countryCodeForLocation(location: string) {
  const country = location.split(",").at(-1)?.trim().toLowerCase() || "";
  return countryCodes[country] || "";
}

const searchableSkills = [
  "JavaScript", "Python", "React", "HTML", "SQL", "SQLite", "Excel", "Power BI",
  "TypeScript", "Golang", "Rust", "PHP", "Java", "C++", "C#", "Node.js", "Express",
  "PostgreSQL", "MySQL", "Redis", "Docker", "Kubernetes", "AWS", "Azure", "Terraform", "Linux",
  "Prometheus", "OpenTelemetry", "GraphQL", "REST API", "machine learning", "deep learning",
  "customer service", "operations", "payments", "Stripe", "PayPal", "fintech",
  "business analysis", "market research", "IT support", "troubleshooting",
  "automation", "API", "database", "sales", "finance", "economics", "communication",
  "project management", "project coordination", "process improvement", "reporting",
  "data analysis", "research", "customer support", "stakeholder management", "CRM",
  "PowerPoint", "Microsoft Office", "Google Workspace", "Agile", "quality assurance",
  "technical support", "problem solving", "teamwork", "documentation", "requirements gathering",
];

const skillAliases: Record<string, string[]> = {
  go: ["Go", "Golang"],
  javascript: ["javascript", "java script", "js"],
  "power bi": ["power bi", "powerbi"],
  payments: ["payment", "payments", "payment processing", "payments processing"],
  "customer service": ["customer service", "client service", "customer support", "client support"],
  "customer support": ["customer support", "client support", "customer service", "client service"],
  "it support": ["it support", "technical support", "service desk", "help desk", "desktop support"],
  "technical support": ["technical support", "it support", "service desk", "help desk", "desktop support"],
  troubleshooting: ["troubleshooting", "troubleshoot", "issue diagnosis", "problem diagnosis"],
  api: ["api", "apis", "application programming interface"],
  crm: ["crm", "customer relationship management"],
  "project management": ["project management", "project coordination", "project delivery"],
  "process improvement": ["process improvement", "continuous improvement", "process optimization", "process optimisation"],
  "data analysis": ["data analysis", "data analytics", "analyze data", "analyse data"],
  "microsoft office": ["microsoft office", "ms office", "office 365", "microsoft 365"],
  "problem solving": ["problem solving", "problem-solving", "troubleshooting", "issue resolution"],
};

const phrase = (value: string) => ` ${value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

function skillMatches(skill: string, text: string) {
  const key = phrase(skill).trim();
  if (key === "go") return /\b(?:Go|Golang)\b/.test(text);
  const variants = skillAliases[key] || [skill];
  const normalizedText = phrase(text);
  return variants.some(variant => normalizedText.includes(phrase(variant)));
}

export function normalizeProfile(input: Record<string, unknown>): SearchProfile {
  const str = (key: string, max: number) => String(input[key] || "").trim().slice(0, max);
  const candidateName = str("name", 120);
  const name = /^(?:my network|me|linkedin|home|jobs|messaging|notifications|your name)$/i.test(candidateName)
    ? "" : candidateName;
  const profileText = str("profileText", 30000);
  const roles = Array.isArray(input.targetRoles)
    ? input.targetRoles
    : str("targetRoles", 1000).split(/[,\n;]+/);
  const skills = Array.isArray(input.skills)
    ? input.skills
    : str("skills", 1000).split(/[,\n;]+/);
  const uiNoise = /^(?:my network|me|linkedin|home|jobs|messaging|notifications|featured|post|activity|documents|images|videos|show all|add section|enhance profile)$/i;
  const filtered = (items: unknown[], limit: number) => [...new Set(items.map(value => String(value).trim())
    .filter(value => value && !uiNoise.test(value) && !/^view my verified achievement\b/i.test(value)))].slice(0, limit);
  let linkedinUrl = str("linkedinUrl", 350);
  try {
    const url = new URL(linkedinUrl);
    if (!["linkedin.com", "www.linkedin.com"].includes(url.hostname) || !url.pathname.startsWith("/in/")) linkedinUrl = "";
    else linkedinUrl = "https://www.linkedin.com" + url.pathname.replace(/\/+$/, "");
  } catch { linkedinUrl = ""; }
  return {
    name, linkedinUrl,
    location: str("location", 120),
    country: countryCodeForLocation(str("location", 120)),
    education: str("education", 500),
    skills: filtered(skills, 30),
    targetRoles: filtered(roles, 12),
    profileText,
  };
}

function suggestedSkillsBase(text: string) {
  return searchableSkills.filter(skill => new RegExp(`\\b${skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text));
}

export function suggestedSkills(text: string) {
  const skills = suggestedSkillsBase(text);
  if (/\b(?:Go|Golang)\b/.test(text)) skills.push("Go");
  return [...new Set(skills)];
}

export function profileQueries(profile: SearchProfile) {
  return [...new Set(profile.targetRoles)].slice(0, 12).flatMap(role => {
    const name = role.replace(/\b(?:co[ -]?op|intern(?:ship)?|student)\b/gi, "").trim();
    return name ? [name] : [];
  });
}
export function profileEvidence(profile: SearchProfile, posting: string) {
  const evidence = [...profile.skills, ...suggestedSkills(profile.profileText)];
  const matched = [...new Set(evidence)].filter(skill => skillMatches(skill, posting));
  return matched;
}

export function postingSkillRequirements(text: string, candidateSkills: string[] = []) {
  const required = new Set<string>();
  const preferred = new Set<string>();
  const optionalCue = /\b(?:preferred|an? asset|bonus|nice to have|a plus|ideally|desirable)\b/i;
  const requiredCue = /\b(?:required|must(?: have)?|essential|minimum qualifications?|you need|proficien(?:t|cy) (?:in|with)|experience(?:d)? (?:in|with|using)?|knowledge of|strong skills? in)\b/i;
  const escapeRegExp = (value: string) => value.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  const skillsToInspect = [...new Set([...searchableSkills, ...candidateSkills].map(skill => skill.trim()).filter(Boolean))];
  for (const skill of skillsToInspect) {
    const variants = skillAliases[phrase(skill).trim()] || [skill];
    for (const variant of variants) {
      const matcher = new RegExp('\\b' + escapeRegExp(variant) + '\\b', phrase(skill).trim() === "go" ? 'g' : 'ig');
      for (const match of text.matchAll(matcher)) {
        const index = match.index || 0;
        const lineStart = Math.max(text.lastIndexOf('\n', index - 1) + 1, text.lastIndexOf('.', index - 1) + 1, text.lastIndexOf(';', index - 1) + 1);
        const lineEnds = [text.indexOf('\n', index), text.indexOf('.', index), text.indexOf(';', index)].filter(end => end >= 0);
        const lineEnd = lineEnds.length ? Math.min(...lineEnds) : text.length;
        const nearby = text.slice(lineStart, lineEnd + 1);
        if (optionalCue.test(nearby)) preferred.add(skill);
        else if (requiredCue.test(nearby)) required.add(skill);
        else if (/\b(?:qualifications|what you bring|what you have|your skills)\b/i.test(nearby)) preferred.add(skill);
      }
    }
  }
  for (const skill of required) preferred.delete(skill);
  const byOccurrence = (skills: Set<string>) => [...skills].sort((left, right) =>
    text.toLowerCase().indexOf(left.toLowerCase()) - text.toLowerCase().indexOf(right.toLowerCase()));
  return { required: byOccurrence(required), preferred: byOccurrence(preferred) };
}
