# Sol deployment

Deployment is host-side and explicit. No production deployment has been
performed by this project.

## Destination

- Expected public site: `https://sol.basecentral.link`
- The toolbox catalogue now lists the app as `sol` in `../pwa/apps.txt`, and
  `../pwa/index.html` plus `../pwa/docs/APPS.md` were regenerated. Publish the
  catalogue separately from the app; both deployments point at this URL.
- Default local destination: `$HOME/sol.basecentral.link` (override with
  `DEPLOY_SITE` or the command argument).
- The source checkout must be its own clean Git checkout with an upstream
  branch. `scripts/deploy.sh` pulls with `--ff-only`, refuses local-only
  commits, stages the allowlist and publishes per file.

## Public allowlist

`deploy-files.txt` and `PUBLIC_FILES` in `scripts/deploy-profile.sh` must agree.
They include the shell, icons, helper font, shared control kit, JavaScript,
tz-lookup, Leaflet and Leaflet images, and the licence files that accompany the
vendored assets. Documentation, tests, deployment scripts and this guide are
not published.

## Commands

```sh
bash scripts/deploy.sh --dry-run "$HOME/sol.basecentral.link"
bash scripts/deploy.sh "$HOME/sol.basecentral.link"
bash scripts/deploy.sh --verify "$HOME/sol.basecentral.link"
```

`--dry-run` checks the currently checked-out inventory without fetching or
writing. A normal run requires a clean tracked branch and publishes only the
allowlist. `--verify` runs an HTTP check on the configured URL after publishing.

## Cache headers

`hosting/dreamhost.htaccess` sets no-cache/revalidation for `sw.js`,
`index.html` and `manifest.webmanifest`. Versioned asset URLs carry the app
version in their query string. Confirm the deployed headers and the update flow
on the host; a local service-worker test is not proof of host caching.

## Safety

- Preserve unrelated host files, including an existing `.htaccess`.
- Do not publish documentation, tests, screenshots, private data or credentials.
- Do not configure credentials, DNS or hosting settings from this repository.
- Treat deployment as a separate action authorized by the user.
