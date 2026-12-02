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

export function postingSkillRequirements(text: string) {
  const required = new Set<string>();
  const preferred = new Set<string>();
  const optionalCue = /\b(?:preferred|an? asset|bonus|nice to have|a plus|ideally|desirable)\b/i;
  const requiredCue = /\b(?:required|must(?: have)?|essential|minimum qualifications?|you need|proficien(?:t|cy) (?:in|with)|experience(?:d)? (?:in|with|using)?|knowledge of|strong skills? in)\b/i;
  for (const skill of searchableSkills) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const matcher = new RegExp(`\\b${escaped}\\b`, "ig");
    for (const match of text.matchAll(matcher)) {
      const index = match.index || 0;
      const boundaries = ["\n", ";", ".", "!", "?"].map(separator => ({
        before: text.lastIndexOf(separator, index - 1),
        after: text.indexOf(separator, index + match[0].length),
      }));
      const start = Math.max(0, ...boundaries.map(boundary => boundary.before + 1));
      const ends = boundaries.map(boundary => boundary.after).filter(position => position >= 0);
      const end = ends.length ? Math.min(...ends) : text.length;
      const nearby = text.slice(start, end);
      if (optionalCue.test(nearby)) preferred.add(skill);
      else if (requiredCue.test(nearby)) required.add(skill);
    }
  }
  for (const skill of required) preferred.delete(skill);
  const byOccurrence = (skills: Set<string>) => [...skills].sort((left, right) =>
    text.toLowerCase().indexOf(left.toLowerCase()) - text.toLowerCase().indexOf(right.toLowerCase()));
  return { required: byOccurrence(required), preferred: byOccurrence(preferred) };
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
