const MAX_SEARCH_TERMS = 24;

/** Build a bounded set of student-focused provider queries for a profile and term. */
export function buildSearchTerms(baseTerms: string[], termLabel?: string | null) {
  const roles = [...new Set(baseTerms.map(role => role.trim()).filter(Boolean))].slice(0, 12);
  const unique = (items: string[]) => [...new Map(items
    .map(value => value.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .map(value => [value.toLowerCase(), value])).values()];
  const year = termLabel?.match(/\d{4}/)?.[0];
  const seasons = termLabel?.startsWith("Spring / Summer") ? ["Spring", "Summer"]
    : termLabel ? [termLabel.split(" ")[0]] : [];
  const yearRoleTerm = seasons.length === 2 ? year : `${seasons[0] || ""} ${year || ""}`.trim();
  const focused = year
    ? roles.flatMap(role => [`${yearRoleTerm} ${role} co-op`, `${year} ${role} internship`])
    : roles.flatMap(role => [`${role} co-op`, `${role} internship`]);
  const seasonal = year ? seasons.flatMap(season => [`${season} ${year} co-op`, `${season} ${year} internship`]) : [];
  return unique([...focused, ...seasonal, ...roles]).slice(0, MAX_SEARCH_TERMS);
}

