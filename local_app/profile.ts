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
  canada: "CA", "united states": "US", usa: "US", uk: "GB", "united kingdom": "GB",
  australia: "AU", germany: "DE", france: "FR", india: "IN", netherlands: "NL",
};

const searchableSkills = [
  "JavaScript", "Python", "React", "HTML", "SQL", "SQLite", "Excel", "Power BI",
  "customer service", "operations", "payments", "Stripe", "PayPal", "fintech",
  "business analysis", "market research", "IT support", "troubleshooting",
  "automation", "API", "database", "sales", "finance", "economics",
];

export function normalizeProfile(input: Record<string, unknown>): SearchProfile {
  const str = (key: string, max: number) => String(input[key] || "").trim().slice(0, max);
  const profileText = str("profileText", 30000);
  const roles = Array.isArray(input.targetRoles)
    ? input.targetRoles
    : str("targetRoles", 1000).split(/[,\n;]+/);
  const skills = Array.isArray(input.skills)
    ? input.skills
    : str("skills", 1000).split(/[,\n;]+/);
  const filtered = (items: unknown[], limit: number) => [...new Set(items.map(value => String(value).trim()).filter(Boolean))].slice(0, limit);
  let linkedinUrl = str("linkedinUrl", 350);
  try {
    const url = new URL(linkedinUrl);
    if (!["linkedin.com", "www.linkedin.com"].includes(url.hostname) || !url.pathname.startsWith("/in/")) linkedinUrl = "";
    else linkedinUrl = url.origin + url.pathname;
  } catch { linkedinUrl = ""; }
  return {
    name: str("name", 120), linkedinUrl,
    location: str("location", 120) || "Ontario, Canada",
    country: countryCodes[str("location", 120).split(",").at(-1)?.trim().toLowerCase() || "canada"] || "",
    education: str("education", 500),
    skills: filtered(skills, 30),
    targetRoles: filtered(roles, 12),
    profileText,
  };
}

export function suggestedSkills(text: string) {
  return searchableSkills.filter(skill => new RegExp(`\\b${skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text));
}

export function profileQueries(profile: SearchProfile) {
  return profile.targetRoles.slice(0, 10).flatMap(role => {
    const name = role.replace(/\b(?:co[ -]?op|intern(?:ship)?|student)\b/gi, "").trim();
    return name ? [`${name} intern`, `${name} co-op`] : [];
  });
}

export function profileEvidence(profile: SearchProfile, posting: string) {
  const evidence = [...profile.skills, ...suggestedSkills(profile.profileText)];
  const aliases: Record<string, string[]> = {
    javascript: ["javascript", "js"],
    "power bi": ["power bi", "powerbi"],
    payments: ["payment", "payments", "payment processing", "payments processing"],
    "customer service": ["customer service", "client service", "customer support"],
    "customer success": ["customer success", "client success", "customer support"],
    "it support": ["it support", "technical support", "service desk", "help desk", "desktop support"],
    troubleshooting: ["troubleshooting", "troubleshoot", "issue diagnosis"],
    api: ["api", "apis", "application programming interface"],
  };
  const phrase = (value: string) => ` ${value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const postingPhrase = phrase(posting);
  const matched = [...new Set(evidence)].filter(skill => {
    const variants = aliases[phrase(skill).trim()] || [skill];
    return variants.some(variant => postingPhrase.includes(phrase(variant)));
  });
  return matched.slice(0, 8);
}
