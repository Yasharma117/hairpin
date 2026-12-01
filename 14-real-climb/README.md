# Realism study 01 · The climb

The first test of a photoreal direction for Hairpin: the taxi climbing a hairpin stretch of NH 6 at night, in drizzle, with the cloud coming down. It's a standalone page. The pixel piece (`/index.html`, `shared/`) is untouched; this folder only *reads* `shared/vendor/` (three.js 0.160 and the addons added for it) and `shared/fonts.css`.

**Run it:** serve the repository root (`python3 -m http.server 8000`) and open `http://localhost:8000/14-real-climb/`.

| Input | What it does |
|---|---|
| Hold (mouse, touch, Space) | Go faster. The driver still brakes for the hairpins: the speed is limited by the curvature ahead. |
| Drag | Look round the taxi (chase camera). |
| C, or the buttons | Chase / Film (roadside and over-the-bend shots, letterboxed) / Bonnet. |
| M | Sound on or off (engine through four gears, tyres on wet tar, wind). |
| R | Drizzle on or off. |

| Query | |
|---|---|
| `?q=low` | Lighter build: fewer pines and grass, no MSAA, smaller shadow maps. |
| `?cam=film&s=330` | Start camera, and start this many metres up the road. |
| `?still` | Settle the shot, render once and freeze, for repeatable stills. |
| `?exposure=1.4` | Tone-mapping exposure (default 1.2). |
| `?taxi=model.glb&taxiRot=90` | Swap the code-built body for a modelled one (scaled to 3.45 m, nose to +x). Lights, wheels and driving stay. This is the door for a Spline-made or scanned taxi; see [../SPLINE.md](../SPLINE.md). |

## What makes it read as real

- **Light behaves like light.** Physically based materials, ACES tone mapping and HDR rendering with 4× MSAA. The headlights are spotlights in candela with a **low-beam light cookie**: a sharp horizontal cut-off, a kerb-side step-up on the left (India drives on the left), and only about 5% of the light aimed at the foreground, so the road at your bumper doesn't burn out. Signs, parapets and the cut face light up more than the tar, as they do on a real road.
- **Things you only see in light.** Mist and drizzle are lit only where a beam or the chai shack's bulb falls on them. The visible light cones fade when you look straight down them.
- **The road is cut into the hill.** The route is built from curvature, so each hairpin builds and releases its steering like a real bend. The road's height follows the hillside, smoothed over 60 m. Then the terrain bends to the road: a drain and a steep laterite cut on the hill side, a fill slope on the valley side. The terrain detail is triplanar, so the cut faces aren't smeared.
- **Wet, worn tar.** Polished tyre tracks, puddles in the ruts and against the edge, ragged patches, cracks, crumbling edges into red soil, and worn NH markings (3 m dashes every 7.5 m).
- **This road and no other.** Black-and-yellow parapets on the drop (continuous round the hairpins), NH 6 kilometre stones counting down to Shillong, hairpin warnings and chevrons, poles with sagging wires, Khasi pines with their crowns in the upper half, and a chai shack on stilts with one flickering bulb.
- **The taxi:** black clearcoat paint with the yellow roof, yellow commercial plates, chrome trim, bevelled bodywork with tumblehome, tyres turned on a lathe profile, steering, body roll and brake dive on springs, and brake lights that come on when it slows for a bend.
- **The night:** moonlit broken cloud with stars in the gaps, a cloud sea in the valley with village lights glowing under it, far ridges fading into kilometres of haze, an oncoming truck whose lights sweep the hillside, and a whiteout into the cloud at the top before the loop.

Stills (headless software GPU, 1280×720) are in `stills/`.

## What is still placeholder, honestly

- **The taxi and truck are built in code.** They read well at night (silhouette, lamps, reflections) but not in a close daylight look. A modelled or scanned GLB through `?taxi=` is the fix.
- **Pine foliage is alpha cards.** In a headlight close up they read as fronds. Next steps are denser, smaller needle clusters or a scanned tree.
- **The cut faces show fine hatching under grazing headlight.** It is not shadow acne (raising the bias did not change it); it is the detail normal under grazing light. It passes for erosion rills on laterite, but it needs a proper look.
- **No screen-space reflections.** Wet tar shows the lamps' specular, but not mirrored reflections of the lit scene.
- **No people.** Realism makes the passengers the hardest problem. This study avoids it on purpose (night, inside the car).
- **Performance measured only on a software GPU.** There it renders about one frame every few seconds. On a real GPU expect 1–1.5 M triangles and three shadow passes, comfortable on a laptop. `?q=low` is for phones. It needs a real-device pass before anyone calls it done.

## Where it goes next

1. **Scan the real places as Gaussian splats** (a phone with Polycam, Luma or Scaniverse): Jorabat, the Nongpoh stalls, one real hairpin, the Shillong overlook. Render them with Spark 2.0 (World Labs, MIT). Spark needs three r180+, so that means upgrading `shared/vendor` for this branch, which also opens up WebGPU.
2. **A real taxi model.** Have it scanned, or modelled in Blender or Spline, then exported as GLB and loaded through `?taxi=`.
3. **Carry the look to Nongpoh** (rain, lanterns, wet stalls). It's the scene where this lighting model will pay off most.
