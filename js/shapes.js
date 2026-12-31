// The shape of a petal, a leaf and a stem, written twice: once in JavaScript
// (used once at start-up to lay the words out evenly) and once in GLSL (used by
// the graphics chip every frame). IF YOU CHANGE ONE, CHANGE THE OTHER.

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

/** How open one petal is. bloom: 0..1 animation, open: the flower's final openness. */
export function petalOpen(bloom, open, t) {
  const k = clamp(bloom * 1.6 - 0.6 * (1 - t));
  return k * k * (3 - 2 * k) * mix(open * open, open, t);
}

/**
 * A point on a petal. u: -1..1 across, v: 0..1 base to tip.
 * t: 0 = innermost petal, 1 = outermost. o: how open it is.
 */
export function petalPoint(u, v, theta, t, seed, o) {
  const au = Math.abs(u);
  const vv = v * (1 - 0.30 * Math.pow(au, 2.6) + 0.07 * (1 - au) * (1 - au));
  const R = mix(mix(0.05, 0.27, t), mix(0.075, 0.60, Math.pow(t, 1.30)), o);
  const H = mix(mix(0.80, 0.98, t), mix(1.00, 0.60, Math.pow(t, 0.9)), o) * (1 + 0.12 * (seed - 0.5));
  const W = mix(mix(2.2, 1.35, t), mix(2.3, 0.74, Math.pow(t, 0.72)), o);
  const lip = o * o * mix(0.035, 0.60, Math.pow(t, 1.7)) * (0.8 + 0.4 * seed);
  const droop = o * mix(0.0, 0.44, t * t) * (0.7 + 0.6 * seed);
  const bowl = 1 - Math.pow(1 - clamp(vv), 2.4);
  const pinch = mix(0.70, 0.34 * (1 - t) * (1 - t), o);
  let l = smooth(0.42, 1.05, vv); l *= l;
  let r = R * (0.14 + 0.86 * bowl) * (1 - pinch * Math.pow(vv, 2.6));
  r += lip * l * (1 + 0.15 * u * u) + u * R * 0.20;
  r += 0.16 * mix(0.25, 1, t) * o * au * au * au * vv;
  let y = H * Math.pow(vv, 1.15) - droop * l * (0.55 + 1.25 * u * u);
  y -= 0.10 * o * t * u * u * vv * vv;
  y += 0.030 * t * o * Math.sin(u * 5 + seed * 20) * vv * vv;
  const phi = theta + u * W * (0.42 + 0.58 * smooth(0, 0.55, vv));
  return [r * Math.sin(phi), y, r * Math.cos(phi)];
}

export const GLSL_SHAPES = /* glsl */`
float petalOpen(float bloom, float open, float t){
  float k = clamp(bloom * 1.6 - 0.6 * (1.0 - t), 0.0, 1.0);
  return k * k * (3.0 - 2.0 * k) * mix(open * open, open, t);
}
vec3 petalPoint(float u, float v, float theta, float t, float seed, float o){
  float au = abs(u);
  float vv = v * (1.0 - 0.30 * pow(au, 2.6) + 0.07 * (1.0 - au) * (1.0 - au));
  float R = mix(mix(0.05, 0.27, t), mix(0.075, 0.60, pow(t, 1.30)), o);
  float H = mix(mix(0.80, 0.98, t), mix(1.00, 0.60, pow(t, 0.9)), o) * (1.0 + 0.12 * (seed - 0.5));
  float W = mix(mix(2.2, 1.35, t), mix(2.3, 0.74, pow(t, 0.72)), o);
  float lip = o * o * mix(0.035, 0.60, pow(t, 1.7)) * (0.8 + 0.4 * seed);
  float droop = o * mix(0.0, 0.44, t * t) * (0.7 + 0.6 * seed);
  float bowl = 1.0 - pow(1.0 - clamp(vv, 0.0, 1.0), 2.4);
  float pinch = mix(0.70, 0.34 * (1.0 - t) * (1.0 - t), o);
  float l = smoothstep(0.42, 1.05, vv); l *= l;
  float r = R * (0.14 + 0.86 * bowl) * (1.0 - pinch * pow(max(vv, 0.0), 2.6));
  r += lip * l * (1.0 + 0.15 * u * u) + u * R * 0.20;
  r += 0.16 * mix(0.25, 1.0, t) * o * au * au * au * vv;
  float y = H * pow(max(vv, 0.0), 1.15) - droop * l * (0.55 + 1.25 * u * u);
  y -= 0.10 * o * t * u * u * vv * vv;
  y += 0.030 * t * o * sin(u * 5.0 + seed * 20.0) * vv * vv;
  float phi = theta + u * W * (0.42 + 0.58 * smoothstep(0.0, 0.55, vv));
  return vec3(r * sin(phi), y, r * cos(phi));
}
float leafWidth(float v){ return pow(max(sin(3.14159 * pow(clamp(v, 0.0, 1.0), 0.78)), 0.0), 0.85); }
// B: base + length, D: direction + half width, N: upper side + droop
vec3 leafPoint(float u, float v, vec4 B, vec4 D, vec4 N){
  float w = D.w * leafWidth(v);
  vec3 X = cross(D.xyz, N.xyz);
  return B.xyz + D.xyz * (B.w * v) + X * (u * w)
    + N.xyz * (0.34 * abs(u) * w - N.w * B.w * v * v + 0.05 * D.w * sin(v * 17.0) * u * u);
}
vec3 bezier(vec3 a, vec3 b, vec3 c, vec3 d, float s){
  float q = 1.0 - s;
  return a * (q*q*q) + b * (3.0*q*q*s) + c * (3.0*q*s*s) + d * (s*s*s);
}
vec3 bezierTangent(vec3 a, vec3 b, vec3 c, vec3 d, float s){
  float q = 1.0 - s;
  return normalize((b - a) * (q*q) + (c - b) * (2.0*q*s) + (d - c) * (s*s));
}
vec3 stemPoint(float s, float ang, float rad, vec3 a, vec3 b, vec3 c, vec3 d){
  vec3 T = bezierTangent(a, b, c, d, s);
  vec3 n1 = normalize(cross(T, vec3(0.02, 0.05, 1.0)));
  vec3 n2 = cross(T, n1);
  return bezier(a, b, c, d, s) + (n1 * cos(ang) + n2 * sin(ang)) * rad * mix(0.82, 1.12, s);
}
`;

/** A point on a leaf. The same math as leafPoint in the GLSL above. */
export function leafPoint(u, v, B, D, N) {
  const w = D[3] * leafWidth(v), lift = 0.34 * Math.abs(u) * w - N[3] * B[3] * v * v + 0.05 * D[3] * Math.sin(v * 17) * u * u;
  const X = [D[1] * N[2] - D[2] * N[1], D[2] * N[0] - D[0] * N[2], D[0] * N[1] - D[1] * N[0]];
  return [0, 1, 2].map((i) => B[i] + D[i] * B[3] * v + X[i] * u * w + N[i] * lift);
}

export const leafWidth = (v) => Math.pow(Math.max(Math.sin(Math.PI * Math.pow(clamp(v), 0.78)), 0), 0.85);
