# Decision log

Each entry: what was decided, and the one thing that would reverse it.

## D1 — No game engine; TypeScript to a 2D canvas
Godot was the starting assumption. The game has no scenes, sprites, physics or
camera rig an engine would supply. Godot's web export carries ~6 MB of engine
WASM before any game code, is limited to the Compatibility renderer (no WebGPU
yet), and has hosting friction around the COOP/COEP headers threaded builds
need. **Reverses if:** the game becomes a native store title and web stops
being the acquisition channel.

## D2 — Canvas, not SVG
SVG prototypes hit a ceiling. Canvas carries graded skies, animated water with
specular glints, parallax tinting, light shafts and hour-dependent shadows
without a node count that stalls on a phone. **Reverses if:** nothing; SVG was
tested and lost.

## D3 — Characters are code rigs, never files
Required by The Void: adopted villagers do not exist until another player's
game invents them. Any per-character sprite sheet or mesh makes the central
multiplayer feature impossible. **Reverses if:** The Void is cut, which it
should not be — it is the only reason to open the app tomorrow.

## D4 — Deterministic simulation from the first commit
Buys playable share links, the daily island and frame-exact trailer capture.
Cheap now, painful to retrofit. **Reverses if:** never.

## D5 — 3D is for environments only, baked to 2D
Environments are finite (5 locations, ~20 structures) and worth modelling in
Blender, rendered from one fixed camera to flat PNGs. **Reverses if:** the
sprite budget blows past 700 KB packed.

## D6 — Hybrid monetization, not ads alone
Rewarded video at ~$3–6 blended eCPM will pay for hosting, not for time. The
case rests on a remove-ads purchase and cosmetics, with the web build acting
as marketing. **Reverses if:** share rate per session exceeds ~10%, which
would make pure ad scale plausible.

## Open
- Is the player an unseen force or an avatar walking the island? Side-scrolling
  navigation makes them a seventh person, which cuts against the experiment framing.
- How many sector structures? Twenty is the current count and the only
  hand-authored art in the game.
