// Background music: one quiet loop with a little room echo.
//
// Browsers refuse to make sound before the visitor touches the page, and no code
// can get around that. So everything is prepared right away on a paused clock, and
// the first tap (or click, or key) starts it from the beginning.
// Web Audio is used because iPhones ignore the volume of a plain <audio> element.

// The file holds the loop plus 0.25 s of overlap on both sides. Every decoder trims
// MP3s a little differently; with the overlap the seam is silent in all of them.
const LOOP_START = 0.25, LOOP_LENGTH = 49.2263; // exactly 96 beats
const BEAT = LOOP_LENGTH / 96;

// The sound of the room: a soft tail that fades away, and again, fainter, on the beat.
function makeRoom(ctx) {
  const rate = ctx.sampleRate, room = ctx.createBuffer(2, Math.ceil(rate * 2.6), rate);
  for (let c = 0; c < 2; c++) {
    const out = room.getChannelData(c);
    for (const [delay, level] of [[0.03, 1], [BEAT * 0.75, 0.6], [BEAT * 1.5, 0.3]]) {
      const from = Math.round(delay * rate);
      let soft = 0;
      for (let i = from; i < out.length; i++) {
        const t = (i - from) / rate;
        soft += (Math.random() * 2 - 1 - soft) * 0.25;  // takes the hiss off
        out[i] += soft * level * Math.min(1, t / 0.008) * Math.exp(-t * 3.6);
      }
    }
    // Die away completely instead of stopping short.
    const end = Math.round(rate * 0.3);
    for (let i = 0; i < end; i++) out[out.length - 1 - i] *= i / end;
  }
  return room;
}

export function createMusic(CONFIG) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context || !(CONFIG.musicVolume > 0)) return;
  // Without this, an iPhone with the silent switch on plays nothing.
  if (CONFIG.musicOnSilent && navigator.audioSession) {
    try { navigator.audioSession.type = 'playback'; } catch { /* older Safari */ }
  }
  const ctx = new Context({ latencyHint: 'playback' }); // big buffers: no crackle while the 3D works hard

  const wake = () => { if (!document.hidden && ctx.state !== 'running') ctx.resume().catch(() => {}); };
  const sleep = () => { ctx.suspend().catch(() => {}); };
  // Kept for good, not just once: a phone call can stop the sound, and the next touch brings it back.
  for (const n of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'])
    addEventListener(n, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? sleep() : wake()));
  addEventListener('pagehide', sleep);
  addEventListener('pageshow', wake);

  (async () => {
    const answer = await fetch(new URL('../assets/music.mp3', import.meta.url), { priority: 'low' });
    if (!answer.ok) throw new Error(`music.mp3: ${answer.status}`);
    const song = ctx.createBufferSource();
    song.buffer = await ctx.decodeAudioData(await answer.arrayBuffer());
    song.loop = true; song.loopStart = LOOP_START; song.loopEnd = LOOP_START + LOOP_LENGTH;

    const volume = ctx.createGain(), echo = ctx.createGain(), room = ctx.createConvolver();
    echo.gain.value = CONFIG.musicEcho; room.buffer = makeRoom(ctx);
    song.connect(volume);
    song.connect(room).connect(echo).connect(volume);
    volume.connect(ctx.destination);

    // While the page is still silent this clock stands still, so nothing is missed.
    const now = ctx.currentTime;
    volume.gain.setValueAtTime(0, now);
    volume.gain.linearRampToValueAtTime(CONFIG.musicVolume, now + Math.max(0.05, CONFIG.musicFadeIn));
    song.start(now, LOOP_START);
    wake();
  })().catch((error) => console.warn('The music could not be loaded.', error));
  return ctx;
}
