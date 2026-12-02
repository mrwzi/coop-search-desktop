const pathRules: [RegExp, string][] = [
  [/\b(?:payments?|fintech|banking|treasury|capital markets|wealth)\b/i, "Payments and fintech"],
  [/\b(?:business (?:analyst|analysis|systems|intelligence)|data analyst|insights analyst|reporting analyst)\b/i, "Business analysis"],
  [/\b(?:service desk|help\s*desk|it (?:support|technician)|technical support|desktop support)\b/i, "IT and troubleshooting"],
  [/\b(?:developer|programmer|software|developer operations|automation engineer|qa)\b/i, "Web, software and automation"],
  [/\b(?:sales|product|solutions engineering)\b/i, "Technical sales and product"],
  [/\b(?:customer|client|support)\b/i, "Customer support and success"],
  [/\b(?:operations|implementation|logistics|distribution|supply chain|procurement|process improvement)\b/i, "Operations and implementation"],
  [/\b(?:finance|financial|economics|research|underwriting|risk)\b/i, "Economics, research and finance"],
];

const genericWords = new Set(["intern", "internship", "co", "op", "student", "junior", "associate", "analyst", "specialist"]);

export function careerPathsFor(title: string) {
  const paths = pathRules.filter(([pattern]) => pattern.test(title)).map(([, path]) => path);
  return paths.includes("IT and troubleshooting") ? paths.filter(path => path !== "Customer support and success") : paths;
}

export function careerPathFor(title: string) {
  return careerPathsFor(title)[0] || "General student roles";
}

export function alignedTargetRoles(title: string, targetRoles: string[]) {
  const titleTokens = new Set((title.toLowerCase().match(/[a-z]{3,}/g) || []).map(word => word.replace(/s$/, "")));
  const titlePaths = new Set(careerPathsFor(title));
  return targetRoles.filter(role => {
    const rolePaths = careerPathsFor(role);
    if (rolePaths.length) return rolePaths.some(path => titlePaths.has(path));
    const tokens = (role.toLowerCase().match(/[a-z]{3,}/g) || []).filter(word => !genericWords.has(word)).map(word => word.replace(/s$/, ""));
    return tokens.length > 0 && tokens.every(token => titleTokens.has(token));
  });
}

export function roleRelevanceScore(title: string, targetRoles: string[]) {
  const aligned = alignedTargetRoles(title, targetRoles);
  if (!aligned.length) return 0;
  const normalizeTokens = (value: string) => new Set((value.toLowerCase().match(/[a-z]{3,}/g) || [])
    .map(word => word.replace(/s$/, ""))
    .filter(word => !genericWords.has(word)));
  const titleTokens = normalizeTokens(title);
  return Math.max(...aligned.map(role => {
    const roleTokens = normalizeTokens(role);
    if (!roleTokens.size) return 55;
    const overlap = [...roleTokens].filter(token => titleTokens.has(token)).length;
    const union = new Set([...roleTokens, ...titleTokens]).size;
    return Math.round(55 + 45 * (union ? overlap / union : 0));
  }));
}

export function hasCountry(job: { countries?: unknown }, countryCode: string) {
  return Array.isArray(job.countries) && job.countries.some(code => String(code).toUpperCase() === countryCode.toUpperCase());
}

export function isKnownPostingDate(date: unknown) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(date)) return false;
  const parsed = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date.slice(0, 10);
}

export function isRecentPosting(date: unknown, days: number, now = new Date()) {
  if (!isKnownPostingDate(date)) return false;
  const posted = new Date(`${String(date).slice(0, 10)}T00:00:00Z`);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return posted.getTime() >= today - days * 86400000 && posted.getTime() <= today + 86400000;
}

export function titleSeasonSignal(title: string, targetSeason: "winter" | "summer" | "fall") {
  const named = /\b(?:winter|spring|summer|fall|autumn)\b/i.test(title);
  const selected = targetSeason === "summer" ? /\b(?:spring|summer)\b/i
    : targetSeason === "fall" ? /\b(?:fall|autumn)\b/i : /\bwinter\b/i;
  return { named, conflicts: named && !selected.test(title) };
}

export function samePosting(a: { title?: string; location?: string; description?: string }, b: { title?: string; location?: string; description?: string }) {
  const normalized = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!a.title || normalized(a.title) !== normalized(b.title || "")) return false;
  const city = (value: string) => normalized(value.split(",")[0] || "");
  const aCity = city(a.location || "");
  const bCity = city(b.location || "");
  const oneContainsOtherCity = (aCity.length > 3 && normalized(b.location || "").includes(aCity))
    || (bCity.length > 3 && normalized(a.location || "").includes(bCity));
  if (aCity && bCity && aCity !== bCity && !oneContainsOtherCity && !/remote|virtual|can |canada/.test(aCity + " " + bCity)) return false;
  const shingles = (value: string) => {
    const words = normalized(value).split(" ").filter(word => word.length > 2);
    return new Set(words.slice(0, 1200).map((_, index) => words.slice(index, index + 5).join(" ")).filter(group => group.split(" ").length === 5));
  };
  if ((a.description || "").length < 300 || (b.description || "").length < 300) return false;
  const left = shingles(a.description || ""), right = shingles(b.description || "");
  if (!left.size || !right.size) return false;
  let common = 0;
  for (const group of left) if (right.has(group)) common++;
  return common / Math.min(left.size, right.size) >= .75;
}

export function missingRequiredGraduateDegree(requirementLines: string[], education: string) {
  const graduateDegree = /\b(?:mba|master(?:['’]s|s)?|graduate degree|ph\.?d\.?|doctoral|doctorate)\b/i;
  if (graduateDegree.test(education)) return false;
  return requirementLines.some(line => /\b(?:must|required|requirement|enrolled in)\b/i.test(line)
    && graduateDegree.test(line)
    && !/\b(?:preferred|asset|bonus|nice to have|not required)\b/i.test(line));
}

export function missingRequiredTechnicalProgram(description: string, education: string) {
  const field = /\b(?:computer science|software engineering|computer engineering|programmer analyst|software testing)\b/ig;
  if (field.test(education)) return false;
  const requirement = /\b(?:currently enrolled|must|required|requirement|degree in|diploma in|field of)\b/i;
  const optional = /\b(?:preferred|asset|bonus|nice to have|not required)\b/i;
  return [...description.matchAll(field)].some(match => {
    const start = Math.max(0, (match.index || 0) - 140);
    const end = Math.min(description.length, (match.index || 0) + match[0].length + 140);
    const nearby = description.slice(start, end);
    return requirement.test(nearby) && !optional.test(nearby);
  });
}
