# Staging winter 403

Run from the repository root with the project's dependencies and Playwright Chromium installed.

- `node tools/deploy/winter/build.mjs` writes a self-contained preview to `.cache/winter/preview.html`. It needs no AWS profile or IP list.
- `tools/deploy/staging_access.sh --page` publishes just this page with the existing IP lists. It uploads the script, background, lettering and fallback still to the staging bucket, then embeds the HTML and their exact paths in the viewer-request function. The normal game deploy preserves hashed files under `js/`.
- If the home address tracker is installed, run `tools/deploy/staging_access.sh --install` once after changing its shell script. The job uses the saved page in `~/.config/gokyuzu/staging-page.js` and needs neither the checkout nor Node at runtime.
- `tools/deploy/staging_access.sh --plain` restores the plain 403 and closes all art paths. Neither page command adds the current address. A game rollback to a date before these files existed can remove them from S3. Run `--page` again in that case.

`node tests/staging-access.test.mjs` tests the gate and the tracker with local stand-ins. The public artwork and the preview have no game imports, configuration or IP addresses.
