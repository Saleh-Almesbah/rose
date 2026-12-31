// Touch and mouse: one finger rotates, two fingers zoom, double-tap replays.
// Written by hand (instead of OrbitControls) to have full say over iOS gestures.

export function createControls(el, CONFIG, onDoubleTap) {
  const state = { yaw: 0, pitch: CONFIG.startTilt, zoom: 1 };           // what the camera shows
  const goal = { ...state };                                             // where it is heading
  const pointers = new Map();
  let velocity = 0, lastTouch = -1e9, spin = 1, pinch = 0, moved = 0, multi = false;
  let lastTap = null, clock = 0, downAt = 0;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!pointers.size) { moved = 0; multi = false; downAt = e.timeStamp; }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { el.setPointerCapture(e.pointerId); } catch { /* fine */ }
    velocity = 0;
    if (pointers.size === 2) { pinch = spread(); multi = true; }
  };
  const move = (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (pointers.size === 1) {
      const k = 2.6 / Math.min(innerWidth, innerHeight, 700) * (0.45 + 0.55 * Math.min(1, state.zoom));
      goal.yaw -= dx * k; velocity = -dx * k * 60;
      goal.pitch = clamp(goal.pitch + dy * k * 0.7, CONFIG.minTilt, CONFIG.maxTilt);
    } else if (pointers.size === 2) {
      const d = spread();
      if (pinch > 0 && d > 0) goal.zoom = clamp(goal.zoom * pinch / d, CONFIG.zoomIn, CONFIG.zoomOut);
      pinch = d;
    }
  };
  const up = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    lastTouch = clock;
    if (pointers.size) return;
    const now = e.timeStamp; // when the finger moved, not when a busy phone got around to it
    if (e.type === 'pointerup' && !multi && moved < 14 && now - downAt < 350) {
      if (lastTap && now - lastTap.t < 380 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 48) {
        lastTap = null; onDoubleTap();
      } else lastTap = { t: now, x: e.clientX, y: e.clientY };
    } else lastTap = null;
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    const px = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    goal.zoom = clamp(goal.zoom * Math.exp(clamp(px, -120, 120) * (e.ctrlKey ? 0.010 : 0.0016)), CONFIG.zoomIn, CONFIG.zoomOut);
    lastTouch = clock;
  }, { passive: false });

  // Stop the PAGE from reacting. Safari may ignore the viewport tag, so its own
  // pinch events (gesture*) and touch scrolling are cancelled here as well.
  const block = (e) => { if (e.cancelable) e.preventDefault(); };
  for (const n of ['gesturestart', 'gesturechange', 'gestureend', 'touchstart', 'touchmove', 'touchend', 'dblclick', 'contextmenu', 'selectstart', 'dragstart'])
    document.addEventListener(n, block, { passive: false });

  return {
    state, goal,
    release() { pointers.clear(); },
    update(dt, autoRotate) {
      clock += dt;
      const idle = !pointers.size && clock - lastTouch > CONFIG.resumeRotationAfter;
      spin += ((idle ? 1 : 0) - spin) * (1 - Math.exp(-dt * (idle ? 1.2 : 12)));
      if (!pointers.size) { goal.yaw += velocity * dt; velocity *= Math.exp(-dt * 3.2); }
      goal.yaw -= CONFIG.rotateSpeed * spin * autoRotate * dt;   // autoRotate: 0..1
      const k = 1 - Math.exp(-dt * 11);
      state.yaw += (goal.yaw - state.yaw) * k;
      state.pitch += (goal.pitch - state.pitch) * k;
      state.zoom += (goal.zoom - state.zoom) * k;
    },
  };
}
