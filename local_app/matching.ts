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

const relatedPaths: Record<string, string[]> = {
  "Business analysis": ["Operations and implementation", "Economics, research and finance", "Payments and fintech"],
  "Operations and implementation": ["Business analysis", "Customer support and success", "Economics, research and finance"],
  "Payments and fintech": ["Business analysis", "Economics, research and finance", "Operations and implementation"],
  "Economics, research and finance": ["Business analysis", "Payments and fintech", "Operations and implementation"],
  "IT and troubleshooting": ["Web, software and automation", "Customer support and success"],
  "Web, software and automation": ["IT and troubleshooting", "Technical sales and product"],
  "Technical sales and product": ["Customer support and success", "Web, software and automation"],
  "Customer support and success": ["Operations and implementation", "Technical sales and product", "IT and troubleshooting"],
};

export function roleRelevanceScore(title: string, targetRoles: string[]) {
  const titlePaths = careerPathsFor(title);
  const titleTokens = new Set((title.toLowerCase().match(/[a-z]{3,}/g) || [])
    .map(word => word.replace(/s$/, "")).filter(word => !genericWords.has(word)));
  let best = 0;
  for (const role of targetRoles) {
    const rolePaths = careerPathsFor(role);
    const roleTokens = new Set((role.toLowerCase().match(/[a-z]{3,}/g) || [])
      .map(word => word.replace(/s$/, "")).filter(word => !genericWords.has(word)));
    const overlap = [...roleTokens].filter(token => titleTokens.has(token)).length;
    const samePath = rolePaths.some(path => titlePaths.includes(path));
    const adjacentPath = rolePaths.some(path => titlePaths.some(titlePath => relatedPaths[path]?.includes(titlePath)));
    const tokenScore = roleTokens.size ? Math.round(100 * overlap / roleTokens.size) : 0;
    best = Math.max(best, samePath ? Math.max(72, tokenScore) : adjacentPath ? Math.min(68, 48 + tokenScore / 2) : tokenScore >= 60 ? tokenScore : 0);
  }
  return Math.min(100, best);
}

export function hasCountry(job: { countries?: unknown }, countryCode: string) {
  return Array.isArray(job.countries) && job.countries.some(code => String(code).toUpperCase() === countryCode.toUpperCase());
}

export function isCanadianListing(job: { countries?: unknown; location?: unknown }) {
  const place = String(job.location || "");
  const explicitlyCanada = /\bcanada\b|\b(?:ontario|quebec|québec|british columbia|alberta|manitoba|saskatchewan|nova scotia|new brunswick|newfoundland|prince edward island|northwest territories|nunavut|yukon)\b|,\s*(?:on|qc|bc|ab|mb|sk|ns|nb|nl|pe|nt|nu|yt)\b/i.test(place);
  const explicitlyUS = /\b(?:united states|u\.s\.a?\.?|usa)\b|,\s*(?:al|ak|az|ar|ca|co|ct|de|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)\b/i.test(place);
  // Provider country facets can be contradictory. Prefer the actual location
  // when it clearly identifies a US posting, while preserving explicit cross-border listings.
  if (explicitlyUS && !explicitlyCanada) return false;
  return explicitlyCanada || hasCountry(job, "CA");
}

const cityAliases: Record<string, string[]> = {
  torino: ["torino", "turin"], roma: ["roma", "rome"], milano: ["milano", "milan"],
  firenze: ["firenze", "florence"], venezia: ["venezia", "venice"], napoli: ["napoli", "naples"],
  rome: ["rome", "roma"], turin: ["turin", "torino"], milan: ["milan", "milano"],
  florence: ["florence", "firenze"], venice: ["venice", "venezia"], naples: ["naples", "napoli"],
  munich: ["munich", "münchen", "munchen"], munchen: ["münchen", "munchen", "munich"],
  cologne: ["cologne", "köln", "koln"], koln: ["köln", "koln", "cologne"],
  vienna: ["vienna", "wien"], wien: ["wien", "vienna"], lisbon: ["lisbon", "lisboa"], lisboa: ["lisboa", "lisbon"],
  prague: ["prague", "praha"], praha: ["praha", "prague"], warsaw: ["warsaw", "warszawa"], warszawa: ["warszawa", "warsaw"],
};

export function matchesHomeCity(homeLocation: string, jobLocation: string) {
  const normalize = (value: string) => value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").trim();
  const city = normalize(homeLocation.split(",")[0] || "");
  const place = normalize(jobLocation);
  if (!city) return false;
  const variants = cityAliases[city] || [city];
  return variants.some(value => new RegExp(`(?:^|[^a-z])${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^a-z])`, "i").test(place));
}

export function isKnownPostingDate(date: unknown) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(date)) return false;
  const parsed = new Date(date.slice(0, 10) + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date.slice(0, 10);
}

export function isRecentPosting(date: unknown, days: number, now = new Date()) {
  if (!isKnownPostingDate(date)) return false;
  const posted = new Date(date.slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(posted.getTime()) || posted.toISOString().slice(0, 10) !== date.slice(0, 10)) return false;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return posted.getTime() >= today - days * 86400000 && posted.getTime() <= today + 86400000;
}

export function hasPrecisePostingTime(value: unknown) {
  if (typeof value !== "string") return false;
  const match = value.match(/^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i);
  return Boolean(match && !(match[1] === "00" && match[2] === "00" && (!match[3] || match[3] === "00")) && !Number.isNaN(Date.parse(value)));
}

export function isWithinPostingMinutes(value: unknown, minutes: number, now = new Date()) {
  if (!hasPrecisePostingTime(value) || !Number.isFinite(minutes) || minutes <= 0) return false;
  const timestamp = Date.parse(value as string);
  const age = now.getTime() - timestamp;
  return age >= -5 * 60_000 && age <= minutes * 60_000;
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

export function missingRequiredStudyField(description: string, education: string) {
  const areas: [RegExp, RegExp][] = [
    [/\b(?:computer science|software engineering|computer engineering|programmer analyst|software testing|information technology|information systems|cybersecurity)\b/i,
      /\b(?:computer|software|programmer|technology|information systems|cybersecurity|IT)\b/i],
    [/\b(?:business|commerce|economics|finance|accounting|marketing|management)\b/i,
      /\b(?:business|commerce|economics|finance|accounting|marketing|management)\b/i],
    [/\b(?:supply chain|logistics|procurement|operations management|transportation)\b/i,
      /\b(?:supply chain|logistics|procurement|operations|transportation)\b/i],
    [/\b(?:mathematics|statistics|data science|analytics|actuarial)\b/i,
      /\b(?:math|statistics|data|analytics|actuarial|economics|computer science)\b/i],
    [/\b(?:communications|journalism|public relations|English|social sciences)\b/i,
      /\b(?:communications|journalism|public relations|English|social sciences|humanities)\b/i],
    [/\b(?:graphic design|visual design|industrial design|UX|user experience)\b/i,
      /\b(?:design|visual arts|graphic|UX|user experience)\b/i],
    [/\b(?:health sciences|nursing|biology|biomedical|medicine|public health)\b/i,
      /\b(?:health|nursing|biology|biomedical|medicine)\b/i],
    [/\bengineering\b/i, /\bengineering\b/i],
  ];
  const requiredCue = /\b(?:currently enrolled|must be enrolled|must be pursuing|degree in|degree program in|major(?:ing)? in|pursuing a|field of|education required|minimum qualifications)\b/i;
  const optionalCue = /\b(?:preferred|an? asset|bonus|nice to have|a plus|ideally|desirable)\b/i;
  const requiredAreas = description.split(/[\n.;]+/).filter(line => requiredCue.test(line) && !optionalCue.test(line))
    .flatMap(line => areas.filter(([postingArea]) => postingArea.test(line)).map(([, candidateArea]) => candidateArea));
  return requiredAreas.length > 0 && !requiredAreas.some(area => area.test(education));
}

export function missingRequiredTechnicalProgram(description: string, education: string) {
  return missingRequiredStudyField(description, education);
}
