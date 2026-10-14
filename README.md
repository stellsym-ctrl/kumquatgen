# The Kumquat Generation

A 2D social simulation for the browser. Walk a side-scrolling island, make
decisions about six villagers who mostly cannot stand each other, and exile
the worst of them into a pool other players adopt from.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # determinism guarantees
npm run build && npm run size   # bundle + budget check
```

## Layout

```
src/core/     rng, fixed-timestep loop, the ?capture contract
src/sim/      traits on four axes, relationships, the Burn Book, the director
src/render/   palettes, terrain, the character rig, scene composition
src/ui/       hud, decision cards, the evening group-chat report
src/net/      The Void (Supabase)
src/content/  traits, templates, chat lines — data, not code
tools/blender/  batch-render props to flat sprites at a fixed angle
tools/capture/  step the sim frame by frame into a vertical trailer
art/          .blend sources, rendered PNGs, packed atlas
```

## The art pipeline

Environments are a finite set and worth modelling properly. Characters are an
unbounded set by design and stay procedural.

```
AI mesh gen ──▶ Blender (lighting, fixed camera) ──▶ art/out/*.png ──▶ atlas
                                                        │
character rig (code, no files) ─────────────────────────┴──▶ canvas
```

```bash
blender --background art/blend/props.blend --python tools/blender/render_props.py
npm run atlas
```

## Capture

Determinism means a trailer can be rendered out of the game rather than
screen-recorded.

```bash
npm run dev
npm run capture    # 1080x1350 mp4 into captures/
```

See `CLAUDE.md` for the rules that keep this shippable.
