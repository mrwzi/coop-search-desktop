## What changed

- Refreshes the dashboard with a clearer search-first layout, larger controls, readable match cards, and a compact profile summary.
- Keeps incomplete profile details collapsed so a limited LinkedIn preview does not take over the screen.
- Rejects LinkedIn navigation labels such as “My Network” as candidate names and removes common page labels from saved skills and roles.
- Cleans up public LinkedIn imports and preserves the existing local job matching and search features.

## Install

- **Windows:** install Bun once, extract the ZIP, and double-click `start-windows.cmd`.
- **Kubuntu / Linux:** install Bun once, extract the ZIP, open a terminal in the folder and run `bash install-linux.sh`. Then launch **Co-op Search** from the application menu.
- **macOS:** install Bun once, extract the ZIP, and run `bash start-macos-linux.sh` in Terminal.

The first launch downloads the app's required PDF-reading dependency. Internet access is needed for live job searches. This is a local desktop app; it has no account or cloud backend. Profiles remain on the user's computer. Review job eligibility and posting status on the employer's site before applying.

Linux desktop-menu installation and the application test suite are checked in CI on release. Kubuntu has not been separately GUI-tested.
