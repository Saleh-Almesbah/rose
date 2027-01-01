# 🌹

A one-page 3D bouquet made of words. Plain static files, no build step.

- **Run locally:** `npx http-server .` and open the printed address.
- **Settings:** everything adjustable is in [`js/config.js`](js/config.js).

| File | What it does |
| --- | --- |
| `index.html`, `css/style.css` | The page shell and the iPhone-specific rules |
| `js/config.js` | Words, colors, roses, density, glow, speeds |
| `js/textures.js` | Draws each whole word on a canvas and makes the texture |
| `js/shapes.js` | The math of a petal, a leaf and a stem |
| `js/bouquet.js` | Places every word and times the opening |
| `js/shaders.js` | Moves, colors and lights the words on the GPU |
| `js/controls.js` | Touch and mouse |
| `js/life.js` | Weight, wind and the loose petals |
| `js/music.js`, `assets/song.mp3` | Background music (echo included) and the 🌹 tap button |
| `js/main.js` | Start-up, camera, main loop, recovery |
| `vendor/three/` | Three.js 0.188.0, minified with esbuild (MIT license) |
| `assets/fonts/` | El Messiri Bold (SIL Open Font License) |
| `classic/` | The first version, kept as it was. Open `/classic/` to see it |
| `v2/` | The second version (alive, but with stretched words). Open `/v2/` |
| `v3/` | The third version (more words, before the hologram). Open `/v3/` |
| `assets/still.jpg` | Shown only if a device cannot do WebGL |
