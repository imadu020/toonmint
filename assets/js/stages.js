/* ToonMint stages — clean original vector backdrops, drawn in code.
   Unit space: height = 100, width = W (56.25 for 9:16, 177.8 for 16:9).
   Dark, muted palettes so the glowing stick figures carry the picture.
   Every stage is deterministic (seeded) — preview and export match. */

export const STAGE_GROUND = { sea: 64, island: 77 };
export const groundOf = stage => STAGE_GROUND[stage] ?? 82;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sky(ctx, W, top, mid, bot) {
  const g = ctx.createLinearGradient(0, 0, 0, 100);
  g.addColorStop(0, top); g.addColorStop(0.55, mid); g.addColorStop(1, bot);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 100);
}
function moon(ctx, x, y, r, color = '#F5Eeda') {
  ctx.save();
  ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 22;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function stars(ctx, W, seed, n = 42, maxY = 44) {
  const r = rng(seed);
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < n; i++) {
    const x = r() * W, y = r() * maxY, s = r() * 0.55 + 0.25;
    ctx.fillRect(x, y, s, s);
  }
}
function ground(ctx, W, gy, color) {
  ctx.fillStyle = color; ctx.fillRect(0, gy, W, 100 - gy);
}

const PAINTERS = {
  field(ctx, W, t) {
    sky(ctx, W, '#141b38', '#27335f', '#4a3560');
    stars(ctx, W, 11);
    moon(ctx, W * 0.82, 13, 4.6);
    ctx.fillStyle = '#1d2b26';
    ctx.beginPath(); ctx.moveTo(0, 82);
    ctx.quadraticCurveTo(W * 0.3, 74, W * 0.58, 80);
    ctx.quadraticCurveTo(W * 0.8, 84, W, 79); ctx.lineTo(W, 82); ctx.closePath(); ctx.fill();
    ground(ctx, W, 82, '#16211c');
    ctx.strokeStyle = '#24382c'; ctx.lineWidth = 0.7; ctx.lineCap = 'round';
    const r = rng(12);
    for (let i = 0; i < W / 3.4; i++) {
      const x = r() * W, y = 84 + r() * 13, h = 1.6 + r() * 1.8;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 0.7, y - h); ctx.moveTo(x, y); ctx.lineTo(x + 0.7, y - h * 0.8); ctx.stroke();
    }
  },
  prison(ctx, W) {
    sky(ctx, W, '#191922', '#23232e', '#2c2c38');
    ctx.fillStyle = '#26262f'; ctx.fillRect(0, 0, W, 82);
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 0.5;
    for (let y = 8; y < 82; y += 8) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    for (let x = 6; x < W; x += 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 82); ctx.stroke(); }
    // barred window, top right, with a shaft of moonlight
    const wx = W * 0.68, wy = 8, ww = W * 0.2, wh = 26;
    ctx.fillStyle = '#0e1424'; ctx.fillRect(wx, wy, ww, wh);
    ctx.fillStyle = '#31456e'; ctx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
    moon(ctx, wx + ww * 0.62, wy + wh * 0.34, 2.6, '#dfe9ff');
    ctx.fillStyle = '#05070c';
    for (let i = 0; i <= 4; i++) ctx.fillRect(wx + (ww / 4) * i - 0.7, wy, 1.4, wh);
    ctx.fillRect(wx, wy + wh / 2 - 0.7, ww, 1.4);
    ctx.fillStyle = 'rgba(190,210,255,.07)';
    ctx.beginPath(); ctx.moveTo(wx, wy + wh); ctx.lineTo(wx + ww, wy + wh); ctx.lineTo(wx + ww * 0.4, 82); ctx.lineTo(wx - ww * 0.5, 82); ctx.closePath(); ctx.fill();
    // cell door, left
    ctx.strokeStyle = '#101016'; ctx.lineWidth = 1.6;
    ctx.strokeRect(W * 0.06, 26, W * 0.17, 56);
    ctx.fillStyle = '#101016';
    for (let i = 1; i <= 3; i++) ctx.fillRect(W * 0.06 + (W * 0.17 / 4) * i - 0.6, 28, 1.2, 30);
    ground(ctx, W, 82, '#17171f');
  },
  sea(ctx, W, t) {
    sky(ctx, W, '#0d1830', '#1b2f55', '#274068');
    stars(ctx, W, 21, 30, 30);
    moon(ctx, W * 0.2, 11, 4.2);
    ctx.fillStyle = '#0a2e45'; ctx.fillRect(0, 46, W, 28);
    const g = ctx.createLinearGradient(0, 46, 0, 100);
    g.addColorStop(0, '#0d3a58'); g.addColorStop(1, '#071e33');
    ctx.fillStyle = g; ctx.fillRect(0, 46, W, 54);
    ctx.strokeStyle = 'rgba(140,200,240,.4)'; ctx.lineWidth = 0.55; ctx.lineCap = 'round';
    const r = rng(22);
    for (let row = 0; row < 9; row++) {
      const y = 49 + row * 5.6, off = Math.sin(t * 1.3 + row * 1.7) * 1.6;
      for (let i = 0; i < 6; i++) {
        const x = ((r() * W + off + row * 7) % W);
        const len = 2.4 + r() * 3.4;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(Math.min(W, x + len), y); ctx.stroke();
      }
    }
    // moonlight shimmer under the moon
    ctx.strokeStyle = 'rgba(245,238,218,.35)'; ctx.lineWidth = 0.6;
    for (let i = 0; i < 5; i++) {
      const y = 49 + i * 3.4, len = 3.6 - i * 0.45, x = W * 0.2 - len / 2 + Math.sin(t * 1.4 + i * 1.9) * 0.7;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
    }
  },
  island(ctx, W, t) {
    PAINTERS.sea(ctx, W, t);
    // sand mound
    ctx.fillStyle = '#8a6f42';
    ctx.beginPath(); ctx.moveTo(W * 0.16, 82);
    ctx.quadraticCurveTo(W * 0.5, 66, W * 0.86, 82); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a5854f';
    ctx.beginPath(); ctx.moveTo(W * 0.24, 82);
    ctx.quadraticCurveTo(W * 0.5, 70.5, W * 0.78, 82); ctx.closePath(); ctx.fill();
    // palm
    const px = W * 0.72, py = 71;
    ctx.strokeStyle = '#3d2c17'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px, py + 8); ctx.quadraticCurveTo(px + 1.5, py, px + 3.4, py - 7); ctx.stroke();
    ctx.strokeStyle = '#2e5d33'; ctx.lineWidth = 1.7;
    for (let i = 0; i < 6; i++) {
      const a = -0.25 - i * 0.42, ex = px + 3.4 + Math.cos(a) * 8.5, ey = py - 7 + Math.sin(a) * 5.5 + 2.4;
      ctx.beginPath(); ctx.moveTo(px + 3.4, py - 7); ctx.quadraticCurveTo(px + 3.4 + Math.cos(a) * 5, py - 7 + Math.sin(a) * 5 - 1.6, ex, ey); ctx.stroke();
    }
    ctx.fillStyle = '#4a3517';
    ctx.beginPath(); ctx.arc(px + 2.6, py - 6, 1.15, 0, 7); ctx.arc(px + 4.4, py - 5.4, 1.05, 0, 7); ctx.fill();
  },
  city(ctx, W) {
    sky(ctx, W, '#101527', '#1d2542', '#33355c');
    stars(ctx, W, 31, 26, 30);
    moon(ctx, W * 0.14, 10, 3.6);
    const r = rng(32);
    const layer = (base, color, hMin, hMax) => {
      ctx.fillStyle = color;
      let x = -2;
      while (x < W + 2) {
        const bw = 6 + r() * 9, bh = hMin + r() * (hMax - hMin);
        ctx.fillRect(x, base - bh, bw, bh + (82 - base));
        ctx.fillStyle = 'rgba(255,196,86,.85)';
        const cols = Math.floor(bw / 2.6), rows = Math.floor(bh / 3.4);
        for (let cxi = 0; cxi < cols; cxi++) for (let ryi = 0; ryi < rows; ryi++) {
          if (r() > 0.42) continue;
          ctx.fillRect(x + 1 + cxi * 2.6, base - bh + 1.6 + ryi * 3.4, 1.15, 1.5);
        }
        ctx.fillStyle = color;
        x += bw + 0.8 + r() * 2;
      }
    };
    layer(80, '#171d33', 18, 40);
    layer(82, '#0c101f', 10, 26);
    ground(ctx, W, 82, '#0a0d18');
    ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(0, 90, W, 0.7);
    // street lamps
    ctx.fillStyle = '#05070d';
    for (const fx of [0.08, 0.93]) {
      const x = W * fx;
      ctx.fillRect(x - 0.4, 62, 0.8, 20);
      ctx.save(); ctx.fillStyle = '#ffd98a'; ctx.shadowColor = '#ffd98a'; ctx.shadowBlur = 13;
      ctx.beginPath(); ctx.arc(x, 60.5, 1.5, 0, 7); ctx.fill(); ctx.restore();
    }
  },
  forest(ctx, W, t) {
    sky(ctx, W, '#0c1a14', '#14291e', '#1d3a28');
    stars(ctx, W, 41, 20, 26);
    moon(ctx, W * 0.86, 9, 3.4, '#e8f3e2');
    const r = rng(42);
    const trees = (color, yBase, sMin, sMax, n) => {
      ctx.fillStyle = color;
      for (let i = 0; i < n; i++) {
        const x = r() * W, s = sMin + r() * (sMax - sMin), y = yBase + r() * 3;
        ctx.fillRect(x - 0.5 * s * 0.14, y - s * 0.32, s * 0.14, s * 0.32);
        ctx.beginPath();
        ctx.moveTo(x - s * 0.34, y - s * 0.22); ctx.lineTo(x, y - s); ctx.lineTo(x + s * 0.34, y - s * 0.22); ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x - s * 0.27, y - s * 0.5); ctx.lineTo(x, y - s * 1.12); ctx.lineTo(x + s * 0.27, y - s * 0.5); ctx.closePath(); ctx.fill();
      }
    };
    trees('#122a1c', 80, 16, 26, Math.ceil(W / 9));
    trees('#08160e', 84, 22, 36, Math.ceil(W / 7));
    ground(ctx, W, 82, '#0a1710');
    // fireflies
    const rf = rng(43);
    ctx.fillStyle = 'rgba(190,255,150,.8)';
    for (let i = 0; i < 9; i++) {
      const x = (rf() * W + Math.sin(t * 0.6 + i * 2.1) * 2 + W) % W;
      const y = 52 + rf() * 26 + Math.cos(t * 0.8 + i) * 1.6;
      ctx.beginPath(); ctx.arc(x, y, 0.5, 0, 7); ctx.fill();
    }
  },
  mountain(ctx, W) {
    sky(ctx, W, '#131c33', '#24304f', '#3c4468');
    stars(ctx, W, 51, 40, 36);
    moon(ctx, W * 0.78, 12, 4);
    const peak = (x, base, h, wHalf, rock, snow) => {
      ctx.fillStyle = rock;
      ctx.beginPath(); ctx.moveTo(x - wHalf, base); ctx.lineTo(x, base - h); ctx.lineTo(x + wHalf, base); ctx.closePath(); ctx.fill();
      ctx.fillStyle = snow;
      ctx.beginPath(); ctx.moveTo(x - wHalf * 0.3, base - h * 0.72); ctx.lineTo(x, base - h); ctx.lineTo(x + wHalf * 0.3, base - h * 0.72);
      ctx.lineTo(x + wHalf * 0.12, base - h * 0.8); ctx.lineTo(x, base - h * 0.74); ctx.lineTo(x - wHalf * 0.14, base - h * 0.82); ctx.closePath(); ctx.fill();
    };
    peak(W * 0.2, 84, 44, W * 0.3, '#232c44', '#aebad6');
    peak(W * 0.62, 84, 58, W * 0.36, '#1a2238', '#c3cfe6');
    peak(W * 0.94, 84, 38, W * 0.26, '#232c44', '#aebad6');
    ctx.fillStyle = '#141b2d';
    ctx.beginPath(); ctx.moveTo(0, 84); ctx.quadraticCurveTo(W * 0.4, 76, W, 84); ctx.lineTo(W, 100); ctx.lineTo(0, 100); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(220,232,255,.25)';
    ctx.beginPath(); ctx.moveTo(0, 84); ctx.quadraticCurveTo(W * 0.4, 76, W, 84); ctx.quadraticCurveTo(W * 0.4, 79.5, 0, 86.5); ctx.closePath(); ctx.fill();
  },
  desert(ctx, W) {
    sky(ctx, W, '#2b1a2e', '#59304a', '#a35a41');
    stars(ctx, W, 61, 16, 20);
    ctx.save();
    const g = ctx.createRadialGradient(W * 0.5, 66, 2, W * 0.5, 66, 26);
    g.addColorStop(0, 'rgba(255,166,88,.9)'); g.addColorStop(0.25, 'rgba(255,140,80,.45)'); g.addColorStop(1, 'rgba(255,140,80,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 30, W, 70); ctx.restore();
    ctx.fillStyle = '#ffb37a'; ctx.beginPath(); ctx.arc(W * 0.5, 66, 6.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#5d3423';
    ctx.beginPath(); ctx.moveTo(0, 80); ctx.quadraticCurveTo(W * 0.3, 70, W * 0.62, 79); ctx.quadraticCurveTo(W * 0.85, 85, W, 80); ctx.lineTo(W, 100); ctx.lineTo(0, 100); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6e3e27';
    ctx.beginPath(); ctx.moveTo(0, 86); ctx.quadraticCurveTo(W * 0.45, 78, W, 88); ctx.lineTo(W, 100); ctx.lineTo(0, 100); ctx.closePath(); ctx.fill();
    // cactus
    const cx = W * 0.87, cy = 84;
    ctx.strokeStyle = '#173d24'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy + 6); ctx.lineTo(cx, cy - 8);
    ctx.moveTo(cx, cy - 3); ctx.lineTo(cx - 3.4, cy - 3); ctx.lineTo(cx - 3.4, cy - 6.4);
    ctx.moveTo(cx, cy - 4.6); ctx.lineTo(cx + 3.2, cy - 4.6); ctx.lineTo(cx + 3.2, cy - 8.4); ctx.stroke();
  },
  room(ctx, W) {
    sky(ctx, W, '#241d2b', '#2e2436', '#372b40');
    ctx.fillStyle = '#2c2333'; ctx.fillRect(0, 0, W, 82);
    ctx.fillStyle = '#3d2f47'; ctx.fillRect(0, 62, W, 20);
    // window with night sky
    const wx = W * 0.6, wy = 10, ww = W * 0.26, wh = 34;
    ctx.fillStyle = '#131c33'; ctx.fillRect(wx, wy, ww, wh);
    const r = rng(72); ctx.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 14; i++) ctx.fillRect(wx + 1.5 + r() * (ww - 3), wy + 1.5 + r() * (wh - 3), 0.55, 0.55);
    moon(ctx, wx + ww * 0.7, wy + wh * 0.3, 2.5, '#dfe9ff');
    ctx.strokeStyle = '#171019'; ctx.lineWidth = 1.6; ctx.strokeRect(wx, wy, ww, wh);
    ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh); ctx.stroke();
    // door
    ctx.fillStyle = '#1d1622'; ctx.fillRect(W * 0.08, 24, W * 0.16, 58);
    ctx.fillStyle = '#c9a44a'; ctx.beginPath(); ctx.arc(W * 0.08 + W * 0.16 - 2.2, 54, 0.9, 0, 7); ctx.fill();
    // picture frame
    ctx.strokeStyle = '#4a3a28'; ctx.lineWidth = 1.2; ctx.strokeRect(W * 0.36, 16, W * 0.13, 12);
    ctx.fillStyle = '#574b6e'; ctx.fillRect(W * 0.36 + 1, 17, W * 0.13 - 2, 10);
    ground(ctx, W, 82, '#201825');
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 0.5;
    for (let x = 4; x < W; x += 9) { ctx.beginPath(); ctx.moveTo(x, 84); ctx.lineTo(x - 2, 99); ctx.stroke(); }
  },
  cave(ctx, W) {
    sky(ctx, W, '#0a0a10', '#101018', '#16161f');
    ctx.fillStyle = '#13131b'; ctx.fillRect(0, 0, W, 100);
    // rock arch + light opening at the back
    const cx = W * 0.5;
    const g = ctx.createRadialGradient(cx, 40, 2, cx, 40, 34);
    g.addColorStop(0, 'rgba(150,180,230,.34)'); g.addColorStop(1, 'rgba(150,180,230,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 100);
    ctx.fillStyle = '#1d2436';
    ctx.beginPath(); ctx.ellipse(cx, 44, W * 0.17, 26, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#08080d';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, 100); ctx.lineTo(0, 100); ctx.closePath();
    ctx.ellipse(cx, 44, W * 0.19, 28, 0, 0, 7);
    ctx.fill('evenodd');
    // stalactites
    ctx.fillStyle = '#1c1c26';
    const r = rng(82);
    for (let i = 0; i < W / 4.4; i++) {
      const x = r() * W, wdt = 2 + r() * 3.4, h = 5 + r() * 11;
      if (Math.abs(x - cx) < W * 0.17 && r() > 0.4) continue;
      ctx.beginPath(); ctx.moveTo(x - wdt / 2, 0); ctx.lineTo(x + wdt / 2, 0); ctx.lineTo(x, h); ctx.closePath(); ctx.fill();
    }
    ground(ctx, W, 82, '#0d0d13');
    ctx.fillStyle = '#1a1a24';
    for (let i = 0; i < W / 6; i++) {
      const x = r() * W, s = 1.6 + r() * 3;
      ctx.beginPath(); ctx.moveTo(x, 84 + r() * 10); ctx.lineTo(x + s, 84 + r() * 10); ctx.lineTo(x + s / 2, 84 + r() * 10 - s * 0.7); ctx.closePath(); ctx.fill();
    }
  },
};

export function drawStage(ctx, stage, W, t = 0) {
  (PAINTERS[stage] || PAINTERS.field)(ctx, W, t);
}
