# Co-op Search — local desktop edition

Search public job listings and compare them with a profile you save on your own computer. No account or cloud server is needed. Internet access is required for live searches.

## Start

1. Install [Bun](https://bun.sh/docs/installation) once. It supports current Windows, macOS, and Linux on x64 and ARM64; check its documented OS and CPU requirements.
2. Download and extract the latest GitHub release. The extracted folder is simple: double-click **Start Co-op Search.vbs** on Windows. The **App** folder contains the program and its required files. On Kubuntu or another Linux desktop, open the **App** folder in a terminal and run `bash install-linux.sh` once; then open **Co-op Search** from the application menu. On macOS, open **App** in a terminal and run `bash start-macos-linux.sh`. The PDF reader dependency is included in the release download.
3. On Windows, the launcher opens the browser when the engine is ready. Each launch reserves a fresh local port, so an older Co-op Search server cannot take over the page. If the browser did not open, run **App/Start Co-op Search.cmd** to see a short startup message and the local URL.
4. Choose one of the two search modes: **Co-op / internship** filters for an upcoming work term; **General jobs · Canada** searches regular Canadian openings without a term. General search works without a profile or account if you enter a role or skill. A saved profile makes general searches personalized and lets co-op searches cover your career paths. LinkedIn import is optional: the app can only read details LinkedIn exposes to public visitors, so a link cannot guarantee a complete import. You never have to paste a full LinkedIn page; add only missing details if you want a more tailored match. A résumé or LinkedIn PDF is optional. Save your profile locally.

Your profile is stored in `local_app/data/profile.sqlite` on **your computer**. The Linux installer stores it under `~/.local/share/coop-search-desktop/local_app/data/profile.sqlite`. It is never committed to Git. Back up this file if you want to keep your profile. The app listens on loopback only. No automatic applications are submitted.

The built-in ranking is local and explainable; it does not call a hosted AI model or AutoJob. Its 0–100 score combines role relevance, verified required-skill coverage, transferable experience signals, term timing, location, eligibility, and description completeness. Result cards show the evidence by factor. Eligibility and missing-details checks cap the score when a posting needs review. The score compares evidence; it is **not** a probability of being hired, and missing evidence does not prove you lack a skill. A selected date window excludes listings without a reliable posting date; with “Any posting date,” undated listings remain visible and are labeled for review. The optional watcher checks a 7-day overlap every 30 minutes for the selected profile or role and sources while the app page is open, helping cover brief downtime and delayed provider listings. It stops when the page or app closes or the computer sleeps; job sites may delay or limit listings, so it cannot guarantee instant or complete alerts. Always verify requirements and application status on the employer posting.

In **General jobs · Canada**, enter a role or skill to search without a saved profile. With a profile saved, leave the role blank to search across your career paths and rank the current matches. In **Co-op / internship**, choose a work term to keep student postings separate from general jobs.

The public LinkedIn and FreeHire sources can change or limit access. LinkedIn profile import uses public page metadata only; it does not sign in to LinkedIn or read private profile sections. The portal adapter code comes from [community-portals](https://github.com/ai-job-search-dev/community-portals) under the included MIT notice. See `LICENSE` for the upstream project license.

## For contributors

The release download contains only the app, its required job-source adapters, launchers, and user documentation. The GitHub source repository also contains CI configuration and tests. To work on the source, clone the repository, run `cd local_app && bun install --frozen-lockfile && bun test`, then run `bash tests/linux-installer-smoke.sh` on Linux to check the desktop-menu installer.
