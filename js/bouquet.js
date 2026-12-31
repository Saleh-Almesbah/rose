// Lays out every word: which petal, leaf or stem it sits on, how big it is,
// what color it is and when it lands.
import { petalOpen, petalPoint, leafPoint, leafWidth } from './shapes.js';
import * as SH from './shaders.js';

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const TIE = -1.95; // height where the stems are held together

function random(seed) { // same bouquet every time
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The opening, in seconds. Flower 0 (the hero) is always last.
const TIMING = {
  flight: 1.7,
  stems: 1.5, leaves: 2.5, buds: 2.5,
  bloomStart: 4.6, bloomStep: 0.18, heroBloom: 5.9, bloomLength: 2.5,
  pulse: 8.0, end: 9.2,
};
export { TIMING };

export function buildBouquet(THREE, CONFIG, atlas, quality, infinityTexture) {
  // Two separate dice: `shape` decides petals and leaves, `rnd` decides words.
  // This way every browser grows exactly the same bouquet.
  const rnd = random(20), shape = random(7);
  const V3 = THREE.Vector3;
  const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
  const vary = (c, amount) => { const k = 1 + amount * (rnd() - 0.5); return c.map((x) => clamp(x * k)); };
  const info = atlas.info;
  const density = CONFIG.density * quality.density;
  const sizeBoost = CONFIG.wordSize / Math.sqrt(quality.density);
  const flowers = CONFIG.roses.slice(0, 9);

  // An even mix: every word is used once before any is used again.
  let bag = [];
  const nextWord = () => {
    if (!bag.length) {
      bag = info.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    }
    return bag.pop();
  };

  const EARLY = 0.035; // share of the words that drift around from the very start
  // Where a word waits before it flies in. The first ones are scattered evenly
  // through space, the others sit on three spiral arms and stream in from there.
  const scatter = (early) => {
    const y = mix(-3.0, 2.4, rnd());
    if (early) {
      const a = rnd() * Math.PI * 2, r = 0.2 + 2.6 * Math.sqrt(rnd());
      return [Math.sin(a) * r, y * 1.12, Math.cos(a) * r];
    }
    const arm = Math.floor(rnd() * 3), spread = (rnd() + rnd() + rnd() - 1.5);
    const a = arm * 2.094 + y * 1.25 + spread * 0.55, r = 1.75 + 0.5 * (rnd() - 0.5);
    return [Math.sin(a) * r, y + 0.25 * (rnd() - 0.5), Math.cos(a) * r];
  };

  /**
   * Fill one row on a curved surface with words. NO WORD IS EVER STRETCHED: where
   * there is less room the words get smaller, and where there is more room there
   * are simply more words.
   *   S(a, b)    a point on the surface. The row runs along a, at a fixed b.
   *   sizeAt(q)  word height, given how much room there is across the row
   *   emit(a, id, h, ax, ay)  ax, ay: the step in (a, b) that moves exactly one
   *              card width along the row, and one card height straight up from it
   */
  function fillRow(S, b, from, to, sizeAt, emit) {
    const N = 16, e = 0.01, at = [], arc = [0], room = [];
    for (let j = 0; j <= N; j++) {
      const a = mix(from, to, j / N), p = S(a, b);
      if (j) arc.push(arc[j - 1] + dist(p, at[j - 1]));
      at.push(p); room.push(sizeAt(frame(S, a, b, e).q));
    }
    const length = arc[N];
    const lookup = (x) => { let j = 1; while (j < N && arc[j] < x) j++; return j - 1 + clamp((x - arc[j - 1]) / Math.max(arc[j] - arc[j - 1], 1e-9)); };
    const sizeNear = (x) => { const k = lookup(x), j = Math.min(N - 1, k | 0); return mix(room[j], room[j + 1], k - j); };
    const GAP = 0.13, row = []; let used = 0;
    while (row.length < 200) {
      const id = nextWord();
      let h = sizeNear(used); h = sizeNear(used + info[id].width * h / 2);
      const w = info[id].width * h, over = used + w - length;
      // Take one more word if that lands closer to the edge than stopping here.
      if (over > 0 && row.length && over > length - (used - GAP * h)) { bag.push(id); break; }
      row.push([id, w, h]); used += w + GAP * h;
      if (over > 0) break;
    }
    used -= GAP * row[row.length - 1][2];
    // The whole row grows or shrinks a touch, width and height together. What is
    // still missing after that goes into the spaces between the words.
    const scale = clamp(length / used, 0.4, 1.12), spare = Math.max(0, length - used * scale) / row.length;
    let x = spare / 2;
    for (const [id, w0, h0] of row) {
      const w = w0 * scale, h = h0 * scale, a = mix(from, to, lookup(x + w / 2) / N), f = frame(S, a, b, e);
      const W = info[id].cellW * h, H = info[id].cellH * h;
      emit(a, id, h, [W / f.along, 0], [-H * f.lean / (f.q * f.along), H / f.q]);
      x += w + GAP * h + spare;
    }
  }
  /** Local directions on a surface: speed along a, and b split into sideways lean and true "up". */
  function frame(S, a, b, e) {
    const d = (p, q) => p.map((v, i) => (v - q[i]) / (2 * e));
    const A = d(S(a + e, b), S(a - e, b)), B = d(S(a, b + e), S(a, b - e));
    const along = Math.max(Math.hypot(...A), 1e-6), lean = (A[0] * B[0] + A[1] * B[1] + A[2] * B[2]) / along;
    return { along, lean, q: Math.max(Math.hypot(...B.map((v, i) => v - lean * A[i] / along)), 1e-6) };
  }

  // ---------------------------------------------------------------- flowers --
  const P = { iUV: [], iAY: [], iPet: [], iRnd: [], iStart: [], iC0: [], iC1: [], iC2: [] };
  const PU = { iUV: [], iAY: [], iPet: [], iRnd: [], iStart: [], iC0: [], iC1: [], iC2: [] }; // the dim underlayer
  const PG = { iPet: [], iGrow: [] };
  const roseMatrices = [], roseState = [], extent = [];
  const petals = [], petalColors = []; // for life.js: where loose petals come from
  const tmp = new V3();

  flowers.forEach((f, r) => {
    const up = new V3(...f.face).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), up);
    const base = new V3(...f.pos).addScaledVector(up, -0.42 * f.size);
    const M = new THREE.Matrix4().compose(base, quat, new V3(f.size, f.size, f.size));
    roseMatrices.push(M);
    f._base = base; f._up = up; f._quat = quat;
    const gather = TIMING.buds + (r ? 0.05 * r : 0.35);
    roseState.push({
      open: f.open,
      bloomAt: r ? TIMING.bloomStart + TIMING.bloomStep * (r - 1) : TIMING.heroBloom,
    });
    const [deep, mid, light] = CONFIG.palettes[f.color].map(hex);
    petalColors.push([deep, mid, light]);

    for (let i = 0; i < f.petals; i++) {
      const t = i / (f.petals - 1), theta = (i - f.petals + 1) * GOLDEN + 2.7 + r * 1.9, seed = shape();
      const o = petalOpen(1, f.open, t);
      const pet = [r, theta, t, seed];
      if (t > 0.45) petals.push(pet);
      const landAt = gather + 0.35 * t + 0.2 * shape();
      PG.iPet.push(...pet); PG.iGrow.push(landAt + 0.8, 1.3);

      // Arc length from base to tip, so rows are evenly spaced on the real curve.
      const N = 32, arc = [0];
      for (let j = 1; j <= N; j++)
        arc.push(arc[j - 1] + dist(petalPoint(0, (j - 1) / N, theta, t, seed, o), petalPoint(0, j / N, theta, t, seed, o)));
      const vAt = (s) => { let j = 1; while (j < N && arc[j] < s) j++; return (j - 1 + clamp((s - arc[j - 1]) / (arc[j] - arc[j - 1]))) / N; };
      const total = arc[N];
      const vMin = mix(0.42, 0.05, smooth(0.1, 0.6, t));

      const hBase = sizeBoost * mix(0.040, 0.077, smooth(0.3, 0.95, t)) * (r ? 1 : 1.12) / f.size;
      const fillPetal = (P, hBase, hem) => {
      let s = total, first = hem;
      while (true) {
        const h = first ? hBase * 0.62 : hBase * mix(0.8, 1.05, s / total) * mix(0.93, 1.07, rnd());
        const sc = s - h * 0.46;
        const v = vAt(sc);
        if (sc < 0 || v < vMin) break;
        const S = (u, v) => petalPoint(u, v, theta, t, seed, o), middle = frame(S, 0, v, 0.01).q;
        const sizeAt = (q) => h * clamp(q / middle, 0.45, 1.35);
        fillRow(S, v, -0.98, 0.98, sizeAt, (u, id, hh, ax, ay) => {
          P.iUV.push(u, v, ...ax); P.iAY.push(...ay);
          P.iPet.push(...pet);
          const first = rnd(); P.iRnd.push(first, id, landAt + 0.35 * v + 0.45 * rnd(), rnd());
          P.iStart.push(...scatter(first < EARLY));
          P.iC0.push(...vary(deep, 0.3)); P.iC1.push(...vary(mid, 0.2)); P.iC2.push(...vary(light, 0.12));
        });
        s -= h * (first ? 0.72 : 0.80) / density;
        first = false;
      }
      };
      fillPetal(P, hBase, true);
      if (CONFIG.underlayer && t > 0.35) fillPetal(PU, hBase * 0.56, false);
      for (const [u, v] of [[0, 1], [-1, 1], [1, 1], [0, 0.6]]) {
        tmp.set(...petalPoint(u, v, theta, t, seed, o)).applyMatrix4(M);
        extent.push([Math.hypot(tmp.x, tmp.z), tmp.y]);
      }
    }
  });

  // ------------------------------------------------------------------ stems --
  const stems = [];
  const T = { iUV: [], iAY: [], iStem: [], iRnd: [], iStart: [], iC0: [], iC1: [], iC2: [] };
  const TG = { iStem: [], iGrow: [] };
  flowers.forEach((f, r) => {
    const d = new V3(f.pos[0], 0, f.pos[2]);
    const p3 = f._base.clone().addScaledVector(f._up, 0.04 * f.size);
    const p2 = f._base.clone().addScaledVector(f._up, -0.75); p2.x *= 0.62; p2.z *= 0.62;
    const p1 = new V3(d.x * 0.10, TIE + 0.45, d.z * 0.10);
    const p0 = new V3(-d.x * 0.34 + 0.05 * (shape() - 0.5), TIE - 0.80 - 0.22 * shape(), -d.z * 0.34);
    const c = [p0, p1, p2, p3]; stems.push(...c);
    const curve = new THREE.CubicBezierCurve3(...c);
    f._curve = curve;
    const length = curve.getLength(), rad = 0.048 + 0.014 * f.size;
    TG.iStem.push(r, rad); TG.iGrow.push(TIMING.stems + 0.7, 2.2);
    const g = CONFIG.greens[r % CONFIG.greens.length].map(hex);
    const cols = 6, h = 0.066 * sizeBoost;
    for (let k = 0; k < cols; k++) {
      const S = (x, y) => [x * length, y * rad, 0];  // a stem rolled out flat
      fillRow(S, 0, 0, 1, () => h, (x, id, hh) => {
        // Bezier parameter is not evenly spaced, so convert distance to it.
        const s = curve.getUtoTmapping(clamp(x), undefined);
        const speed = curveSpeed(c, s), thick = rad * mix(0.82, 1.12, s);
        T.iUV.push(s, (k / cols) * Math.PI * 2 + 0.3 * r, info[id].cellW * hh / speed, 0); T.iAY.push(0, info[id].cellH * hh / thick);
        T.iStem.push(r, rad);
        const first = rnd(); T.iRnd.push(first, id, TIMING.stems + 1.25 * s + 0.3 * rnd(), rnd());
        T.iStart.push(...scatter(first < EARLY));
        T.iC0.push(...vary(g[0], 0.3)); T.iC1.push(...vary(g[1], 0.25)); T.iC2.push(...vary(g[2], 0.15));
      });
    }
    for (const s of [0, 0.5]) { const p = curve.getPoint(s); extent.push([Math.hypot(p.x, p.z), p.y]); }
  });

  // ------------------------------------------------- leaves and small sepals --
  const L = { iUV: [], iAY: [], iB: [], iD: [], iN: [], iRnd: [], iStart: [], iC0: [], iC1: [], iC2: [] };
  const LG = { iB: [], iD: [], iN: [], iGrow: [] };
  function addLeaf(base, dir, normal, length, halfWidth, droop, wordH, landAt) {
    dir = dir.clone().normalize();
    normal = normal.clone().addScaledVector(dir, -normal.dot(dir)).normalize();
    const B = [base.x, base.y, base.z, length], D = [dir.x, dir.y, dir.z, halfWidth], N = [normal.x, normal.y, normal.z, droop];
    const g = CONFIG.greens[Math.floor(shape() * CONFIG.greens.length)].map(hex);
    LG.iB.push(...B); LG.iD.push(...D); LG.iN.push(...N); LG.iGrow.push(landAt + 0.8, 1.3);
    // Rows run along the leaf: a midrib, then lines beside it, like veins.
    const h = wordH * sizeBoost, rows = Math.max(1, Math.round(halfWidth / (h * 0.8 / density)));
    const step = 1 / (rows + 0.35), S = (v, u) => leafPoint(u, v, B, D, N);
    for (let k = -rows; k <= rows; k++) {
      const u = k * step;
      // The rows run together toward the tip, so the words get smaller there.
      const sizeAt = (q) => Math.min(h, q * step * 1.25 / density);
      // Only where the leaf is wide enough for the row to sit inside its outline.
      let a = 0.03, b = 0.995;
      const roomy = (v) => halfWidth * leafWidth(v) * step * 1.25 / density > h * 0.2;
      while (!roomy(a) && a < 0.5) a += 0.01;
      while (!roomy(b) && b > 0.5) b -= 0.005;
      fillRow(S, u, a, b, sizeAt, (v, id, hh, ax, ay) => {
        // Rotated a quarter turn relative to petals: text runs along the leaf.
        L.iUV.push(u, v, ax[1], ax[0]); L.iAY.push(ay[1], ay[0]);
        L.iB.push(...B); L.iD.push(...D); L.iN.push(...N);
        const first = rnd(); L.iRnd.push(first, id, landAt + 0.5 * v + 0.35 * rnd(), rnd());
        L.iStart.push(...scatter(first < EARLY));
        L.iC0.push(...vary(g[0], 0.3)); L.iC1.push(...vary(g[1], 0.25)); L.iC2.push(...vary(g[2], 0.15));
      });
    }
    const tip = base.clone().addScaledVector(dir, length).addScaledVector(normal, -droop * length);
    extent.push([Math.hypot(tip.x, tip.z), tip.y]);
  }
  flowers.forEach((f, r) => {
    const q = f._quat, up = f._up;
    for (let k = 0; k < 5; k++) { // sepals
      const a = k * Math.PI * 0.4 + r, out = new V3(Math.sin(a), 0, Math.cos(a)).applyQuaternion(q);
      const bud = f.open < 0.7;
      const dir = out.clone().addScaledVector(up, bud ? 0.75 : 0.10);
      const n = up.clone().addScaledVector(out, bud ? -0.8 : 0);
      addLeaf(f._base.clone().addScaledVector(out, 0.03 * f.size), dir, n, f.size * (bud ? 0.62 : 0.60), f.size * 0.13, bud ? -0.16 : 0.45, 0.042, TIMING.leaves + 0.5);
    }
  });
  // Leaves in four groups, from the collar under the flowers down to the stems.
  //            height, length, half width, lift, droop, how far out it starts
  const GROUPS = [
    [-0.62, 0.92, 0.25, 0.10, 0.30, 0.42],  // wide collar, peeks out below the flowers
    [ 0.62, 0.66, 0.20, 0.75, 0.16, 0.45],  // between the flowers
    [-1.02, 0.66, 0.18, 0.42, 0.26, 0.10],  // under the collar
    [ 1.02, 0.56, 0.17, 1.10, 0.10, 0.22],  // near the top
  ];
  const hitsFlower = (base, dir, n, len, droop) => [0.35, 0.6, 0.8, 1].some((v) => {
    const p = base.clone().addScaledVector(dir, len * v).addScaledVector(n, -droop * len * v * v);
    return flowers.some((f) => p.distanceTo(new V3(...f.pos)) < f.size * (f.open < 0.7 ? 0.75 : 1.12));
  });
  if (flowers.length > 1) for (let k = 0; k < CONFIG.leaves; k++) {
    const [y, length, wide, lift, droop, off] = GROUPS[[0, 1, 0, 2, 0, 3, 1][k % 7]];
    // Try a few directions until the leaf does not cut through a flower.
    for (let attempt = 0; attempt < 24; attempt++) {
      const a = k * GOLDEN + 0.42 + attempt * 0.55;
      if (y > 0 && Math.abs(Math.sin(a)) < 0.45) continue; // pointing straight at us it is just a blob
      const out = new V3(Math.sin(a), 0, Math.cos(a));
      const base = out.clone().multiplyScalar(off).setY(y + 0.16 * (shape() - 0.5));
      const dir = out.clone().add(new V3(0, lift + 0.2 * (shape() - 0.5), 0)).normalize();
      const n = new V3(0, 1, 0).addScaledVector(out, 0.35 - 0.5 * lift);
      n.addScaledVector(dir, -n.dot(dir)).normalize();
      const len = length * mix(0.9, 1.1, shape());
      if (hitsFlower(base, dir, n, len, droop)) continue;
      addLeaf(base, dir, n, len, wide, droop, 0.056, TIMING.leaves + 0.7 * shape());
      break;
    }
  }

  // ------------------------------------------------- the projector underneath --
  const FLOOR = TIE - 1.22;
  const R = { iUV: [], iAY: [], iRing: [], iRnd: [], iStart: [], iC0: [], iC1: [], iC2: [] };
  if (CONFIG.projector > 0) {
    for (const [radius, h, speed] of [[0.40, 0.050, 0.16], [0.62, 0.070, -0.10], [0.90, 0.052, 0.07]]) {
      const S = (a, b) => [(radius + b) * Math.sin(a), 0, (radius + b) * Math.cos(a)];
      fillRow(S, 0, 0, Math.PI * 2, () => h, (a, id, hh, ax, ay) => {
        R.iUV.push(a, 0, ...ax); R.iAY.push(...ay); R.iRing.push(radius, FLOOR, speed);
        R.iRnd.push(rnd(), id, 0.2 + 0.9 * radius * rnd(), rnd()); R.iStart.push(...scatter(false));
        const c = CONFIG.projectorColors.map(hex); R.iC0.push(...c[0]); R.iC1.push(...c[1]); R.iC2.push(...c[2]);
      });
    }
    extent.push([1.0, FLOOR]);
  }

  // ------------------------------------------------------- turn into meshes --
  const uniforms = {
    uIntro: { value: 0 }, uTime: { value: 0 }, uSway: { value: CONFIG.sway },
    uRoseM: { value: Array.from({ length: 9 }, (_, i) => roseMatrices[i] || new THREE.Matrix4()) },
    uRose: { value: Array.from({ length: 9 }, (_, i) => new THREE.Vector4(0, flowers[i] ? flowers[i].open : 0, 0, 0)) },
    uStem: { value: Array.from({ length: 36 }, (_, i) => stems[i] || new V3()) },
    uEarly: { value: EARLY }, uCellAspect: { value: 2 }, uWords: { value: info.length },
    uTwist: { value: 0 }, uLean: { value: new THREE.Vector2() }, uGust: { value: 0 }, uStir: { value: 0 }, uFlare: { value: 0 },
    uFloat: { value: CONFIG.float }, uTint: { value: CONFIG.holoTint }, uBehind: { value: CONFIG.seeThrough }, uLines: { value: CONFIG.scanLines }, uPx: { value: 1 },
    uSparkle: { value: CONFIG.sparkle }, uPulse: { value: 0 }, uShimmer: { value: CONFIG.shimmer }, uScan: { value: CONFIG.scanSweep },
    uFlight: { value: TIMING.flight }, uAtlas: { value: atlas.texture },
    uGlow: { value: CONFIG.glow * quality.glow }, uBright: { value: CONFIG.brightness }, uPush: { value: 0.014 },
  };
  const SIZES = { iUV: 4, iAY: 2, iPet: 4, iRnd: 4, iStart: 3, iC0: 3, iC1: 3, iC2: 3, iStem: 2, iRing: 3, iB: 4, iD: 4, iN: 4, iGrow: 2, iInf: 4 };
  const group = new THREE.Group();
  const wordMeshes = [];

  function mesh(base, data, material, order, shuffle) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index; g.setAttribute('position', base.attributes.position);
    const names = Object.keys(data), count = data[names[0]].length / SIZES[names[0]];
    // Random order lets us draw fewer words on slow phones by just cutting the list.
    const orderList = Array.from({ length: count }, (_, i) => i);
    if (shuffle) for (let i = count - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [orderList[i], orderList[j]] = [orderList[j], orderList[i]]; }
    for (const n of names) {
      const s = SIZES[n], out = new Float32Array(count * s);
      orderList.forEach((from, to) => { for (let c = 0; c < s; c++) out[to * s + c] = data[n][from * s + c]; });
      g.setAttribute(n, new THREE.InstancedBufferAttribute(out, s));
    }
    g.instanceCount = count;
    const m = new THREE.Mesh(g, material);
    m.frustumCulled = false; m.renderOrder = order; m.userData.count = count; m.userData.under = false;
    group.add(m);
    return m;
  }
  const material = (vs, fs, u, opts) => new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: u, side: THREE.DoubleSide, ...opts });
  const GLOW = { // MAX blending: overlapping words never add up to white, and no sorting is needed
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  };
  const card = new THREE.PlaneGeometry(1, 1, 2, 1);
  const smallCard = new THREE.PlaneGeometry(1, 1, 1, 1);
  const roundCard = new THREE.PlaneGeometry(1, 1, 3, 5); // wraps around the thin stems
  const sheet = new THREE.PlaneGeometry(2, 1, 18, 18).translate(0, 0.5, 0);
  const tube = new THREE.PlaneGeometry(2, 1, 8, 24).translate(0, 0.5, 0);

  for (const [type, words, ghosts, grid] of [['petal', P, PG, sheet], ['leaf', L, LG, sheet], ['stem', T, TG, tube]]) {
    if (!words.iUV.length) continue;
    // Leaves hide nothing: you see the stems through them.
    if (type !== 'leaf' || CONFIG.seeThrough <= 0) mesh(grid, ghosts, material(SH.ghostVertex(type), SH.ghostFragment, uniforms, { colorWrite: false, depthWrite: true, transparent: true }), 0, false);
    wordMeshes.push(mesh(type === 'stem' ? roundCard : card, words, material(SH.wordVertex(type), SH.wordFragment, uniforms, GLOW), 2, true));
  }
  if (PU.iUV.length) wordMeshes.push(mesh(smallCard, PU, // Not hidden by the petals in front: this is what makes the flowers see-through.
    material(SH.wordVertex('petal', true), SH.wordFragment, uniforms, { ...GLOW, depthTest: false }), 1, true));
  if (PU.iUV.length) wordMeshes[wordMeshes.length - 1].userData.under = true;
  if (R.iUV.length) {
    wordMeshes.push(mesh(card, R, material(SH.wordVertex('ring'), SH.wordFragment, uniforms, GLOW), 2, false));
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 64, 1).translate(0.5, 0.5, 0), material(SH.beamVertex, SH.beamFragment, {
      uTime: uniforms.uTime, uIntro: uniforms.uIntro, uBright: uniforms.uBright, uBeamLight: { value: 0.20 * CONFIG.projector },
      uBeam: { value: new THREE.Vector4(FLOOR, 0.62, 1.35, 2.3) }, uColor: { value: new THREE.Vector3(...hex(CONFIG.projectorColors[1])) },
    }, GLOW));
    beam.frustumCulled = false; beam.renderOrder = 1; group.add(beam);
  }
  const totalWords = wordMeshes.reduce((n, m) => n + m.userData.count, 0);

  // --------------------------------------------------------------- infinity --
  const infU = {
    uIntro: uniforms.uIntro, uTime: uniforms.uTime, uYaw: { value: 0 }, uPitch: { value: 0 }, uZoom: { value: 1 },
    uFade: { value: CONFIG.infinityBrightness }, uView: { value: new THREE.Vector2(390, 844) }, uMap: { value: infinityTexture },
  };
  const I = { iInf: [], iC0: [] }, infCols = CONFIG.infinityColors.map(hex), most = Math.round(CONFIG.infinityCount * 1.9);
  for (let i = 0; i < most; i++) { // low-discrepancy points: scattered, but never clumped
    I.iInf.push((i * 0.7548777 + 0.1) % 1, ((i * 0.5698403 + 0.4) % 1) * 2.1 - 1.05, rnd(), rnd());
    I.iC0.push(...infCols[i % infCols.length]);
  }
  const infinity = mesh(new THREE.PlaneGeometry(1, 1), I, material(SH.infinityVertex, SH.infinityFragment, infU, GLOW), 1, false);

  return { group, uniforms, infU, infinity, wordMeshes, totalWords, roseState, roseMatrices, petals, petalColors, extent, end: TIMING.end };
}

function curveSpeed(c, s) {
  const q = 1 - s, out = new c[0].constructor();
  out.addScaledVector(c[0], -3 * q * q).addScaledVector(c[1], 3 * q * q - 6 * q * s)
    .addScaledVector(c[2], 6 * q * s - 3 * s * s).addScaledVector(c[3], 3 * s * s);
  return out.length();
}
