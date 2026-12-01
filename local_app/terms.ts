const termDefinitions = [
  ["winter", "Winter", "January–April", "winter|jan(?:uary)?"],
  ["summer", "Summer", "May–August", "spring|summer|may"],
  ["fall", "Fall", "September–December", "fall|autumn|sept?(?:ember)?"],
] as const;

const seasonName = (value: string) => /^(?:winter|jan)/i.test(value) ? "winter"
  : /^(?:spring|summer|may)/i.test(value) ? "summer" : "fall";
const seasonWords = /\b(winter|spring|summer|fall|autumn|jan(?:uary)?|may|sept?(?:ember)?)\b/gi;

export function mentionedTerms(text: string) {
  const found = new Set<string>();
  const forward = /\b(winter|spring|summer|fall|autumn|jan(?:uary)?|may|sept?(?:ember)?)\b[^\n]{0,24}?\b(20\d{2})\b/gi;
  const reverse = /\b(20\d{2})\b[^\n]{0,12}?\b(winter|spring|summer|fall|autumn|jan(?:uary)?|may|sept?(?:ember)?)\b/gi;
  for (const match of text.matchAll(forward)) {
    if (!new RegExp(seasonWords.source, "i").test(match[0].slice(match[1].length))) {
      found.add(`${seasonName(match[1])}-${match[2]}`);
    }
  }
  for (const match of text.matchAll(reverse)) {
    const beforeYear = text.slice(Math.max(0, (match.index || 0) - 30), match.index);
    if (!new RegExp(`${seasonWords.source}[^\\n]{0,24}$`, "i").test(beforeYear)) {
      found.add(`${seasonName(match[2])}-${match[1]}`);
    }
  }
  return [...found];
}

export function termEvidence(title: string, schedule: string, targetKey: string) {
  const titleTerms = mentionedTerms(title);
  const scheduleTerms = mentionedTerms(schedule);
  const titleSeasons = [...title.matchAll(seasonWords)].map(match => seasonName(match[1]));
  const targetSeason = targetKey.split("-")[0];
  if (titleTerms.length) return { matched: titleTerms.includes(targetKey), conflicts: !titleTerms.includes(targetKey) };
  const bareTitleConflict = titleSeasons.length > 0 && !titleSeasons.includes(targetSeason);
  if (bareTitleConflict) return { matched: false, conflicts: true };
  return { matched: scheduleTerms.includes(targetKey), conflicts: scheduleTerms.length > 0 && !scheduleTerms.includes(targetKey) };
}

function waterlooCalendar(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Toronto", year: "numeric", month: "numeric",
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return { year: value("year"), month: value("month") };
}

export function academicTerms(now = new Date()) {
  const { year, month } = waterlooCalendar(now);
  const next = year * 3 + Math.floor((month - 1) / 4) + 1;
  return Array.from({ length: 4 }, (_, offset) => {
    const index = next + offset;
    const termYear = Math.floor(index / 3);
    const [season, label, months, aliases] = termDefinitions[index % 3];
    return {
      key: `${season}-${termYear}`, label: `${label} ${termYear}`, months: `${months} ${termYear}`,
      queries: season === "summer" ? [`Spring ${termYear}`, `Summer ${termYear}`] : [`${label} ${termYear}`],
      pattern: new RegExp(`\\b(?:${aliases})\\b[^\\n]{0,24}\\b${termYear}\\b`, "i"),
      rejectPattern: /\b(?:winter|spring|summer|fall|autumn|jan(?:uary)?|may|sept?(?:ember)?)\b[^\n]{0,24}\b20\d{2}\b/i,
    };
  });
}

export function onlyPastTermInTitle(title: string, now = new Date()) {
  const { year, month } = waterlooCalendar(now);
  const current = year * 3 + Math.floor((month - 1) / 4);
  const mentions = mentionedTerms(title).map(key => {
    const [season, year] = key.split("-");
    return Number(year) * 3 + ({ winter: 0, summer: 1, fall: 2 } as Record<string, number>)[season];
  });
  return mentions.length > 0 && mentions.every(index => index <= current);
}
