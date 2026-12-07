const get = id => document.getElementById(id);
const results = get("results");
const matchForm = get("match-form");
const manualForm = get("manual-form");
const term = get("term");
const filters = [get("filter"), get("path"), get("fit"), get("sort")];
let jobs = [];
let busy = false;
let searchLabel = "";
let activeTermLabel = null;
const profileForm = get("profile-form");
const profileKey = "coop-search-profile-v2";
const linkedinDraftKey = "coop-search-linkedin-draft-v1";
const watchQueryKey = "coop-search-watch-query-v1";
const watchLocationKey = "coop-search-watch-location-v1";
let activeProfile = null;
let signedInAccount = null;
let localMode = false;
let searchMode = localStorage.getItem("coop-search-mode-v1") === "general" ? "general" : "coop";
let seenPostings = new Map();
let browserProfile = null;
let recoveryNext = "app";
const watchIntervalMs = 30 * 60 * 1000;
let watchEnabled = false;
try {
  get("general-query").value = localStorage.getItem(watchQueryKey) || "";
  get("general-location").value = localStorage.getItem(watchLocationKey) || "Canada";
  manualForm.elements.namedItem("query").value = localStorage.getItem(watchQueryKey) || "";
  manualForm.elements.namedItem("location").value = localStorage.getItem(watchLocationKey) || "Canada";
} catch {}
try { browserProfile = JSON.parse(localStorage.getItem(profileKey) || "null"); } catch {}
try {
  const savedLink = localStorage.getItem(linkedinDraftKey);
  if (savedLink && profileForm.elements.namedItem("linkedinUrl")) profileForm.elements.namedItem("linkedinUrl").value = savedLink;
} catch {}
if (!browserProfile) {
  try {
    const previous = JSON.parse(localStorage.getItem("coop-search-profile-v1") || "null");
    if (previous?.name && previous?.location && previous?.targetRoles && previous?.profileText?.length > 100) browserProfile = previous;
  } catch {}
}

for (const input of document.querySelectorAll('input[type="password"]')) {
  const wrapper = document.createElement("span");
  wrapper.className = "password-field";
  input.before(wrapper);
  wrapper.append(input);
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "password-toggle";
  toggle.textContent = "Show";
  toggle.setAttribute("aria-label", "Show password");
  toggle.addEventListener("click", () => {
    const visible = input.type === "password";
    input.type = visible ? "text" : "password";
    toggle.textContent = visible ? "Hide" : "Show";
    toggle.setAttribute("aria-label", `${visible ? "Hide" : "Show"} password`);
    input.focus();
  });
  wrapper.append(toggle);
}

function readProfile() {
  const form = new FormData(profileForm);
  return Object.fromEntries(form.entries());
}

function updateProfileSummary(profile = activeProfile) {
  const preview = get("profile-preview");
  if (!preview) return;
  if (!profile) {
    preview.textContent = "Add a LinkedIn link or review your saved details.";
    return;
  }
  const name = String(profile.name || "").trim();
  const needsNameReview = !name || /^(?:my network|me|linkedin)$/i.test(name);
  const roles = Array.isArray(profile.targetRoles) ? profile.targetRoles.length : 0;
  const location = String(profile.location || "").trim();
  preview.textContent = [needsNameReview ? "Profile details need review" : name, location, `${roles} career path${roles === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
}

function setSearchMode(mode, clearResults = false) {
  searchMode = mode === "general" ? "general" : "coop";
  localStorage.setItem("coop-search-mode-v1", searchMode);
  document.body.dataset.searchMode = searchMode;
  get("mode-coop").setAttribute("aria-pressed", String(searchMode === "coop"));
  get("mode-general").setAttribute("aria-pressed", String(searchMode === "general"));
  const general = searchMode === "general";
  get("engine-eyebrow").textContent = general ? "CANADA-WIDE JOB SEARCH" : "CO-OP SEARCH";
  get("heading").innerHTML = general ? "Find work that <span>fits you.</span>" : "Find your next <span>co-op.</span>";
  get("engine-description").textContent = general
    ? "Search current Canadian openings by role, with or without a saved profile."
    : "Choose a work term and match current student openings to your profile.";
  get("engine-label").textContent = general ? "GENERAL JOB SEARCH" : "CO-OP MATCHING";
  get("engine-title").textContent = general ? "Find jobs across Canada" : "Find my co-op matches";
  get("engine-help").textContent = general
    ? activeProfile ? "Search a role, or leave it blank to explore your saved career paths." : "Enter a role or skill. A LinkedIn profile is optional."
    : "Select your upcoming term. Add a LinkedIn link for tailored matching, or search a role below.";
  get("term-field").hidden = general;
  get("general-query-field").hidden = !general;
  get("general-location-field").hidden = !general;
  get("include-unconfirmed-wrap").hidden = general || !term.value;
  get("term-status").hidden = general;
  get("match-submit").innerHTML = general ? 'Search Canada <span aria-hidden="true">↗</span>' : 'Find co-op matches <span aria-hidden="true">↗</span>';
  if (clearResults) {
    jobs = [];
    activeTermLabel = null;
    get("scan-summary").textContent = "";
    showInitialState();
  }
}

get("mode-coop").addEventListener("click", () => setSearchMode("coop", true));
get("mode-general").addEventListener("click", () => setSearchMode("general", true));
get("skip-profile").addEventListener("click", () => {
  setSearchMode("general", true);
  get("profile-setup").open = false;
  get("general-query").focus();
  get("term-status").hidden = true;
});
for (const input of [get("general-query"), manualForm.elements.namedItem("query")]) {
  input.addEventListener("input", () => localStorage.setItem(watchQueryKey, input.value));
}
for (const input of [get("general-location"), manualForm.elements.namedItem("location")]) {
  input.addEventListener("input", () => localStorage.setItem(watchLocationKey, input.value));
}

async function saveProfile() {
  if (!signedInAccount) throw new Error("Open the local engine before saving your profile.");
  const saved = await request("/api/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(readProfile()) });
  activeProfile = saved.profile;
  browserProfile = null;
  localStorage.removeItem(profileKey);
  localStorage.removeItem("coop-search-profile-v1");
  get("browser-profile-migration").hidden = true;
  seenPostings = new Map();
  get("profile-state").textContent = localMode ? "Saved on this computer" : "Saved to your account";
  updateProfileSummary(activeProfile);
  profileForm.querySelector('button[type="submit"]').textContent = signedInAccount ? "Save profile to my account" : "Save profile on this computer";
  manualForm.elements.namedItem("location").value = activeProfile.location || "";
  configureWatcher();
  showInitialState();
}

profileForm.addEventListener("submit", async event => {
  event.preventDefault();
  try {
    await saveProfile();
    get("import-status").textContent = "Profile saved. Job matches will use your updated details.";
    get("profile-details").open = false;
  } catch (error) { get("import-status").textContent = error.message; }
});

function applyImportedProfile(profile) {
  for (const key of ["linkedinUrl", "name", "location", "education", "skills", "targetRoles", "profileText"]) {
    const field = profileForm.elements.namedItem(key);
    if (!field || !profile[key]) continue;
    if (key === "name" && /^(?:my network|me|linkedin|home|jobs|messaging|notifications)$/i.test(String(profile[key]).trim())) {
      field.value = "";
      continue;
    }
    field.value = Array.isArray(profile[key]) ? profile[key].join(", ") : profile[key];
  }
}

function clearImportedDetails() {
  for (const key of ["name", "location", "education", "skills", "targetRoles", "profileText"]) {
    const field = profileForm.elements.namedItem(key);
    if (field) field.value = "";
  }
}

function watchStorageKey(kind) {
  const scope = signedInAccount?.id || activeProfile?.linkedinUrl || activeProfile?.name || "local-profile";
  return `coop-search-watch-v1:${scope}:${kind}`;
}

function watchStatus(message) {
  get("watch-status").textContent = message;
}

function postingAgeLabel(value) {
  if (typeof value !== "string") return String(value || "date unavailable");
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i);
  if (match && !(match[2] === "00" && match[3] === "00" && (!match[4] || match[4] === "00"))) {
    const posted = Date.parse(value);
    const age = Date.now() - posted;
    if (Number.isFinite(posted) && age >= -5 * 60_000 && age < 7 * 86400_000) {
      const mins = Math.max(0, Math.floor(age / 60_000));
      if (mins < 60) return `${mins} min ago`;
      const hours = Math.floor(mins / 60);
      if (hours < 24) return `${hours} hr ago`;
      return `${Math.floor(hours / 24)} days ago`;
    }
  }
  return value.slice(0, 10);
}

function detectedAgeLabel(value) {
  const detected = Number(value);
  if (!Number.isFinite(detected)) return "";
  const mins = Math.max(0, Math.floor((Date.now() - detected) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

function configureWatcher(checkOnOpen = false, forceCheck = false) {
  const enabled = localStorage.getItem(watchStorageKey("enabled")) === "true";
  watchEnabled = enabled;
  get("watch-enabled").checked = enabled;
  const lastScan = Number(localStorage.getItem(watchStorageKey("last-scan")) || 0);
  if (!enabled) {
    watchStatus("Automatic checks are off. Use “Check now” for a one-time fresh scan.");
    return;
  }
  watchStatus(lastScan
    ? `Automatic checks are on. Last checked ${new Date(lastScan).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}; next check is due within 30 minutes.`
    : "Automatic checks are on. Checking for new jobs now.");
  if (checkOnOpen && (forceCheck || !lastScan || Date.now() - lastScan >= watchIntervalMs)) void checkForNewJobs(false);
}

async function checkForNewJobs(manual = false) {
  if (!manual && (!watchEnabled || document.hidden)) return;
  if (busy) {
    watchStatus("A search is already running. The next check will retry automatically.");
    return;
  }
  if (activeProfile && searchMode === "coop") {
    try { await refreshTerms(); }
    catch { watchStatus("Could not refresh work terms. Try again when the engine is online."); return; }
  }
  const params = new URLSearchParams();
  params.set("mode", searchMode);
  if (searchMode === "coop" && term.value) params.set("term", term.value);
  if (!activeProfile) {
    const query = searchMode === "general"
      ? get("general-query").value.trim()
      : String(manualForm.elements.namedItem("query").value || "").trim();
    const location = searchMode === "general"
      ? get("general-location").value.trim() || "Canada"
      : String(manualForm.elements.namedItem("location").value || "").trim() || "Canada";
    if (!query) {
      watchStatus("Add a job title or skill in the search form first. No profile or upload is needed.");
      if (searchMode === "coop") { document.querySelector(".manual").open = true; manualForm.elements.namedItem("query").focus(); }
      else get("general-query").focus();
      return;
    }
    params.set("query", query);
    params.set("location", location);
    params.set("days", "7");
    params.set("source", get("source").value);
    params.set("watch", "1");
    params.set("fresh", "1");
    await search(matchForm, "/api/search", params);
    return;
  }
  if (searchMode === "general") {
    const query = get("general-query").value.trim();
    if (!query && !activeProfile) { watchStatus("Enter a role or skill before checking for new jobs."); return; }
    if (query) params.set("query", query);
    params.set("location", get("general-location").value.trim() || "Canada");
  }
  // Keep a 7-day overlap so delayed source indexing does not hide a new match.
  params.set("days", "7");
  params.set("source", get("source").value);
  params.set("watch", "1");
  params.set("fresh", "1");
  await search(matchForm, "/api/match", params);
}

get("watch-enabled").addEventListener("change", event => {
  watchEnabled = event.target.checked;
  localStorage.setItem(watchStorageKey("enabled"), String(watchEnabled));
  configureWatcher(watchEnabled, watchEnabled);
});
get("watch-now").addEventListener("click", () => { void checkForNewJobs(true); });
setInterval(() => {
  if (!watchEnabled || document.hidden) return;
  const lastScan = Number(localStorage.getItem(watchStorageKey("last-scan")) || 0);
  if (!lastScan || Date.now() - lastScan >= watchIntervalMs) void checkForNewJobs(false);
}, 60 * 1000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && watchEnabled) {
    const lastScan = Number(localStorage.getItem(watchStorageKey("last-scan")) || 0);
    if (!lastScan || Date.now() - lastScan >= watchIntervalMs) void checkForNewJobs(false);
  }
});

async function importLinkedIn() {
  const url = profileForm.elements.namedItem("linkedinUrl").value;
  const button = get("import-linkedin");
  button.disabled = true;
  try { localStorage.setItem(linkedinDraftKey, url); } catch {}
  get("import-status").textContent = "Reading LinkedIn profile…";
  try {
    const data = await request("/api/linkedin-import", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    if (activeProfile?.linkedinUrl !== data.profile?.linkedinUrl) clearImportedDetails();
    applyImportedProfile(data.profile || {});
    updateProfileSummary(data.profile || {});
    if (data.complete) {
      await saveProfile();
      get("import-status").textContent = "Imported the public profile details and saved your search profile. Review the suggested career paths before searching.";
    } else {
      get("profile-state").textContent = "Review details";
      get("import-status").textContent = `Link saved. LinkedIn shared limited public details${data.missing?.length ? `; missing: ${data.missing.join(" and ")}` : ""}. Search jobs now, or add the missing details for personalized matches.`;
    }
  } catch (error) { get("import-status").textContent = error.message; }
  finally { button.disabled = false; }
}

get("import-linkedin").addEventListener("click", importLinkedIn);
get("import-text").addEventListener("click", async () => {
  const button = get("import-text");
  button.disabled = true;
  get("import-status").textContent = "Reading pasted profile…";
  try {
    const data = await request("/api/profile-text-import", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: get("linkedin-text").value, linkedinUrl: profileForm.elements.namedItem("linkedinUrl").value }),
    });
    applyImportedProfile(data.profile);
    updateProfileSummary(data.profile);
    get("profile-details").open = true;
    get("import-status").textContent = data.complete
      ? "Details filled below. Review them, then save your profile."
      : "Some details were not found. Add your location and roles below, then save.";
  } catch (error) { get("import-status").textContent = error.message; }
  finally { button.disabled = false; }
});
profileForm.elements.namedItem("linkedinUrl").addEventListener("keydown", event => {
  if (event.key === "Enter") { event.preventDefault(); importLinkedIn(); }
});
profileForm.elements.namedItem("linkedinUrl").addEventListener("change", event => {
  try { localStorage.setItem(linkedinDraftKey, event.target.value); } catch {}
});

get("linkedin-pdf").addEventListener("change", async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  const form = new FormData();
  form.set("file", file);
  form.set("linkedinUrl", profileForm.elements.namedItem("linkedinUrl").value);
  get("import-status").textContent = "Reading your PDF…";
  try {
    const data = await request("/api/profile-pdf-import", { method: "POST", body: form });
    applyImportedProfile(data.profile);
    updateProfileSummary(data.profile);
    get("profile-details").open = true;
    if (!data.profile.location || !data.profile.targetRoles?.length) {
      get("import-status").textContent = "Review the fields below. Add a location or roles if they are missing, then save.";
      return;
    }
    await saveProfile();
    get("import-status").textContent = "Profile saved. Check the imported details below before searching.";
  } catch (error) { get("import-status").textContent = error.message; }
  finally { event.target.value = ""; }
});

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]
);

function externalUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return null;
  try {
    const link = new URL(value);
    if (link.origin === location.origin || link.username || link.password ||
      /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(link.hostname)) return null;
    return link.href;
  } catch {
    return null;
  }
}

async function request(path, options) {
  let response;
  try {
    response = await fetch(path, options);
  } catch (error) {
    const host = location.hostname.toLowerCase();
    const local = ["localhost", "127.0.0.1", "::1"].includes(host);
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    throw new Error(local
      ? timedOut
        ? "The local search engine took too long to respond. Try again; if it keeps happening, reopen Co-op Search with its launcher."
        : "The local search engine could not be reached. Reopen Co-op Search with its launcher, keep its engine window running, then refresh this page."
      : timedOut
        ? "The search service took too long to respond. Try again shortly."
        : "Could not reach the search service. Check your connection and try again.");
  }
  let data;
  try { data = await response.json(); }
  catch { throw new Error("The search service returned an unreadable response. Refresh and try again."); }
  if (!response.ok) throw new Error(data.error || "The engine could not complete this request.");
  return data;
}

function empty(title, description, error = false) {
  results.innerHTML = `<div class="empty panel${error ? " error" : ""}">
    <strong>${escapeHtml(title)}</strong><p>${escapeHtml(description)}</p></div>`;
}

function showInitialState() {
  if (jobs.length) return;
  const hasProfile = Boolean(activeProfile);
  const panel = document.createElement("div");
  panel.className = "empty panel ready-state";
  const title = document.createElement("strong");
  title.textContent = searchMode === "general" ? "Search jobs in Canada" : hasProfile ? "Ready to find your matches?" : "Set up your profile for personalized matches";
  const description = document.createElement("p");
  description.textContent = searchMode === "general"
    ? hasProfile ? "Search one role, or leave it blank to explore your saved career paths. No term or LinkedIn import is required." : "Enter a role or skill above. You can search without a LinkedIn profile or account."
    : hasProfile
    ? "Your profile is ready. Choose a work term above and start the search."
    : "Add your LinkedIn profile above to compare jobs with your experience, or search for a specific role.";
  const action = document.createElement("button");
  action.type = "button";
  action.className = "empty-action";
  action.textContent = searchMode === "general" ? "Search jobs" : hasProfile ? "Find matches" : "Set up my profile";
  action.addEventListener("click", () => {
    if (searchMode === "general" || hasProfile) matchForm.requestSubmit();
    else {
      get("profile-setup").open = true;
      get("profile-setup").scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });
  panel.append(title, description, action);
  results.replaceChildren(panel);
  get("scan-summary").textContent = searchMode === "general"
    ? "Search current listings across Canada."
    : hasProfile ? "Profile ready · choose a work term and search." : "Add a profile to get personalized matches, or search a role below.";
}

function list(title, items = []) {
  return items.length
    ? `<h4>${escapeHtml(title)}</h4><ul>${items.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
    : "";
}

function jobCard(job) {
  const match = job.match;
  const href = externalUrl(job.postingUrl);
  const checks = [...(match?.gaps || []), ...(match?.flags || [])];
  const hiring = match?.hiring || {};
  const sourceTrust = job.sourceTrust || { kind: job.linkKind === "listing" ? "aggregator" : "external", label: "External site · verify employer domain", host: "" };
  const hiringDetails = [
    hiring.positionsAvailable ? `${hiring.positionsAvailable} position${hiring.positionsAvailable === 1 ? "" : "s"} advertised` : "",
    hiring.applicationDeadline ? `Application deadline listed: ${hiring.applicationDeadline}` : "",
    hiring.salary ? `Pay: ${hiring.salary}` : "",
  ].filter(Boolean);
  const dimensions = match?.dimensions || {};
  const factorLabels = [
    ["role", "Role alignment"], ["skills", "Required skills"], ["experience", "Experience"],
    ["timing", "Work term"], ["location", "Location"], ["eligibility", "Eligibility"], ["detail", "Posting detail"],
  ].filter(([key]) => Number.isFinite(Number(dimensions[key])));
  const hasDetails = match && (match.fullDetail || match.reasons?.length || checks.length);
  const scoreClass = match?.score >= 75 ? "score-strong" : match?.score >= 60 ? "score-good" : "score-review";
  return `<article class="job panel">
    <div class="job-top">
      <div class="job-main">
        <p class="job-source">${escapeHtml(job.sourcePortal || "Job listing")} <span aria-hidden="true">/</span> ${escapeHtml(job.careerPath || (searchMode === "general" ? "General jobs" : "Co-op and internship"))}</p>
        <h3>${escapeHtml(job.title)}</h3>
        <p class="job-meta">${escapeHtml(job.company || "Company unlisted")}</p>
        <p class="job-location">${escapeHtml([job.location || "Location unlisted", (job.postedAt || job.date) ? "Posted " + postingAgeLabel(job.postedAt || job.date) : "Date unlisted"].filter(Boolean).join(" · "))}</p>
        <div class="tags">
          ${job.isNew ? '<span class="tag good">Newly found</span>' : ""}
          ${job.detectedAt ? `<span class="tag">Detected by app ${escapeHtml(detectedAgeLabel(job.detectedAt))}</span>` : ""}
          ${job.isOlder ? '<span class="tag warn">Older posting · check if open</span>' : ""}
          ${match?.fullDetail ? '<span class="tag good">Description reviewed</span>' : match ? '<span class="tag warn">Preview only</span>' : ""}
          ${match?.targetTermMatch ? '<span class="tag good">Selected term</span>' : ""}
          ${match?.flags?.some(flag => flag.startsWith("Start term needs")) ? '<span class="tag warn">Term to confirm</span>' : ""}
          ${match?.duration === "four-month" ? '<span class="tag good">Four-month option</span>' : ""}
          <span class="tag ${["aggregator", "external", "insecure"].includes(sourceTrust.kind) ? "warn" : ""}" title="${escapeHtml(sourceTrust.host || "Source link type")}">${escapeHtml(sourceTrust.label)}</span>
          ${hiring.positionsAvailable !== null && hiring.positionsAvailable !== undefined ? `<span class="tag">${escapeHtml(hiring.positionsAvailable)} opening${hiring.positionsAvailable === 1 ? "" : "s"} advertised</span>` : ""}
          ${hiring.applicationDeadline ? `<span class="tag warn">Deadline: ${escapeHtml(hiring.applicationDeadline)}</span>` : ""}
          ${match?.eligibilityVerdict === "FAIL" ? '<span class="tag warn">Eligibility mismatch</span>' :
            match?.eligibilityVerdict === "FLAG" ? '<span class="tag warn">Eligibility check</span>' : ""}
        </div>
      </div>
      ${match ? `<div class="fit-score ${scoreClass}" title="Weighted comparison of profile evidence and posting details. This is not a probability of being hired."><strong>${escapeHtml(match.score)}<small> / 100</small></strong><span>Profile match</span></div>` : ""}
    </div>
    <div class="job-bottom">
      ${hasDetails ? `<details>
        <summary>${match.fullDetail ? "Why this match" : "Preliminary match"}</summary>
        ${list("Hiring details", hiringDetails)}
        ${factorLabels.length ? `<div class="match-factors"><h4>Evidence by factor</h4>${factorLabels.map(([key, label]) => `<div class="match-factor"><span>${escapeHtml(label)}</span><div class="factor-track" role="img" aria-label="${escapeHtml(label)}: ${Math.round(dimensions[key])} out of 100"><i style="width:${Math.max(0, Math.min(100, Math.round(dimensions[key])))}%"></i></div><strong>${Math.round(dimensions[key])}</strong></div>`).join("")}<p>These bars summarize available evidence; they are not a hiring probability.</p></div>` : ""}
        ${list("Profile match", match.reasons)}
        ${list("What to verify", checks)}
        ${list("From the posting", match.requirements)}
      </details>` : ""}
      ${href ? `<a class="posting" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer nofollow">${sourceTrust.kind === "job-board" ? "View LinkedIn listing" : sourceTrust.kind === "aggregator" ? "View aggregator listing" : sourceTrust.kind === "hosted-application" ? "Open hosted application" : "View external site"} <span aria-hidden="true">↗</span></a>` :
        `<span class="no-link">${sourceTrust.kind === "insecure" ? "Insecure HTTP link hidden" : "Posting link unavailable"}</span>`}
    </div>
  </article>`;
}

function render() {
  if (busy || !jobs.length) return;
  const query = get("filter").value.trim().toLowerCase();
  const path = get("path").value;
  const fit = get("fit").value;
  const shown = jobs.filter(job => {
    const match = job.match;
    const text = [job.title, job.company, job.location].join(" ").toLowerCase();
    return (!activeTermLabel || get("include-unconfirmed").checked || match?.targetTermMatch)
      && (!query || text.includes(query)) && (!path || job.careerPath === path)
      && (fit !== "term" || match?.targetTermMatch)
      && (fit !== "four" || match?.duration === "four-month")
      && (fit !== "review" || (match && (!match.fullDetail || match.flags?.length || match.gaps?.length)));
  });
  const byDate = (a, b) => (b.date || "").localeCompare(a.date || "");
  const byScore = (a, b) => (b.match?.score ?? -1) - (a.match?.score ?? -1);
  const sorts = {
    newest: (a, b) => byDate(a, b) || byScore(a, b),
    fit: (a, b) => byScore(a, b) || byDate(a, b),
    company: (a, b) => (a.company || "").localeCompare(b.company || "") || byScore(a, b),
  };
  if (sorts[get("sort").value]) shown.sort(sorts[get("sort").value]);
  get("scan-summary").textContent = `${shown.length} of ${jobs.length} results · ${searchLabel}`;
  get("employer-panel").hidden = !shown.length;
  get("filters").hidden = !shown.length;
  get("sort-wrap").hidden = !shown.length;
  if (shown.length) results.innerHTML = shown.map(jobCard).join("");
  else if (activeTermLabel && !get("include-unconfirmed").checked && !jobs.some(job => job.match?.targetTermMatch)) {
    empty(`No confirmed ${activeTermLabel} jobs found`, `${jobs.length} other listings do not confirm this work term. Select “Include jobs that do not confirm this term” above to review them as possibilities.`);
  } else empty("No results match these filters", "Try clearing a filter or searching a different career path.");
}

function configureResults() {
  const pathSelect = get("path");
  const paths = [...new Set(jobs.map(job => job.careerPath).filter(Boolean))].sort();
  pathSelect.replaceChildren(new Option("All career paths", ""));
  for (const path of paths) pathSelect.add(new Option(path, path));
  pathSelect.disabled = !paths.length;
  get("fit").disabled = !jobs.some(job => job.match);
  get("fit").value = "";
  get("filter").value = "";
  get("filters").hidden = !jobs.length;
  get("sort-wrap").hidden = !jobs.length;
  const employers = new Map();
  for (const { company } of jobs) if (company) employers.set(company, (employers.get(company) || 0) + 1);
  const employerList = get("employers");
  employerList.replaceChildren();
  for (const [company, count] of [...employers].slice(0, 8)) {
    const button = document.createElement("button");
    button.className = "employer";
    const label = document.createElement("span");
    label.textContent = company;
    button.append(label, String(count));
    button.addEventListener("click", () => {
      get("filter").value = company;
      get("path").value = "";
      get("fit").value = "";
      render();
      get("filter").focus();
    });
    employerList.append(button);
  }
  get("employer-panel").hidden = !employers.size;
}

async function loadProviders() {
  const { providers } = await request("/api/providers");
  get("providers").replaceChildren(...providers.map(provider => {
    const item = document.createElement("li");
    const name = provider.name === "FreeHire" ? "Company listings via FreeHire" : provider.name;
    item.textContent = `${name} · ${provider.status}`;
    return item;
  }));
}

async function search(form, path, params) {
  if (busy) return;
  busy = true;
  const buttons = [matchForm, manualForm].map(item => item.querySelector("button"));
  buttons.forEach(button => { button.disabled = true; });
  const button = form.querySelector("button");
  const buttonText = button.innerHTML;
  const watchScan = params.get("watch") === "1";
  const watchButton = get("watch-now");
  let firstSeenRun = false;
  if (watchScan) { watchButton.disabled = true; watchButton.textContent = "Checking…"; }
  button.textContent = "Searching…";
  get("filters").hidden = true;
  get("sort-wrap").hidden = true;
  get("employer-panel").hidden = true;
  results.setAttribute("aria-busy", "true");
  get("scan-summary").textContent = "Checking live listings…";
  empty("Searching for openings", "The engine is checking providers and reviewing the shortlist.");
  try {
    const options = path === "/api/match" && signedInAccount
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }
      : path === "/api/match" && activeProfile
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profile: activeProfile }) }
      : undefined;
    const data = await request(path + "?" + params, options);
    if (watchScan) localStorage.setItem(watchStorageKey("last-scan"), String(Date.now()));
    jobs = data.results || [];
    activeTermLabel = data.meta?.targetTerm?.label || null;
    for (const job of jobs) {
      const postedAt = job.date && /^\d{4}-\d{2}-\d{2}/.test(job.date)
        ? Date.parse(job.date.slice(0, 10) + "T00:00:00Z") : NaN;
      const daysOld = Number.isFinite(postedAt) ? (Date.now() - postedAt) / 86400000 : NaN;
      job.isOlder = Number.isFinite(daysOld) && daysOld > 30;
      job.isRecent = Number.isFinite(daysOld) && daysOld <= 14;
    }
    if (watchScan) {
      const scope = signedInAccount?.id || activeProfile?.linkedinUrl || activeProfile?.name || "local-profile";
      const watchQuery = params.get("query") || "profile";
      const seenKey = "coop-search-seen-v3:" + scope + ":" + (data.meta?.searchMode || "coop") + ":" + (data.meta?.targetTerm?.key || watchQuery) + ":" + (data.meta?.sourceSelection || "all");
      let previous = {};
      const hasPreviousScan = localStorage.getItem(seenKey) !== null;
      firstSeenRun = !hasPreviousScan;
      try { previous = JSON.parse(localStorage.getItem(seenKey) || "{}"); } catch {}
      if (Array.isArray(previous)) previous = Object.fromEntries(previous.map(key => [key, 0]));
      seenPostings = new Map(Object.entries(previous));
      const detectedNow = Date.now();
      for (const job of jobs) {
        const key = job.sourcePortal + ":" + (job.id || job.postingUrl || job.company + ":" + job.title);
        const firstDetected = seenPostings.get(key);
        job.isNew = hasPreviousScan && firstDetected === undefined;
        job.detectedAt = firstDetected ?? detectedNow;
        if (firstDetected === undefined) seenPostings.set(key, detectedNow);
      }
      localStorage.setItem(seenKey, JSON.stringify(Object.fromEntries([...seenPostings].slice(-2500))));
    }
    const termLabel = data.meta?.searchMode === "general" ? `General jobs · ${params.get("location") || "saved profile location"}` : data.meta?.targetTerm?.label ?? (path === "/api/search" ? "Role search" : "Career matches (no term filter)");
    const warning = Object.values(data.meta?.failures || {}).some(Boolean) ? " · Some provider searches failed" : "";
    const screened = data.meta?.uniqueFound ? ` · ${data.meta.uniqueFound} listings screened` : "";
    const detailed = data.meta?.detailedCount ? ` · ${data.meta.detailedCount} descriptions reviewed` : "";
    const unknownDates = data.meta?.unknownDateCount
      ? ` · ${data.meta.unknownDateCount} listings ${data.meta.postingWindow === "15m" || data.meta.postingWindow === "60m" ? "without exact posting times (excluded)" : `without reliable dates${data.meta.postingWindow === "all" ? " (kept for review)" : " excluded by date filter"}`}` : "";
    const termCounts = data.meta?.targetTerm
      ? ` · ${jobs.filter(job => job.match?.targetTermMatch).length} term confirmed, ${jobs.filter(job => !job.match?.targetTermMatch).length} to confirm`
      : "";
    const postingWindow = data.meta?.postingWindow === "all" ? "Any posting date"
      : data.meta?.postingWindow === "15m" ? "Last 15 minutes"
      : data.meta?.postingWindow === "60m" ? "Last hour"
      : data.meta?.postingWindow === "1" ? "Last 24 hours"
      : data.meta?.postingWindow ? `Last ${data.meta.postingWindow} days` : "";
    const sourceCounts = data.meta?.sourceCounts || {};
    const sourceChoice = data.meta?.sourceSelection === "linkedin" ? "LinkedIn only"
      : data.meta?.sourceSelection === "other" ? "Other job sites only" : "All job sites";
    const sourceSummary = ` · Sources: ${sourceCounts.LinkedIn || 0} LinkedIn, ${sourceCounts.FreeHire || 0} company listings${sourceCounts.AutoJob ? `, ${sourceCounts.AutoJob} AutoJob` : ""}`;
    searchLabel = termLabel + (postingWindow ? ` · ${postingWindow}` : "") + ` · ${sourceChoice}` + termCounts + sourceSummary + screened + detailed + unknownDates + warning;
    if (watchScan) {
      const newCount = jobs.filter(job => job.isNew).length;
      const checked = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      const summary = firstSeenRun
        ? `${jobs.length} matches found on the first check. Later checks flag listings first detected by this app.`
        : newCount ? `${newCount} newly detected listing${newCount === 1 ? "" : "s"}.` : "No newly detected listings.";
      watchStatus(`${summary} Checked at ${checked}.`);
    }
    configureResults();
    if (!jobs.length) {
      get("scan-summary").textContent = searchLabel;
      empty("No openings found", data.meta?.postingWindow === "15m" || data.meta?.postingWindow === "60m"
        ? "No postings with an exact source timestamp appeared in this short window. Try Last 24 hours; many job sites provide dates without exact times."
        : data.meta?.postingWindow === "1"
        ? "No suitable postings in the last 24 hours. Try a wider date range."
        : "No suitable postings in this search. Try another term or a specific role.");
    }
  } catch (error) {
    jobs = [];
    activeTermLabel = null;
    get("scan-summary").textContent = "Search interrupted";
    empty("Could not complete the search", error.message, true);
    if (watchScan) watchStatus(`Check failed: ${error.message}. It will retry within 30 minutes.`);
  } finally {
    busy = false;
    button.innerHTML = buttonText;
    buttons.forEach(item => { item.disabled = false; });
    if (watchScan) { watchButton.disabled = false; watchButton.textContent = "Check now"; }
    results.removeAttribute("aria-busy");
    render();
    loadProviders().catch(() => {});
  }
}

matchForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (searchMode === "coop") {
    try { await refreshTerms(); }
    catch { get("term-status").textContent = "Could not update the work terms. Try again."; return; }
  }
  const params = new URLSearchParams();
  params.set("mode", searchMode);
  if (searchMode === "coop" && term.value) params.set("term", term.value);
  if (searchMode === "general") {
    const query = get("general-query").value.trim();
    const location = get("general-location").value.trim() || "Canada";
    if (query) params.set("query", query);
    params.set("location", location);
    if (!activeProfile && !query) {
      empty("What kind of work are you looking for?", "Enter a job title or skill above. LinkedIn details and an account are optional.");
      get("general-query").focus();
      return;
    }
    if (!activeProfile) {
      params.set("days", get("window").value);
      params.set("source", get("source").value);
      search(matchForm, "/api/search", params);
      return;
    }
  }
  if (!activeProfile) {
    const query = String(manualForm.elements.namedItem("query").value || "").trim();
    if (!query) {
      document.querySelector(".manual").open = true;
      get("manual-search-status").textContent = "No profile or upload is needed. Enter a job title or skill here to search current listings.";
      manualForm.elements.namedItem("query").focus();
      return;
    }
    params.set("query", query);
    params.set("location", String(manualForm.elements.namedItem("location").value || "").trim() || "Canada");
    params.set("days", get("window").value);
    params.set("source", get("source").value);
    params.set("fresh", "1");
    search(matchForm, "/api/search", params);
    return;
  }
  params.set("days", get("window").value);
  params.set("source", get("source").value);
  search(matchForm, "/api/match", params);
});
manualForm.addEventListener("submit", event => {
  event.preventDefault();
  const query = String(manualForm.elements.namedItem("query").value || "").trim();
  if (!query) {
    if (!activeProfile) {
      get("manual-search-status").textContent = "Enter a role, or save a profile to search across your career paths.";
      return;
    }
    const params = new URLSearchParams();
    if (term.value) params.set("term", term.value);
    params.set("days", manualForm.elements.namedItem("days").value);
    params.set("source", manualForm.elements.namedItem("source").value);
    params.set("fresh", "1");
    get("manual-search-status").textContent = "Searching your saved career paths and ranking current matches…";
    void search(manualForm, "/api/match", params);
    return;
  }
  get("manual-search-status").textContent = "Searching for the role you entered…";
  search(manualForm, "/api/search", new URLSearchParams(new FormData(manualForm)));
});
filters.forEach(filter => filter.addEventListener("input", render));
get("include-unconfirmed").addEventListener("change", render);
term.addEventListener("change", () => {
  get("include-unconfirmed").checked = false;
  get("include-unconfirmed-wrap").hidden = !term.value;
});
setSearchMode(searchMode);

async function checkEngineConnection() {
  try {
    await request("/api/health", { signal: AbortSignal.timeout(3000), cache: "no-store" });
    get("connection").textContent = "Job search ready";
    get("connection").dataset.ready = "true";
  } catch {
    get("connection").textContent = "Engine offline · reopen the app";
    get("connection").dataset.ready = "false";
  }
}
void checkEngineConnection();
setInterval(checkEngineConnection, 15000);
let termRefresh = null;
function refreshTerms() {
  if (termRefresh) return termRefresh;
  termRefresh = request("/api/terms").then(terms => {
    if (!Array.isArray(terms) || !terms.length) throw new Error("No upcoming work terms available.");
    const previous = term.value;
    const choices = terms.map((item, index) => {
      const months = item.months.replace(/\s20\d{2}$/, "")
        .replace("January–April", "Jan–Apr")
        .replace("May–August", "May–Aug")
        .replace("September–December", "Sep–Dec");
      return new Option(`${item.label} · ${months}${index === 0 ? " (next)" : ""}`, item.key);
    });
    choices.push(new Option("Co-op / internship · no term filter", ""));
    term.replaceChildren(...choices);
    const stillAvailable = previous === "" || terms.some(item => item.key === previous);
    term.value = stillAvailable ? previous : terms[0].key;
    get("include-unconfirmed-wrap").hidden = !term.value;
    get("term-status").textContent = !stillAvailable && previous !== "next"
      ? "The selected term ended. The next upcoming term is now selected."
      : "Choose a term for co-op / internship roles, or show student roles without a term filter. Unconfirmed term matches stay hidden unless included.";
  }).finally(() => { termRefresh = null; });
  return termRefresh;
}
refreshTerms().catch(() => { get("term-status").textContent = "Work terms could not load. Try refreshing the page."; });
window.addEventListener("focus", () => { refreshTerms().catch(() => {}); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshTerms().catch(() => {}); });
setInterval(() => { if (!document.hidden) refreshTerms().catch(() => {}); }, 60 * 60 * 1000);
function showAuth(mode = "login") {
  get("app").hidden = true;
  get("recovery-code-screen").hidden = true;
  get("auth-screen").hidden = false;
  get("account-button").hidden = true;
  for (const name of ["login", "signup", "recovery"]) get(`${name}-form`).hidden = name !== mode;
  get("show-login").classList.toggle("selected", mode === "login");
  get("show-signup").classList.toggle("selected", mode === "signup");
  get("auth-status").textContent = "";
  for (const input of document.querySelectorAll('.password-field input')) {
    input.value = "";
    input.type = "password";
    const toggle = input.parentElement.querySelector(".password-toggle");
    toggle.textContent = "Show";
    toggle.setAttribute("aria-label", "Show password");
  }
}
function showApp() {
  get("auth-screen").hidden = true;
  get("recovery-code-screen").hidden = true;
  get("app").hidden = false;
  get("account-button").hidden = localMode;
  get("account-button").textContent = "Account";
  get("account-panel").hidden = localMode;
  get("account-email").textContent = signedInAccount.email;
  loadProviders().catch(() => { get("providers").textContent = "Source status unavailable."; });
}
async function loadAccountProfile() {
  activeProfile = null;
  get("browser-profile-migration").hidden = true;
  get("profile-details").open = false;
  get("import-status").textContent = "";
  for (const key of ["linkedinUrl", "name", "location", "education", "skills", "targetRoles", "profileText"]) profileForm.elements.namedItem(key).value = "";
  const profile = await request("/api/profile");
  if (profile.profileRequired) {
    manualForm.elements.namedItem("location").value = "";
    get("profile-state").textContent = "Set up your profile";
    updateProfileSummary(null);
    get("profile-setup").open = false;
    if (browserProfile?.location && browserProfile?.targetRoles) {
      applyImportedProfile(browserProfile);
      manualForm.elements.namedItem("location").value = browserProfile.location;
      updateProfileSummary(browserProfile);
      get("profile-details").open = true;
      get("browser-profile-migration").hidden = false;
      get("import-status").textContent = localMode ? "Review the details, then save this profile on this computer." : "Review the details, then save this profile to your account.";
    }
  } else {
    applyImportedProfile(profile);
    activeProfile = profile;
    manualForm.elements.namedItem("location").value = profile.location || "";
    get("profile-state").textContent = localMode ? "Saved on this computer" : "Saved to your account";
    updateProfileSummary(profile);
  }
  configureWatcher(Boolean(activeProfile));
  setSearchMode(searchMode);
  showInitialState();
  showApp();
}

get("show-login").addEventListener("click", () => showAuth("login"));
get("show-signup").addEventListener("click", () => showAuth("signup"));
get("show-recovery").addEventListener("click", () => showAuth("recovery"));
get("back-to-login").addEventListener("click", () => showAuth("login"));
get("account-button").addEventListener("click", () => {
  get("account-panel").open = !get("account-panel").open;
  get("account-panel").scrollIntoView({ behavior: "smooth" });
});
get("save-browser-profile").addEventListener("click", async () => {
  const button = get("save-browser-profile");
  button.disabled = true;
  try {
    await saveProfile();
    get("import-status").textContent = "Your profile is saved to your account. It will be here when you sign in again.";
    get("profile-details").open = false;
  } catch (error) { get("import-status").textContent = error.message; }
  finally { button.disabled = false; }
});

get("signup-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  if (form.get("password") !== form.get("confirm")) { get("auth-status").textContent = "Passwords do not match."; return; }
  try {
    const data = await request("/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(form)) });
    signedInAccount = data.account;
    get("auth-screen").hidden = true;
    recoveryNext = "app";
    get("recovery-title").textContent = "Your account is ready";
    get("recovery-explanation").textContent = "Your account was created and you are signed in. Save this recovery code somewhere private. It is shown only once.";
    get("recovery-done").textContent = "Continue to my job search";
    get("recovery-code").textContent = data.recoveryCode;
    get("recovery-code-screen").hidden = false;
  } catch (error) { get("auth-status").textContent = error.message; }
});
get("recovery-done").addEventListener("click", async () => {
  get("recovery-code").textContent = "";
  if (recoveryNext === "login") { showAuth("login"); get("auth-status").textContent = "Password reset. Sign in with your new password."; return; }
  try { await loadAccountProfile(); } catch (error) { showAuth(); get("auth-status").textContent = error.message; }
});
get("login-form").addEventListener("submit", async event => {
  event.preventDefault();
  try {
    const data = await request("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
    signedInAccount = data.account;
    await loadAccountProfile();
  } catch (error) { get("auth-status").textContent = error.message; }
});
get("recovery-form").addEventListener("submit", async event => {
  event.preventDefault();
  try {
    const data = await request("/api/auth/recover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
    recoveryNext = "login";
    get("auth-screen").hidden = true;
    get("recovery-title").textContent = "Your password was reset";
    get("recovery-explanation").textContent = "Save this new recovery code somewhere private. Your previous code no longer works. It is shown only once.";
    get("recovery-done").textContent = "Continue to sign in";
    get("recovery-code").textContent = data.recoveryCode;
    get("recovery-code-screen").hidden = false;
  } catch (error) { get("auth-status").textContent = error.message; }
});
get("logout-button").addEventListener("click", async () => {
  try { await request("/api/auth/logout", { method: "POST" }); signedInAccount = null; activeProfile = null; showAuth(); }
  catch (error) { get("account-status").textContent = error.message; }
});
get("password-form").addEventListener("submit", async event => {
  event.preventDefault();
  try {
    await request("/api/auth/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
    signedInAccount = null; activeProfile = null; showAuth();
    get("auth-status").textContent = "Password changed. Sign in again.";
  } catch (error) { get("account-status").textContent = error.message; }
});
get("rotate-code-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const data = await request("/api/auth/recovery-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    form.reset();
    get("app").hidden = true;
    recoveryNext = "app";
    get("recovery-title").textContent = "Your new recovery code";
    get("recovery-explanation").textContent = "Save this new recovery code somewhere private. Your previous code no longer works. It is shown only once.";
    get("recovery-done").textContent = "Continue to my job search";
    get("recovery-code").textContent = data.recoveryCode;
    get("recovery-code-screen").hidden = false;
  } catch (error) { get("account-status").textContent = error.message; }
});
get("delete-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (!confirm("Permanently delete your account and saved profile?")) return;
  try {
    await request("/api/auth/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
    signedInAccount = null; activeProfile = null; showAuth("signup");
    get("auth-status").textContent = "Your account and profile were deleted.";
  } catch (error) { get("account-status").textContent = error.message; }
});

request("/api/auth/me").then(async ({ account, localMode: isLocal }) => {
  localMode = Boolean(isLocal);
  if (localMode) {
    get("browser-profile-migration").querySelector("strong").textContent = "Use your saved profile";
    get("browser-profile-migration").querySelector("p").textContent = "We found a profile in this browser. Review it, then save it on this computer.";
    get("save-browser-profile").textContent = "Save profile on this computer";
    profileForm.querySelector('button[type="submit"]').textContent = "Save profile on this computer";
  }
  signedInAccount = account;
  if (account) await loadAccountProfile();
  else showAuth();
}).catch(() => { showAuth(); get("auth-status").textContent = "The engine could not load. Refresh and try again."; });
