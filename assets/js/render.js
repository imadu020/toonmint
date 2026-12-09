/* ToonMint frame renderer — one function draws any moment of the video.
   Preview and export call the exact same code, so the downloaded file is
   the preview, frame for frame. Unit space: height 100, width follows
   the canvas aspect (56.25 for 9:16, 177.78 for 16:9). */

import { drawStage, groundOf } from './stages.js';
import { poseFor, drawFigure } from './rig.js';

export const TITLE_DUR = 1.6;
export const FIG_H = 36;

export function buildTimeline(sb) {
  const segments = [{ kind: 'title', index: -1, start: 0, dur: TITLE_DUR }];
  let t = TITLE_DUR;
  sb.scenes.forEach((s, i) => { segments.push({ kind: 'scene', index: i, start: t, dur: s.duration }); t += s.duration; });
  return { segments, total: t };
}

export function segmentAt(timeline, t) {
  for (const seg of timeline.segments) if (t < seg.start + seg.dur) return seg;
  return timeline.segments[timeline.segments.length - 1];
}

const easeIO = x => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
const TRAVEL = new Set(['walk', 'run', 'swim', 'row']);

function wrapText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function drawCaption(ctx, caption, W) {
  const text = String(caption || '').toUpperCase();
  if (!text) return;
  // readability gradient at the foot of the frame
  const g = ctx.createLinearGradient(0, 82, 0, 100);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.52)');
  ctx.fillStyle = g; ctx.fillRect(0, 82, W, 18);
  let size = W < 70 ? 5.4 : 4.6;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  let lines = [];
  for (; size > 2.6; size -= 0.3) {
    ctx.font = `800 ${size}px Inter, "Segoe UI", system-ui, sans-serif`;
    lines = wrapText(ctx, text, W * 0.92);
    if (lines.length <= 2) break;
  }
  const lh = size * 1.16;
  const base = 97.6 - (lines.length - 1) * lh;
  ctx.lineJoin = 'round';
  lines.forEach((ln, i) => {
    const y = base - (lines.length - 1 - i) * lh;
    ctx.strokeStyle = 'rgba(0,0,0,.88)'; ctx.lineWidth = size * 0.24;
    ctx.strokeText(ln, W / 2, y);
    ctx.fillStyle = '#fff';
    ctx.fillText(ln, W / 2, y);
  });
}

function drawBoat(ctx, x, waterY, W) {
  ctx.save();
  ctx.fillStyle = '#5d4020';
  ctx.strokeStyle = '#2e1f0e'; ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(x - W * 0.13, waterY - 1.2);
  ctx.lineTo(x + W * 0.13, waterY - 1.2);
  ctx.lineTo(x + W * 0.09, waterY + 3.4);
  ctx.lineTo(x - W * 0.09, waterY + 3.4);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#7a5626';
  ctx.fillRect(x - W * 0.13, waterY - 2.1, W * 0.26, 1.1);
  ctx.restore();
}

function figureX(scene, who, W, p) {
  // who: 0 = lead, 1 = second, 2 = third
  if (TRAVEL.has(scene.action)) {
    const start = W * 0.16, end = W * 0.78;
    const lead = start + (end - start) * easeIO(Math.min(1, p));
    return lead - who * W * 0.15;
  }
  if (scene.action === 'climb') return [W * 0.44, W * 0.68, W * 0.24][who];
  return [W * 0.38, W * 0.66, W * 0.86][who];
}

function companionAction(scene, who) {
  if (TRAVEL.has(scene.action)) return scene.action;
  if (scene.action === 'fight') return who === 1 ? 'flinch' : 'idle';
  if (scene.action === 'celebrate') return 'celebrate';
  if (scene.action === 'scared') return 'scared';
  return 'idle';
}

export function drawScene(ctx, sb, scene, t, W, glowPx) {
  const dur = scene.duration;
  const p = dur > 0 ? Math.min(1, t / dur) : 0;
  drawStage(ctx, scene.stage, W, t);
  const gy = groundOf(scene.stage);
  const colorOf = name => (sb.characters.find(c => c.name === name) || {}).color || '#FFEA00';
  const chars = scene.chars && scene.chars.length ? scene.chars : [sb.characters[0].name];

  if (scene.action === 'row') {
    const bx = figureX(scene, 0, W, p);
    drawBoat(ctx, bx + W * 0.02, gy, W);
  }
  chars.forEach((name, who) => {
    const isLead = who === 0;
    const action = isLead ? scene.action : companionAction(scene, who);
    const x = figureX(scene, who, W, p);
    const facing = TRAVEL.has(scene.action) || isLead ? 1 : -1;
    const tt = action === scene.action && !isLead ? t + 0.35 : t;
    const pose = poseFor(action, tt, dur);
    // soft ground shadow (not for water scenes)
    if (scene.stage !== 'sea' && scene.stage !== 'island' && action !== 'swim' && action !== 'row') {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,.32)';
      ctx.beginPath(); ctx.ellipse(x, gy + 1.1, FIG_H * 0.30, 1.5, 0, 0, 7); ctx.fill();
      ctx.restore();
    }
    const P = drawFigure(ctx, { x, groundY: gy, h: FIG_H, facing, color: colorOf(name), pose, glowPx });
    if (action === 'sleep') {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.textAlign = 'center';
      const zx = P.head.x - 3, zy = P.head.y - 6 - Math.sin(t * 1.6) * 0.8;
      ctx.font = '800 4.6px Inter, system-ui, sans-serif';
      ctx.fillText('Z', zx, zy);
      ctx.font = '800 3.4px Inter, system-ui, sans-serif';
      ctx.fillText('z', zx - 3.4, zy - 3.6);
      ctx.restore();
    }
    // name tag on the first scene a character appears in is handled by the
    // storyboard UI; in-video we keep the kit look: no labels.
  });
  drawCaption(ctx, scene.caption, W);
}

export function drawTitleCard(ctx, sb, t, W) {
  const first = sb.scenes[0];
  drawStage(ctx, first ? first.stage : 'field', W, t);
  ctx.fillStyle = 'rgba(4,4,12,.55)'; ctx.fillRect(0, 0, W, 100);
  const title = String(sb.title || 'MY STORY').toUpperCase();
  let size = W < 70 ? 8.6 : 7.4;
  ctx.textAlign = 'center';
  let lines = [];
  for (; size > 3.4; size -= 0.4) {
    ctx.font = `800 ${size}px Inter, "Segoe UI", system-ui, sans-serif`;
    lines = wrapText(ctx, title, W * 0.88);
    if (lines.length <= 3) break;
  }
  const lh = size * 1.14;
  const y0 = 50 - ((lines.length - 1) * lh) / 2;
  ctx.lineJoin = 'round';
  lines.forEach((ln, i) => {
    const y = y0 + i * lh;
    ctx.strokeStyle = 'rgba(0,0,0,.9)'; ctx.lineWidth = size * 0.22;
    ctx.strokeText(ln, W / 2, y);
    ctx.fillStyle = '#FFD54F';
    ctx.fillText(ln, W / 2, y);
  });
  ctx.font = '600 3.2px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillText('A STICKMAN STORY', W / 2, y0 + lines.length * lh + 3);
  ctx.font = '500 2.5px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.fillText('Made with ToonMint', W / 2, 96.5);
}

export function drawFrame(ctx, sb, timeline, timeSec) {
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  const scale = ch / 100, W = cw / scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const glowPx = Math.max(5, ch * 0.009);
  const seg = segmentAt(timeline, timeSec);
  const local = Math.min(seg.dur - 0.001, Math.max(0, timeSec - seg.start));
  if (seg.kind === 'title') drawTitleCard(ctx, sb, local, W);
  else drawScene(ctx, sb, sb.scenes[seg.index], local, W, glowPx);
  // overall progress bar (top edge)
  ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(0, 0, W, 0.85);
  ctx.fillStyle = '#FF3D00'; ctx.fillRect(0, 0, W * Math.min(1, timeSec / timeline.total), 0.85);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return seg;
}

export function drawThumb(canvas, sb, sceneIndex) {
  const ctx = canvas.getContext('2d');
  const scale = canvas.height / 100, W = canvas.width / scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const scene = sb.scenes[sceneIndex];
  drawScene(ctx, sb, scene, scene.duration * 0.45, W, 8);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
