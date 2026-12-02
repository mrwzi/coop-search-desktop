export type MatchSignals = {
  role: number;
  skills: number;
  experience: number;
  timing: number;
  location: number;
  eligibility: number;
  detail: number;
};

export type MatchGates = {
  eligibility: "PASS" | "FLAG" | "FAIL";
  technicalProgramMismatch?: boolean;
  studyProgramMismatch?: boolean;
  locationNeedsReview: boolean;
  termNeedsConfirmation: boolean;
  durationNeedsConfirmation: boolean;
  fullDetail: boolean;
  studentRole: boolean;
  roleMatch: boolean;
};

const weights: Record<keyof MatchSignals, number> = {
  role: 0.30,
  skills: 0.27,
  experience: 0.14,
  timing: 0.12,
  location: 0.08,
  eligibility: 0.06,
  detail: 0.03,
};

export function weightedMatchScore(signals: MatchSignals) {
  const score = (Object.keys(weights) as (keyof MatchSignals)[])
    .reduce((total, key) => total + Math.max(0, Math.min(100, signals[key])) * weights[key], 0);
  return Math.round(score);
}

export function skillCoverageScore(matchedSkills: string[], profileSkillCount: number) {
  if (profileSkillCount <= 0) return 50;
  const denominator = Math.min(profileSkillCount, 6);
  return Math.min(100, Math.round(new Set(matchedSkills.map(skill => skill.toLowerCase())).size * 100 / denominator));
}

export function applyMatchCaps(score: number, gates: MatchGates) {
  const caps = [
    gates.eligibility === "FAIL" ? 24 : null,
    gates.eligibility === "FLAG" ? 72 : null,
    (gates.studyProgramMismatch || gates.technicalProgramMismatch) ? 45 : null,
    gates.locationNeedsReview ? 69 : null,
    gates.termNeedsConfirmation ? 68 : null,
    gates.durationNeedsConfirmation ? 74 : null,
    !gates.fullDetail ? 59 : null,
    !gates.studentRole ? 49 : null,
    !gates.roleMatch ? 34 : null,
  ].filter((cap): cap is number => cap !== null);
  return Math.min(Math.max(0, Math.min(100, score)), ...caps);
}
