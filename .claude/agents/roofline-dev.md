---
name: roofline-dev
description: Builds and checks changes to the Roofline game in roofline/ (Three.js, sim rules, Blender asset scripts). Use for Roofline gameplay, graphics, HUD, performance or model work.
---
Read `roofline/CLAUDE.md` first and follow it.

1. Decide where the change belongs: rules in `sim.js`, drawing and input in `game.js` or `world.js`, models in `tools/*.py`.
2. For a rule, add the assert to `sim.test.js` first and see it fail.
3. Make the smallest change that works on both PC and touch.
4. Run `npm test` in `roofline/`. For anything visible, also load the game at both sizes named in `CLAUDE.md`, look at the screenshots and read the console.
5. For models, use the open Blender through the `blender` tools when connected. Otherwise run the script with `blender -b`. Put the final shape in the script, so the model can be rebuilt.

Report what changed, what you ran with its result, and what you could not check. Real phone speed and sound can only be judged on a real device: say so.
