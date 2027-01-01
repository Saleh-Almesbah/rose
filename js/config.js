// =============================================================================
//  ALL THE SETTINGS YOU MIGHT WANT TO CHANGE LIVE IN THIS FILE.
//  Edit, save, commit. There is no build step.
// =============================================================================

export const CONFIG = {
  // --- Words -----------------------------------------------------------------
  // The flowers, stems and leaves are made only of these. They are mixed evenly.
  words: ['ليلى', 'للوش'],

  // --- Roses -----------------------------------------------------------------
  // One entry per flower, so ROSE COUNT = the number of lines here.
  // (Keep it between 1 and 9: the shader reserves space for 9.)
  //   pos     where the flower head is: [left/right, height, back/front]
  //   face    the direction the flower looks at (same axes)
  //   size    overall size
  //   open    1 = fully open, about 0.4 = half-open bud
  //   petals  number of petals
  //   color   a name from `palettes` below
  // The FIRST rose is the hero and always blooms last.
  roses: [
    { pos: [ 0.02,  0.02,  0.90], face: [ 0.03, 0.62,  0.79], size: 0.74, open: 1.00, petals: 28, color: 'red' },
    { pos: [-0.98,  0.20,  0.20], face: [-0.62, 0.62,  0.50], size: 0.59, open: 0.96, petals: 23, color: 'peach' },
    { pos: [ 1.00,  0.14,  0.22], face: [ 0.64, 0.58,  0.52], size: 0.59, open: 1.00, petals: 23, color: 'hotPink' },
    { pos: [-0.56,  0.98,  0.14], face: [-0.44, 0.74,  0.54], size: 0.59, open: 1.00, petals: 23, color: 'magenta' },
    { pos: [ 0.57,  0.92,  0.20], face: [ 0.42, 0.70,  0.60], size: 0.60, open: 0.94, petals: 23, color: 'blush' },
    { pos: [-0.60,  0.40, -0.84], face: [-0.44, 0.62, -0.66], size: 0.61, open: 1.00, petals: 23, color: 'crimson' },
    { pos: [ 0.62,  0.30, -0.82], face: [ 0.46, 0.58, -0.68], size: 0.61, open: 0.96, petals: 23, color: 'rosewood' },
    { pos: [ 0.03,  1.50, -0.12], face: [ 0.04, 0.98,  0.14], size: 0.50, open: 0.50, petals: 16, color: 'pinkBud' },
    { pos: [ 0.96,  0.98, -0.44], face: [ 0.46, 0.88, -0.06], size: 0.44, open: 0.44, petals: 14, color: 'redBud' },
  ],

  // --- Colors ----------------------------------------------------------------
  // [ deep folds and center , main color , petal edges ]
  palettes: {
    crimson:  ['#2c0109', '#a80a26', '#ee4a5e'],
    red:      ['#3a0206', '#d0101f', '#ff6a62'],
    hotPink:  ['#4d021c', '#fb2c74', '#ff9abb'],
    blush:    ['#6b0e2e', '#f2648f', '#ffc2d1'],
    magenta:  ['#3c0322', '#cc1a6c', '#f772b0'],
    peach:    ['#661309', '#f8785a', '#ffcaac'],
    rosewood: ['#360212', '#c41644', '#fb7390'],
    pinkBud:  ['#4a081f', '#f04a80', '#ffa6c0'],
    redBud:   ['#3a0208', '#c80f2a', '#ff6470'],
  },
  // Each leaf picks one of these: [ shade , main green , edge ]
  greens: [
    ['#04170a', '#14602c', '#6cc46a'],
    ['#061d0c', '#1f7a38', '#8fd77a'],
    ['#03160f', '#0f5a3a', '#5fc08a'],
    ['#0a1f08', '#3a8430', '#b0e07c'],
  ],
  infinityColors: ['#ff9dbd', '#e9cf94'], // soft pink, pale gold

  // --- Word density and size ---------------------------------------------------
  density: 1.0,       // 1 = normal. 0.7 = airier and faster, 1.3 = denser and heavier
  wordSize: 1.0,      // makes every word bigger or smaller
  underlayer: true,   // tiny dim words between the big ones, gives the petals body
  leaves: 26,         // leaves on the stems (each flower also gets 5 small sepals)

  // --- Glow and hologram feel --------------------------------------------------
  glow: 0.72,         // soft halo around the letters. 0 = none, above 1 gets foggy
  brightness: 1.0,
  shimmer: 0.07,      // tiny brightness flicker per word. 0 = off
  scanSweep: 0.16,    // strength of the faint light band that travels up. 0 = off

  // --- Infinity symbols in the background --------------------------------------
  infinityCount: 30,       // on a portrait phone; wide screens get a few more
  infinityBrightness: 0.30,

  // --- Hologram ----------------------------------------------------------------
  float: 1.0,         // how far the words hover off the petals. 0 = lying flat, 2 = loose cloud
  seeThrough: 0.34,   // brightness of the words behind the front petals. 0 = solid flowers
  holoTint: 0.45,     // cool blue-violet shimmer on the edges. 0 = pure flower colors
  scanLines: 0.22,    // fine projector lines. 0 = off
  projector: 1.0,     // rings of words and light under the bouquet. 0 = off
  projectorColors: ['#12304a', '#6fb7ff', '#e6d2ff'],

  // --- Life --------------------------------------------------------------------
  liveliness: 1.0,    // weight and wind: how much it trails, springs and gusts. 0 = off
  petalFall: 1.0,     // loose petals. 0 = none, 2 = twice as many
  idlePetals: 0.4,    // petals per second when nobody touches it
  petalSize: 1.0,     // size of the loose petals
  sparkle: 0.8,       // words that glint like dew. 0 = off

  // --- Opening screen ----------------------------------------------------------
  tapNote: 'شكلة اعجبج مادام دشيتي مرة ثانية ;)', // the tiny line under "tap". '' = none

  // --- Music -------------------------------------------------------------------
  // The echo and the loudness are part of assets/song.mp3 itself, because iPhones
  // ignore the number below and only follow their own volume buttons.
  musicVolume: 1,          // computers and Android: 0.5 = half. 0 = no music at all, anywhere

  // --- Speeds ------------------------------------------------------------------
  introSpeed: 1.0,         // 1 = about 9 seconds. 1.2 = faster
  rotateSpeed: 0.10,       // idle rotation, radians per second (0.10 = one turn a minute)
  sway: 1.0,               // idle sway and breathing. 0 = still
  resumeRotationAfter: 3,  // seconds after you let go

  // --- Camera ------------------------------------------------------------------
  startTilt: 0.24,         // how far above the bouquet we look from (radians)
  minTilt: -0.12,
  maxTilt: 0.95,
  zoomIn: 0.30,            // closest zoom, as a fraction of the normal distance
  zoomOut: 1.35,           // farthest zoom

  // --- Performance -------------------------------------------------------------
  maxPixelRatio: 2,        // iPhones report 3. 2 looks the same and is far cheaper
  minPixelRatio: 1.25,     // never go blurrier than this when frames are slow
};
