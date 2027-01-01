// Background music, and the opening screen for phones that refuse to start it alone.
//
// iPhones only allow sound after a real tap, and no code can get around that. So we
// first try without one. If the phone says no, a 🌹 button waits, and that single tap
// starts the music and the bouquet together.
//
// Two things here matter on iPhones, please keep them:
//  - a plain <audio> element, because Web Audio goes quiet with the silent switch on;
//  - a real "click" on a real button. Swipes do not count as permission, and the
//    bouquet's own touch handling (controls.js) cancels clicks everywhere else.

function makeButton(note) {
  const button = document.createElement('button');
  button.id = 'open'; button.type = 'button';
  button.innerHTML = '<span class="rose" aria-hidden="true">🌹</span><span class="tap" lang="en">tap</span>';
  if (note) {
    const line = document.createElement('span');
    line.className = 'note'; line.dir = 'rtl'; line.textContent = note;
    button.append(line);
  }
  // Keep the page's gesture blocking away from this button, or the click never comes.
  for (const n of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'dblclick'])
    button.addEventListener(n, (e) => e.stopPropagation(), { passive: true });
  return button;
}

// Resolves when the bouquet may open.
export async function openWithMusic(CONFIG) {
  if (!(CONFIG.musicVolume > 0)) return;
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older Safari */ }
  const song = new Audio(new URL('../assets/song.mp3', import.meta.url).href);
  song.loop = true; song.preload = 'auto'; song.volume = Math.min(1, CONFIG.musicVolume);

  let started = false;
  const play = () => song.play().then(() => {
    started = true;
    if (document.hidden) song.pause();     // they left while it was loading
  });
  const again = () => { if (started && song.paused && !document.hidden) play().catch(() => {}); };
  // Quiet while the page is out of sight. After that, or after a phone call, it goes on.
  document.addEventListener('visibilitychange', () => (document.hidden ? song.pause() : again()));
  addEventListener('pagehide', () => song.pause());
  addEventListener('pageshow', again);
  for (const n of ['pointerup', 'touchend', 'keydown']) addEventListener(n, again, { capture: true, passive: true });

  // A refusal comes back at once; a slow connection does not, so don't wait for the download.
  const refused = await Promise.race([
    play().then(() => false, (error) => {
      if (error.name !== 'NotAllowedError') console.warn('The music could not be loaded.', error);
      return error.name === 'NotAllowedError';
    }),
    new Promise((done) => setTimeout(done, 1000, false)),
  ]);
  if (!refused) return;

  const button = makeButton(CONFIG.tapNote);
  document.body.append(button);
  await new Promise((done) => button.addEventListener('click', () => {
    play().catch((error) => console.warn('The music did not start.', error));
    done();
  }, { once: true }));
  button.classList.add('gone');
  setTimeout(() => button.remove(), 900);
}
