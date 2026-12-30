# KidTunes

A music player for kids. Kids can browse, search and play only the songs a parent approved.
One codebase (`web/`) serves both the web page and the Android app.

- **Web:** every push to `main` publishes `web/` to GitHub Pages.
- **Android:** the APK is under Releases. It opens the same web page, so web updates arrive by themselves.
- **Run locally:** `npx serve web`. **Tests:** `npm test`.

Reinstalling: each APK build is signed with a new debug key, so uninstall the old app before
installing a new APK. Copy the list first (Parents > Settings), because uninstalling erases it.

The approved list, PIN and access code are stored only on the device. The YouTube API key and the
families' code hashes are in Google Secret Manager, read by `server/` on Cloud Run. Never commit them.
Songs play in YouTube's official embedded player, which must stay visible while playing.
