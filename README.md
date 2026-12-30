# KidTunes

A music player for kids. Kids can browse, search and play only the songs a parent approved.
One codebase (`web/`) serves both the web page and the Android app.

- **Web:** every push to `main` publishes `web/` to GitHub Pages.
- **Android:** the APK is under Releases. It opens the same web page, so web updates arrive by themselves.
- **Run locally:** `npx serve web`. **Tests:** `npm test`.

Reinstalling: each APK build is signed with a new debug key, so uninstall the old app before
installing a new APK. Copy the list first (Parents > Settings), because uninstalling erases it.

Three levels: the manager builds the main list (`#/manage`, needs the manager code), parents approve music
from it, kids play what their parent approved. The main list is public to read and is stored in Google Cloud
Storage. A parent's list, PIN and email stay on their device.

`server/` runs on Cloud Run. The YouTube API key and the hash of the manager code are in Google Secret
Manager. Never commit them. GitHub deploys the server when `server/` changes on `main`.
`server/manage.sh` prepared the Google project once and is not needed for deployments.
Songs play in YouTube's official embedded player, which must stay visible while playing.
