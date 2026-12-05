## What changed

- Starts the downloaded Windows copy on its own reserved port, even when older Co-op Search servers are still running.
- Adds a minimized **Start Co-op Search.vbs** launcher and removes CI, tests, and contributor files from the downloadable ZIP.
- Keeps `start-windows.cmd` available for troubleshooting.
- Includes the PDF reader dependency so first launch does not need a separate package install.

- Adds separate **Co-op / internship** and **General jobs · Canada** search modes so term-based student jobs do not mix with regular roles.
- Lets people search Canada by role or skill without a LinkedIn profile or account; a saved profile personalizes general searches.
- Applies country-wide Canadian location checks and scoring in the general mode while preserving term and student-role checks in co-op mode.
- Keeps LinkedIn import optional and explains that only public profile details can be imported; no full-page paste is required.
- Replaces raw browser “Failed to fetch” errors with clear recovery steps when the local engine or hosted service cannot be reached.
- Adds 15-minute and 1-hour posting windows; minute filters only include listings whose sources provide a precise timestamp.
- Adds a 30-minute new-job watcher that works with a saved profile or a typed role while the app page and computer stay open.
- Shows the time this app first detected a watched listing separately from the posting time supplied by the source.
- Makes profile setup explicitly optional, adds a direct skip-to-role-search action, and tucks PDF import under an optional disclosure.

## Install

- **Windows:** install Bun once, extract the ZIP, and double-click **Start Co-op Search.vbs**. Run `start-windows.cmd` directly only when troubleshooting.
- **Kubuntu / Linux:** install Bun once, extract the ZIP, open a terminal in the folder and run `bash install-linux.sh`. Then launch **Co-op Search** from the application menu.
- **macOS:** install Bun once, extract the ZIP, and run `bash start-macos-linux.sh` in Terminal.

The PDF reader dependency is included in the download. Internet access is needed for live job searches. This is a local desktop app; it has no account or cloud backend. Profiles remain on the user's computer. Review job eligibility and posting status on the employer's site before applying.

Linux desktop-menu installation and the application test suite are checked in CI on release. Kubuntu has not been separately GUI-tested.
