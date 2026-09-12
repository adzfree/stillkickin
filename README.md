# StillKickin

Offline-ready PWA for tracking fermentation washes and distillation runs.
Vanilla JS on Vite. No framework, no backend, no build server.

## What it does

- Wash recipe catalogue, read from `public/data/recipes.json`.
- Per-recipe ingredient checklist that survives a page reload.
- Ferment tracking: start date, temperature log, gravity readings,
  nutrient doses, and an ICS calendar export.
- Spirit dilution and temperature calibration calculator.
- Distillation runs driven by equipment profiles, with a step flow and
  a run archive.

Every device holds its own data in `localStorage`. There is no sync and
no server to deploy. Install it once on a phone and it keeps working
with no network at all.

## Requirements

- Node 20 or newer. Vite 6 sets the floor.
- `mkcert` for the HTTPS dev server. See [Dev certificates](#dev-certificates).
- A phone on the same network if you want the Android install route.

## Quick start

```
npm install
npm run dev
```

The dev server binds all interfaces on port 3000 and reports:

```
https://localhost:3000
https://<your-LAN-IP>:3000
```

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server with HMR. HTTPS, port 3000, LAN-visible. |
| `npm run build` | Production build into `dist/`. |
| `npm run preview` | Serves `dist/` over HTTPS on port 4173. |
| `tools/setup.sh` | Install, generate icons, build. One-shot. |
| `node tools/generate-icons.js` | Regenerate the PNG icons from `icon.svg`. Needs `sharp`. |

## Dev certificates

The dev and preview servers run over HTTPS because the service worker
only registers in a secure context. `localhost` is treated as secure by
browsers, so plain HTTP would do for desktop work. A phone on the LAN
gets no such exemption. It needs HTTPS with a certificate the device
already trusts, which is what mkcert provides.

Generate a certificate that covers localhost and your LAN IP:

```
mkcert -install
mkcert <your-LAN-IP> localhost 127.0.0.1
mkdir -p certs
mv "<your-LAN-IP>+2.pem" certs/cert.pem
mv "<your-LAN-IP>+2-key.pem" certs/key.pem
```

mkcert names its output after the first SAN plus a count of the rest,
which is where the `+2` comes from. The rename is what `vite.config.js`
expects.

`npm run dev` and `npm run preview` throw with these instructions if
either file is missing. `npm run build` does not need them, so builds
work on a machine with no certificates.

`certs/` is gitignored. `certs/key.pem` is a private key. Do not commit
it.

If you cannot install mkcert, `PLAIN_HTTP=1 npm run dev` runs without
TLS. `localhost` remains a secure context, so the service worker still
works. A phone will not register it, because the origin is not secure.
Use that mode for desktop-only work.

## Offline behaviour and the service worker

`public/sw.js` is a template. The `generateSW()` plugin in
`vite.config.js` rewrites it after every build:

1. Replaces the `__PRECACHE_MANIFEST__` sentinel with the real file tree,
   so the precache list cannot drift from the build.
2. Stamps `CACHE_NAME` with a hash of the built file contents.

The hash covers contents rather than filenames because Vite
content-hashes JS and CSS but copies `recipes.json` and the icons
verbatim. A recipe-only change produces identical filenames, so a
name-based hash would leave the old worker installed and the phone
serving stale recipes.

At runtime the worker uses stale-while-revalidate with a 5 second
network timeout. A slow or absent network falls back to the cache
instead of hanging.

**The worker is build-only.** Under `npm run dev`, Vite serves
`public/sw.js` verbatim, so the sentinel is still a string where an
array is expected and the worker fails to install. There is no offline
behaviour in dev, by design. Precaching during hot reload produces stale
results that look like your edit did not apply.

Test offline from a build:

```
npm run build
npm run preview
```

## Install as an offline app on Android

This is the route that works. It produces a real installed app, not a
bookmark, and it runs with no network.

1. Get the dev or preview server running over HTTPS on a machine that
   stays awake, following [Dev certificates](#dev-certificates). Note
   the LAN IP.

2. Install mkcert's CA on the phone.

   - On the server, find the CA directory with `mkcert -CAROOT`. If
     mkcert is not installed on the server, the default location on
     Linux is `~/.local/share/mkcert/`. The file is `rootCA.pem`.
   - Copy it to the phone and rename it to `rootCA.crt`. Android keys
     off the extension.
   - Android 11 and newer: Settings, Security, More security settings,
     Encryption and credentials, Install a certificate, CA certificate.
     Accept the warning about monitoring.
   - Android 10 and older: Settings, Security, Encryption and
     credentials, Install from storage.
   - OEM skins move these around. Searching settings for "certificate"
     is faster than hunting.
   - Restart Chrome afterwards.

3. On the phone, open `https://<your-LAN-IP>:3000/`. Confirm a real
   padlock with no warning. If Chrome shows a warning page, the CA is
   not trusted yet. Do not click through it. A service worker will not
   register on a broken origin.

4. Chrome menu, Install app. The manifest supplies a name, 192 and 512
   icons, `start_url`, and `display: standalone`, and a service worker
   with a fetch handler is registered, which is the full set Chrome
   needs to build a WebAPK rather than a shortcut.

5. Load each screen once so the precache fills. If you want to watch it
   happen, use `chrome://inspect` with the phone attached by USB.

6. Test it: turn on airplane mode, close Chrome, and launch from the
   home screen icon. The app should render.

7. To update, rebuild on the server, then open the app once while
   online. Stale-while-revalidate swaps in the new copy on the following
   load.

Notes:

- The LAN IP is baked into the certificate. If the server's IP changes,
  the certificate stops matching and the phone shows a warning. Give the
  machine a DHCP reservation.
- To remove the CA later: Settings, Security, Encryption and
  credentials, Trusted credentials, User tab.
- Chrome can evict cached storage when the device runs short of disk.
  The app reinstalls from the server the next time it can reach it.

## Project structure

| Module | Purpose |
|---|---|
| `src/js/router.js` | Hash-based router with `:param` patterns |
| `src/js/app.js` | Route handlers, event binding, header, boot |
| `src/js/views.js` | Recipe list, detail, tracker bar, ferment bar |
| `src/js/ferment.js` | Ferment state, temp log, gravity, nutrients, ICS export |
| `src/js/distill.js` | Distillation run state and equipment profiles |
| `src/js/distill-views.js` | Distillation setup and run screens |
| `src/js/calculator.js` | Dilution and temperature calibration maths |
| `src/js/calculator-views.js` | Calculator UI |
| `src/js/tracker.js` | Ingredient checklist, `sessionStorage` |
| `src/css/style.css` | All styles, custom properties, mobile-first |
| `public/data/recipes.json` | Recipe catalogue |
| `public/sw.js` | Service worker template |
| `public/manifest.json` | PWA manifest |

## State model

All state is client-side. There is no backend and no database, so
nothing syncs between devices.

| Key | Module | Contents |
|---|---|---|
| `stillkickin-ferment` | `ferment.js` | Active ferment: recipe, start date, temp log, gravity, nutrients |
| `stillkickin-distill-run` | `distill.js` | Active run: current step, phase data, timestamps |
| `stillkickin-distill-runs` | `distill.js` | Completed runs |
| `stillkickin-calculator` | `calculator-views.js` | Calculator inputs |
| `stillkickin-tracker-:recipeId` | `tracker.js` | Ingredient checklist, `sessionStorage` |
| `stillkickin-last-temp` | `app.js` | Last logged temperature, pre-fills the start form |

## Routes

| Hash | View |
|---|---|
| `#/` | Recipe list |
| `#/runs` | Completed distillation runs |
| `#/calculator` | Dilution and temperature calculator |
| `#/recipe/:id` | Recipe detail, tracker and ferment bar |
| `#/distill/:runId/setup` | Pre-run setup |
| `#/distill/:runId` | Active distillation run |

## Adding content

**A recipe.** Add an object to `public/data/recipes.json`. Required
fields: `id`, `name`, `description`, `targetVolume`, `estimatedAbv`,
`fermentationTime`, `fermentationTemp`, `expectedFG`, `ingredients[]`
with `name` and `amount`, `instructions[]` with `stepNumber`, `title`,
and `detail`, and `tips[]`.

**An equipment profile.** Add an entry to `EQUIPMENT_PROFILES` in
`src/js/distill.js`. Each profile declares element count, voltage
controller, temperature cutoff, plates, sight glass, power defaults, and
a step array whose steps carry attended and unattended flags.

## Hand this to your coding agent

Paste the block below into your agent from the repo root.

```text
You are setting up StillKickin, a vanilla JS PWA on Vite, no framework.
Goal: `npm run dev` serving over trusted HTTPS on the LAN, and proof the
built app works offline.

Constraints:
- Do not add dependencies, a framework, or a backend.
- Do not commit `certs/`. It is gitignored deliberately.
- Do not replace localStorage. All state is client-side by design.
- Do not edit the `__PRECACHE_MANIFEST__` sentinel in `public/sw.js`.
  A Vite plugin replaces it at build time.
- If a step cannot be completed, stop and report. Do not work around it.

Steps:
1. Report `node -v`. Vite 6 needs Node 20 or newer. Stop if lower.
2. Run `npm install`. Report any native build failure verbatim.
3. Ensure `certs/cert.pem` and `certs/key.pem` exist. If not:
   a. `mkdir -p certs`
   b. Report the machine's LAN IP.
   c. `mkcert -install`
   d. `mkcert <LAN-IP> localhost 127.0.0.1`
      Output will be named `<LAN-IP>+2.pem` and `<LAN-IP>+2-key.pem`.
   e. Rename those to `certs/cert.pem` and `certs/key.pem`.
   f. If mkcert is missing, install it via brew, apt, or choco. If that
      fails, stop and tell me. Do not substitute a self-signed cert the
      phone will reject.
4. Run `npm run dev`. Confirm it binds port 3000. Report
   `https://<LAN-IP>:3000/`.
5. Run `npm run build`, then `npm run preview`. Report
   `https://localhost:4173/`.
6. Prove the service worker works, using the preview URL:
   a. DevTools, Application, Service Workers. Confirm one is activated
      with scope `/`.
   b. Cache Storage should hold a bucket named `stillkickin-<hash>`.
      Report the hash you see.
   c. Reload once so the cache fills.
   d. Set Network to Offline and reload. The app must still render.
   Report what you actually observed, including any failure.
7. Report the LAN URL for the phone, then walk me through the Android
   section of the README.

Known dead ends, do not spend time on these:
- Opening `dist/index.html` over `file://`. Not a secure context, so no
  service worker, and the app's fetch of `data/recipes.json` is blocked.
- Building a Bubblewrap TWA against the mkcert cert. Android apps do not
  trust user-installed CAs since API 24. Chrome the browser does.
- Expecting a service worker under `npm run dev`. It is build-only by
  design. Offline is a `build` plus `preview` behaviour.
```

## Known dead ends

**Opening `dist/index.html` from disk.** Copying the built files to a
phone or a laptop and double-clicking gets a blank page. Three reasons,
all of them hard platform rules: `file://` is not a secure context, so
no service worker; ES modules do not load over `file://`; and the
`fetch()` for `data/recipes.json` is blocked. Emailing a zip of the
build does not work either, for the same reasons.

**A Bubblewrap TWA against the mkcert certificate.** Android apps,
including TWAs and WebView, stopped trusting user-installed CAs in API
24. Chrome the browser does trust them. So the mkcert route gets you an
installed Chrome PWA and cannot get you a verified TWA. A TWA also needs
`.well-known/assetlinks.json` served from the root of a publicly trusted
domain. Neither is reachable without real hosting.

**Expecting a service worker under `npm run dev`.** Covered above. It is
build-only by design.

## License

MIT. See `LICENSE`.
