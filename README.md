# Co-op Search — local desktop edition

Search public job listings and compare them with a profile you save on your own computer. No account or cloud server is needed. Internet access is required for live searches.

## App preview

Real screenshots of the app with an empty local profile. Co-op mode searches by work term; general mode searches Canadian jobs without requiring a profile. Both offer optional checks every 30 minutes while the page is open and the computer is awake.

<table>
  <tr><th>Co-op / internship</th><th>General jobs · Canada</th></tr>
  <tr>
    <td><img src="docs/screenshots/coop-search.jpg" alt="Co-op search with work-term filters and optional automatic checks" width="360"></td>
    <td><img src="docs/screenshots/general-search.jpg" alt="General Canadian job search without a required profile" width="360"></td>
  </tr>
</table>

## Start

1. Download the ZIP for your operating system and processor from [GitHub Releases](https://github.com/mrwzi/coop-search-desktop/releases/latest), then extract the whole ZIP. Each release includes [Bun](https://bun.com/docs/installation) and the PDF reader. No separate runtime install or administrator access is required.
2. On Windows, double-click **Start Co-op Search.cmd**. On Linux or macOS, open Terminal in the extracted folder and run `bash "Start Co-op Search.sh"`. On Kubuntu or another Linux desktop, run `bash App/install-linux.sh` once to add **Co-op Search** to the application menu.
3. Keep the launcher window open while you use the app. If the browser doesn't open, copy the local address printed by the launcher into your browser. Launching the same copy again normally reuses its address. An older copy can keep running on its own address.
4. Choose one of the two search modes: **Co-op / internship** filters for an upcoming work term; **General jobs · Canada** searches regular Canadian openings without a term. General search works without a profile or account if you enter a role or skill. A saved profile makes general searches personalized and lets co-op searches cover your career paths. LinkedIn import is optional: the app can only read details LinkedIn exposes to public visitors, so a link cannot guarantee a complete import. You never have to paste a full LinkedIn page; add only missing details if you want a more tailored match. A résumé or LinkedIn PDF is optional. Save your profile locally.

Your profile is stored in `local_app/data/profile.sqlite` on **your computer**. The Linux installer stores it under `~/.local/share/coop-search-desktop/local_app/data/profile.sqlite`. It is never committed to Git. Back up this file if you want to keep your profile. The app listens on loopback only. No automatic applications are submitted.

The built-in ranking is local and explainable; it does not call a hosted AI model or AutoJob. Its 0–100 score combines role relevance, verified required-skill coverage, transferable experience signals, term timing, location, eligibility, and description completeness. Result cards show the evidence by factor. Expired application deadlines and postings explicitly showing zero positions are marked ineligible. Unknown requirements remain visible for review. The score compares evidence; it is **not** a probability of being hired, and missing evidence does not prove you lack a skill. A selected date window excludes listings without a reliable posting date; with “Any posting date,” undated listings remain visible and are labeled for review. Links are labeled by source type (LinkedIn, aggregator, hosted application, or external site); this is a transparency cue, not a safety guarantee. The optional watcher checks a 7-day overlap every 30 minutes for the selected profile or role and sources while the app page is open, helping cover brief downtime and delayed provider listings. It stops when the page or app closes or the computer sleeps; job sites may delay or limit listings, so it cannot guarantee instant or complete alerts. Always verify requirements, employer identity, and application status on the employer posting.

In **General jobs · Canada**, enter a role or skill to search without a saved profile. With a profile saved, leave the role blank to search across your career paths and rank the current matches. In **Co-op / internship**, choose a work term to keep student postings separate from general jobs.

The public LinkedIn and FreeHire sources can change or limit access. LinkedIn profile import uses public page metadata only; it does not sign in to LinkedIn or read private profile sections. The portal adapter code comes from [community-portals](https://github.com/ai-job-search-dev/community-portals) under the included MIT notice. See `LICENSE` for the upstream project license.

## For contributors

The release download contains only the app, its required job-source adapters, launchers, and user documentation. The GitHub source repository also contains CI configuration and tests. To work on the source, clone the repository, run `cd local_app && bun install --frozen-lockfile && bun test`, then run `bash tests/linux-installer-smoke.sh` on Linux to check the desktop-menu installer.
