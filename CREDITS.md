# Credits

Everything visible in the scene is generated in code (`main.js`). The project ships no image, model, audio or font files.

| What | Source | Licence |
|---|---|---|
| Terrain, dunes, mountains, pond basin | procedural (simplex noise in JS + GLSL) | self-made |
| Date palms (trunks, fronds), grass tufts, rocks, lanterns | procedural geometry | self-made |
| Frond and bark textures | drawn at runtime on a `<canvas>` | self-made |
| Water, sand, clouds, night sky, stars, moon shaders | hand-written GLSL | self-made |
| Simplex noise GLSL | after Ashima Arts / Stefan Gustavson (webgl-noise) | MIT |
| three.js r170 + addons (Sky, Reflector, OrbitControls, EffectComposer, UnrealBloomPass, OutputPass, BufferGeometryUtils) | loaded from the jsDelivr CDN | MIT |

The reference video in `ref/` was used only to compare the look. None of its code or assets were used, and it is not part of the scene.
