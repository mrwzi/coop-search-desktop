import { postingFacts, studentTitle, workTermDuration } from "./posting.ts";
import { postingSkillRequirements, profileEvidence, type SearchProfile } from "./profile.ts";
import { alignedTargetRoles, missingRequiredGraduateDegree, missingRequiredTechnicalProgram, roleRelevanceScore } from "./matching.ts";
import { academicTerms, termEvidence } from "./terms.ts";
import { applyMatchCaps, skillCoverageScore, weightedMatchScore } from "./scoring.ts";

export function evaluateJob(job: any, fullDetail: boolean, targetTerm: ReturnType<typeof academicTerms>[number] | undefined, profile: SearchProfile) {
  const text = `${job.title || ""}\n${job.description || ""}`.toLowerCase();
  const titleText = (job.title || "").toLowerCase();
  const studentRole = studentTitle(titleText);
  const place = (job.location || "").toLowerCase();
  const matched: string[] = [];
  const gaps: string[] = [];
  const flags: string[] = [];
  const evidence = profileEvidence(profile, text);
  const alignedRoles = alignedTargetRoles(titleText, profile.targetRoles);
  const roleMatch = alignedRoles.length > 0;
  const profileClaims = `${profile.education}\n${profile.skills.join(" ")}\n${profile.profileText}`.toLowerCase();
  const hit = (pattern: RegExp, profilePattern: RegExp, label: string) => {
    if (!pattern.test(text) || !profilePattern.test(profileClaims)) return;
    matched.push(label);
  };

  hit(/business analys|business systems|market research|competitive analys|dashboard|reporting/, /business analys|business systems|market research|reporting/, "Business analysis, research or reporting alignment");
  hit(/fintech|payment|banking|financial service|insurance|treasury/, /fintech|payment|banking|financial service|treasury/, "Fintech or financial-services alignment");
  hit(/operations|process improvement|governance|implementation|project coordination/, /operations|process improvement|implementation|project coordination/, "Operations and implementation alignment");
  hit(/customer success|customer service|client support|stakeholder/, /customer success|customer service|client support|stakeholder/, "Customer and stakeholder alignment");
  hit(/javascript|html|python|react|api|database|sql|web|seo|authentication/, /javascript|html|python|react|api|database|sql|web|authentication/, "Supported technical or web skills");
  hit(/it support|technical support|troubleshoot|technology operations|service desk/, /it support|technical support|troubleshoot|networking|operating systems/, "IT support and troubleshooting alignment");
  hit(/initiative|self-motivated|ownership|problem.solv|fast-paced|prioritize/, /founder|shift leader|ownership|initiative|problem.solv/, "Ownership and practical problem solving");
  hit(/collaborat|team player|communication/, /collaborat|team|communication/, "Teamwork and communication alignment");
  if (roleMatch) matched.unshift(`Target role: ${alignedRoles[0]}`);
  if (studentRole) matched.push("Student-level opportunity");
  const description = String(job.description || "");
  const hiring = postingFacts(description);
  const postingSkills = postingSkillRequirements(description);
  const matchedRequiredSkills = postingSkills.required.filter(skill => evidence.some(item => item.toLowerCase() === skill.toLowerCase()));
  for (const skill of postingSkills.required.filter(item => !matchedRequiredSkills.includes(item))) {
    gaps.push(`Required skill not found in saved profile: ${skill}`);
  }
  const schedule = description.split(/\n+/).filter(line =>
    /\b(?:work term|start(?:ing| date|s)?|internship|co[\s-]?op|placement|available)\b/i.test(line)
    && !/\b(?:graduate|graduation|application deadline|apply by)\b/i.test(line)
  ).join("\n");
  const timing = targetTerm ? termEvidence(titleText, schedule, targetTerm.key) : { matched: false, conflicts: false };
  const targetTermMatch = timing.matched;
  const termConflict = timing.conflicts;
  const duration = workTermDuration(titleText, description);
  if (targetTermMatch && targetTerm) matched.push(`Exact ${targetTerm.label} timing`);
  if (evidence.length) {
    matched.unshift(...evidence.map(skill => `Profile skill: ${skill}`));
  }
  if (targetTerm && !targetTermMatch && !termConflict) flags.push("Start term needs confirmation");
  if (targetTerm && duration === "unknown") flags.push("Four-month availability needs confirmation");

  if (/tableau/.test(text) && !/tableau/.test(profileClaims)) gaps.push("Tableau is not evidenced in the profile");
  if (!studentRole) flags.push("Role is not clearly designated for a student, intern or co-op candidate");
  if (/power bi/.test(text) && !/power bi/.test(profileClaims)) gaps.push("Power BI is not evidenced in the profile");
  if (/advanced excel|vlookup|sumifs|pivot table|excel vba/.test(text) && !/advanced excel|vlookup|sumifs|pivot table|excel vba/.test(profileClaims)) gaps.push("Advanced Excel proficiency needs confirmation");
  if (/cpa|chartered professional accountant/.test(text) && !/\bcpa\b|chartered professional accountant/.test(profileClaims)) gaps.push("CPA/accounting credential needs confirmation");
  if (/3\+ years|three years|5\+ years|five years|senior-level/.test(text)) gaps.push("Required experience may exceed current early-career experience");
  const technicalProgramMismatch = missingRequiredTechnicalProgram(description, profile.education);
  if (technicalProgramMismatch) gaps.push("Required CS/software study field is not shown in the saved education");

  let eligibilityVerdict = "PASS";
  const eligibilityNotes: string[] = [];
  const requirements = description.split(/\n+/).map(line => line.trim())
    .filter(line => /\b(?:required|must|enrolled|pursuing|eligib\w*|graduat\w*|work term|months?|degree|preferred)\b/i.test(line));
  if (technicalProgramMismatch) {
    eligibilityVerdict = "FLAG"; eligibilityNotes.push("Confirm whether the employer accepts your program; the posting asks for CS/software-related studies");
  }
  if (missingRequiredGraduateDegree(requirements, profile.education)) {
    eligibilityVerdict = "FAIL"; eligibilityNotes.push("A required graduate degree or graduate program is not shown in the profile");
  }
  if (job.isActive === false) { eligibilityVerdict = "FAIL"; eligibilityNotes.push("Posting is no longer accepting applications"); }
  if (/must be (a )?canadian citizen|canadian citizenship required|permanent resident required|security clearance required/.test(text)) {
    if (eligibilityVerdict !== "FAIL") eligibilityVerdict = "FLAG";
    eligibilityNotes.push("Confirm citizenship, permanent residency or security-clearance eligibility");
  }
  if (/completed at least (two|2) years|third.?year|fourth.?year|3rd year|4th year/.test(text)) {
    if (eligibilityVerdict !== "FAIL") eligibilityVerdict = "FLAG";
    eligibilityNotes.push("Posting may require more completed university study; check the saved education against this requirement");
  }
  if (/accredited co-op program|registered co-op program|co-op program required/.test(text)) {
    if (eligibilityVerdict !== "FAIL") eligibilityVerdict = "FLAG";
    eligibilityNotes.push("Official University of Waterloo co-op enrollment is not confirmed in the profile");
  }
  if (/legally (eligible|authorized) to work|legal authorization to work|valid work permit|work authorization/.test(text)) {
    if (eligibilityVerdict !== "FAIL") eligibilityVerdict = "FLAG";
    eligibilityNotes.push("Canadian work authorization is not confirmed in the profile");
  }
  if (/bachelor.{0,40}(business|economics|marketing|finance)|degree program in (business|economics|marketing|finance)/.test(text)) matched.push("Business/Economics degree alignment");

  let locationVerdict = "FLAG", locationNote = "Commute and work arrangement need confirmation";
  let locationScore = 45;
  const homeCity = profile.location.split(",")[0]?.trim().toLowerCase();
  if ((homeCity && place.includes(homeCity)) || (homeCity === "waterloo" && /kitchener|cambridge/.test(place))) {
    locationVerdict = "PASS"; locationNote = `${homeCity === "waterloo" ? "Waterloo Region" : "Target city"}`; locationScore = 95;
  }
  else if (profile.country && (job.work_mode === "remote" || /remote/.test(place) || /fully remote|remote within (ontario|canada)/.test(text))
    && (hasCountry(job, profile.country) || place.includes(profile.country.toLowerCase()) || (profile.country === "CA" && /canada/.test(place)))) {
    locationVerdict = "PASS"; locationNote = "Remote in target country"; locationScore = 90;
  }
  else if (/toronto|mississauga|oakville|welland|guelph|georgetown|caledon/.test(place)) {
    locationVerdict = "FLAG"; locationNote = /hybrid|in.office|on-site|onsite/.test(text) ? "Ontario role requires commute/on-site confirmation" : "Ontario location; workplace arrangement not verified"; locationScore = 45;
  }

  const experienceEvidence = matched.filter(reason => /operations|customer|ownership|teamwork/i.test(reason)).length;
  const termScore = !targetTerm ? 100 : targetTermMatch ? 100 : 40;
  const eligibilityScore = eligibilityVerdict === "PASS" ? 100 : eligibilityVerdict === "FLAG" ? 55 : 0;
  const dimensions = {
    role: roleMatch ? roleRelevanceScore(titleText, profile.targetRoles) : 0,
    skills: postingSkills.required.length
      ? Math.round(matchedRequiredSkills.length * 100 / postingSkills.required.length)
      : skillCoverageScore(evidence, profile.skills.length || evidence.length),
    experience: Math.min(100, 35 + experienceEvidence * 16),
    timing: termScore,
    location: locationScore,
    eligibility: eligibilityScore,
    detail: fullDetail ? 100 : 35,
  };
  const rawScore = weightedMatchScore(dimensions);
  const score = applyMatchCaps(rawScore, {
    eligibility: eligibilityVerdict,
    technicalProgramMismatch,
    locationNeedsReview: locationVerdict === "FLAG",
    termNeedsConfirmation: Boolean(targetTerm && !targetTermMatch),
    durationNeedsConfirmation: Boolean(targetTerm && duration === "unknown"),
    fullDetail,
    studentRole,
    roleMatch,
  });
  if (!fullDetail) flags.push("Full posting details could not be inspected; score is provisional");
  if (!job.date) flags.push("Posting date unavailable");
  if (eligibilityNotes.length) flags.push(...eligibilityNotes);
  flags.push(locationNote);
  const verdict = eligibilityVerdict === "FAIL" ? "Not eligible / verify" : score >= 75 ? "Strong fit" : score >= 60 ? "Good fit" : score >= 45 ? "Possible fit" : "Weak fit";
  return {
    score, verdict, studentRole, roleMatch, fullDetail, eligibilityVerdict, locationVerdict, targetTermMatch, termConflict, duration, hiring,
    requirements: requirements.slice(0, 8),
    dimensions,
    reasons: [...new Set(matched)].slice(0, 6), gaps: [...new Set(gaps)].slice(0, 5), flags: [...new Set(flags)].slice(0, 6),
  };
}
