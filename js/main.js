import { CONFIG } from './config.js';
import { makeWordAtlas, makeInfinityTexture } from './textures.js';
import { buildBouquet, TIMING } from './bouquet.js';
import { createControls } from './controls.js';

const FONT = 'Bouquet Arabic';
const FOV = 28;
const params = new URLSearchParams(location.search); // ?solo and ?quality are for testing only
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

async function loadThree() {
  try { return await import('three'); }                       // via the import map
  catch { return import('../vendor/three/three.module.js'); } // iOS older than 16.4 has no import maps
}

async function loadFont() {
  // The words must never be drawn before the font is ready. If it can't load at
  // all, the phone's own Arabic font still joins the letters correctly.
  try {
    const sample = CONFIG.words.join(' ');
    await Promise.race([
      document.fonts.load(`700 200px "${FONT}"`, sample),
      new Promise((_, no) => setTimeout(() => no(new Error('font timeout')), 8000)),
    ]);
  } catch { /* fall back to the system font */ }
}

function pickQuality() {
  const forced = params.get('quality');
  const cores = navigator.hardwareConcurrency || 4, memory = navigator.deviceMemory || 4;
  const weak = forced ? forced === 'low' : cores <= 2 || memory <= 2;
  return weak ? { name: 'low', density: 0.72, glow: 0.8, dpr: 1.5, antialias: false }
    : { name: 'high', density: 1, glow: 1, dpr: CONFIG.maxPixelRatio, antialias: true };
}

async function start() {
  const stage = document.getElementById('stage');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const [THREE] = await Promise.all([loadThree(), loadFont()]);
  const quality = pickQuality();
  if (params.has('solo')) {
    const f = CONFIG.roses[+params.get('solo') || 0];
    CONFIG.roses = [{ ...f, pos: [0, 0.2, 0], face: [0, 0.72, 0.7], size: 1 }];
  }

  // ---------------------------------------------------------------- renderer --
  let renderer = null, lost = false, pixelRatio = Math.min(devicePixelRatio || 1, quality.dpr);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.3, 60);

  function createRenderer() {
    if (renderer) { renderer.domElement.remove(); try { renderer.dispose(); } catch { /* already gone */ } }
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.antialias, alpha: false, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 1);
    renderer.sortObjects = true;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { lost = false; resize(true); wake(); });
    stage.appendChild(canvas);
    lost = false;
  }
  createRenderer();

  const atlas = makeWordAtlas(THREE, CONFIG.words, FONT);
  const bouquet = buildBouquet(THREE, CONFIG, atlas, quality, makeInfinityTexture(THREE));
  scene.add(bouquet.group);
  const { uniforms: U, infU } = bouquet;

  // ------------------------------------------------------------------ camera --
  // Find the distance and height at which the whole bouquet fits this screen,
  // from every rotation angle.
  let fit = { dist: 12, y: 0 }, shown = null, width = 0, height = 0;
  function computeFit() {
    const tanV = Math.tan((FOV * Math.PI) / 360), tanH = tanV * (width / height);
    const cp = Math.cos(CONFIG.startTilt), sp = Math.sin(CONFIG.startTilt);
    let dist = 12, y = 0;
    for (let i = 0; i < 24; i++) {
      let mx = 0, top = -1e9, bottom = 1e9;
      for (const [r, h] of bouquet.extent) for (const z of [-r, 0, r]) {
        const x = Math.sqrt(Math.max(0, r * r - z * z)) , Y = h - y;
        const depth = dist - (z * cp + Y * sp), v = (Y * cp - z * sp) / (depth * tanV);
        mx = Math.max(mx, x / (depth * tanH)); top = Math.max(top, v); bottom = Math.min(bottom, v);
      }
      y += ((top + bottom) / 2) * dist * tanV * 0.8;
      dist *= 1 + 0.8 * (Math.max(mx / 0.955, (top - bottom) / 2 / 0.93) - 1);
    }
    fit = { dist, y };
    if (!shown) shown = { ...fit };
  }
  function resize(force) {
    const w = stage.clientWidth || innerWidth, h = stage.clientHeight || innerHeight;
    if (!w || !h || (!force && w === width && h === height)) return;
    const turned = width && (w > h) !== (width > height);
    width = w; height = h;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, true);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    computeFit();
    if (turned) shown = { ...fit };
    infU.uView.value.set(w, h);
    bouquet.infinity.geometry.instanceCount = Math.min(bouquet.infinity.userData.count,
      Math.round(CONFIG.infinityCount * clamp((w * h) / (390 * 760), 0.8, 1.9)));
    draw();
  }

  // ---------------------------------------------------------------- timeline --
  let intro = reduced.matches ? TIMING.end + 1 : 0, idle = 0, fade = reduced.matches ? 0 : 1, replaying = 0;
  function replay() { if (!replaying) replaying = 0.45; }
  const controls = createControls(stage, CONFIG, replay);

  function apply() {
    U.uIntro.value = intro; U.uTime.value = idle;
    bouquet.roseState.forEach((r, i) => {
      const k = clamp((intro - r.bloomAt) / TIMING.bloomLength);
      U.uRose.value[i].x = 1 - Math.pow(1 - k, 1.6);  // petals ease again on their own
    });
    const p = (intro - TIMING.pulse) / 1.4;
    U.uPulse.value = p > 0 && p < 1 ? Math.sin(Math.PI * Math.pow(p, 0.6)) ** 2 : 0;
    U.uBright.value = CONFIG.brightness * fade;
    U.uSway.value = CONFIG.sway * (reduced.matches ? 0.15 : 1) * smooth(5, 9, intro);
    infU.uFade.value = CONFIG.infinityBrightness * (reduced.matches ? fade : 1);

    const s = controls.state;
    const zoomedIn = smooth(1, CONFIG.zoomIn, s.zoom);
    // Zooming in glides toward the flowers rather than the stems.
    const y = shown.y + (0.42 - shown.y) * smooth(0, 0.7, zoomedIn);
    const d = Math.max(shown.dist * s.zoom, 2.75);
    camera.position.set(Math.sin(s.yaw) * Math.cos(s.pitch) * d, y + Math.sin(s.pitch) * d, Math.cos(s.yaw) * Math.cos(s.pitch) * d);
    camera.lookAt(0, y, 0);
    infU.uYaw.value = s.yaw; infU.uPitch.value = s.pitch - CONFIG.startTilt; infU.uZoom.value = 1 / s.zoom;
  }
  function draw() {
    if (lost || !shown) return;
    apply();
    renderer.render(scene, camera);
  }
  function step(dt) {
    idle += dt;
    if (replaying) {
      replaying = Math.max(0, replaying - dt); fade = replaying / 0.45;
      if (!replaying) { intro = reduced.matches ? TIMING.end + 1 : 0; fade = reduced.matches ? 0 : 1; }
    } else {
      intro += dt * CONFIG.introSpeed;
      if (fade < 1) fade = Math.min(1, fade + dt / 1.2);
    }
    const k = 1 - Math.exp(-dt * 6);
    shown.dist += (fit.dist - shown.dist) * k; shown.y += (fit.y - shown.y) * k;
    controls.update(dt, !reduced.matches);
  }

  // --------------------------------------------------------------- main loop --
  // Everything moves by elapsed time. A long gap (locked phone, other app) counts
  // as a tenth of a second at most, so the animation continues where it was.
  let raf = 0, last = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const gap = last ? (now - last) / 1000 : 0; last = now;
    if (stage.clientWidth !== width || stage.clientHeight !== height) resize();
    step(Math.min(gap, 0.1));
    draw();
    adapt(gap);
  }
  function wake() { if (!raf && !document.hidden && !params.has('manual')) { last = 0; raf = requestAnimationFrame(frame); } }
  function sleep() { cancelAnimationFrame(raf); raf = 0; }

  // If frames are slow: lower the resolution step by step, then the word count.
  // Low Power Mode locks Safari to 30 fps; then lowering changes nothing, so the
  // step is undone and we stop trying.
  let times = [], before = 0, wait = 0, settled = false, undo = null;
  function adapt(gap) {
    if (settled || gap <= 0 || gap > 0.25) return;
    if (wait > 0) { wait -= gap; return; }
    times.push(gap); if (times.length < 45) return;
    const typical = times.sort((a, b) => a - b)[22]; times = [];
    if (undo && typical > before * 0.88 && typical < 0.036) { undo(); settled = true; return; }
    undo = null;
    if (typical < 0.0215) return;
    before = typical; wait = 0.3;
    if (pixelRatio > CONFIG.minPixelRatio + 0.01) {
      const old = pixelRatio;
      pixelRatio = Math.max(CONFIG.minPixelRatio, pixelRatio - 0.3); resize(true);
      undo = () => { pixelRatio = old; resize(true); };
    } else if (typical > 0.036) {
      const more = bouquet.wordMeshes.some((m) => m.geometry.instanceCount > m.userData.count * 0.62);
      if (!more) { settled = true; return; }
      for (const m of bouquet.wordMeshes) m.geometry.instanceCount = Math.floor(m.geometry.instanceCount * 0.88);
      U.uGlow.value *= 0.95;
    } else settled = true;
  }

  // ---------------------------------------------------- background and wake-up --
  function onVisible() {
    if (document.hidden) { sleep(); return; }
    controls.release();
    wake();
    // iOS sometimes throws the graphics context away while the phone is locked and
    // never gives it back. Then we simply make a new one; the clock is untouched.
    setTimeout(() => {
      if (document.hidden || !(lost || renderer.getContext().isContextLost())) return;
      createRenderer(); resize(true); wake();
    }, 1200);
  }
  document.addEventListener('visibilitychange', onVisible);
  addEventListener('pageshow', onVisible);
  addEventListener('pagehide', sleep);
  addEventListener('resize', () => resize());
  addEventListener('orientationchange', () => setTimeout(() => resize(), 250));
  if (window.visualViewport) visualViewport.addEventListener('resize', () => resize());

  resize(true);
  document.documentElement.classList.add('running');
  wake();

  // Used by the automated screenshots. Harmless otherwise.
  window.__bouquet = {
    words: bouquet.totalWords, quality: quality.name, renderer: () => renderer, controls, U,
    info: () => ({ intro, idle, pixelRatio, fit, settled, lost, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    seek(t, view = {}) {
      sleep(); intro = t; idle = view.idle ?? t; fade = 1; replaying = 0; shown = { ...fit };
      for (const o of [controls.state, controls.goal]) Object.assign(o, { yaw: view.yaw ?? 0, pitch: view.pitch ?? CONFIG.startTilt, zoom: view.zoom ?? 1 });
      draw(); renderer.getContext().finish();
    },
    play: wake, replay,
  };
}

start().catch((error) => {
  console.warn('3D is not available, showing the still picture instead.', error);
  document.documentElement.classList.add('fallback');
});
