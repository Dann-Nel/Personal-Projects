# Roofline

3v3 arena shooter that runs in the browser on PC and phone from one link. Three.js 0.187.0 from jsDelivr (import map in `index.html`), plain ES modules, no build step and no npm dependencies.

## Commands
Run from `roofline/`:
- Play: `npm start`, then open http://localhost:8080. On Windows, if `python3` is missing: `py -m http.server 8080`. Opening `index.html` as a file does not work.
- Test the rules: `npm test`. It plays whole matches without a browser and must pass before every commit.
- The tests see no graphics. After a visual change, load the game at 1280x720 and at 844x390 with touch, look at a screenshot, and check the console for errors.

## Where things are
- `sim.js`: map, movement, bots, classes, damage, match rules. No DOM and no three.js, so the tests can run it. It emits events and never draws.
- `game.js`: input, camera, HUD, sound, effects. Draws what `sim.js` reports. Rules never go here.
- `world.js`: town, asset loading (`loadArt`), figures, first-person view.
- `people.js`: moves the operators' bones. `materials.js`: surface shaders. `shade.js`: kept shadows. `post.js`: screen effects.

## Conventions
- A new rule goes in `sim.js` with an assert in `sim.test.js`.
- `lite` means touch devices: smaller textures, fewer parts. Every new visual needs a `lite` cost that a phone can carry.
- Every control needs a keyboard/mouse and a touch version.
- Respect `prefers-reduced-motion` (`calm` in `game.js`) for camera tilt and shake.
- The game is also hosted as a Claude artifact, whose rules block requests to other sites and `fetch` of blob URLs. Keep the plain-image texture loader in `loadArt`, and use relative paths for assets.
- Names, characters, map and art are original. Do not copy another game's.

## Assets
- Models: Blender 5 scripts in `tools/` write `assets/models/*.glb`. Change the script and rebuild. Never edit a `.glb` by hand.
- Run a script with `blender -b -P tools/<name>.py -- <arguments>`. The first lines of each script give its arguments.
- Build order: `gun.py` and `pack.py`, then `arms.py`, because the gloves are closed around `rifle.glb` and `gear.glb`. `crew.py` (one class per run) and `house.py` stand alone.
- `crew.py` and `arms.py` need the CC0 MakeHuman files from the npm package `ara3d-data` 1.4.0 (`package/assets`). Keep them out of the repository.
- Scripts model in metres: x right, y forwards, z up. The export turns that into y up, -z forwards.
- Keep the operators' bone names and joint positions, or the animation in `people.js` breaks.
- Character sheets come from Figma: `tools/sheets/<class>.png`.
- After a rebuild, compare file size and triangle count with the old model. Phones download all of it.

## Live tools
- Blender: the `mcp-for-blender` plugin drives a Blender that is open on the same computer. In Blender: N panel > MCP for Blender > Connect to MCP server.
- Unreal: any Unreal version is a separate project outside this repository, with its own `.uproject` and `.mcp.json`. It may read `assets/models` and `sim.js`. It never writes here.
