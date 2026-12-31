// What makes the bouquet feel alive: it has weight (it lags behind your finger and
// springs back), the wind picks up now and then, and small petals come loose.
import { petalOpen, petalPoint } from './shapes.js';
import { petalVertex, petalFragment } from './shaders.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const rand = (a, b) => a + (b - a) * Math.random();
const soft = (x, limit) => limit * Math.tanh(x / limit);   // never bends further than `limit`

const STEP = 1 / 60;       // the springs always move in small steps, also on slow phones
const FLOOR = -4.4;        // petals are gone below this height

export function createLife(THREE, CONFIG, bouquet, quality) {
  const { uniforms: U, roseState, petals: spots, petalColors, roseMatrices } = bouquet;
  const lively = CONFIG.liveliness, tmp = new THREE.Vector3();

  // The bouquet is held at the stems. The flower heads hang on three springs:
  // twist (around the stems) and lean (left/right and toward/away from you).
  const twist = { x: 0, v: 0 }, leanX = { x: 0, v: 0 }, leanZ = { x: 0, v: 0 };
  let lastYaw = null, lastPitch = 0, spin = 0, nod = 0, stir = 0, flare = 0;
  let clock = 0, gustAt = 1e9, gustAge = 99, gustSide = 1, gust = 0, owed = 0, celebrate = 0, celebrated = false;

  // ---------------------------------------------------------- loose petals --
  // They are simulated in the ROOM, not on the bouquet: when you spin the flowers
  // the petals are flung off and then fall straight down while the flowers turn on.
  const MAX = quality.name === 'low' ? 70 : 150;
  const g = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(2, 2, 6, 6);
  g.index = base.index; g.setAttribute('position', base.attributes.position);
  const attr = (name, size) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * size), size);
    a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a;
  };
  const aPos = attr('iPos', 4), aQuat = attr('iQuat', 4), aLook = attr('iLook', 4);
  const aC0 = attr('iC0', 3), aC1 = attr('iC1', 3), aC2 = attr('iC2', 3);
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: petalVertex, fragmentShader: petalFragment,
    uniforms: { uAtlas: U.uAtlas, uWords: U.uWords, uBright: U.uBright, uTime: U.uTime, uLines: U.uLines, uPx: U.uPx },
    side: THREE.DoubleSide, transparent: true, depthTest: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.visible = false;
  bouquet.group.add(mesh);
  const flying = [];

  /** Same bend as sway() in shaders.js, without the wind: where a flower really is now. */
  function bend(p) {
    const h = Math.max(p.y + 2.2, 0), w = 0.1 * h * h, a = U.uTwist.value * w;
    const x = p.x * Math.cos(a) + p.z * Math.sin(a), z = p.z * Math.cos(a) - p.x * Math.sin(a);
    p.x = x + U.uLean.value.x * w; p.z = z + U.uLean.value.y * w;
  }

  function shed(yaw, force) {
    if (flying.length >= MAX) return;
    // Let go at the rim of a real outer petal, preferably one on your side.
    let spot, x, z;
    for (let tries = 0; tries < 6; tries++) {
      spot = spots[Math.floor(Math.random() * spots.length)];
      const [r, theta, t, seed] = spot, bloom = U.uRose.value[r].x;
      if (bloom < 0.7) { spot = null; continue; }
      const o = petalOpen(bloom, roseState[r].open, t);
      tmp.set(...petalPoint(rand(-0.8, 0.8), rand(0.8, 1), theta, t, seed, o)).applyMatrix4(roseMatrices[r]);
      bend(tmp);
      x = tmp.x * Math.cos(yaw) - tmp.z * Math.sin(yaw); z = tmp.z * Math.cos(yaw) + tmp.x * Math.sin(yaw);
      if (z > -0.2) break;
    }
    if (!spot) return;
    const [deep, mid, light] = petalColors[spot[0]], out = Math.hypot(x, z) || 1;
    const push = rand(0.12, 0.38) + 0.35 * force, fling = soft(-spin * 0.55, 2.2) * rand(0.5, 1);
    const q = new THREE.Quaternion().random(), slot = {
      x, y: tmp.y, z,
      vx: x / out * push + z * fling, vy: rand(0.05, 0.35) + 0.7 * force * Math.random(), vz: z / out * push - x * fling,
      q, axis: new THREE.Vector3().randomDirection(), turn: rand(1.2, 3.2) + 3 * force,
      phase: rand(0, 6.28), rate: rand(1.8, 3.2), width: rand(0.25, 0.6), heading: rand(0, 6.28), weight: rand(0.85, 1.25),
      size: CONFIG.petalSize * mix(0.055, 0.120, Math.random() ** 1.5), age: 0,
      look: [Math.floor(Math.random() * U.uWords.value), rand(0.25, 0.75), rand(0.85, 1.15)],
      colors: [deep, mid, light],
    };
    flying.push(slot);
  }

  function fall(dt, windX, windZ) {
    const dq = new THREE.Quaternion();
    for (let i = flying.length - 1; i >= 0; i--) {
      const p = flying[i]; p.age += dt; p.phase += p.rate * dt;
      // Swings from side to side like a real petal: slow at the ends of the swing,
      // dropping faster through the middle.
      const swing = Math.cos(p.phase), glide = p.width * swing * smooth(0.2, 1.2, p.age), drag = 1 - Math.exp(-1.7 * dt);
      p.vx += (windX + glide * Math.cos(p.heading) - p.vx) * drag;
      p.vz += (windZ + glide * Math.sin(p.heading) - p.vz) * drag;
      p.vy += (-p.weight * (0.36 + 0.34 * swing * swing) - p.vy) * drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.turn += (1.5 - p.turn) * (1 - Math.exp(-0.6 * dt));
      p.q.premultiply(dq.setFromAxisAngle(p.axis, (p.turn + 1.1 * swing) * dt)).normalize();
      if (p.y < FLOOR || p.age > 16) flying.splice(i, 1);
    }
  }

  function upload() {
    flying.forEach((p, i) => {
      aPos.setXYZW(i, p.x, p.y, p.z, p.size * smooth(0, 0.35, p.age));
      aQuat.setXYZW(i, p.q.x, p.q.y, p.q.z, p.q.w);
      aLook.setXYZW(i, p.look[0], p.look[1], p.look[2], smooth(FLOOR, FLOOR + 1.1, p.y) * (1 - smooth(14, 16, p.age)));
      aC0.setXYZ(i, ...p.colors[0]); aC1.setXYZ(i, ...p.colors[1]); aC2.setXYZ(i, ...p.colors[2]);
    });
    g.instanceCount = flying.length; mesh.visible = flying.length > 0;
    if (flying.length) for (const a of [aPos, aQuat, aLook, aC0, aC1, aC2]) a.needsUpdate = true;
  }

  function spring(s, stiff, damp, push, dt) {
    s.v += (push - stiff * s.x - damp * s.v) * dt; s.x += s.v * dt;
  }

  return {
    get count() { return flying.length; },
    reset() {
      lastYaw = null; spin = nod = stir = flare = gust = owed = 0; gustAge = 99; gustAt = 1e9; celebrate = 0; celebrated = false;
      for (const s of [twist, leanX, leanZ]) s.x = s.v = 0;
      flying.length = 0;
    },
    /** yaw, pitch: where the camera is. awake: 0..1, how far the opening has finished. */
    update(dt, yaw, pitch, awake, bloomed) {
      if (dt <= 0) return;
      if (lastYaw === null) { lastYaw = yaw; lastPitch = pitch; }
      const spinNow = clamp((yaw - lastYaw) / dt, -14, 14), nodNow = clamp((pitch - lastPitch) / dt, -8, 8);
      lastYaw = yaw; lastPitch = pitch;

      // Wind: long quiet stretches, then a gust that swells and dies away.
      clock += dt; gustAge += dt;
      if (awake >= 1 && gustAt > 1e8) gustAt = clock + 4;
      if (clock > gustAt) { gustAt = clock + rand(7, 13); gustAge = 0; gustSide = Math.random() < 0.5 ? -1 : 1; }
      gust = lively * smooth(0, 0.9, gustAge) * (1 - smooth(1.2, 3.8, gustAge));

      const n = Math.max(1, Math.ceil(dt / STEP)), h = dt / n;
      const spinStep = (spinNow - spin) / n, nodStep = (nodNow - nod) / n;
      for (let i = 0; i < n; i++) {
        spin += spinStep; nod += nodStep;
        // Speeding up or stopping throws the heads (the step), air holds them back (the speed).
        twist.v += spinStep * 0.55; leanZ.v -= nodStep * 0.35;
        spring(twist, 62, 4.2, spin * 3.2, h);
        spring(leanX, 48, 3.6, gustSide * gust * 3.4, h);
        spring(leanZ, 52, 3.8, -nod * 3.0 - gust * 1.2, h);
      }

      const speed = Math.abs(spin) + 0.8 * Math.abs(nod), moving = smooth(0.3, 3.2, speed);
      const target = Math.max(moving, 0.45 * gust);
      stir += (target - stir) * (1 - Math.exp(-dt * (target > stir ? 9 : 1.5)));
      flare += (smooth(0.8, 7, Math.abs(spin)) - flare) * (1 - Math.exp(-dt * 4));

      const L = lively * awake, lx = soft(leanX.x, 0.22) * L, lz = soft(leanZ.x, 0.26) * L;
      U.uTwist.value = soft(twist.x, 0.42) * L;
      U.uLean.value.set(lx * Math.cos(yaw) + lz * Math.sin(yaw), lz * Math.cos(yaw) - lx * Math.sin(yaw));
      U.uGust.value = gust * awake; U.uStir.value = stir * L; U.uFlare.value = flare * L;

      // Petals: a few on their own, many when you move the bouquet.
      if (CONFIG.petalFall > 0 && awake > 0) {
        // When the big rose has opened, a little shower for about two seconds.
        if (bloomed && !celebrated) { celebrated = true; celebrate = 2; }
        celebrate = Math.max(0, celebrate - dt);
        owed += dt * CONFIG.petalFall * (CONFIG.idlePetals * (1 + 3 * gust) + 28 * moving + 11 * Math.min(1, celebrate)) * awake;
        for (; owed >= 1; owed--) shed(yaw, moving);
      }
      fall(dt, gustSide * gust * 0.4, 0);
      mesh.rotation.y = yaw;
      upload();
    },
  };
}
