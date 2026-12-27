# StillKickin — agent notes

Contributor and developer documentation lives in `README.md`.  Read that
first.  This file holds only the conventions that are specific to this
codebase.

## Quick Reference

- **Dev:** `npm run dev` (HTTPS on :3000, LAN-visible)
- **Build:** `npm run build` → `dist/`
- **Preview:** `npm run preview` (HTTPS on :4173)
- **Tools:** `tools/dev.sh`, `tools/build.sh`, `tools/setup.sh`
- **Icons:** `node tools/generate-icons.js` (requires sharp)

`npm run dev` and `npm run preview` need local TLS certificates in
`certs/`.  `npm run build` does not.  See the README section
"Dev certificates".

## Architecture

| Module | Purpose |
|---|---|
| `src/js/router.js` | Hash-based client-side router with `:param` patterns |
| `src/js/app.js` | Route handlers, event binding, header management, boot |
| `src/js/views.js` | List, detail, tracker, ferment bar, and start button DOM rendering |
| `src/js/ferment.js` | Ferment state (start/stop, temp logging, gravity, nutrients, ICS calendar) |
| `src/js/distill.js` | Distillation run state (equipment profiles, step flow, run lifecycle) |
| `src/js/distill-views.js` | Distillation UI (setup page, run screen, bottom bar, runs list) |
| `src/js/calculator.js` | Spirit dilution and temperature calibration maths |
| `src/js/calculator-views.js` | Calculator UI |
| `src/js/tracker.js` | Ingredient checklist with sessionStorage persistence |
| `src/js/firebase.js` | Firebase Auth (`auth`, `googleProvider`) + named Firestore (`db`) init |
| `src/js/library.js` | Community Library Firestore CRUD, Auth helpers, local saved recipes/setups |
| `src/js/library-views.js` | Library browse/filter, Setup Detail view, progressive Add/Edit forms |
| `src/css/style.css` | All styles — single file, CSS custom properties, mobile-first |
| `public/data/recipes.json` | Recipe catalogue (source of truth for wash instructions) |
| `public/sw.js` | Service worker (offline cache) |
| `public/manifest.json` | PWA manifest |

## State Model

All state is client-side in `localStorage` (tracker uses `sessionStorage`). No backend, no database.

| Key | Module | Contents |
|---|---|---|
| `stillkickin-ferment` | `ferment.js` | Active ferment: recipe ref, start date, temp log, gravity, nutrients |
| `stillkickin-distill-run` | `distill.js` | Active distillation run: current step, phase data, timestamps |
| `stillkickin-distill-runs` | `distill.js` | Archived (completed) distillation runs |
| `stillkickin-calculator` | `calculator-views.js` | Calculator inputs |
| `stillkickin-tracker-:recipeId` | `tracker.js` | Per-recipe ingredient checklist state (sessionStorage) |
| `stillkickin-last-temp` | `app.js` | Last logged temperature (pre-fills start form) |
| `stillkickin-saved-recipes` | `library.js` | Community wash recipes installed locally for offline use |
| `stillkickin-saved-setups` | `library.js` | Community equipment setups installed locally for offline use |

## Route Map

| Hash | View | Source |
|---|---|---|
| `#/` | Wash recipe list + nav tabs | `views.js:renderList()` |
| `#/runs` | Archived distillation runs (+ New run handled in-page) | `distill-views.js:renderRunsList()` |
| `#/calculator` | Spirit dilution and temperature calibration | `calculator-views.js:renderCalculator()` |
| `#/recipe/:id` | Recipe detail + tracker/ferment bar | `views.js:renderDetail()` |
| `#/distill/:runId/setup` | Pre-run setup form (also the target for + New run) | `distill-views.js:renderSetupPage()` |
| `#/distill/:runId` | Active distillation screen | `distill-views.js:renderDistillScreen()` |
| `#/library` | Built-in & community Library (Recipes + Setups) | `library-views.js:renderLibraryPage()` |
| `#/setup/:id` | Equipment setup detail, specs, checklist & run sheet | `library-views.js:renderSetupDetail()` |
| `#/library/recipe/new`, `#/library/recipe/:id/edit` | Add/edit community wash recipe (author-only) | `library-views.js:renderRecipeForm()` |
| `#/library/setup/new`, `#/library/setup/:id/edit` | Add/edit community equipment setup (author-only) | `library-views.js:renderSetupForm()` |

## Equipment Profiles

Defined in `distill.js` as `EQUIPMENT_PROFILES`. Each profile specifies:
element count, voltage controller, temp cutoff, plates, sight glass,
power defaults, and a step array with attended/unattended flags.

Currently one profile: `digiboil-reflux` (DigiBoil + AlcoEngine Reflux).

## Code Style

- Vanilla JS — no framework, no TypeScript
- ES modules with named exports
- `const` preferred; `let` only for reassignment
- Event handlers use `data-action` attributes + event delegation (no inline `onclick`)
- `AbortController` for cleaning up event listeners on re-render
- localStorage directly — no wrapper library
- CSS: custom properties in `:root`, mobile-first breakpoints

## Service worker

`public/sw.js` is a template, not the final artefact.  The `generateSW()`
plugin in `vite.config.js` rewrites it after every build, injecting the
precache manifest and stamping `CACHE_NAME` with a content hash.

- Do not edit the `__PRECACHE_MANIFEST__` sentinel.
- The worker is build-only.  `npm run dev` serves the unrewritten
  template, so there is no offline behaviour in dev by design.
- Changing caching behaviour means reading the plugin in
  `vite.config.js` first.

## Google AI Studio & Firebase Deploy

- **Live URL:** `https://stillkickin.ai.studio/` (Google AI Studio free Starter Tier)
- **AI Studio workspace:** `https://aistudio.google.com/apps/ca5aa60d-59a2-43eb-91f9-8608ab1f40a1`
- **Firebase project / DB:** `xenon-operand-740px` / named Firestore database `ai-studio-stillkickin-ca5aa60d-59a2-43eb-91f9-8608ab1f40a1` (`firebase-applet-config.json`, `firestore.rules`)
- **Pre-approved deploy workflow (Adam, 2026-12-27):** For StillKickin changes, push directly to `adzfree/stillkickin` `main` and upload/republish to the AI Studio workspace (`stillkickin.ai.studio`) without stopping to prompt first.
- **How to deploy cleanly without wiping Git history:** Never use AI Studio's "Force push to `adzfree/stillkickin`". Instead, build and push to GitHub `main` locally, create a tracked-files archive (`git archive --format=zip HEAD`), upload it in AI Studio Code view (`+` -> `Upload Zip file` -> `Save`), and click `Publish` -> `Republish` -> `Continue with free URL` -> `Publish your app`.

## Session Handoff

Use `/session-handoff` when context degrades (signals: re-reading files
already seen, fix-for-fix loops, forgetting earlier rules, wrong variable
names). Writes `.session/checkpoint.json`. Use `/session-pickup` in a
fresh session to resume. Never conflate with compact.

The checkpoint is transient — it gets overwritten every handoff. Feature
plans belong in the project's issue tracker, not the checkpoint.
