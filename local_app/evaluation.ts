import { postingFacts, studentTitle, workTermDuration } from "./posting.ts";
import { postingSkillRequirements, profileEvidence, suggestedSkills, type SearchProfile } from "./profile.ts";
import { alignedTargetRoles, hasCountry, isCanadianListing, matchesHomeCity, missingRequiredGraduateDegree, missingRequiredStudyField, roleRelevanceScore } from "./matching.ts";
import { academicTerms, termEvidence } from "./terms.ts";
import { applyMatchCaps, weightedMatchScore } from "./scoring.ts";

export function evaluateJob(job: any, fullDetail: boolean, targetTerm: ReturnType<typeof academicTerms>[number] | undefined, profile: SearchProfile) {
  const description = String(job.description || "");
  const title = String(job.title || "");
  const fullText = `${title}\n${description}`;
  const lowerText = fullText.toLowerCase();
  const claims = `${profile.education}\n${profile.skills.join(" ")}\n${profile.profileText}`.toLowerCase();
  const studentRole = studentTitle(title);
  const roleScore = roleRelevanceScore(title, profile.targetRoles);
  const roleMatch = roleScore >= 48;
  const alignedRoles = alignedTargetRoles(title, profile.targetRoles);
  const evidence = profileEvidence(profile, lowerText);
  const postingSkills = postingSkillRequirements(description, [...profile.skills, ...suggestedSkills(profile.profileText)]);
  const matchedRequired = postingSkills.required.filter(skill => evidence.some(item => item.toLowerCase() === skill.toLowerCase()));
  const missingRequired = postingSkills.required.filter(skill => !matchedRequired.includes(skill));
  const matched: string[] = [];
  const gaps: string[] = missingRequired.map(skill => `Required skill not found in saved profile: ${skill}`);
  const flags: string[] = [];
  if (alignedRoles.length) matched.push(`Related career path: ${alignedRoles[0]}`);
  else if (roleMatch) matched.push("Related career path; title wording differs from target role");
  for (const skill of evidence.slice(0, 6)) matched.push(`Profile skill: ${skill}`);
  if (studentRole) matched.push("Student-level opportunity");

  const hiring = postingFacts(description);
  const requirements = description.split(/\n+/).map(line => line.trim())
    .filter(line => /\b(?:required|must|enrolled|pursuing|eligib\w*|graduat\w*|work term|months?|degree|preferred|qualifications)\b/i.test(line));
  const schedule = description.split(/\n+/).filter(line =>
    /\b(?:work term|start(?:ing| date|s)?|internship|co[\s-]?op|placement|available|duration|term length)\b/i.test(line)
    && !/\b(?:graduate|graduation|application deadline|apply by)\b/i.test(line)
  ).join("\n");
  const timing = targetTerm ? termEvidence(title, schedule, targetTerm.key) : { matched: false, conflicts: false };
  const targetTermMatch = timing.matched;
  const termConflict = timing.conflicts;
  const duration = workTermDuration(title, description);
  if (targetTermMatch && targetTerm) matched.push(`Exact ${targetTerm.label} timing`);
  if (targetTerm && !targetTermMatch && !termConflict) flags.push("Start term needs confirmation");
  if (targetTerm && duration === "unknown") flags.push("Four-month availability needs confirmation");

  const studyProgramMismatch = missingRequiredStudyField(description, profile.education);
  if (studyProgramMismatch) gaps.push("The required study area is not shown in saved education");
  if (/tableau|power bi|advanced excel|vlookup|sumifs|pivot table|excel vba/i.test(description)
    && !/tableau|power bi|advanced excel|vlookup|sumifs|pivot table|excel vba/i.test(claims)) {
    gaps.push("A listed analytics tool or advanced spreadsheet skill is not evidenced in the profile");
  }
  if (/\b(?:cpa|chartered professional accountant)\b/i.test(description) && !/\b(?:cpa|chartered professional accountant)\b/i.test(claims)) {
    gaps.push("Accounting credential needs confirmation");
  }
  if (/\b(?:3\+ years|three years|5\+ years|five years|senior[- ]level)\b/i.test(description)) {
    gaps.push("Experience requirement may exceed the profile's documented experience");
  }

  let eligibilityVerdict: "PASS" | "FLAG" | "FAIL" = "PASS";
  const eligibilityNotes: string[] = [];
  if (studyProgramMismatch) {
    eligibilityVerdict = "FLAG";
    eligibilityNotes.push("Confirm whether the employer accepts this program; the posting names a required study area not shown in saved education");
  }
  if (missingRequiredGraduateDegree(requirements, profile.education)) {
    eligibilityVerdict = "FAIL";
    eligibilityNotes.push("A required graduate degree or graduate program is not shown in the profile");
  }
  if (job.isActive === false) {
    eligibilityVerdict = "FAIL";
    eligibilityNotes.push("Posting is no longer accepting applications");
  }
  if (hiring.positionsAvailable === 0) {
    eligibilityVerdict = "FAIL";
    eligibilityNotes.push("The posting explicitly lists zero available positions");
  }
  if (hiring.applicationDeadlineStatus === "expired") {
    eligibilityVerdict = "FAIL";
    eligibilityNotes.push(`The listed application deadline has passed${hiring.applicationDeadline ? ` (${hiring.applicationDeadline})` : ""}`);
  }
  const citizenship = /\b(?:must be (?:a )?canadian citizen|canadian citizenship required|permanent resident required|security clearance required)\b/i.test(description);
  const workAuthorization = /\b(?:legally (?:eligible|authorized) to work|legal authorization to work|valid work permit|work authorization)\b/i.test(description);
  if (citizenship || workAuthorization) {
    if (eligibilityVerdict !== "FAIL") eligibilityVerdict = "FLAG";
    eligibilityNotes.push(citizenship ? "Confirm citizenship, permanent residency or security-clearance eligibility" : "Work authorization is not confirmed in saved profile");
  }
  if (/\b(?:completed at least (?:two|2) years|third.?year|fourth.?year|3rd year|4th year)\b/i.test(description)
    && !/\b(?:preferred|asset|bonus|nice to have|an advantage)\b/i.test(description)) {
    if (eligibilityVerdict !== "FAIL") eligibilityVerdict = "FLAG";
    eligibilityNotes.push("Posting may require more completed university study; verify your year against the requirement");
  }
  if (/\b(?:accredited co-op program|registered co-op program|co-op program required)\b/i.test(description)) {
    if (eligibilityVerdict !== "FAIL") eligibilityVerdict = "FLAG";
    eligibilityNotes.push("Official co-op enrollment is not confirmed in the saved profile");
  }
  if (/bachelor.{0,40}(business|economics|marketing|finance)|degree program in (business|economics|marketing|finance)/i.test(description)
    && /business|economics|marketing|finance/i.test(profile.education)) matched.push("Education field aligns with the posting");

  let locationVerdict: "PASS" | "FLAG" = "FLAG";
  let locationNote = "Commute and work arrangement need confirmation";
  let locationScore = 40;
  const place = String(job.location || "").toLowerCase();
  const homeCity = profile.location.split(",")[0]?.trim().toLowerCase();
  const canadaWide = profile.location.trim().toLowerCase() === "canada";
  const canadianPosting = isCanadianListing(job);
  if (canadaWide && canadianPosting) {
    locationVerdict = "PASS"; locationNote = "Within Canada-wide search area"; locationScore = 78;
  } else if (matchesHomeCity(profile.location, place) || (homeCity === "waterloo" && /kitchener|cambridge/.test(place))) {
    locationVerdict = "PASS"; locationNote = homeCity === "waterloo" ? "Waterloo Region" : "Target city"; locationScore = 95;
  } else if (profile.country && (job.work_mode === "remote" || /remote/.test(place) || /fully remote|remote within (ontario|canada)/.test(lowerText))
    && (hasCountry(job, profile.country) || place.includes(profile.country.toLowerCase()) || (profile.country === "CA" && /canada/.test(place)))) {
    locationVerdict = "PASS"; locationNote = "Remote in target country"; locationScore = 90;
  } else if (/\b(?:ontario|waterloo|kitchener|cambridge|toronto|mississauga|oakville|welland|guelph|georgetown|caledon|ottawa|hamilton|burlington|brampton|markham)\b|,\s*on\b/.test(place)) {
    locationNote = /hybrid|in.office|on-site|onsite/i.test(lowerText) ? "Ontario role; confirm commute and required office days" : "Ontario location; workplace arrangement is not verified";
    locationScore = 50;
  } else {
    locationNote = "Location does not clearly match the saved preference";
    locationScore = 15;
  }

  const matchedExperience = [
    /\b(?:operations|process improvement|implementation|project coordination|project management)\b/i,
    /\b(?:customer|client|stakeholder|communication|teamwork)\b/i,
    /\b(?:reporting|analysis|research|requirements gathering|documentation)\b/i,
  ].filter(pattern => pattern.test(lowerText) && pattern.test(claims)).length;
  const skillScore = postingSkills.required.length
    ? Math.round(matchedRequired.length * 100 / postingSkills.required.length)
    : evidence.length ? Math.min(78, 45 + evidence.length * 5) : 35;
  const dimensions = {
    role: roleScore,
    skills: skillScore,
    technical: skillScore,
    experience: Math.min(100, 42 + matchedExperience * 18),
    behavioral: Math.min(90, 48 + matchedExperience * 10),
    timing: !targetTerm ? 75 : targetTermMatch ? 100 : termConflict ? 0 : 40,
    career: roleScore,
    location: locationScore,
    eligibility: eligibilityVerdict === "PASS" ? 100 : eligibilityVerdict === "FLAG" ? 45 : 0,
    detail: fullDetail ? 100 : 30,
  };
  let score = weightedMatchScore({
    role: roleScore,
    skills: skillScore,
    experience: dimensions.experience,
    timing: dimensions.timing,
    location: locationScore,
    eligibility: dimensions.eligibility,
    detail: dimensions.detail,
  });
  score = applyMatchCaps(score, {
    eligibility: eligibilityVerdict,
    studyProgramMismatch,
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
    requirements: [...requirements, ...missingRequired.map(skill => `Required skill: ${skill}`)].slice(0, 10),
    dimensions,
    reasons: [...new Set(matched)].slice(0, 8), gaps: [...new Set(gaps)].slice(0, 6), flags: [...new Set(flags)].slice(0, 8),
  };
}
