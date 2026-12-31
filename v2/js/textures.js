// Draws each COMPLETE word on a 2D canvas, so the browser joins the Arabic
// letters properly, then packs the result into one texture:
//   red channel = the crisp letters, green channel = a soft baked-in glow.

const CELL_W = 1024, CELL_H = 512, MARGIN = 56;

function blur(src, w, h, radius) {
  // Three box blurs look like a gaussian. Done by hand because Safari does not
  // support canvas `filter`.
  let a = src, b = new Float32Array(w * h);
  for (let pass = 0; pass < 3; pass++) {
    for (const horizontal of [true, false]) {
      const n = horizontal ? w : h, lines = horizontal ? h : w;
      const step = horizontal ? 1 : w, lineStep = horizontal ? w : 1;
      const k = 1 / (radius * 2 + 1);
      for (let l = 0; l < lines; l++) {
        const o = l * lineStep; let sum = 0;
        for (let i = -radius; i < n; i++) {
          if (i + radius < n) sum += a[o + (i + radius) * step];
          if (i - radius - 1 >= 0) sum -= a[o + (i - radius - 1) * step];
          if (i >= 0) b[o + i * step] = sum * k;
        }
      }
      [a, b] = [b, a];
    }
  }
  return a;
}

export function makeWordAtlas(THREE, words, fontFamily) {
  const canvas = document.createElement('canvas');
  canvas.width = CELL_W; canvas.height = CELL_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const setup = (px) => {
    ctx.font = `700 ${px}px "${fontFamily}"`;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
  };
  // One font size for all words: the biggest that fits the cell.
  setup(200);
  const measured = words.map((w) => ctx.measureText(w));
  const inkW = (m) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const inkH = (m) => m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  const px = 200 * Math.min(
    (CELL_W - 2 * MARGIN) / Math.max(...measured.map(inkW)),
    (CELL_H - 2 * MARGIN) / Math.max(...measured.map(inkH)));
  setup(px);

  const H = CELL_H * words.length;
  const data = new Uint8Array(CELL_W * H * 4);
  const info = [];
  const DS = 4, sw = CELL_W / DS, sh = CELL_H / DS;

  words.forEach((word, index) => {
    ctx.clearRect(0, 0, CELL_W, CELL_H);
    const m = ctx.measureText(word), w = inkW(m), h = inkH(m);
    const x = CELL_W / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2;
    const y = CELL_H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    ctx.fillStyle = ctx.strokeStyle = '#fff';
    ctx.fillText(word, x, y);
    ctx.lineJoin = 'round'; ctx.lineWidth = px * 0.022; // a touch bolder: survives small sizes
    ctx.strokeText(word, x, y);
    const img = ctx.getImageData(0, 0, CELL_W, CELL_H).data;

    const small = new Float32Array(sw * sh);
    for (let j = 0; j < CELL_H; j++) for (let i = 0; i < CELL_W; i++)
      small[(j >> 2) * sw + (i >> 2)] += img[(j * CELL_W + i) * 4 + 3] / 255 / (DS * DS);
    const soft = blur(small, sw, sh, 7);

    for (let j = 0; j < CELL_H; j++) {
      // Texture rows start at the bottom, canvas rows at the top.
      const row = (index + 1) * CELL_H - 1 - j;
      const fy = Math.min(sh - 1.001, Math.max(0, (j + 0.5) / DS - 0.5)), y0 = fy | 0, ky = fy - y0;
      for (let i = 0; i < CELL_W; i++) {
        const fx = Math.min(sw - 1.001, Math.max(0, (i + 0.5) / DS - 0.5)), x0 = fx | 0, kx = fx - x0;
        const g = (soft[y0 * sw + x0] * (1 - kx) + soft[y0 * sw + x0 + 1] * kx) * (1 - ky)
          + (soft[(y0 + 1) * sw + x0] * (1 - kx) + soft[(y0 + 1) * sw + x0 + 1] * kx) * ky;
        const edge = Math.min(1, Math.min(i, CELL_W - 1 - i, j, CELL_H - 1 - j) / 26);
        const o = (row * CELL_W + i) * 4;
        data[o] = img[(j * CELL_W + i) * 4 + 3];
        data[o + 1] = 255 * Math.min(1, g * 1.9) * edge;
        data[o + 3] = 255;
      }
    }
    // Sizes relative to the height of the tallest word's ink.
    info.push({ aspect: w / h, inkW: w, inkH: h });
  });
  const ref = Math.max(...info.map((i) => i.inkH));
  for (const i of info) {
    i.width = i.inkW / ref;            // ink width when the tallest word is 1 high
    i.cellW = CELL_W / ref;            // full textured quad, including the glow margin
    i.cellH = CELL_H / ref;
  }
  const texture = new THREE.DataTexture(data, CELL_W, H, THREE.RGBAFormat);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { texture, info };
}

/** The infinity sign, drawn as a vector path so it can never become an emoji. */
export function makeInfinityTexture(THREE) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 256, 128);
  const path = () => {
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * Math.PI * 2, d = 1 + Math.sin(a) ** 2;
      const x = 128 + 84 * Math.cos(a) / d, y = 64 + 104 * Math.sin(a) * Math.cos(a) / d;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  for (const [w, a] of [[34, 0.05], [26, 0.06], [18, 0.08]]) {
    ctx.lineWidth = w; ctx.strokeStyle = `rgba(255,255,255,${a})`; path(); ctx.stroke();
  }
  ctx.lineWidth = 9; ctx.strokeStyle = '#fff'; path(); ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
