# Personal Projects

No game engine or 3D library is used in this repository (no Unity, Unreal, Godot, Three.js or WebGL).

| Path | What it is |
|---|---|
| `anniversary/` | Static site: plain HTML, CSS and JavaScript, no build step, no dependencies |
| `wake-mate/` | Android app: Expo SDK 58, React Native, Expo Router, Supabase. Read `wake-mate/AGENTS.md` first |
| `reports/`, `research_notes/` | Written research, no app code |
| `.claude/skills/` | Vendored design skills. Its WebGL effects are skill assets, not project code |

## Commands

Site, from the repository root:

```bash
python3 -m http.server 8123 -d anniversary                                     # serve at http://127.0.0.1:8123
node --check anniversary/script.js && node --check anniversary/content.js      # syntax check
```

There is no automated test for the site. After a change, open it in a browser, click the envelope (`#envelope`), and check for console errors at 390px and desktop widths.

App, from `wake-mate/`:

```bash
npm install --legacy-peer-deps --no-package-lock   # `npm ci` fails: the lockfile lacks the ESLint packages
npm run typecheck                                  # must pass before a task is done
npx expo export --platform android --output-dir /tmp/wm-dist   # checks that the JS bundle builds
npx expo run:android                               # needs the Android SDK and a device or emulator
service postgresql start && supabase/tests/run.sh  # SQL tests; drops and recreates the local database `wm_test`
```

`npm run lint` is not set up yet (see `wake-mate/README.md`).

## Site conventions

- Text, names, dates and media lists go in `content.js`. Behaviour goes in `script.js`. Do not hardcode content in `script.js`.
- Stylesheets load in this order: `style.css`, `theme-red.css`, `scenes.css`. `theme-night.css` is an alternative theme and is not linked.
- Draw with inline SVG and CSS. Escape content with `esc()` before putting it in markup.
- Every animation needs a `prefers-reduced-motion` path: a media query in CSS, the `calm` constant in JavaScript.
- Animate `transform` and `opacity`. Cancel every `requestAnimationFrame` loop when its element stops.
- Keep the site out of search engines: leave `noindex`, `robots.txt` and `_headers` in place.

## Asset rules

- Photos: `anniversary/photos/`, JPEG or WebP, longest side at most 1280px, under 350 KB.
- Video: MP4 in `anniversary/photos/`. Audio: MP3 in `anniversary/music/`. Cloudflare Pages rejects files over 25 MiB.
- App icons: `wake-mate/assets/`, referenced from `app.json`. Never edit generated `android/` or `ios/` folders.

## If a game or 3D scene is added

These are starting defaults. Nothing in the repository depends on them yet.

- Put it in its own top-level folder with its own `package.json`. Keep `anniversary/` free of dependencies.
- Export models from Blender as `.glb`: metres, transforms applied, textures at most 1024px, under 2 MB each. Keep `.blend` sources out of any deployed folder.
- Cap device pixel ratio at 2, pause rendering when the tab is hidden or the canvas is off screen, and dispose geometries, materials and textures on teardown.
- Use the `web-scene-dev` agent for this work.
- Add an engine's MCP server only once that engine's project exists here.
