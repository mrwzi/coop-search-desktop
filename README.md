# Co-op Search — local desktop edition

Search public job listings and compare them with a profile you save on your own computer. No account or cloud server is needed. Internet access is required for live searches.

## Start

1. Install [Bun](https://bun.sh/docs/installation) once. It supports current Windows, macOS, and Linux on x64 and ARM64; check its documented OS and CPU requirements.
2. Download and extract the latest GitHub release. On Windows, double-click `start-windows.cmd`; it installs the app dependencies from the correct folder and opens the browser. On Kubuntu or another Linux desktop, open a terminal in the extracted folder and run `bash install-linux.sh` once. Then open **Co-op Search** from the application menu, or run `~/.local/bin/coop-search`. On macOS, run `bash start-macos-linux.sh` from a terminal. The first launch installs the PDF reader dependency.
3. Open http://127.0.0.1:3211 if the browser did not open automatically. Keep the launcher window open while using the app.
4. Add your LinkedIn link and choose **Import public profile**. The app imports details LinkedIn exposes to public visitors; LinkedIn may hide most profile sections from automated requests, so a link cannot guarantee a complete import. If needed, fill in the missing location or career paths in the short review form. A résumé or LinkedIn PDF is optional and can provide more profile evidence. Save your profile locally.

Your profile is stored in `local_app/data/profile.sqlite` on **your computer**. The Linux installer stores it under `~/.local/share/coop-search-desktop/local_app/data/profile.sqlite`. It is never committed to Git. Back up this file if you want to keep your profile. The app listens on loopback only. No automatic applications are submitted.

The built-in ranking is local and explainable; it does not call a hosted AI model or AutoJob. Its 0–100 score combines role relevance, verified required-skill coverage, transferable experience signals, term timing, location, eligibility, and description completeness. Result cards show the evidence by factor. Eligibility and missing-details checks cap the score when a posting needs review. The score compares evidence; it is **not** a probability of being hired, and missing evidence does not prove you lack a skill. A selected date window excludes listings without a reliable posting date; with “Any posting date,” undated listings remain visible and are labeled for review. The optional hourly watcher checks a 7-day overlap for the selected profile and sources while the app page is open, helping cover brief downtime and delayed provider listings. It stops when the page or app closes or the computer sleeps; job sites may delay or limit listings, so it cannot guarantee instant or complete alerts. Always verify requirements and application status on the employer posting.

In **Search a specific role**, leave the role blank to search across your saved career paths and rank the current matches. This refreshes the selected date window without requiring a role title. If you have not saved a profile, enter a role to search.

The public LinkedIn and FreeHire sources can change or limit access. LinkedIn profile import uses public page metadata only; it does not sign in to LinkedIn or read private profile sections. The portal adapter code comes from [community-portals](https://github.com/ai-job-search-dev/community-portals) under the included MIT notice. See `LICENSE` for the upstream project license.

## For contributors

The release download is the clean end-user package. The GitHub source repository also contains CI configuration and tests. To work on the source, clone the repository, run `cd local_app && bun install --frozen-lockfile && bun test`, then run `bash tests/linux-installer-smoke.sh` on Linux to check the desktop-menu installer.
