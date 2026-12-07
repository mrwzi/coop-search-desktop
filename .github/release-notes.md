## What changed

- Labels each result link by source type and hides insecure HTTP posting links.
- Detects explicit expired deadlines and zero-position listings as ineligible.
- Reuses the current-version Windows app when launched again, avoiding duplicate windows.
- Keeps optional new-job checks every 30 minutes while the app page is open.

- Starts the downloaded Windows copy on its own reserved port, even when older Co-op Search servers are still running.
- Adds a minimized **Start Co-op Search.vbs** launcher and removes CI, tests, and contributor files from the downloadable ZIP.
- Keeps a Windows command launcher available for troubleshooting.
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
- Fixes Windows startup when PowerShell is missing from the PATH by locating Windows PowerShell directly.
- Fixes Windows port selection so the launcher can reliably start the app when older copies are running.
- Simplifies the extracted download: the launchers are at the top level and all app files are grouped inside **App**.

## Install

- **Windows:** install Bun once, extract the ZIP, and double-click **Start Co-op Search.vbs**. If startup needs troubleshooting, run **App/Start Co-op Search.cmd**.
- **Kubuntu / Linux:** install Bun once, extract the ZIP, open the **App** folder in a terminal and run `bash install-linux.sh`. Then launch **Co-op Search** from the application menu.
- **macOS:** install Bun once, extract the ZIP, open the **App** folder in Terminal and run `bash start-macos-linux.sh`.

The PDF reader dependency is included in the download. Internet access is needed for live job searches. This is a local desktop app; it has no account or cloud backend. Profiles remain on the user's computer. Review job eligibility and posting status on the employer's site before applying.

Linux desktop-menu installation and the application test suite are checked in CI on release. Kubuntu has not been separately GUI-tested.
