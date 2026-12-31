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
uniform vec4 uRose[9];     // bloom 0..1, final openness, time words start gathering, spare
uniform vec3 uStem[36];
${GLSL_SHAPES}
float ease(float x){ x = clamp(x, 0.0, 1.0); return x * x * x * (x * (x * 6.0 - 15.0) + 10.0); }
// The same gentle bend is applied to everything, so nothing ever comes apart.
vec3 sway(vec3 p){
  float h = max(p.y + 2.2, 0.0);
  p.x += uSway * 0.0045 * h * h * sin(uTime * 0.62 + p.z * 0.5);
  p.z += uSway * 0.0035 * h * h * sin(uTime * 0.47 + 1.7 + p.x * 0.6);
  return p;
}
float breathe(float t, float seed){ return uSway * 0.018 * t * sin(uTime * 0.8 + seed * 6.28); }
`;

const SURFACE = {
  petal: /* glsl */`
    in vec4 iPet; // flower number, angle, layer 0..1, seed
    vec3 surface(vec2 q){
      int r = int(iPet.x + 0.5);
      float o = petalOpen(uRose[r].x, uRose[r].y, iPet.z) + breathe(iPet.z, iPet.w) * uRose[r].x;
      return sway((uRoseM[r] * vec4(petalPoint(q.x, q.y, iPet.y, iPet.z, iPet.w, o), 1.0)).xyz);
    }`,
  leaf: /* glsl */`
    in vec4 iB; in vec4 iD; in vec4 iN;
    vec3 surface(vec2 q){ return sway(leafPoint(q.x, q.y, iB, iD, iN)); }`,
  stem: /* glsl */`
    in vec2 iStem; // stem number, radius
    vec3 surface(vec2 q){
      int k = int(iStem.x + 0.5) * 4;
      return sway(stemPoint(q.x, q.y, iStem.y, uStem[k], uStem[k+1], uStem[k+2], uStem[k+3]));
    }`,
};

const SHADE = {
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
in vec4 iUV;               // where on the surface (xy) and how big (zw)
in vec4 iRnd;              // random, word number, landing time, color variation
// Card corner -> step on the surface. On leaves the text runs base to tip.
vec2 along(vec2 p){ return ${type === 'leaf' ? 'p.yx' : 'p'} * iUV.zw; }
in vec3 iStart;            // scattered starting place
in vec3 iC0; in vec3 iC1; in vec3 iC2;
uniform float uEarly, uCellAspect, uWords, uPulse, uShimmer, uScan, uFlight;
out vec2 vUv;
out vec3 vCol;
out float vGlow;
void main(){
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
  vec2 tuv = position.xy * fl + 0.5;
  vUv = vec2(tuv.x, (iRnd.y + clamp(tuv.y, 0.002, 0.998)) / uWords);

  vec3 surf = surface(q0 + along(position.xy));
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
    vec2 pc = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * vec2(position.x * fl.x * uCellAspect, position.y * fl.y);
    vec3 fly = c + (right * pc.x + upv * pc.y) * hgt;
    P = mix(fly, surf + (c - C), smoothstep(0.62, 1.0, e));
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);

  // ---- color ----
  vec2 q = q0 + along(position.xy);
  float inside = facing < 0.0 ? 1.0 : 0.0;
  vec3 N = normalize(mat3(viewMatrix) * Nw * facing);
  float light = clamp(0.34 + 0.72 * dot(N, normalize(vec3(-0.42, 0.72, 0.52))), 0.0, 1.0);
  float rim = pow(1.0 - clamp(abs(dot(Nw, V)), 0.0, 1.0), 2.5);
  ${SHADE[type]}
  ${under ? 'k *= 0.42;' : ''}
  k = clamp(k + 0.13 * (iRnd.w - 0.5), 0.0, 1.0);
  k = mix(0.62 + 0.3 * iRnd.w, k, smoothstep(0.55, 1.0, e));   // bright while flying
  vec3 col = k < 0.5 ? mix(iC0, iC1, k * 2.0) : mix(iC1, iC2, k * 2.0 - 1.0);
  float flick = 1.0 + uShimmer * sin(uTime * (1.3 + 2.0 * iRnd.x) + iRnd.w * 60.0);
  float band = C.y - (mod(uTime, 9.0) / 9.0 * 9.0 - 4.5);
  flick += uScan * exp(-band * band * 26.0) * e;
  col *= flick * (1.0 + 0.13 * uPulse);
  col /= max(1.0, max(col.r, max(col.g, col.b)));              // keeps the hue, never white
  float far = smoothstep(2.2, -1.8, dot(P - vec3(0.0, P.y, 0.0), normalize(vec3(cameraPosition.x, 0.0, cameraPosition.z))) * -1.0);
  // The first few hundred words drift from the start. The rest join in flight,
  // as thin streams, so the screen never turns into a wall of text.
  float stream = smoothstep(0.30, 0.95, e) * mix(0.55, 1.0, smoothstep(0.8, 1.0, e));
  float drift = smoothstep(0.4 + 1.1 * iRnd.w, 1.4 + 1.1 * iRnd.w, uIntro) * mix(0.22, 1.0, far);
  float appear = mix(stream, mix(drift, 1.0, e), isEarly);
  vCol = col * appear * ${under ? '(0.78 * smoothstep(0.7, 1.0, e))' : '1.0'};
  vGlow = (1.0 + 0.6 * uPulse) * mix(1.15, 1.0, e);
}`;

export const wordFragment = /* glsl */`
precision highp float;
uniform sampler2D uAtlas;
uniform float uGlow, uBright;
in vec2 vUv; in vec3 vCol; in float vGlow;
out vec4 outColor;
void main(){
  vec4 s = texture(uAtlas, vUv, -0.6);
  float core = clamp(s.r * 1.35, 0.0, 1.0);
  float a = max(core, s.g * uGlow * vGlow);
  outColor = vec4(vCol * a * uBright, 1.0);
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
