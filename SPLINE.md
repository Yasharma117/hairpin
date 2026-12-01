# Spline for Hairpin: what exists, what it can do, where it fits

Research of 1 December 2026, for the realism branch. Claims are sourced. "Unverified" means we didn't confirm it ourselves.

## Verdict

**Use Spline as a modelling tool, not as Hairpin's engine.**

- **Model hero objects in Spline.** The taxi, the truck, the chai stall, the pineapple stand. Export them as GLB, and Hairpin's three.js loads them. `14-real-climb` already takes `?taxi=model.glb`.
- **Don't replace the renderer with Spline's runtime.** The runtime bundles its own three.js (r185, about 500–900 KB gzipped). Running it inside Hairpin means two engines on one page. And no direct camera control: only zoom, or events and states. Hairpin's camera follows the taxi along the road, so that's a deal-breaker.
- **There's no precedent for this kind of scene.** We found no realistic Spline scene with night driving, headlights, rain or long camera paths. Spline's strongest work is product heroes and stylized dioramas.
- **The browser's realism ceiling is elsewhere.** Today it's Gaussian splats (Spark 2.0) plus custom three.js/WebGPU, not Spline.

## The Spline MCP: an agent can now author Spline scenes

Spline V2 (20–21 August 2026) shipped an **official MCP server**. Claude Code, Cursor and others can drive a live Spline editor: create objects, materials, lights, cameras and interactions, generate 3D models, take screenshots and publish exports.

- **Hosted:** `https://mcp.spline.design/mcp` (OAuth with your Spline account). For Claude Code on your machine:
  `claude mcp add --transport http --scope user spline https://mcp.spline.design/mcp`
- **Desktop:** runs inside the Spline app (macOS or Windows) on `127.0.0.1`, with no token.
- **Registry listing:** `design.spline/mcp` v0.1.1, published 2026-11-25, 48 tools. Among them: `3d_run_code`, `3d_get_objects`, `3d_generate_3d_model`, `3d_take_screenshot`, `3d_set_view`, `3d_publish_export` (public URL, embed, or React/Next/Vanilla/three.js/r3f code), and version list and restore.
- **How authoring works:** `3d_run_code` runs Spline's **undocumented editor DSL**. The agent learns it at runtime from `3d_load_skill("authoring-guide")` and checks its work with screenshots.
- **Limits:**
  - daily call quotas by plan
  - desktop calls time out at about 60 s, and only one editor connection at a time
  - the hosted server can't read local files
  - version restore needs a paid plan
  - the docs don't mention importing GLB or splats through MCP
- **Maturity:** v0.1.x. The companion plugin repo `splinetool/spline-skills` (MIT) had about 2 stars and 13 commits.
- **Not in the claude.ai connector directory** as of this writing, so it can't be attached to a cloud session from claude.ai. Use it from Claude Code on your own machine.

**Community servers aren't worth using:**
- `aydinfer/spline-mcp-server` is archived. Its own README says about 130 of its tools call REST endpoints that don't exist.
- `spline-mcp` on PyPI only generates code and downloads scenes.

**There's still no public REST or scene-authoring API,** and the `.splinecode` format is undocumented.

Sources:
- https://docs.spline.design/generate/spline-mcp-server
- https://registry.modelcontextprotocol.io/v0/servers?search=spline
- https://github.com/splinetool/spline-skills
- https://spline.design/blog/spline-v2
- https://spline.design/changelog/introducing-spline-v2
- https://github.com/aydinfer/spline-mcp-server
- https://pypi.org/project/spline-mcp/

## What survives each export

| Route | Keeps | Loses |
|---|---|---|
| **GLB / glTF** (textures need Pro or Max) | Geometry, the colour layer, basic textures, timeline animation of position, rotation and scale | All material layers; environment, lighting and fog; post-processing; physics; states, events and variables |
| **`@splinetool/loader`** (`.splinecode` → three.js objects; three ≥0.150, so 0.160 works) | Scene graph, geometry, materials | Post-processing, events, animations; glass only partly |
| **Code export** (Vanilla, three.js, React, Next, r3f) | Animations and events, but only in the Vanilla and React exports | Interactions in the three.js and r3f exports |
| **USDZ** (Pro or Max) | Colour, basic textures | Animation, lighting, material layers |

For Hairpin, materials are rebuilt in three.js anyway (the lighting model lives in code), so **GLB losing material layers costs little**. The geometry is what we want from Spline.

Sources:
- https://docs.spline.design/exporting-your-scene/files/exporting-as-gtlf-glb.md
- https://cdn.jsdelivr.net/npm/@splinetool/loader/README.md
- https://docs.spline.design/exporting-your-scene/web/exporting-as-code.md

## Spline's runtime (if we ever embed a Spline scene)

**`@splinetool/runtime` 2.0.225** (2026-11-27) runs on WebGPU by default, with WebGL as a fallback. Its API:
- `findObjectByName`, `setVariable(s)`, `emitEvent`, `addEventListener`
- `setZoom`
- added in 2.x: `createObject`, `cloneObject`, `removeObject`
- `createCustomMaterial`, which takes TSL only (WebGPU) and doesn't get Spline's own image-based lighting

**No camera position or rotation API.** Also:
- scene files aren't forward-compatible: re-exporting a scene means upgrading the runtime too
- Spline's docs advise no more than three embeds per page
- the watermark is baked in by plan

Sources:
- https://www.npmjs.com/package/@splinetool/runtime
- https://docs.spline.design/interaction-states-events-and-actions/code-tab
- https://github.com/splinetool/react-spline/issues/240

## Realism features in Spline V2

- PBR with image-based lighting and an HDR pipeline
- `.hdr` skyboxes and a physical sky
- soft shadows and ambient occlusion
- screen-space reflections (WebGPU only) and planar mirrors
- height fog
- no path tracing

**Gaussian splats:**
- `.ply` import only
- splats don't receive light or shadow and don't work with fog
- mobile support is "experimental"

That rules splats out for a night scene lit by headlights. Sources: https://docs.spline.design/designing-in-3-d/scenes/3d-gaussian-splatting and the V2 blog above.

**Spline AI** does text- or image-to-3D (Hunyuan3D, Trellis 2 or Meshy back ends, with PBR maps). It needs a paid plan plus AI credits, and can be called through MCP as `3d_generate_3d_model`. It's worth a try for the *props* (the kettle, glass jars, pineapple baskets, the dented bucket), not for the hero taxi. Source: https://docs.spline.design/generate/ai-3d-generation

## Explorations worth looking at

- **Spline's own showcase:** https://spline.design/examples. See the Hasselblad on the Moon, the Mars Rover, and the wind turbine. All are premium product renders.
- **Community realism:**
  - "Photoreal Earth": https://community.spline.design/file/6ce0b8f7-face-404d-8490-72a8570a88dc
  - a texture study: https://community.spline.design/file/85fa528f-db6d-4793-979b-8056c0b9a370
  - Both are single objects on black, which is where Spline looks most real.
- **Award sites built with Spline:** all stylized. For example, Three Dimensions (Awwwards Honorable Mention): https://awwwards.com/sites/three-dimensions
- **The current ceiling without Spline** (for comparison):
  - Lusion's car demo: https://exp-gemini.lusion.co
  - a three.js/WebGPU Porsche game with rain, wet roads and motion blur: https://discourse.threejs.org/t/porsche-driving-experience-game-realistic-graphics-free/94961
  - Slow Roads: https://slowroads.io
  - **Spark 2.0** Gaussian splats in three.js, MIT, needs three r180+: https://github.com/sparkjsdev/spark

## Recommended pipeline

1. **Taxi and truck:** model them in Spline by hand, or have an agent drive the Spline MCP. Export GLB and load it in `14-real-climb` with `?taxi=…`. Materials and lights stay in Hairpin's code.
2. **Places:** scan them with a phone as Gaussian splats and render them with Spark, after upgrading three for this branch. Mesh proxies for collision and shadows come from the same scan.
3. **Props:** generate them with Spline AI or scan them. Same GLB route.
4. **Hairpin stays the engine:** one renderer, the camera along the road, the held inputs, the sound.
