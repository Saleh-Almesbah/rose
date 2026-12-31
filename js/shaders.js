import { GLSL_SHAPES } from './shapes.js';

// Shared by everything that belongs to the bouquet (words and their ghosts).
const COMMON = /* glsl */`
precision highp float;
precision highp int;
uniform mat4 viewMatrix, projectionMatrix;
uniform vec3 cameraPosition;
uniform float uIntro;      // seconds since the opening started (the script's clock)
uniform float uTime;       // seconds for idle motion, never jumps
uniform float uSway;
uniform mat4 uRoseM[9];
uniform vec4 uRose[9];     // bloom 0..1, final openness, slow opening and closing, spare
uniform float uTwist;      // from life.js: the heads trail behind when you spin
uniform vec2 uLean;        // from life.js: the heads tip over (x and z)
uniform float uGust, uStir, uFlare; // wind, how shaken up the flowers are, petals lifted by spinning
uniform vec3 uStem[36];
${GLSL_SHAPES}
float ease(float x){ x = clamp(x, 0.0, 1.0); return x * x * x * (x * (x * 6.0 - 15.0) + 10.0); }
// The same gentle bend is applied to everything, so nothing ever comes apart.
vec3 sway(vec3 p){
  float h = max(p.y + 2.2, 0.0), w = h * h;
  // Weight: the higher up, the more it lags behind. (life.js repeats this in bend().)
  float a = uTwist * 0.1 * w, ca = cos(a), sa = sin(a);
  p.xz = vec2(p.x * ca + p.z * sa, p.z * ca - p.x * sa) + uLean * 0.1 * w;
  // Wind: one slow bend for the whole bouquet, plus a quicker wave that runs
  // through it, so every flower nods in its own time.
  vec3 q = p;
  p.x += uSway * w * (0.0068 * sin(uTime * 0.62 + q.z * 0.5)
    + (0.0024 + 0.0050 * uGust) * sin(uTime * 1.55 - q.x * 1.7 + q.y * 1.1 + q.z * 0.8));
  p.z += uSway * w * (0.0052 * sin(uTime * 0.47 + 1.7 + q.x * 0.6)
    + (0.0022 + 0.0040 * uGust) * sin(uTime * 1.27 + q.x * 1.5 - q.z * 1.3));
  p.y += uSway * h * (0.0045 + 0.004 * uGust) * sin(uTime * 1.05 + q.x * 1.9 + q.z * 1.4);
  return p;
}
// Every petal moves a little on its own, and shivers when the flower is shaken.
float breathe(float t, float seed){
  return uSway * t * (0.030 * sin(uTime * 0.8 + seed * 6.28) + 0.040 * uStir * sin(uTime * 8.5 + seed * 44.0) + 0.16 * uFlare);
}
`;

const SURFACE = {
  petal: /* glsl */`
    in vec4 iPet; // flower number, angle, layer 0..1, seed
    vec3 surface(vec2 q){
      int r = int(iPet.x + 0.5);
      float o = petalOpen(uRose[r].x, uRose[r].y, iPet.z) + (breathe(iPet.z, iPet.w) + uRose[r].z * (0.35 + 0.65 * iPet.z)) * uRose[r].x;
      return sway((uRoseM[r] * vec4(petalPoint(q.x, q.y, iPet.y, iPet.z, iPet.w, o), 1.0)).xyz);
    }`,
  leaf: /* glsl */`
    in vec4 iB; in vec4 iD; in vec4 iN;
    vec3 surface(vec2 q){
      vec3 p = leafPoint(q.x, q.y, iB, iD, iN);
      float own = iB.x * 5.0 + iB.z * 7.0 + iD.x * 9.0;   // leaf tips bob, each at its own moment
      p += iN.xyz * (uSway * iB.w * q.y * q.y * (0.045 * sin(uTime * 1.15 + own)
        + (0.05 * uGust + 0.045 * uStir) * sin(uTime * 5.2 + own * 1.7)));
      return sway(p);
    }`,
  stem: /* glsl */`
    in vec2 iStem; // stem number, radius
    vec3 surface(vec2 q){
      int k = int(iStem.x + 0.5) * 4;
      return sway(stemPoint(q.x, q.y, iStem.y, uStem[k], uStem[k+1], uStem[k+2], uStem[k+3]));
    }`,
};

// The projector: rings of words lying flat under the bouquet, slowly turning.
SURFACE.ring = /* glsl */`
    in vec3 iRing; // radius, height, turning speed
    vec3 surface(vec2 q){
      float a = q.x + uTime * iRing.z, r = iRing.x + q.y;
      return vec3(r * sin(a), iRing.y, r * cos(a));
    }`;

const SHADE = {
  ring: /* glsl */`
    float k = 0.42 + 0.30 * sin(q0.x * 3.0 - uTime * 0.9);`,
  petal: /* glsl */`
    float t = iPet.z, v = q.y, au = abs(q.x);
    float open = uRose[int(iPet.x + 0.5)].x;
    // Shadow cast by the neighbours: deep down inside, soft on the outside.
    float sideIn = smoothstep(mix(0.70, 0.40, t), 1.02, v);
    float sideOut = mix(0.10, 0.80, smoothstep(mix(0.55, 0.10, t), 1.0, v));
    float ao = mix(sideOut, sideIn, inside * open);
    float hem = smoothstep(mix(0.90, 0.84, t), 1.0, v) + 0.7 * smoothstep(0.78, 1.0, au) * v;
    float k = ao * (0.26 + 0.84 * light) * mix(0.72, 1.0, smoothstep(0.0, 0.6, t)) * mix(0.82, 1.12, iPet.w);
    k += 0.30 * min(hem, 1.0) * (0.35 + 0.65 * light) * mix(1.35, 1.0, t);
    k = k * 1.12 + 0.16 * rim * ao;`,
  leaf: /* glsl */`
    float edge = abs(q.x);
    float k = (0.16 + 0.44 * light) * mix(0.45, 1.0, smoothstep(0.0, 0.5, q.y))
      + 0.34 * smoothstep(0.55, 1.0, edge) + 0.18 * (1.0 - smoothstep(0.0, 0.16, edge)) + 0.10 * rim;
    k *= mix(1.0, 0.6, inside);`,
  stem: /* glsl */`
    float k = (0.14 + 0.62 * light) * mix(1.0, 0.45, smoothstep(0.62, 0.95, q.x)) + 0.10 * rim;`,
};

export const wordVertex = (type, under = false) => /* glsl */`${COMMON}
${SURFACE[type]}
in vec3 position;          // corner of the word's card, -0.5..0.5
in vec4 iUV;               // where on the surface (xy), one card width along the text (zw)
in vec2 iAY;               // one card height, straight up from the text
in vec4 iRnd;              // random, word number, landing time, color variation
// Card corner -> step on the surface. Laid out so the letters keep their true shape.
vec2 along(vec2 p){ return p.x * iUV.zw + p.y * iAY; }
in vec3 iStart;            // scattered starting place
in vec3 iC0; in vec3 iC1; in vec3 iC2;
uniform float uEarly, uCellAspect, uWords, uPulse, uShimmer, uScan, uFlight, uSparkle, uFloat, uTint, uBehind;
out vec2 vUv;
out vec3 vCol;
out float vGlow;
void main(){
  // Skip the empty margin around the word: far fewer pixels to fill, same picture.
  vec2 corner = position.xy * ${under ? 'vec2(0.92, 0.82)' : 'vec2(0.96, 0.92)'};
  float isEarly = step(iRnd.x, uEarly);
  float e = ease((uIntro - iRnd.z) / uFlight);
  vec2 q0 = iUV.xy;
  vec3 C = surface(q0);
  // Two short steps along the surface give the word's own axes and its normal.
  float h = 0.12;
  vec3 Px = (surface(q0 + along(vec2(h, 0.0))) - C) / h;
  vec3 Py = (surface(q0 + along(vec2(0.0, h))) - C) / h;
  vec3 Nw = normalize(cross(Px, Py));
  vec3 V = normalize(cameraPosition - C);
  float facing = dot(Nw, V) < 0.0 ? -1.0 : 1.0;   // -1: we are looking at the word's back
  vec3 upView = mat3(viewMatrix) * Py;
  float up = upView.y / max(length(Py), 1e-5) + 0.22 * (iRnd.w - 0.5);
  float turn = up < 0.0 ? -1.0 : 1.0;             // -1: upside down on screen
  // Mirrored words get their horizontal texture coordinate flipped, upside-down
  // words get turned by 180 degrees. The card itself never moves.
  vec2 fl = vec2(facing * turn, turn);
  vec2 tuv = corner * fl + 0.5;
  vUv = vec2(tuv.x, (iRnd.y + clamp(tuv.y, 0.002, 0.998)) / uWords);

  vec3 surf = surface(q0 + along(corner));
  vec3 P = surf;
  if (e < 1.0) {
    float hgt = mix(length(Py) * 0.9, 0.12 + 0.20 * iRnd.w * iRnd.w, isEarly * (1.0 - e));
    vec3 S = iStart;
    S += 0.10 * vec3(sin(uIntro * 0.7 + iRnd.x * 90.0), cos(uIntro * 0.6 + iRnd.w * 40.0), sin(uIntro * 0.5 + iRnd.x * 50.0));
    vec3 c = mix(S, C, e);
    float a = 3.4 * pow(1.0 - e, 1.4) + 0.07 * uIntro * (1.0 - e);
    float ca = cos(a), sa = sin(a);
    c.xz = mat2(ca, sa, -sa, ca) * c.xz;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 upv = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    // Gentle random tilt while drifting, gone by the time the word lands.
    float roll = (fract(iRnd.w * 7.31) - 0.5) * 1.1 * (1.0 - e) + 0.12 * sin(uIntro * 0.8 + iRnd.x * 200.0) * (1.0 - e);
    vec2 pc = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * vec2(corner.x * fl.x * uCellAspect, corner.y * fl.y);
    vec3 fly = c + (right * pc.x + upv * pc.y) * hgt;
    P = mix(fly, surf + (c - C), smoothstep(0.62, 1.0, e));
  }
  float band = C.y - (mod(uTime, 9.0) - 4.5);      // the light that sweeps upward
  float rim = pow(1.0 - clamp(abs(dot(Nw, V)), 0.0, 1.0), 2.5);
  float away = 0.0;                                // 0..1: this word has left its place
  // ---- hologram: nothing is printed on a petal, every word hangs in the air ----
  ${type === 'ring' ? '' : `{
    float r1 = fract(iRnd.x * 57.31 + iRnd.w * 3.7), r2 = fract(iRnd.w * 91.7 + iRnd.x * 11.3), r3 = fract(r1 * 37.0 + r2 * 17.0);
    float settled = smoothstep(0.75, 1.0, e), still = uSway > 0.0 ? 1.0 : 0.0;
    // Words turn a little toward you, most of all where the petal is seen edge-on.
    vec3 bx = Px - V * dot(Px, V); float bl = length(bx);
    if (bl > 1e-4) {
      bx /= bl;
      vec3 by = cross(V, bx); by *= dot(by, Py) < 0.0 ? -1.0 : 1.0;
      vec3 flat2 = (bx * corner.x * length(Px) + by * corner.y * length(Py));
      P = mix(P, C + flat2, settled * min(uFloat, 1.0) * ${type === 'stem' ? '0.15' : 'mix(0.22, 0.60, rim)'});
    }
    // Which side of the petal we see, without a jump when it turns over.
    float d = dot(Nw, V); vec3 toward = Nw * d / sqrt(d * d + 0.03);
    float layer = r1 * r1;
    float lift = 0.008 + 0.046 * layer + 0.010 * sin(uTime * (0.5 + 0.7 * r2) + r1 * 40.0) * uSway;
    lift += 0.050 * exp(-band * band * 14.0);                      // the sweep pushes them outward
    lift += uStir * (0.03 + 0.20 * r3 * r3);                       // spinning loosens them
    vec3 drift = vec3(sin(uTime * 0.43 + r2 * 50.0), sin(uTime * 0.37 + r3 * 50.0), sin(uTime * 0.51 + r1 * 50.0));
    vec3 move = toward * lift + drift * (0.006 + 0.010 * layer + 0.045 * uStir * r2) * uSway;
    // One word in twenty takes turns leaving: it floats off, looks around, comes home.
    if (r2 < 0.05) {
      float trip = fract(uTime * mix(0.045, 0.080, r1) + r3);
      away = smoothstep(0.0, 0.35, trip) * smoothstep(1.0, 0.62, trip) * uSway;
      vec3 out3 = normalize(toward + vec3(C.x, 0.0, C.z) * 0.5 + vec3(0.0, 0.7, 0.0) + 0.6 * drift);
      P = C + (P - C) * (1.0 + away * mix(1.3, 0.5, smoothstep(0.03, 0.07, length(Py))));  // small ones grow, so you can read them
      move += out3 * away * mix(0.12, 0.42, r3) + drift * 0.03 * away;
    }
    P += move * uFloat * settled * ${type === 'stem' ? '0.45' : type === 'leaf' ? '0.8' : '1.0'};
  }`}
  gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);

  // ---- color ----
  vec2 q = q0 + along(corner);
  float inside = facing < 0.0 ? 1.0 : 0.0;
  vec3 N = normalize(mat3(viewMatrix) * Nw * facing);
  float light = clamp(0.34 + 0.72 * dot(N, normalize(vec3(-0.42, 0.72, 0.52))), 0.0, 1.0);
  ${SHADE[type]}
  ${under ? 'k *= 0.42;' : ''}
  k = clamp(k + 0.13 * (iRnd.w - 0.5), 0.0, 1.0);
  k = mix(0.62 + 0.3 * iRnd.w, k, smoothstep(0.55, 1.0, e));   // bright while flying
  vec3 col = k < 0.5 ? mix(iC0, iC1, k * 2.0) : mix(iC1, iC2, k * 2.0 - 1.0);
  float flick = 1.0 + uShimmer * sin(uTime * (1.3 + 2.0 * iRnd.x) + iRnd.w * 60.0);
  flick += uScan * exp(-band * band * 26.0) * e;
  // Now and then a word glints, like dew. More of them while the flowers move.
  float glint = pow(max(0.0, sin(uTime * (0.35 + 0.5 * iRnd.w) + iRnd.x * 400.0)), mix(180.0, 60.0, uStir)) * uSparkle * e${type === 'petal' ? '' : ' * 0.3'};
  flick += glint * 0.9;
  col = mix(col, iC2, 0.6 * min(glint, 1.0));
  // Light, not paint: edges and stray words pick up a cool shimmer that slides
  // from ice blue to violet as you turn the bouquet.
  vec3 ice = mix(vec3(0.30, 0.82, 1.0), vec3(0.74, 0.48, 1.0), 0.5 + 0.5 * sin(C.y * 2.2 + dot(V, vec3(5.0, 2.0, 0.0)) + iRnd.w * 1.5));
  col = mix(col, ice * (0.35 + 0.65 * k), uTint * clamp(0.03 + 0.55 * rim + 0.45 * away + 0.35 * exp(-band * band * 26.0), 0.0, 0.8));
  col *= flick * (1.0 + 0.13 * uPulse);
  col /= max(1.0, max(col.r, max(col.g, col.b)));              // keeps the hue, never white
  float far = smoothstep(2.2, -1.8, dot(P - vec3(0.0, P.y, 0.0), normalize(vec3(cameraPosition.x, 0.0, cameraPosition.z))) * -1.0);
  // The first few hundred words drift from the start. The rest join in flight,
  // as thin streams, so the screen never turns into a wall of text.
  float stream = smoothstep(0.30, 0.95, e) * mix(0.55, 1.0, smoothstep(0.8, 1.0, e));
  float drift = smoothstep(0.4 + 1.1 * iRnd.w, 1.4 + 1.1 * iRnd.w, uIntro) * mix(0.22, 1.0, far);
  float appear = mix(stream, mix(drift, 1.0, e), isEarly);
  vCol = col * appear * ${under ? '(uBehind * smoothstep(0.7, 1.0, e))' : '1.0'};
  vGlow = (1.0 + 0.6 * uPulse + 0.35 * glint + 0.4 * away) * mix(1.15, 1.0, e);
}`;

export const wordFragment = /* glsl */`
precision highp float;
uniform sampler2D uAtlas;
uniform float uGlow, uBright, uTime, uLines, uPx;
in vec2 vUv; in vec3 vCol; in float vGlow;
out vec4 outColor;
void main(){
  vec4 s = texture(uAtlas, vUv, -0.6);
  float core = clamp(s.r * 1.35, 0.0, 1.0);
  float a = max(core, s.g * uGlow * vGlow);
  // Fine projector lines, drifting slowly upward.
  float line = 0.5 + 0.5 * sin(gl_FragCoord.y / uPx * 2.1 - uTime * 2.4);
  outColor = vec4(vCol * a * uBright * (1.0 - uLines * line), 1.0);
}`;

// "Ghosts": the same petals, leaves and stems as invisible surfaces. They only
// write DEPTH, never color, so near petals hide the words of far petals.
export const ghostVertex = (type) => /* glsl */`${COMMON}
${SURFACE[type]}
in vec3 position;
in vec2 iGrow;             // when this piece appears, how long it takes
uniform float uPush;
void main(){
  float g = ease((uIntro - iGrow.x) / iGrow.y);
  ${type === 'stem' ? 'vec2 q = vec2(position.y * g, position.x * 3.14159);' : 'vec2 q = vec2(position.x, position.y * g);'}
  vec3 P = surface(q);
  if (g <= 0.0) P = vec3(0.0, -999.0, 0.0);
  vec4 mv = viewMatrix * vec4(P, 1.0);
  mv.xyz *= 1.0 + uPush / max(length(mv.xyz), 0.001);  // a hair behind the words
  gl_Position = projectionMatrix * mv;
}`;
export const ghostFragment = /* glsl */`
precision mediump float;
out vec4 outColor;
void main(){ outColor = vec4(0.0); }`;

// A loose petal: a small curved petal with rows of words, in their true shape.
export const petalVertex = /* glsl */`
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform vec3 cameraPosition;
in vec3 position;          // -1..1 across, -1..1 base to tip
in vec4 iPos;              // place, size
in vec4 iQuat;             // which way it is turned
in vec4 iLook;             // word number, how curled, brightness, fade
in vec3 iC0; in vec3 iC1; in vec3 iC2;
out vec2 vP;
out vec3 vN, vV, vC0, vC1, vC2;
out vec3 vLook;
vec3 turn(vec3 v){ return v + 2.0 * cross(iQuat.xyz, cross(iQuat.xyz, v) + iQuat.w * v); }
void main(){
  vec2 p = position.xy; float c = iLook.y;
  // Cupped across, and bent backward toward the tip.
  vec3 P = vec3(p.x * 0.88, p.y, c * (0.75 * p.x * p.x - 0.55 * p.y * p.y));
  vec3 N = vec3(-1.5 * c * p.x / 0.88, 1.1 * c * p.y, 1.0);
  vec4 world = modelMatrix * vec4(iPos.xyz + turn(P) * iPos.w, 1.0);
  vN = mat3(viewMatrix) * mat3(modelMatrix) * turn(N);
  vV = mat3(viewMatrix) * (cameraPosition - world.xyz);
  vP = p; vC0 = iC0; vC1 = iC1; vC2 = iC2; vLook = iLook.xzw;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
export const petalFragment = /* glsl */`
precision highp float;
uniform sampler2D uAtlas;
uniform float uWords, uBright, uTime, uLines, uPx;
in vec2 vP;
in vec3 vN, vV, vC0, vC1, vC2;
in vec3 vLook;
out vec4 outColor;
void main(){
  float au = abs(vP.x), v = vP.y * 0.5 + 0.5;
  // Outline: narrow foot, broad round top with a small dip in the middle.
  float vv = v * (1.0 + 0.09 * exp(-au * au * 22.0));
  float edge = 0.97 * pow(max(sin(3.14159 * pow(clamp(vv, 0.0, 1.0), 1.45)), 0.0), 0.55) - au;
  float aa = max(fwidth(edge), 0.0001);
  float mask = smoothstep(-0.5 * aa, 1.0 * aa, edge) * vLook.z;
  // The texture must be read before any early exit, or its sharpness goes wrong.
  bool back = !gl_FrontFacing;
  vec2 at = vec2((back ? -vP.x : vP.x) * 0.88, vP.y), dx = dFdx(at), dy = dFdy(at);
  vec4 s = vec4(0.0);
  for (int i = 0; i < 4; i++) {                    // height on the petal, card width
    vec2 row = i == 0 ? vec2(0.60, 1.16) : i == 1 ? vec2(0.17, 1.44) : i == 2 ? vec2(-0.27, 1.12) : vec2(-0.60, 0.74);
    vec2 size = vec2(1.0, 0.5) * row.y, t = (at - vec2(0.0, row.x)) / size + 0.5;
    if (t.x < 0.0 || t.x > 1.0 || t.y < 0.01 || t.y > 0.99) continue;
    vec2 k = vec2(1.0, 1.0 / uWords) / size * 0.7;
    s = max(s, textureGrad(uAtlas, vec2(t.x, (mod(vLook.x + float(i), uWords) + t.y) / uWords), dx * k, dy * k));
  }
  if (mask < 0.01) discard;
  vec3 V = normalize(vV), N = normalize(vN); if (dot(N, V) < 0.0) N = -N;
  float light = clamp(0.34 + 0.72 * dot(N, normalize(vec3(-0.42, 0.72, 0.52))), 0.0, 1.0);
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);
  vec3 fill = mix(vC0, vC1, smoothstep(0.0, 0.75, v)) * (0.30 + 0.60 * light);
  fill += vC2 * (0.30 * smoothstep(0.22, 0.0, edge) + 0.22 * rim) * (0.4 + 0.6 * light);
  vec3 ink = mix(vC1, vC2, 0.45 + 0.55 * light);
  vec3 col = mix(fill, ink, clamp(s.r * 1.2, 0.0, 1.0) * 0.92) + vC1 * s.g * 0.10;
  col *= vLook.y; col /= max(1.0, max(col.r, max(col.g, col.b)));
  // See-through: the words and the rim glow, the petal itself is only a tint.
  float solid = clamp(0.16 + 0.95 * clamp(s.r * 1.2, 0.0, 1.0) + 0.75 * smoothstep(0.10, 0.0, edge) + 0.4 * rim, 0.0, 1.0);
  float line = 0.5 + 0.5 * sin(gl_FragCoord.y / uPx * 2.1 - uTime * 2.4);
  outColor = vec4(col * uBright * (1.0 - uLines * line), 1.0) * mask * solid;
}`;

// The projector's light: a faint cone standing on the rings.
export const beamVertex = /* glsl */`
precision highp float;
uniform mat4 viewMatrix, projectionMatrix;
uniform vec3 cameraPosition;
uniform vec4 uBeam;        // height of the floor, bottom radius, top radius, length
in vec3 position;          // angle 0..1, height 0..1
out vec2 vP; out float vEdge;
void main(){
  float a = position.x * 6.28318, r = mix(uBeam.y, uBeam.z, position.y);
  vec3 P = vec3(r * sin(a), uBeam.x + uBeam.w * position.y, r * cos(a));
  vec3 V = normalize(cameraPosition - P);
  vEdge = abs(dot(normalize(vec3(sin(a), 0.0, cos(a))), normalize(vec3(V.x, 0.0, V.z))));
  vP = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
}`;
export const beamFragment = /* glsl */`
precision highp float;
uniform float uTime, uIntro, uBright, uBeamLight;
uniform vec3 uColor;
in vec2 vP; in float vEdge;
out vec4 outColor;
void main(){
  float a = vP.x * 6.28318;
  float rays = 0.55 + 0.25 * sin(a * 9.0 + uTime * 0.35) + 0.20 * sin(a * 23.0 - uTime * 0.5);
  float fade = pow(1.0 - vP.y, 2.2) * smoothstep(0.0, 0.5, vEdge);
  float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; // hides color steps
  float l = uBeamLight * rays * fade * smoothstep(0.2, 1.6, uIntro) * uBright;
  outColor = vec4(uColor * l + noise / 255.0 * step(0.002, l), 1.0);
}`;

// The infinity signs live on the far plane of the picture, so from every angle
// they are behind everything else. Each one shifts at its own rate = parallax.
export const infinityVertex = /* glsl */`
precision highp float;
in vec3 position;
in vec4 iInf;  // x, y, nearness 0..1, random
in vec3 iC0;
uniform float uTime, uIntro, uYaw, uPitch, uZoom, uFade;
uniform vec2 uView;       // css pixels
out vec2 vUv; out vec3 vCol;
void main(){
  float n = iInf.z, rnd = iInf.w;
  float x = iInf.x - uYaw * mix(0.05, 0.16, n) + uTime * 0.0022 * (rnd - 0.4);
  x = (fract(x) * 2.0 - 1.0) * 1.12;
  float y = iInf.y + uPitch * mix(0.10, 0.34, n) + 0.018 * sin(uTime * 0.16 + rnd * 40.0);
  vec2 c = vec2(x, y) * mix(1.0, uZoom, 0.10 + 0.22 * n);
  float size = mix(6.0, 15.0, n * n);
  float a = 0.35 * sin(uTime * 0.11 + rnd * 30.0);
  vec2 p = vec2(position.x * 2.0, position.y) * size;
  p = mat2(cos(a), sin(a), -sin(a), cos(a)) * p;
  gl_Position = vec4(c + p * 2.0 / uView, 0.99999, 1.0);
  vUv = position.xy + 0.5;
  float tw = pow(max(0.0, sin(uTime * mix(0.25, 0.6, rnd) + rnd * 80.0)), 14.0);
  vCol = iC0 * (mix(0.38, 0.85, n) + 0.9 * tw) * uFade * smoothstep(rnd * 1.1, rnd * 1.1 + 1.0, uIntro);
}`;
export const infinityFragment = /* glsl */`
precision highp float;
uniform sampler2D uMap;
in vec2 vUv; in vec3 vCol;
out vec4 outColor;
void main(){ outColor = vec4(vCol * texture(uMap, vUv).r, 1.0); }`;
