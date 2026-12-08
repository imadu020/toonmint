/* ToonMint studio — the whole app. Frame-by-frame raster drawing on
   per-layer cells + keyframed objects (shapes, text, bubbles, stickman rig)
   with automatic in-betweening. All local: autosave goes to IndexedDB. */
import * as C from './core.js';
import * as FF from './ffwrap.js';
import * as P from './projects.js';

const $ = id => document.getElementById(id);
const stage = $('stage'), sctx = stage.getContext('2d');

let project = C.makeProject('16:9');
let cells = new Map();           // `${frameId}|${layerId}` -> canvas
let cur = 0;                     // current frame index
let activeLayerId = project.layers[1].id;
let selectedObjId = null;
let tool = 'brush';
let zoom = 0.5;
let playing = false, playTick = 0, lastTs = 0;
let audioEl = new Audio(); audioEl.loop = true;
let audioFileBlob = null;        // for file-kind audio (autosave + export)
let undoStack = [];
let saveTimer = null;
let currentProjectId = null;     // id of the open project in the library
let projectIndex = [];           // metas for every saved project (newest first)

/* ---------- toast ---------- */
let toastTimer = null;
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- cells ---------- */
const cellKey = (f, l) => f + '|' + l;
function getCell(frameIdx, layerId, create = false) {
  const fr = project.frames[frameIdx]; if (!fr) return null;
  const key = cellKey(fr.id, layerId);
  let cv = cells.get(key);
  if (!cv && create) {
    cv = document.createElement('canvas'); cv.width = project.w; cv.height = project.h;
    cells.set(key, cv);
  }
  return cv || null;
}
function cellIsEmpty(cv) {
  if (!cv) return true;
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] !== 0) return false;
  return true;
}
function pushUndo(frameIdx, layerId) {
  const fr = project.frames[frameIdx]; if (!fr) return;
  const key = cellKey(fr.id, layerId);
  const cv = cells.get(key);
  undoStack.push({ key, url: cv ? cv.toDataURL() : null });
  if (undoStack.length > 40) undoStack.shift();
}
function doUndo() {
  const u = undoStack.pop(); if (!u) { toast('Nothing to undo'); return; }
  if (u.url === null) { cells.delete(u.key); }
  else {
    const img = new Image();
    img.onload = () => {
      let cv = cells.get(u.key);
      if (!cv) { cv = document.createElement('canvas'); cv.width = project.w; cv.height = project.h; cells.set(u.key, cv); }
      const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0);
      refreshStage(); refreshThumb(cur);
    };
    img.src = u.url; return;
  }
  refreshStage(); refreshThumb(cur); scheduleSave();
}

/* ---------- object state helpers ---------- */
const objById = id => project.objects.find(o => o.id === id) || null;
const selObj = () => objById(selectedObjId);
function stateOf(obj, frameIdx) { return C.stateAtFrame(obj.keyframes, frameIdx); }
function ensureKeyframe(obj, frameIdx) {
  let kf = obj.keyframes.find(k => k.frame === frameIdx);
  if (kf) return kf;
  const st = stateOf(obj, frameIdx) || C.defaultObjectState();
  kf = { frame: frameIdx, state: JSON.parse(JSON.stringify(st)), easing: 'linear' };
  obj.keyframes.push(kf);
  obj.keyframes.sort((a, b) => a.frame - b.frame);
  return kf;
}
/* Sliders (scale/rotate) create keyframes implicitly — say so, once. */
let kfToastShown = false;
function ensureKeyframeAnnounced(obj, frameIdx) {
  const existed = obj.keyframes.some(k => k.frame === frameIdx);
  const kf = ensureKeyframe(obj, frameIdx);
  if (!existed && !kfToastShown) {
    kfToastShown = true;
    toast('Keyframe added on frame ' + (frameIdx + 1) + ' — the slider set one here so your change tweens from the neighbouring keyframes');
  }
  return kf;
}
function remapKeyframes(fn) {
  for (const o of project.objects) {
    o.keyframes = o.keyframes.map(k => ({ ...k, frame: fn(k.frame) })).filter(k => k.frame >= 0);
    o.keyframes.sort((a, b) => a.frame - b.frame);
  }
}

/* ---------- imported images (U2) ----------
   An image object stores its picture as a dataURL in props.src (so it
   autosaves and travels in project files like everything else). The
   decoded HTMLImageElement is cached per object id; exports wait for
   every image to decode before rendering, so preview == export. */
const imageCache = new Map(); // objId -> { img, src }
function ensureImage(obj) {
  if (!obj || obj.type !== 'image' || !obj.props.src) return Promise.resolve(null);
  const hit = imageCache.get(obj.id);
  if (hit && hit.src === obj.props.src) return hit.ready;
  const img = new Image();
  const ready = new Promise(res => {
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = obj.props.src;
  });
  imageCache.set(obj.id, { img, src: obj.props.src, ready });
  return ready;
}
async function ensureAllImages() {
  await Promise.all(project.objects.filter(o => o.type === 'image').map(o => ensureImage(o)));
}

/* ---------- rendering ---------- */
function drawObject(ctx, obj, frameIdx) {
  const st = stateOf(obj, frameIdx); if (!st) return;
  ctx.save();
  ctx.globalAlpha *= (st.opacity ?? 1);
  const p = obj.props;
  if (obj.type === 'shape') {
    ctx.translate(st.x, st.y); ctx.rotate(C.deg2rad(st.rotation || 0)); ctx.scale(st.scale, st.scale);
    if (C.PROP_KINDS.includes(p.kind)) {
      drawProp(ctx, p.kind, p.w, p.h, p);
    } else {
      ctx.fillStyle = p.fill; ctx.strokeStyle = p.stroke || 'rgba(0,0,0,0)'; ctx.lineWidth = p.strokeWidth || 0;
      if (p.kind === 'ellipse') { ctx.beginPath(); ctx.ellipse(0, 0, p.w / 2, p.h / 2, 0, 0, Math.PI * 2); }
      else { ctx.beginPath(); ctx.rect(-p.w / 2, -p.h / 2, p.w, p.h); }
      ctx.fill(); if (p.strokeWidth) ctx.stroke();
    }
  } else if (obj.type === 'image') {
    const hit = imageCache.get(obj.id);
    if (hit && hit.img.complete && hit.img.naturalWidth) {
      ctx.translate(st.x, st.y); ctx.rotate(C.deg2rad(st.rotation || 0)); ctx.scale(st.scale, st.scale);
      ctx.drawImage(hit.img, -p.w / 2, -p.h / 2, p.w, p.h);
    }
  } else if (obj.type === 'text') {
    ctx.translate(st.x, st.y); ctx.rotate(C.deg2rad(st.rotation || 0)); ctx.scale(st.scale, st.scale);
    ctx.font = `${p.fontStyle || ''} ${p.fontSize}px ${p.font || 'Segoe UI, sans-serif'}`;
    ctx.fillStyle = p.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (p.outline) {
      ctx.strokeStyle = p.outlineColor || '#ffffff';
      ctx.lineWidth = p.outlineWidth || 6; ctx.lineJoin = 'round';
      ctx.strokeText(p.text, 0, 0);
    }
    ctx.fillText(p.text, 0, 0);
  } else if (obj.type === 'bubble') {
    drawBubble(ctx, st, p);
  } else if (obj.type === 'rig') {
    drawRig(ctx, st, p);
  }
  ctx.restore();
}
/* Code-drawn props (U5) — original ToonMint vector art in a w×h box
   centred on the origin. Fill comes from props.fill; details use fixed
   ToonMint palette colours. */
function drawProp(ctx, kind, w, h, p) {
  const fill = p.fill || '#FF3D00';
  const ink = '#1a1a2e';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const path = pts => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x * w / 2, y * h / 2) : ctx.moveTo(x * w / 2, y * h / 2)); ctx.closePath(); };
  if (kind === 'star') {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.45 : 1;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    path(pts); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.stroke();
  } else if (kind === 'heart') {
    ctx.beginPath();
    ctx.moveTo(0, h * 0.38);
    ctx.bezierCurveTo(-w * 0.55, -h * 0.05, -w * 0.32, -h * 0.5, 0, -h * 0.22);
    ctx.bezierCurveTo(w * 0.32, -h * 0.5, w * 0.55, -h * 0.05, 0, h * 0.38);
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.stroke();
  } else if (kind === 'sun') {
    ctx.strokeStyle = fill; ctx.lineWidth = Math.max(3, w * 0.06);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * w * 0.34, Math.sin(a) * h * 0.34);
      ctx.lineTo(Math.cos(a) * w * 0.48, Math.sin(a) * h * 0.48);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, Math.min(w, h) * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.stroke();
  } else if (kind === 'cloud') {
    ctx.fillStyle = fill; ctx.strokeStyle = ink; ctx.lineWidth = 3;
    for (const [cx, cy, r] of [[-0.25, 0.08, 0.26], [0.02, -0.1, 0.34], [0.28, 0.08, 0.24]]) {
      ctx.beginPath(); ctx.arc(cx * w, cy * h, r * Math.min(w, h), 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillRect(-w * 0.26, 0, w * 0.54, h * 0.2);
    ctx.beginPath(); ctx.moveTo(-w * 0.27, h * 0.2); ctx.lineTo(w * 0.29, h * 0.2); ctx.stroke();
  } else if (kind === 'tree') {
    ctx.fillStyle = '#8a5a2b'; ctx.fillRect(-w * 0.06, h * 0.08, w * 0.12, h * 0.4);
    ctx.fillStyle = fill;
    for (const [cy, rw] of [[-0.28, 0.3], [-0.05, 0.42], [0.16, 0.5]]) {
      ctx.beginPath(); ctx.arc(0, cy * h, rw * Math.min(w, h), 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = ink; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -0.05 * h, 0.42 * Math.min(w, h), 0, Math.PI * 2); ctx.stroke();
  } else if (kind === 'house') {
    ctx.fillStyle = fill; ctx.strokeStyle = ink; ctx.lineWidth = 3;
    ctx.fillRect(-w * 0.36, -h * 0.02, w * 0.72, h * 0.5); ctx.strokeRect(-w * 0.36, -h * 0.02, w * 0.72, h * 0.5);
    path([[-0.46, -0.02], [0, -0.48], [0.46, -0.02]]); ctx.fillStyle = '#c94f2c'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7a4a21'; ctx.fillRect(-w * 0.09, h * 0.14, w * 0.18, h * 0.34);
    ctx.fillStyle = '#b8d8ea'; ctx.fillRect(w * 0.16, h * 0.08, w * 0.13, h * 0.16); ctx.strokeRect(w * 0.16, h * 0.08, w * 0.13, h * 0.16);
  } else if (kind === 'flower') {
    ctx.strokeStyle = '#3e8e41'; ctx.lineWidth = Math.max(3, w * 0.05);
    ctx.beginPath(); ctx.moveTo(0, h * 0.48); ctx.quadraticCurveTo(w * 0.06, h * 0.1, 0, -h * 0.12); ctx.stroke();
    ctx.fillStyle = '#3e8e41';
    ctx.beginPath(); ctx.ellipse(-w * 0.14, h * 0.22, w * 0.13, h * 0.06, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = fill;
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      ctx.beginPath(); ctx.ellipse(Math.cos(a) * w * 0.15, -h * 0.26 + Math.sin(a) * h * 0.15, w * 0.11, h * 0.11, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath(); ctx.arc(0, -h * 0.26, Math.min(w, h) * 0.1, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd54f'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2.5; ctx.stroke();
  } else if (kind === 'car') {
    ctx.fillStyle = fill; ctx.strokeStyle = ink; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(-w * 0.48, -h * 0.02, w * 0.96, h * 0.26, h * 0.08); ctx.fill(); ctx.stroke();
    path([[-0.26, -0.02], [-0.14, -0.3], [0.2, -0.3], [0.32, -0.02]]); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#b8d8ea'; ctx.fillRect(-w * 0.11, -h * 0.27, w * 0.26, h * 0.2);
    ctx.fillStyle = ink;
    for (const wx of [-0.28, 0.28]) { ctx.beginPath(); ctx.arc(wx * w, h * 0.24, Math.min(w, h) * 0.11, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#ffd54f'; ctx.beginPath(); ctx.arc(w * 0.44, h * 0.08, Math.min(w, h) * 0.05, 0, Math.PI * 2); ctx.fill();
  }
}
function wrapText(ctx, text, maxW) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push(''); continue; }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const t = line + ' ' + words[i];
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = words[i]; }
      else line = t;
    }
    lines.push(line);
  }
  return lines;
}
function drawBubble(ctx, st, p) {
  const fs = p.fontSize || 40;
  ctx.save();
  ctx.translate(st.x, st.y); ctx.rotate(C.deg2rad(st.rotation || 0)); ctx.scale(st.scale, st.scale);
  ctx.font = `${fs}px ${p.font || 'Segoe UI, sans-serif'}`;
  const maxW = Math.min(560, project.w * 0.62);
  const lines = wrapText(ctx, p.text || '', maxW);
  const tw = Math.max(...lines.map(l => ctx.measureText(l).width), 10);
  const pad = fs * 0.55, lh = fs * 1.25;
  const w = tw + pad * 2, h = lines.length * lh + pad * 1.4;
  const fill = p.fill || '#ffffff', stroke = p.stroke || '#1a1a2e';
  const style = C.BUBBLE_STYLES.includes(p.style) ? p.style : 'rounded';
  const tail = C.BUBBLE_TAILS.includes(p.tail) ? p.tail : 'left';
  const side = tail === 'right' ? 1 : -1;
  ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = 3;
  if (style === 'cloud') {
    /* Scalloped cloud: overlapping circles around an ellipse, filled as
       one silhouette, then the rim arcs stroked. */
    const bumps = 9, rx = w / 2, ry = h / 2;
    const centres = [];
    for (let i = 0; i < bumps; i++) {
      const a = (i / bumps) * Math.PI * 2;
      centres.push([Math.cos(a) * rx * 0.82, Math.sin(a) * ry * 0.78, fs * (0.42 + 0.14 * ((i * 7) % 3) / 2)]);
    }
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    for (const [cx, cy, r] of centres) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); }
    for (const [cx, cy, r] of centres) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath(); ctx.ellipse(0, 0, rx * 0.9, ry * 0.88, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
  } else if (style === 'thought') {
    ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (tail !== 'none') {
      ctx.beginPath(); ctx.arc(side * w * 0.22, h / 2 + fs * 0.32, fs * 0.16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(side * w * 0.30, h / 2 + fs * 0.62, fs * 0.10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  } else {
    ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, fs * 0.5); ctx.fill(); ctx.stroke();
    if (tail !== 'none') {
      ctx.beginPath();
      ctx.moveTo(side * w * 0.18, h / 2 - 2); ctx.lineTo(side * w * 0.30, h / 2 + fs * 0.9); ctx.lineTo(side * w * 0.02, h / 2 - 2);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(side * w * 0.17, h / 2 - 4); ctx.lineTo(side * w * 0.03, h / 2 - 4);
      ctx.strokeStyle = fill; ctx.lineWidth = 5; ctx.stroke();
    }
  }
  ctx.fillStyle = p.color || '#1a1a2e'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, 0, -h / 2 + pad * 0.7 + lh * (i + 0.5)));
  ctx.restore();
}
function drawRig(ctx, st, p) {
  const pose = st.pose || C.defaultPose();
  const sk = C.computeSkeleton(pose, C.rigLengths(p.variant));
  const s = st.scale || 1;
  const X = pt => ({ x: st.x + pt.x * s, y: st.y + pt.y * s });
  const hip = X(sk.hip), chest = X(sk.chest), head = X(sk.head);
  ctx.save();
  ctx.strokeStyle = p.color || '#1a1a2e'; ctx.fillStyle = p.color || '#1a1a2e';
  ctx.lineWidth = Math.max(2, 6 * s); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const seg = (a, b) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
  seg(hip, chest);
  seg(chest, X(sk.elbowL)); seg(X(sk.elbowL), X(sk.handL));
  seg(chest, X(sk.elbowR)); seg(X(sk.elbowR), X(sk.handR));
  seg(hip, X(sk.kneeL)); seg(X(sk.kneeL), X(sk.footL));
  seg(hip, X(sk.kneeR)); seg(X(sk.kneeR), X(sk.footR));
  ctx.beginPath(); ctx.arc(head.x, head.y, C.rigLengths(p.variant).headR * s, 0, Math.PI * 2);
  ctx.fillStyle = p.fill || '#ffffff'; ctx.fill(); ctx.stroke();
  ctx.restore();
  return { sk, X };
}
/* Composite one frame onto ctx (project resolution), including any
   scene-transition crossfade at a scene boundary (U3) — so preview,
   thumbnails and every export show the same blended frame. */
function renderFrame(idx, ctx, opts = {}) {
  renderFrameBase(idx, ctx, opts);
  const blend = C.transitionBlend(project.scenes, idx);
  if (!blend) return;
  const tmp = document.createElement('canvas'); tmp.width = project.w; tmp.height = project.h;
  renderFrameBase(blend.prevFrame, tmp.getContext('2d'), { forExport: opts.forExport });
  ctx.save(); ctx.globalAlpha = blend.prevAlpha; ctx.drawImage(tmp, 0, 0); ctx.restore();
}
function renderFrameBase(idx, ctx, opts = {}) {
  const W = project.w, H = project.h;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (!project.transparent) { ctx.fillStyle = project.bgColor; ctx.fillRect(0, 0, W, H); }
  else if (opts.forExport) { /* keep transparency */ }
  if (opts.onion && idx > 0) ghost(ctx, idx - 1, opts.onionOpacity);
  if (opts.onionNext && idx < project.frames.length - 1) ghost(ctx, idx + 1, opts.onionOpacity);
  for (const layer of project.layers) {
    if (!layer.visible) continue;
    ctx.save(); ctx.globalAlpha = layer.opacity;
    const cell = getCell(idx, layer.id);
    if (cell) ctx.drawImage(cell, 0, 0, W, H);
    for (const o of project.objects) if (o.layerId === layer.id) drawObject(ctx, o, idx);
    ctx.restore();
  }
  ctx.restore();
}
function ghost(ctx, idx, alpha) {
  const cell = getCell(idx, activeLayerId);
  if (!cell) return;
  ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(cell, 0, 0, project.w, project.h); ctx.restore();
}
function refreshStage() {
  renderFrame(cur, sctx, {
    onion: $('onionPrev').checked, onionNext: $('onionNext').checked,
    onionOpacity: parseInt($('onionOpacity').value, 10) / 100,
  });
  stage.classList.toggle('transparent-bg', project.transparent);
  if (poseModeOn() && selObj() && selObj().type === 'rig') drawPoseHandles();
  updatePos();
}
function updatePos() {
  let ticksBefore = 0;
  for (let i = 0; i < cur && i < project.frames.length; i++) ticksBefore += C.frameTicks(project.frames[i]);
  const elapsed = C.audioTimeAtTick(playing ? Math.max(playTick, ticksBefore) : ticksBefore, project.fps);
  $('posReadout').textContent =
    `Frame ${cur + 1} / ${project.frames.length} · ${elapsed.toFixed(2)} s / ${C.totalSeconds(project.frames, project.fps).toFixed(2)} s`;
  $('holdInput').value = project.frames[cur] ? project.frames[cur].hold : 1;
  document.querySelectorAll('.frame-thumb').forEach((el, i) => el.classList.toggle('active', i === cur));
  drawWaveform();
}

/* ---------- thumbnails ---------- */
function refreshThumb(idx) {
  const strip = $('filmstrip');
  const el = strip.children[idx]; if (!el) return;
  const cv = el.querySelector('canvas');
  const x = cv.getContext('2d');
  const tmp = document.createElement('canvas'); tmp.width = project.w; tmp.height = project.h;
  renderFrame(idx, tmp.getContext('2d'));
  x.clearRect(0, 0, cv.width, cv.height);
  x.drawImage(tmp, 0, 0, cv.width, cv.height);
  el.querySelector('.fl').innerHTML = `${idx + 1} · hold ${project.frames[idx].hold}` +
    (project.objects.some(o => o.keyframes.some(k => k.frame === idx)) ? '<span class="kf-dot" title="has keyframe"></span>' : '');
}
function rebuildStrip() {
  const strip = $('filmstrip'); strip.innerHTML = '';
  project.frames.forEach((f, i) => {
    const d = document.createElement('div');
    d.className = 'frame-thumb' + (i === cur ? ' active' : '');
    const th = Math.max(24, Math.round(96 * project.h / project.w));
    d.innerHTML = `<canvas width="96" height="${th}"></canvas><div class="fl"></div>`;
    d.addEventListener('click', () => { selectFrame(i); });
    strip.appendChild(d);
    refreshThumb(i);
  });
  updatePos();
}
function selectFrame(i) {
  cur = C.clamp(i, 0, project.frames.length - 1);
  refreshStage(); refreshObjPanel();
  document.querySelectorAll('.frame-thumb').forEach((el, j) => el.classList.toggle('active', j === cur));
}

/* ---------- stage pointer / drawing ---------- */
function stagePos(e) {
  const r = stage.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (stage.width / r.width), y: (e.clientY - r.top) * (stage.height / r.height) };
}
let drag = null;
stage.addEventListener('pointerdown', e => {
  stage.setPointerCapture(e.pointerId);
  const p = stagePos(e);
  /* D2: Pose mode must not hijack the drawing tools. A pose drag starts
     only with the Move tool, or when the pointer lands on/near a rig
     handle or the rig itself; anywhere else the active tool draws. */
  if (poseModeOn() && selObj() && selObj().type === 'rig') {
    const H = rigHandles(selObj());
    const nearHandle = H && Object.values(H.pts).some(pt => Math.hypot(p.x - pt.x, p.y - pt.y) < 30);
    const nearRig = hitObject(p) === selObj();
    if (tool === 'move' || nearHandle || nearRig) { startPoseDrag(p); return; }
  }
  const layer = project.layers.find(l => l.id === activeLayerId);
  if (tool === 'move') { startMoveDrag(p); return; }
  if (!layer || layer.locked) { toast('That layer is locked'); return; }
  if (!layer.visible) { toast('That layer is hidden'); return; }
  if (tool === 'eyedropper') {
    const tmp = document.createElement('canvas'); tmp.width = project.w; tmp.height = project.h;
    renderFrame(cur, tmp.getContext('2d'));
    const d = tmp.getContext('2d').getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data;
    $('colorInput').value = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('');
    return;
  }
  pushUndo(cur, activeLayerId);
  const cell = getCell(cur, activeLayerId, true);
  const x = cell.getContext('2d');
  drag = { kind: 'draw', start: p, last: p, cell, x };
  if (tool === 'fill') { floodFill(x, p); drag = null; refreshStage(); refreshThumb(cur); scheduleSave(); return; }
  if (tool === 'brush' || tool === 'pencil' || tool === 'eraser') drawSegment(x, p, p);
});
stage.addEventListener('pointermove', e => {
  if (!drag) return;
  const p = stagePos(e);
  if (drag.kind === 'pose') { movePoseDrag(p); return; }
  if (drag.kind === 'moveObj') {
    const kf = drag.kf;
    kf.state.x = drag.orig.x + (p.x - drag.start.x);
    kf.state.y = drag.orig.y + (p.y - drag.start.y);
    refreshStage(); return;
  }
  if (drag.kind === 'moveCell') {
    const { cell, snapshot } = drag;
    const x = cell.getContext('2d');
    x.clearRect(0, 0, cell.width, cell.height);
    x.drawImage(snapshot, p.x - drag.start.x, p.y - drag.start.y);
    refreshStage(); return;
  }
  if (drag.kind !== 'draw') return;
  const { x, start } = drag;
  if (tool === 'brush' || tool === 'pencil' || tool === 'eraser') {
    drawSegment(x, drag.last, p); drag.last = p; refreshStage();
  } else if (tool === 'line' || tool === 'rect' || tool === 'ellipse') {
    refreshStage();
    sctx.save();
    sctx.strokeStyle = $('colorInput').value; sctx.lineWidth = parseInt($('sizeInput').value, 10);
    sctx.globalAlpha = parseInt($('opacityInput').value, 10) / 100;
    drawShapePath(sctx, tool, start, p); sctx.stroke();
    sctx.restore();
  }
});
stage.addEventListener('pointerup', e => {
  if (!drag) return;
  const p = stagePos(e);
  if (drag.kind === 'draw') {
    const { x, start } = drag;
    if (tool === 'line' || tool === 'rect' || tool === 'ellipse') {
      x.save();
      x.strokeStyle = $('colorInput').value; x.lineWidth = parseInt($('sizeInput').value, 10);
      x.globalAlpha = parseInt($('opacityInput').value, 10) / 100;
      drawShapePath(x, tool, start, p); x.stroke(); x.restore();
    }
    refreshStage(); refreshThumb(cur); scheduleSave();
  }
  if (drag.kind === 'moveObj' || drag.kind === 'moveCell' || drag.kind === 'pose') { refreshStage(); refreshObjPanel(); scheduleSave(); }
  drag = null;
});
function drawShapePath(x, kind, a, b) {
  x.beginPath();
  if (kind === 'line') { x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); }
  else if (kind === 'rect') x.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  else if (kind === 'ellipse') x.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
}
function drawSegment(x, a, b) {
  x.save();
  x.lineCap = 'round'; x.lineJoin = 'round';
  if (tool === 'eraser') { x.globalCompositeOperation = 'destination-out'; x.lineWidth = parseInt($('sizeInput').value, 10) * 2; }
  else {
    x.strokeStyle = $('colorInput').value;
    x.lineWidth = tool === 'pencil' ? Math.max(1, Math.round(parseInt($('sizeInput').value, 10) / 2)) : parseInt($('sizeInput').value, 10);
    x.globalAlpha = tool === 'pencil' ? 1 : parseInt($('opacityInput').value, 10) / 100;
  }
  x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x + 0.01, b.y + 0.01); x.stroke();
  x.restore();
}
function floodFill(x, p) {
  const W = x.canvas.width, H = x.canvas.height;
  const sx = Math.floor(p.x), sy = Math.floor(p.y);
  if (sx < 0 || sy < 0 || sx >= W || sy >= H) return;
  const img = x.getImageData(0, 0, W, H), d = img.data;
  const ti = (sy * W + sx) * 4;
  const target = [d[ti], d[ti + 1], d[ti + 2], d[ti + 3]];
  const hex = $('colorInput').value;
  const fill = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), Math.round(255 * parseInt($('opacityInput').value, 10) / 100)];
  if (target.every((v, i) => v === fill[i])) return;
  const stack = [[sx, sy]];
  while (stack.length) {
    const [cx, cy] = stack.pop();
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
    const i = (cy * W + cx) * 4;
    if (d[i] !== target[0] || d[i + 1] !== target[1] || d[i + 2] !== target[2] || d[i + 3] !== target[3]) continue;
    d[i] = fill[0]; d[i + 1] = fill[1]; d[i + 2] = fill[2]; d[i + 3] = fill[3];
    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
  x.putImageData(img, 0, 0);
}

/* ---------- object move + pose dragging ---------- */
function hitObject(p) {
  const layerOrder = [...project.layers].reverse();
  for (const layer of layerOrder) {
    if (!layer.visible) continue;
    const objs = project.objects.filter(o => o.layerId === layer.id).reverse();
    for (const o of objs) {
      const st = stateOf(o, cur); if (!st) continue;
      if (o.type === 'rig') {
        if (Math.hypot(p.x - st.x, p.y - st.y) < 90 * st.scale + 30) return o;
      } else if (o.type === 'shape' || o.type === 'image') {
        if (Math.abs(p.x - st.x) <= o.props.w / 2 * st.scale + 6 && Math.abs(p.y - st.y) <= o.props.h / 2 * st.scale + 6) return o;
      } else {
        if (Math.hypot(p.x - st.x, p.y - st.y) < 90) return o;
      }
    }
  }
  return null;
}
function startMoveDrag(p) {
  const o = hitObject(p);
  if (o) {
    selectedObjId = o.id;
    const kf = ensureKeyframe(o, cur);
    drag = { kind: 'moveObj', obj: o, kf, start: p, orig: { x: kf.state.x, y: kf.state.y } };
    refreshObjPanel(); refreshStage();
    return;
  }
  // otherwise: shift the active layer's drawing on this frame
  const cell = getCell(cur, activeLayerId);
  if (cell && !cellIsEmpty(cell)) {
    pushUndo(cur, activeLayerId);
    const snapshot = document.createElement('canvas');
    snapshot.width = cell.width; snapshot.height = cell.height;
    snapshot.getContext('2d').drawImage(cell, 0, 0);
    drag = { kind: 'moveCell', cell, snapshot, start: p };
  }
}
function poseModeOn() { return $('poseModeChk').checked; }
function rigHandles(obj) {
  const st = stateOf(obj, cur); if (!st || !st.pose) return null;
  const sk = C.computeSkeleton(st.pose, C.rigLengths(obj.props.variant));
  const s = st.scale || 1;
  const pts = {};
  for (const k of Object.keys(sk)) pts[k] = { x: st.x + sk[k].x * s, y: st.y + sk[k].y * s };
  return { st, sk, pts, s };
}
function drawPoseHandles() {
  const o = selObj(); if (!o) return;
  const H = rigHandles(o); if (!H) return;
  sctx.save();
  for (const k of ['hip', 'chest', 'head', 'elbowL', 'handL', 'elbowR', 'handR', 'kneeL', 'footL', 'kneeR', 'footR']) {
    const pt = H.pts[k];
    sctx.beginPath(); sctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
    sctx.fillStyle = k === 'hip' ? '#FF3D00' : '#fff'; sctx.fill();
    sctx.lineWidth = 2.5; sctx.strokeStyle = '#FF3D00'; sctx.stroke();
  }
  sctx.restore();
}
let poseDrag = null;
function startPoseDrag(p) {
  const o = selObj(); if (!o) return;
  const H = rigHandles(o); if (!H) return;
  let best = null, bd = 26;
  for (const k of Object.keys(H.pts)) {
    const d = Math.hypot(p.x - H.pts[k].x, p.y - H.pts[k].y);
    if (d < bd) { bd = d; best = k; }
  }
  if (!best) { startMoveDrag(p); return; }
  const kf = ensureKeyframe(o, cur);
  if (!kf.state.pose) kf.state.pose = C.defaultPose();
  poseDrag = { joint: best, obj: o, kf };
  drag = { kind: 'pose' };
}
function movePoseDrag(p) {
  if (!poseDrag) return;
  const { joint, kf } = poseDrag;
  const st = kf.state, pose = st.pose, s = st.scale || 1;
  const local = { x: (p.x - st.x) / s, y: (p.y - st.y) / s };
  const rig = C.rigLengths(poseDrag.obj.props.variant);
  const sk = C.computeSkeleton(pose, rig);
  const ang = (from, to) => C.rad2deg(Math.atan2(to.y - from.y, to.x - from.x));
  if (joint === 'hip') { pose.x += (p.x - (st.x + sk.hip.x * s)) / s; pose.y += (p.y - (st.y + sk.hip.y * s)) / s; }
  else if (joint === 'head') pose.torso = ang(sk.hip, local);
  else if (joint === 'elbowL') pose.upperArmL = ang(sk.chest, local);
  else if (joint === 'elbowR') pose.upperArmR = ang(sk.chest, local);
  else if (joint === 'kneeL') pose.thighL = ang(sk.hip, local);
  else if (joint === 'kneeR') pose.thighR = ang(sk.hip, local);
  else if (joint === 'handL') { const r = C.solveTwoBoneIK(sk.chest, local, rig.upperArm, rig.foreArm, -1); pose.upperArmL = r.a1; pose.foreArmL = r.a2; }
  else if (joint === 'handR') { const r = C.solveTwoBoneIK(sk.chest, local, rig.upperArm, rig.foreArm, -1); pose.upperArmR = r.a1; pose.foreArmR = r.a2; }
  else if (joint === 'footL') { const r = C.solveTwoBoneIK(sk.hip, local, rig.thigh, rig.shin, 1); pose.thighL = r.a1; pose.shinL = r.a2; }
  else if (joint === 'footR') { const r = C.solveTwoBoneIK(sk.hip, local, rig.thigh, rig.shin, 1); pose.thighR = r.a1; pose.shinR = r.a2; }
  refreshStage();
}

/* ---------- layers panel ---------- */
function refreshLayers() {
  const list = $('layerList'); list.innerHTML = '';
  [...project.layers].reverse().forEach(layer => {
    const d = document.createElement('div');
    d.className = 'layer-item' + (layer.id === activeLayerId ? ' active' : '');
    d.innerHTML = `<span class="nm">${escapeHtml(layer.name)}</span>
      <button class="icon-btn ${layer.visible ? '' : 'off'}" data-act="vis" title="Show/hide" aria-label="Show or hide layer ${escapeHtml(layer.name)}">${layer.visible ? '👁' : '🚫'}</button>
      <button class="icon-btn ${layer.locked ? '' : 'off'}" data-act="lock" title="Lock" aria-label="Lock or unlock layer ${escapeHtml(layer.name)}">${layer.locked ? '🔒' : '🔓'}</button>
      <button class="icon-btn" data-act="up" title="Move up" aria-label="Move layer up">▲</button>
      <button class="icon-btn" data-act="down" title="Move down" aria-label="Move layer down">▼</button>`;
    d.querySelector('.nm').addEventListener('click', () => { activeLayerId = layer.id; refreshLayers(); refreshStage(); });
    d.addEventListener('click', e => {
      const act = e.target.dataset && e.target.dataset.act; if (!act) return;
      const i = project.layers.indexOf(layer);
      if (act === 'vis') layer.visible = !layer.visible;
      if (act === 'lock') layer.locked = !layer.locked;
      if (act === 'up' && i < project.layers.length - 1) { [project.layers[i], project.layers[i + 1]] = [project.layers[i + 1], project.layers[i]]; }
      if (act === 'down' && i > 0) { [project.layers[i], project.layers[i - 1]] = [project.layers[i - 1], project.layers[i]]; }
      refreshLayers(); refreshStage(); scheduleSave();
    });
    list.appendChild(d);
  });
  const al = project.layers.find(l => l.id === activeLayerId);
  if (al) $('layerOpacity').value = Math.round(al.opacity * 100);
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* ---------- objects panel ---------- */
const OBJ_LABEL = { rig: '🧍 Stickman', shape: '▭ Shape', text: 'T Text', bubble: '💬 Bubble', image: '🖼 Image' };
function refreshObjPanel() {
  const list = $('objList'); list.innerHTML = '';
  for (const o of project.objects) {
    const d = document.createElement('div');
    d.className = 'obj-item' + (o.id === selectedObjId ? ' active' : '');
    d.innerHTML = `<span class="nm">${OBJ_LABEL[o.type] || o.type} · ${o.keyframes.length} kf</span>`;
    d.addEventListener('click', () => { selectedObjId = o.id; refreshObjPanel(); refreshStage(); });
    list.appendChild(d);
  }
  const o = selObj();
  $('objControls').style.display = o ? '' : 'none';
  if (!o) return;
  const st = stateOf(o, cur);
  $('objTextRow').style.display = (o.type === 'text' || o.type === 'bubble') ? '' : 'none';
  if (o.type === 'text' || o.type === 'bubble') { $('objText').value = o.props.text || ''; $('objFontSize').value = o.props.fontSize || 44; }
  /* D1: the Fill picker reflects (and edits) every object type's colour:
     shape/bubble fill, the rig's colour incl. its head, and text colour. */
  if (o.type === 'shape' || o.type === 'bubble') $('objFill').value = o.props.fill || '#FF3D00';
  if (o.type === 'rig') $('objFill').value = o.props.color || '#1a1a2e';
  if (o.type === 'text') $('objFill').value = o.props.color || '#1a1a2e';
  /* U6/U7/U9 rows */
  $('posePresetRow').style.display = o.type === 'rig' ? '' : 'none';
  $('rigVariantRow').style.display = o.type === 'rig' ? '' : 'none';
  if (o.type === 'rig') $('rigVariant').value = o.props.variant || 'classic';
  $('fontRow').style.display = (o.type === 'text' || o.type === 'bubble') ? '' : 'none';
  if (o.type === 'text' || o.type === 'bubble') $('objFont').value = o.props.font || C.TEXT_FONTS[0].stack;
  $('outlineRow').style.display = o.type === 'text' ? '' : 'none';
  if (o.type === 'text') {
    $('objOutline').checked = !!o.props.outline;
    $('objOutlineWidth').value = o.props.outlineWidth || 6;
  }
  $('bubbleStyleRow').style.display = o.type === 'bubble' ? '' : 'none';
  if (o.type === 'bubble') {
    $('objBubbleStyle').value = o.props.style || 'rounded';
    $('objBubbleTail').value = o.props.tail || 'left';
  }
  if (st) { $('objScale').value = Math.round((st.scale || 1) * 100); $('objRot').value = Math.round(st.rotation || 0); }
  const kl = $('kfList'); kl.innerHTML = o.keyframes.length ? '<p class="small-note" style="margin:6px 0 2px">Keyframes:</p>' : '';
  for (const kf of o.keyframes) {
    const row = document.createElement('div'); row.className = 'row';
    row.innerHTML = `<span class="small-note">◆ frame ${kf.frame + 1}</span>`;
    const sel = document.createElement('select');
    for (const n of C.EASING_NAMES) { const op = document.createElement('option'); op.value = n; op.textContent = n; if (kf.easing === n) op.selected = true; sel.appendChild(op); }
    sel.title = 'Easing from this keyframe to the next';
    sel.addEventListener('change', () => { kf.easing = sel.value; scheduleSave(); });
    const del = document.createElement('button'); del.className = 'btn small danger'; del.textContent = '✕'; del.type = 'button';
    del.addEventListener('click', () => {
      if (o.keyframes.length <= 1) { toast('An object needs at least one keyframe'); return; }
      o.keyframes = o.keyframes.filter(k => k !== kf);
      refreshObjPanel(); refreshStage(); rebuildStrip(); scheduleSave();
    });
    const go = document.createElement('button'); go.className = 'btn small'; go.textContent = 'Go'; go.type = 'button';
    go.addEventListener('click', () => selectFrame(kf.frame));
    row.appendChild(sel); row.appendChild(go); row.appendChild(del);
    kl.appendChild(row);
  }
}
function addObject(type, props, state) {
  const layerId = (type === 'rig' || type === 'shape')
    ? (project.layers.find(l => l.name === 'Character') || project.layers[1] || project.layers[0]).id
    : activeLayerId;
  const o = C.makeObject(type, layerId, cur, state, props);
  project.objects.push(o);
  selectedObjId = o.id;
  refreshObjPanel(); refreshStage(); rebuildStrip(); scheduleSave();
  return o;
}

/* ---------- scenes (generated in code, original) ---------- */
function paintScene(x, kind) {
  const W = project.w, H = project.h;
  const grad = x.createLinearGradient(0, 0, 0, H);
  if (kind === 'sky') { grad.addColorStop(0, '#8ec9ee'); grad.addColorStop(0.7, '#d8f0fd'); grad.addColorStop(1, '#eafbe7'); }
  if (kind === 'sunset') { grad.addColorStop(0, '#3b2d5c'); grad.addColorStop(0.55, '#c94f2c'); grad.addColorStop(0.8, '#f7a83b'); grad.addColorStop(1, '#f7d08a'); }
  if (kind === 'night') { grad.addColorStop(0, '#060a24'); grad.addColorStop(1, '#1c2a52'); }
  if (kind === 'room') { grad.addColorStop(0, '#f3e2c7'); grad.addColorStop(1, '#e8cfa5'); }
  x.fillStyle = grad; x.fillRect(0, 0, W, H);
  if (kind === 'sky' || kind === 'sunset') {
    x.fillStyle = kind === 'sky' ? '#fff8b0' : '#ffdf6b';
    x.beginPath(); x.arc(W * 0.82, H * 0.18, H * 0.07, 0, Math.PI * 2); x.fill();
    x.fillStyle = kind === 'sky' ? '#69a84f' : '#7a3b2e';
    x.beginPath(); x.moveTo(0, H * 0.78);
    x.quadraticCurveTo(W * 0.3, H * 0.62, W * 0.55, H * 0.8);
    x.quadraticCurveTo(W * 0.8, H * 0.95, W, H * 0.82);
    x.lineTo(W, H); x.lineTo(0, H); x.closePath(); x.fill();
  }
  if (kind === 'night') {
    let seed = 42; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    x.fillStyle = '#fff';
    for (let i = 0; i < 130; i++) { x.globalAlpha = 0.4 + rnd() * 0.6; x.fillRect(rnd() * W, rnd() * H * 0.7, 2.4, 2.4); }
    x.globalAlpha = 1; x.fillStyle = '#f4f1d8';
    x.beginPath(); x.arc(W * 0.8, H * 0.16, H * 0.055, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#232c52'; x.fillRect(0, H * 0.82, W, H * 0.18);
  }
  if (kind === 'room') {
    x.fillStyle = '#caa06a'; x.fillRect(0, H * 0.78, W, H * 0.22);
    x.strokeStyle = '#a87f4c'; x.lineWidth = 3;
    for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(0, H * (0.8 + i * 0.035)); x.lineTo(W, H * (0.8 + i * 0.035)); x.stroke(); }
    x.fillStyle = '#b8d8ea'; x.fillRect(W * 0.62, H * 0.14, W * 0.24, H * 0.34);
    x.strokeStyle = '#7a5a34'; x.lineWidth = 6; x.strokeRect(W * 0.62, H * 0.14, W * 0.24, H * 0.34);
    x.beginPath(); x.moveTo(W * 0.74, H * 0.14); x.lineTo(W * 0.74, H * 0.48); x.stroke();
  }
  if (kind === 'beach') {
    grad.addColorStop(0, '#7ec8f7'); grad.addColorStop(0.55, '#cdeffd'); grad.addColorStop(0.56, '#2e9bc6'); grad.addColorStop(0.78, '#57c1de'); grad.addColorStop(0.79, '#f7e3ac'); grad.addColorStop(1, '#eed391');
    x.fillStyle = grad; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff8b0'; x.beginPath(); x.arc(W * 0.14, H * 0.14, H * 0.06, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 3;
    for (const fy of [0.60, 0.68, 0.76]) {
      x.beginPath();
      for (let i = 0; i <= 24; i++) { const px = (i / 24) * W, py = H * fy + Math.sin(i * 1.7 + fy * 20) * H * 0.008; i ? x.lineTo(px, py) : x.moveTo(px, py); }
      x.stroke();
    }
    x.fillStyle = '#c94f2c';
    x.beginPath(); x.moveTo(W * 0.8, H * 0.8); x.lineTo(W * 0.9, H * 0.8); x.lineTo(W * 0.85, H * 0.68); x.closePath(); x.fill();
    x.strokeStyle = '#8a5a2b'; x.lineWidth = 5;
    x.beginPath(); x.moveTo(W * 0.85, H * 0.8); x.lineTo(W * 0.85, H * 0.94); x.stroke();
  }
  if (kind === 'forest') {
    grad.addColorStop(0, '#bfe8c9'); grad.addColorStop(0.7, '#e6f7df'); grad.addColorStop(1, '#cdeebd');
    x.fillStyle = grad; x.fillRect(0, 0, W, H);
    x.fillStyle = '#69a84f'; x.fillRect(0, H * 0.8, W, H * 0.2);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 9; i++) {
      const tx = W * (0.05 + i * 0.11) + rnd() * W * 0.03, th = H * (0.34 + rnd() * 0.16);
      x.fillStyle = '#8a5a2b'; x.fillRect(tx - 4, H * 0.82 - th * 0.3, 8, th * 0.3);
      x.fillStyle = i % 2 ? '#3e8e41' : '#57a047';
      x.beginPath(); x.arc(tx, H * 0.82 - th * 0.55, th * 0.30, 0, Math.PI * 2); x.fill();
      x.beginPath(); x.arc(tx - th * 0.2, H * 0.82 - th * 0.38, th * 0.2, 0, Math.PI * 2); x.fill();
      x.beginPath(); x.arc(tx + th * 0.2, H * 0.82 - th * 0.38, th * 0.2, 0, Math.PI * 2); x.fill();
    }
    x.fillStyle = '#fff8b0'; x.beginPath(); x.arc(W * 0.88, H * 0.12, H * 0.05, 0, Math.PI * 2); x.fill();
  }
  if (kind === 'city') {
    grad.addColorStop(0, '#a8c6e8'); grad.addColorStop(0.75, '#dfeaf7'); grad.addColorStop(1, '#eef3f9');
    x.fillStyle = grad; x.fillRect(0, 0, W, H);
    let seed = 13; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const blocks = [[0.02, 0.30, 0.13], [0.16, 0.42, 0.11], [0.28, 0.24, 0.14], [0.43, 0.48, 0.12], [0.56, 0.33, 0.13], [0.70, 0.44, 0.11], [0.82, 0.27, 0.15]];
    for (const [bx, bh, bw] of blocks) {
      x.fillStyle = '#5b6b84'; x.fillRect(W * bx, H * (0.8 - bh), W * bw, H * bh);
      x.fillStyle = '#ffe9a3';
      for (let r = 0; r < Math.floor(bh * 9); r++) for (let cix = 0; cix < Math.floor(bw * 22); cix++) {
        if (rnd() > 0.45) x.fillRect(W * bx + 8 + cix * W * 0.042, H * (0.8 - bh) + 10 + r * H * 0.048, W * 0.02, H * 0.026);
      }
    }
    x.fillStyle = '#8d99ae'; x.fillRect(0, H * 0.8, W, H * 0.2);
    x.strokeStyle = '#f7f7fb'; x.lineWidth = 4; x.setLineDash([W * 0.05, W * 0.04]);
    x.beginPath(); x.moveTo(0, H * 0.9); x.lineTo(W, H * 0.9); x.stroke(); x.setLineDash([]);
  }
  if (kind === 'space') {
    grad.addColorStop(0, '#0b1035'); grad.addColorStop(1, '#2a1a4a');
    x.fillStyle = grad; x.fillRect(0, 0, W, H);
    let seed = 99; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    x.fillStyle = '#fff';
    for (let i = 0; i < 160; i++) { x.globalAlpha = 0.35 + rnd() * 0.65; const r = rnd() * 2 + 0.6; x.beginPath(); x.arc(rnd() * W, rnd() * H * 0.85, r, 0, Math.PI * 2); x.fill(); }
    x.globalAlpha = 1;
    x.fillStyle = '#c94f2c'; x.beginPath(); x.arc(W * 0.78, H * 0.62, H * 0.16, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#e07a4a'; x.beginPath(); x.arc(W * 0.74, H * 0.57, H * 0.05, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.arc(W * 0.82, H * 0.68, H * 0.035, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#8ec9ee'; x.beginPath(); x.arc(W * 0.16, H * 0.2, H * 0.07, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#69a84f'; x.beginPath(); x.arc(W * 0.14, H * 0.18, H * 0.03, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#3b2d5c'; x.beginPath(); x.moveTo(0, H); x.quadraticCurveTo(W * 0.3, H * 0.84, W * 0.55, H * 0.94); x.quadraticCurveTo(W * 0.8, H * 1.0, W, H * 0.9); x.lineTo(W, H); x.closePath(); x.fill();
  }
}
function paintSceneRange(kind, from, to) {
  const bgLayer = project.layers[0];
  for (let i = from; i <= to && i < project.frames.length; i++) {
    const cell = getCell(i, bgLayer.id, true);
    paintScene(cell.getContext('2d'), kind);
  }
}
function applyScene(kind, allFrames) {
  const bgLayer = project.layers[0];
  const targets = allFrames ? project.frames.map((_, i) => i) : [cur];
  /* Painting a scene replaces the Background layer's drawing — warn
     before destroying hand-drawn backgrounds (one confirm per apply). */
  const hasArt = targets.some(i => { const c = getCell(i, bgLayer.id); return c && !cellIsEmpty(c); });
  if (hasArt && !confirm(
    (allFrames ? 'Apply this scene to ALL frames?' : 'Apply this scene to this frame?') +
    ' The Background layer already has drawing on ' + (allFrames ? 'some frames' : 'this frame') +
    ' and the scene will paint over it. (Ctrl+Z can undo one frame at a time.)')) return;
  for (const i of targets) {
    pushUndo(i, bgLayer.id);
    const cell = getCell(i, bgLayer.id, true);
    paintScene(cell.getContext('2d'), kind);
  }
  refreshStage(); rebuildStrip(); scheduleSave();
  toast('Scene applied' + (allFrames ? ' to all frames' : ''));
}

/* ---------- demos ---------- */
function freshProject(preset = '16:9', frames = 8) {
  project = C.makeProject(preset);
  cells = new Map(); undoStack = [];
  while (project.frames.length < frames) project.frames.push(C.makeFrame(1));
  project.scenes = C.ensureScenes(project);
  cur = 0; selectedObjId = null;
  activeLayerId = project.layers[1].id;
  syncHeader();
}
function loadDemo(name) {
  stopPlay();
  if (name === 'ball') {
    freshProject('16:9', 12);
    applySceneSilent('sky');
    const ball = addObject('shape', { kind: 'ellipse', w: 74, h: 74, fill: '#FF3D00', stroke: '#B71C1C', strokeWidth: 4 },
      { x: 150, y: 180, rotation: 0, scale: 1, opacity: 1 });
    ball.keyframes = [
      { frame: 0, state: { x: 150, y: 180, rotation: 0, scale: 1, opacity: 1 }, easing: 'easeInQuad' },
      { frame: 6, state: { x: 640, y: 585, rotation: 160, scale: 1, opacity: 1 }, easing: 'easeOutQuad' },
      { frame: 11, state: { x: 1130, y: 180, rotation: 320, scale: 1, opacity: 1 }, easing: 'linear' },
    ];
    selectedObjId = ball.id;
  } else if (name === 'wave') {
    freshProject('16:9', 8);
    applySceneSilent('sky');
    const base = C.defaultPose();
    const rig = addObject('rig', { color: '#1a1a2e', fill: '#ffffff' },
      { x: 640, y: 470, rotation: 0, scale: 2.1, opacity: 1, pose: { ...base } });
    const waveA = { ...base, upperArmR: -55, foreArmR: -15 };
    const waveB = { ...base, upperArmR: -75, foreArmR: -110 };
    rig.keyframes = [
      { frame: 0, state: { x: 640, y: 470, rotation: 0, scale: 2.1, opacity: 1, pose: waveA }, easing: 'easeInOutQuad' },
      { frame: 4, state: { x: 640, y: 470, rotation: 0, scale: 2.1, opacity: 1, pose: waveB }, easing: 'easeInOutQuad' },
      { frame: 7, state: { x: 640, y: 470, rotation: 0, scale: 2.1, opacity: 1, pose: waveA }, easing: 'linear' },
    ];
    selectedObjId = rig.id;
    $('poseModeChk').checked = true;
  } else if (name === 'talk') {
    freshProject('16:9', 10);
    applySceneSilent('room');
    const base = C.defaultPose();
    const rig = addObject('rig', { color: '#1a1a2e', fill: '#ffffff' },
      { x: 430, y: 480, rotation: 0, scale: 2.1, opacity: 1, pose: { ...base, upperArmR: 55, foreArmR: 30 } });
    const bub = addObject('bubble', { text: 'Hello! I am animated with keyframes.', fontSize: 40, fill: '#ffffff', stroke: '#1a1a2e', color: '#1a1a2e' },
      { x: 800, y: 210, rotation: 0, scale: 0.2, opacity: 0 });
    bub.keyframes = [
      { frame: 1, state: { x: 800, y: 210, rotation: 0, scale: 0.2, opacity: 0 }, easing: 'easeOutBack' },
      { frame: 4, state: { x: 800, y: 210, rotation: 0, scale: 1, opacity: 1 }, easing: 'linear' },
      { frame: 9, state: { x: 800, y: 200, rotation: 0, scale: 1, opacity: 1 }, easing: 'linear' },
    ];
    selectedObjId = bub.id;
  } else if (name === 'blankday') {
    /* U5 starter template: an empty sunny stage, ready to draw on. */
    freshProject('16:9', 8);
    project.name = 'Blank scene — day';
    applySceneSilent('sky');
  } else if (name === 'twoscene') {
    /* U5 starter template: two scenes with a fade between them. */
    freshProject('16:9', 16);
    project.name = 'Two-scene story starter';
    paintSceneRange('sky', 0, 7);
    paintSceneRange('sunset', 8, 15);
    const s1 = C.makeScene('Opening — day', 8);
    const s2 = C.makeScene('Ending — sunset', 8);
    s2.transition = { type: 'fade', duration: 4 };
    project.scenes = [s1, s2];
    const base = C.defaultPose();
    const rig = addObject('rig', { color: '#1a1a2e', fill: '#ffffff' },
      { x: 640, y: 470, rotation: 0, scale: 2.1, opacity: 1, pose: { ...base } });
    selectedObjId = rig.id;
  }
  selectFrame(0); refreshLayers(); refreshObjPanel(); rebuildStrip(); refreshScenesPanel(); scheduleSave();
  toast(name === 'blankday' || name === 'twoscene' ? 'Template loaded — make it yours' : 'Demo loaded — press Play');
}

/* ---------- preset pose library (U6) ---------- */
function growTimelineTo(frameIdx) {
  let grew = 0;
  while (project.frames.length <= frameIdx) { project.frames.push(C.makeFrame(1)); grew++; }
  if (grew) {
    const scenes = project.scenes.map(s => ({ ...s }));
    scenes[scenes.length - 1].length += grew;
    project.scenes = scenes;
  }
  return grew;
}
function applyPosePreset(name) {
  const o = selObj();
  if (!o || o.type !== 'rig') { toast('Select the stickman first, then pick a pose'); return; }
  const setPoseAt = (frameIdx, preset) => {
    const kf = ensureKeyframe(o, frameIdx);
    if (!kf.state.pose) kf.state.pose = C.defaultPose();
    kf.state.pose = { ...JSON.parse(JSON.stringify(preset)), x: kf.state.pose.x, y: kf.state.pose.y };
  };
  if (name === 'walk') {
    const step = 2;
    C.WALK_CYCLE.forEach((pose, i) => setPoseAt(cur + i * step, pose));
    growTimelineTo(cur + (C.WALK_CYCLE.length - 1) * step);
    /* keyframes were written before growing; frames now exist for all */
    rebuildStrip(); refreshObjPanel(); refreshStage(); refreshScenesPanel(); scheduleSave();
    toast(`Walk cycle set: 4 pose keyframes on frames ${cur + 1}, ${cur + 3}, ${cur + 5}, ${cur + 7} — press Play, and edit any pose like a normal keyframe`);
    return;
  }
  const preset = C.POSE_PRESETS[name];
  if (!preset) return;
  setPoseAt(cur, preset);
  refreshObjPanel(); refreshStage(); rebuildStrip(); scheduleSave();
  toast(`Pose "${name}" set on frame ${cur + 1} — it is an ordinary keyframe: drag joints or delete it any time`);
}
function applySceneSilent(kind) {
  const bgLayer = project.layers[0];
  project.frames.forEach((_, i) => {
    const cell = getCell(i, bgLayer.id, true);
    paintScene(cell.getContext('2d'), kind);
  });
}

/* ---------- playback ---------- */
function playPlay() {
  if (playing) { pausePlay(); return; }
  playing = true; $('btnPlay').textContent = '⏸ Pause';
  lastTs = performance.now();
  if (project.audio) {
    try {
      const dur = C.totalSeconds(project.frames, project.fps);
      audioEl.currentTime = dur > 0 ? (playTick / project.fps) % (audioEl.duration || dur) : 0;
      audioEl.play().catch(() => {});
    } catch (e) {}
  }
  requestAnimationFrame(playLoop);
}
function pausePlay() { playing = false; $('btnPlay').textContent = '▶ Play'; audioEl.pause(); }
function stopPlay() { pausePlay(); playTick = 0; selectFrame(0); }
function playLoop(ts) {
  if (!playing) return;
  const dt = (ts - lastTs) / 1000; lastTs = ts;
  playTick += dt * project.fps;
  const total = C.totalTicks(project.frames);
  if (playTick >= total) {
    if ($('loopChk').checked) playTick = playTick % total;
    else { playTick = total - 1; pausePlay(); }
  }
  const idx = C.frameIndexAtTick(project.frames, Math.floor(playTick));
  if (idx !== cur) selectFrame(idx);
  syncAudioToPreview();
  drawWaveform();
  requestAnimationFrame(playLoop);
}

/* ---------- audio waveform + synced preview ----------
   The waveform under the frame strip is decoded from the attached track
   itself (WebAudio, on this device). Preview and audio share one clock:
   tick / fps seconds — the play loop re-aligns the track whenever it
   drifts, so what you hear lines up with the frame on stage. */
let wavePeaks = null, waveDur = 0;
async function refreshWaveform() {
  wavePeaks = null; waveDur = 0; drawWaveform();
  if (!project.audio) return;
  try {
    let buf;
    if (project.audio.kind === 'file' && audioFileBlob) buf = await audioFileBlob.arrayBuffer();
    else if (project.audio.kind === 'builtin') buf = await (await fetch(project.audio.src)).arrayBuffer();
    else return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const actx = new AC();
    const decoded = await actx.decodeAudioData(buf.slice(0));
    waveDur = decoded.duration;
    wavePeaks = C.peaksFromChannelData(decoded.getChannelData(0), 360);
    actx.close();
  } catch (e) { wavePeaks = null; }
  drawWaveform();
}
function drawWaveform() {
  const cv = $('waveform'); if (!cv) return;
  const wrap = $('waveWrap');
  if (!project.audio) { wrap.style.display = 'none'; return; }
  wrap.style.display = '';
  const x = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  x.clearRect(0, 0, W, H);
  x.fillStyle = '#f7f7fb'; x.fillRect(0, 0, W, H);
  if (!wavePeaks) {
    x.fillStyle = '#5b5b74'; x.font = '12px sans-serif'; x.textAlign = 'center';
    x.fillText('Waveform loading… (preview and MP4 export still use the track)', W / 2, H / 2 + 4);
    return;
  }
  x.fillStyle = '#FF3D00';
  const mid = H / 2, bw = W / wavePeaks.length;
  wavePeaks.forEach((p, i) => {
    const y1 = mid - p.max * mid, y2 = mid - p.min * mid;
    x.fillRect(i * bw, y1, Math.max(1, bw - 0.5), Math.max(1, y2 - y1));
  });
  /* playhead: the audio time the preview clock is at right now */
  const t = C.audioTimeAtTick(playTick, project.fps);
  const frac = waveDur > 0 ? (t % waveDur) / waveDur : 0;
  x.fillStyle = '#1a1a2e'; x.fillRect(Math.floor(frac * W), 0, 2, H);
}
function syncAudioToPreview() {
  if (!project.audio || audioEl.paused || !audioEl.duration) return;
  const expected = C.audioTimeAtTick(playTick, project.fps) % audioEl.duration;
  if (Math.abs(audioEl.currentTime - expected) > 0.4) {
    try { audioEl.currentTime = expected; } catch (e) {}
  }
}

/* ---------- Tween Assist ----------
   Pick a frame A (the current frame), type the end position / scale /
   rotation for a later frame B, and the in-betweens are generated for
   you. For a selected object the generated frames are baked as ordinary
   keyframes; for a drawing they are baked as ordinary drawing cells on
   the active layer — either way you can redraw / re-pose over them. */
function applyTween() {
  const A = cur;
  /* The "To frame" field is 1-based, like every other frame number in
     the UI; B below is the internal 0-based index. */
  const B = C.clamp((parseInt($('tweenTo').value, 10) || 0) - 1, 0, 3600);
  if (B <= A) { toast('Pick a target frame later than frame ' + (A + 1)); return; }
  const dx = parseFloat($('tweenDx').value) || 0;
  const dy = parseFloat($('tweenDy').value) || 0;
  const scalePct = parseFloat($('tweenScale').value);
  const rot = parseFloat($('tweenRot').value);
  const easing = $('tweenEasing').value === 'easeInOut' ? 'easeInOutQuad' : 'linear';
  /* Grow the timeline if B is past the end (new frames join the last scene). */
  let grew = 0;
  while (project.frames.length <= B) { project.frames.push(C.makeFrame(1)); grew++; }
  if (grew) {
    const scenes = project.scenes.map(s => ({ ...s }));
    scenes[scenes.length - 1].length += grew;
    project.scenes = scenes;
  }
  const o = selObj();
  if (o) {
    const stateA = stateOf(o, A);
    if (!stateA) { toast('That object has no state on frame ' + (A + 1)); return; }
    const stateB = C.tweenEndState(stateA, dx, dy,
      Number.isFinite(scalePct) ? scalePct / 100 : null,
      Number.isFinite(rot) ? rot : null);
    o.keyframes = C.bakeTweenKeyframes(o.keyframes, A, B, stateB, easing);
    rebuildStrip(); refreshObjPanel(); refreshStage(); refreshScenesPanel(); scheduleSave();
    toast(`Tween baked: ${o.type} now has an editable keyframe on every frame ${A + 1}–${B + 1}`);
    return;
  }
  const src = getCell(A, activeLayerId);
  if (!src || cellIsEmpty(src)) {
    toast('Nothing to tween: draw something on this frame first, or select an object');
    return;
  }
  const layer = project.layers.find(l => l.id === activeLayerId);
  if (layer && layer.locked) { toast('That layer is locked'); return; }
  const stateA = { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1 };
  const stateB = {
    x: dx, y: dy,
    rotation: Number.isFinite(rot) ? rot : 0,
    scale: Number.isFinite(scalePct) ? scalePct / 100 : 1,
    opacity: 1,
  };
  const states = C.generateInBetweens(stateA, stateB, B - A, easing);
  const px = project.w / 2, py = project.h / 2;
  for (let i = A + 1; i <= B; i++) {
    const st = states[i - A];
    pushUndo(i, activeLayerId);
    const cell = getCell(i, activeLayerId, true);
    const x = cell.getContext('2d');
    x.clearRect(0, 0, cell.width, cell.height);
    x.save();
    x.translate(px + st.x, py + st.y);
    x.rotate(C.deg2rad(st.rotation || 0));
    x.scale(st.scale || 1, st.scale || 1);
    x.drawImage(src, -px, -py);
    x.restore();
  }
  rebuildStrip(); refreshStage(); refreshScenesPanel(); scheduleSave();
  toast(`Tween baked: frames ${A + 2}–${B + 1} on this layer are now ordinary drawings — redraw over any of them`);
}

/* ---------- Scenes (named frame ranges) + cross-project scene library ---------- */
let sceneLibrary = []; // [{ id, name, savedAt, payload }] — this device only
function refreshScenesPanel() {
  const list = $('sceneList'); if (!list) return;
  project.scenes = C.ensureScenes(project);
  list.innerHTML = '';
  C.sceneRanges(project.scenes).forEach((r, i) => {
    const d = document.createElement('div');
    d.className = 'proj-item' + (cur >= r.start && cur < r.end ? ' active' : '');
    d.innerHTML = `<span class="nm">${escapeHtml(r.name)}<span class="meta">frames ${r.start + 1}–${r.end} · ${r.length} frame${r.length === 1 ? '' : 's'}</span></span>`;
    const mk = (label, title, fn) => {
      const b = document.createElement('button'); b.className = 'btn small'; b.type = 'button';
      b.textContent = label; b.title = title; b.addEventListener('click', fn); d.appendChild(b);
    };
    mk('Go', 'Jump to this scene', () => selectFrame(r.start));
    mk('↑', 'Move scene earlier', () => reorderScene(i, i - 1));
    mk('↓', 'Move scene later', () => reorderScene(i, i + 1));
    mk('✎', 'Rename scene', () => {
      const name = prompt('Scene name:', r.name);
      if (name === null || !name.trim()) return;
      project.scenes = C.renameSceneIn(project.scenes, r.id, name.trim());
      refreshScenesPanel(); scheduleSave();
    });
    mk('Save', 'Save this scene to the library to reuse in other projects', () => saveSceneToLibrary(i));
    if (i > 0) {
      /* U3: transition INTO this scene from the previous one. */
      const tr = r.id && project.scenes[i].transition ? project.scenes[i].transition : { type: 'none', duration: 6 };
      const sel = document.createElement('select');
      sel.className = 'scene-transition-sel';
      sel.title = 'Transition into this scene (rendered in preview and exports)';
      for (const [v, label] of [['none', 'Cut'], ['fade', 'Fade in'], ['dissolve', 'Dissolve in']]) {
        const op = document.createElement('option'); op.value = v; op.textContent = label;
        if (tr.type === v) op.selected = true; sel.appendChild(op);
      }
      const dur = document.createElement('input');
      dur.type = 'number'; dur.min = '1'; dur.max = '24'; dur.value = tr.duration || 6;
      dur.style.width = '52px'; dur.title = 'Transition length (frames)';
      dur.className = 'scene-transition-dur';
      const apply = () => {
        project.scenes[i].transition = { type: sel.value, duration: C.clamp(parseInt(dur.value, 10) || 6, 1, 24) };
        refreshStage(); rebuildStrip(); scheduleSave();
      };
      sel.addEventListener('change', apply);
      dur.addEventListener('change', apply);
      d.appendChild(sel); d.appendChild(dur);
    }
    list.appendChild(d);
  });
  const lib = $('sceneLibList'); if (!lib) return;
  lib.innerHTML = sceneLibrary.length ? '' : '<p class="small-note">No saved scenes yet — save one above and it can be inserted into any project on this device.</p>';
  for (const entry of sceneLibrary) {
    const d = document.createElement('div');
    d.className = 'proj-item';
    d.innerHTML = `<span class="nm">${escapeHtml(entry.name)}<span class="meta">${entry.payload.frames.length} frame${entry.payload.frames.length === 1 ? '' : 's'} · saved ${entry.savedAt ? new Date(entry.savedAt).toLocaleDateString() : ''}</span></span>`;
    const ins = document.createElement('button'); ins.className = 'btn small'; ins.type = 'button'; ins.textContent = 'Insert here';
    ins.addEventListener('click', () => insertLibraryScene(entry));
    const del = document.createElement('button'); del.className = 'btn small danger'; del.type = 'button'; del.textContent = 'Delete';
    del.addEventListener('click', async () => {
      sceneLibrary = sceneLibrary.filter(e => e.id !== entry.id);
      try { await idbSet(P.SCENE_LIB_KEY, sceneLibrary); } catch (e) {}
      refreshScenesPanel();
    });
    d.appendChild(ins); d.appendChild(del);
    lib.appendChild(d);
  }
}
function reorderScene(fromIdx, toIdx) {
  if (toIdx < 0 || toIdx >= project.scenes.length || fromIdx === toIdx) return;
  const newScenes = C.reorderSceneList(project.scenes, fromIdx, toIdx);
  const { frames, map } = C.frameOrderForScenes(project.frames, project.scenes, newScenes);
  project.frames = frames;
  project.scenes = newScenes;
  remapKeyframes(f => map[f]);
  const start = C.sceneRanges(project.scenes)[toIdx].start;
  rebuildStrip(); selectFrame(start); refreshScenesPanel(); scheduleSave();
  toast('Scene moved — every frame kept, in the new order');
}
async function saveSceneToLibrary(sceneIdx) {
  const cellData = {};
  for (const [k, cv] of cells) if (!cellIsEmpty(cv)) cellData[k] = cv.toDataURL('image/png');
  const payload = C.extractSceneData(project, cellData, sceneIdx);
  if (!payload) { toast('Could not read that scene'); return; }
  sceneLibrary = [{ id: C.uid('scene-lib'), name: payload.name, savedAt: Date.now(), payload }, ...sceneLibrary];
  try { await idbSet(P.SCENE_LIB_KEY, sceneLibrary); toast(`"${payload.name}" saved to the scene library — insert it into any project`); }
  catch (e) { toast('Scene library save failed (storage full?)'); }
  refreshScenesPanel();
}
async function insertLibraryScene(entry) {
  const payload = entry.payload;
  /* Layers are matched by position; missing ones are created by name. */
  const layerIds = (payload.layerNames || []).map((name, i) => {
    if (project.layers[i]) return project.layers[i].id;
    const l = C.makeLayer(name || ('Layer ' + (i + 1)));
    project.layers.push(l);
    return l.id;
  });
  if (!layerIds.length) layerIds.push(activeLayerId);
  const insertAt = project.frames.length;
  const built = C.insertSceneData(project, payload, insertAt, layerIds);
  project.frames.push(...built.frames);
  project.objects.push(...built.objects);
  project.scenes = [...project.scenes, built.scene];
  for (const [key, url] of Object.entries(built.cellData)) {
    const cv = document.createElement('canvas'); cv.width = project.w; cv.height = project.h;
    const img = new Image();
    await new Promise(r => { img.onload = r; img.onerror = r; img.src = url; });
    cv.getContext('2d').drawImage(img, 0, 0);
    cells.set(key, cv);
  }
  refreshLayers(); refreshObjPanel(); rebuildStrip(); selectFrame(insertAt); refreshScenesPanel(); scheduleSave();
  toast(`Scene "${entry.name}" inserted at frame ${insertAt + 1}`);
}

/* ---------- autosave + project library (IndexedDB, this device only) ---------- */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('toonmint-db', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbSet(key, val) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(val, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
async function idbGet(key) { const db = await idb(); return new Promise((res, rej) => { const rq = db.transaction('kv').objectStore('kv').get(key); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); }); }
async function idbDel(key) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').delete(key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
function scheduleSave() {
  $('saveState').textContent = 'Saving…';
  clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 700);
}
async function saveNow() {
  try {
    if (!currentProjectId) currentProjectId = C.uid('proj');
    const cellData = {};
    for (const [k, cv] of cells) if (!cellIsEmpty(cv)) cellData[k] = cv.toDataURL('image/png');
    await idbSet(P.projectKey(currentProjectId), { project, cellData, audioFileBlob });
    projectIndex = P.upsertMeta(projectIndex, P.makeMeta(currentProjectId, project, Date.now()));
    await idbSet(P.INDEX_KEY, projectIndex);
    $('saveState').textContent = 'Saved on this device · ' + new Date().toLocaleTimeString();
    refreshProjectsPanel();
  } catch (e) { $('saveState').textContent = 'Autosave failed (storage full?)'; }
}
/* Put a saved payload ({ project, cellData, audioFileBlob }) on stage. */
async function applyPayload(data) {
  if (!P.isResumable(data)) return false;
  pausePlay(); playTick = 0;
  project = data.project;
  project.scenes = C.ensureScenes(project); // legacy projects migrate to a single "Scene 1"
  cells = new Map();
  undoStack = [];
  cur = 0; selectedObjId = null;
  for (const [k, url] of Object.entries(data.cellData || {})) {
    const cv = document.createElement('canvas'); cv.width = project.w; cv.height = project.h;
    const img = new Image();
    await new Promise(r => { img.onload = r; img.onerror = r; img.src = url; });
    cv.getContext('2d').drawImage(img, 0, 0);
    cells.set(k, cv);
  }
  audioFileBlob = data.audioFileBlob || null;
  audioEl.removeAttribute('src'); $('musicSel').value = '';
  $('musicState').textContent = 'No track selected. Built-in tracks are CC BY 4.0 — credit Kevin MacLeod if you publish.';
  if (project.audio && project.audio.kind === 'file' && audioFileBlob) {
    audioEl.src = URL.createObjectURL(audioFileBlob);
  } else if (project.audio && project.audio.kind === 'builtin') {
    audioEl.src = project.audio.src; $('musicSel').value = project.audio.src;
  }
  if (project.audio) $('musicState').textContent = 'Track: ' + project.audio.name;
  await ensureAllImages(); // imported pictures decode before first render
  activeLayerId = (project.layers[1] || project.layers[0]).id;
  syncHeader(); refreshLayers(); refreshObjPanel(); rebuildStrip(); selectFrame(0);
  refreshScenesPanel(); refreshWaveform();
  return true;
}

/* ---------- My Projects (saved on this device only) ---------- */
function refreshProjectsPanel() {
  const list = $('projectList'); if (!list) return;
  list.innerHTML = '';
  if (!projectIndex.length) {
    list.innerHTML = '<p class="small-note">Nothing saved yet — your cartoon appears here automatically as you work.</p>';
    return;
  }
  for (const meta of projectIndex) {
    const d = document.createElement('div');
    const isCurrent = meta.id === currentProjectId;
    d.className = 'proj-item' + (isCurrent ? ' active' : '');
    const when = meta.updatedAt ? new Date(meta.updatedAt).toLocaleString() : '';
    d.innerHTML = `<span class="nm">${escapeHtml(meta.name)}<span class="meta">${meta.frames} frame${meta.frames === 1 ? '' : 's'} · ${escapeHtml(when)}${isCurrent ? ' · open now' : ''}</span></span>`;
    if (!isCurrent) {
      const open = document.createElement('button'); open.className = 'btn small'; open.type = 'button'; open.textContent = 'Resume';
      open.addEventListener('click', () => resumeProject(meta.id));
      d.appendChild(open);
    }
    const del = document.createElement('button'); del.className = 'btn small danger'; del.type = 'button'; del.textContent = 'Delete';
    del.addEventListener('click', () => deleteProject(meta.id));
    d.appendChild(del);
    list.appendChild(d);
  }
}
async function resumeProject(id) {
  try {
    await saveNow(); // flush the open project before switching away from it
    const data = await idbGet(P.projectKey(id));
    if (!P.isResumable(data)) { toast('That saved project could not be opened'); return; }
    currentProjectId = id;
    await applyPayload(data);
    refreshProjectsPanel();
    toast('Resumed "' + project.name + '" — saved on this device');
  } catch (e) { toast('Could not resume that project'); }
}
async function deleteProject(id) {
  const meta = P.findMeta(projectIndex, id);
  const label = meta ? '"' + meta.name + '"' : 'this project';
  if (!confirm('Delete ' + label + ' from this device? This cannot be undone.')) return;
  try {
    await idbDel(P.projectKey(id));
    projectIndex = P.removeMeta(projectIndex, id);
    await idbSet(P.INDEX_KEY, projectIndex);
    if (id === currentProjectId) {
      // The open project is gone: start a fresh one under a new id.
      currentProjectId = C.uid('proj');
      freshProject('16:9', 1);
      syncHeader(); refreshLayers(); refreshObjPanel(); rebuildStrip(); selectFrame(0); refreshScenesPanel();
      scheduleSave();
    }
    refreshProjectsPanel();
    toast('Deleted ' + label + ' from this device');
  } catch (e) { toast('Delete failed'); }
}

/* Boot-time restore: open the most recently saved project from the
   library, migrating the pre-library single-project autosave if found. */
async function restore() {
  try {
    sceneLibrary = await idbGet(P.SCENE_LIB_KEY) || [];
    projectIndex = P.sortIndex(await idbGet(P.INDEX_KEY) || []);
    if (!projectIndex.length) {
      const legacy = await idbGet(P.LEGACY_KEY);
      const migrated = P.migrateLegacy(legacy, C.uid('proj'), Date.now());
      if (migrated) {
        await idbSet(P.projectKey(migrated.meta.id), migrated.payload);
        projectIndex = [migrated.meta];
        await idbSet(P.INDEX_KEY, projectIndex);
        await idbDel(P.LEGACY_KEY);
      }
    }
    if (!projectIndex.length) return false;
    currentProjectId = projectIndex[0].id;
    const data = await idbGet(P.projectKey(currentProjectId));
    return await applyPayload(data);
  } catch (e) { return false; }
}

/* ---------- project file export / import (U1) ---------- */
function collectCellData() {
  const cellData = {};
  for (const [k, cv] of cells) if (!cellIsEmpty(cv)) cellData[k] = cv.toDataURL('image/png');
  return cellData;
}
function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
async function exportProjectFile() {
  try {
    let audio = null;
    if (project.audio && project.audio.kind === 'file' && audioFileBlob) {
      audio = { name: project.audio.name || 'audio', type: audioFileBlob.type || '', base64: await blobToBase64(audioFileBlob) };
    }
    const file = P.buildProjectFile(project, collectCellData(), audio);
    const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
    const name = (project.name || 'toonmint').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'toonmint';
    downloadBlob(blob, name + '.toonmint.json');
    toast('Project file downloaded — import it any time from My Projects' +
      (project.audio && project.audio.kind === 'builtin' ? ' (the built-in music choice is saved by name; your own audio file travels inside the file)' : ''));
  } catch (e) { toast('Project file export failed: ' + e.message); }
}
async function importProjectFileData(text) {
  const parsed = P.parseProjectFile(text);
  if (!parsed) { toast('That is not a ToonMint project file (or it is damaged)'); return false; }
  await saveNow(); // keep the open project safe in the library first
  let blob = null;
  if (parsed.audio && parsed.audio.base64) {
    try {
      const bin = atob(parsed.audio.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      blob = new Blob([bytes], { type: parsed.audio.type || 'audio/*' });
    } catch (e) { blob = null; }
  }
  currentProjectId = C.uid('proj');
  const ok = await applyPayload({ project: parsed.project, cellData: parsed.cellData, audioFileBlob: blob });
  if (!ok) { toast('That project file could not be opened'); return false; }
  refreshProjectsPanel(); scheduleSave();
  toast('Project imported — "' + project.name + '" is now open and autosaves on this device');
  return true;
}

/* ---------- export ---------- */
const MAX_EXPORT_TICKS = 3600;
async function renderFrameBlob(idx) {
  await ensureAllImages();
  return new Promise(res => {
    const cv = document.createElement('canvas'); cv.width = project.w; cv.height = project.h;
    renderFrame(idx, cv.getContext('2d'), { forExport: true });
    cv.toBlob(b => res(b), 'image/png');
  });
}
async function audioBytes() {
  if (!project.audio) return null;
  if (project.audio.kind === 'file' && audioFileBlob) return new Uint8Array(await audioFileBlob.arrayBuffer());
  const r = await fetch(project.audio.src);
  return new Uint8Array(await r.arrayBuffer());
}
let exportCancel = false;
async function exportVideo(kind, opts = {}) {
  const onProgress = opts.onProgress || (() => {});
  const ticks = C.tickMap(project.frames);
  if (ticks.length > MAX_EXPORT_TICKS) { toast(`Too long: ${ticks.length} frames > ${MAX_EXPORT_TICKS} cap`, 4200); throw new Error('too-long'); }
  exportCancel = false;
  const modal = $('exportModal'); modal.classList.add('open');
  $('exportTitle').textContent = kind === 'gif' ? 'Exporting GIF (silent — GIFs carry no audio)…' : kind === 'webm' ? 'Exporting WebM…' : 'Exporting MP4…';
  $('exportDownload').style.display = 'none'; $('btnExportClose').style.display = 'none';
  const setStatus = (t, f) => { $('exportStatus').textContent = t; $('exportBar').style.width = Math.round(f * 100) + '%'; onProgress(f, t); };
  try {
    setStatus('Rendering frames…', 0.02);
    const bufs = [];
    for (let i = 0; i < ticks.length; i++) {
      if (exportCancel) throw new Error('cancelled');
      const blob = await renderFrameBlob(ticks[i]);
      bufs.push(new Uint8Array(await blob.arrayBuffer()));
      setStatus(`Rendering frame ${i + 1} / ${ticks.length}`, 0.02 + 0.5 * (i + 1) / ticks.length);
    }
    setStatus('Loading the FFmpeg engine (first time ~32 MB)…', 0.55);
    await FF.loadEngine();
    for (let i = 0; i < bufs.length; i++) await FF.writeFile('f' + String(i).padStart(4, '0') + '.png', bufs[i]);
    const audio = await audioBytes();
    let outName, mime;
    if (kind === 'mp4') {
      if (audio) await FF.writeFile('audio.mp3', audio);
      const args = ['-framerate', String(project.fps), '-i', 'f%04d.png'];
      if (audio) args.push('-i', 'audio.mp3');
      args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
      if (audio) args.push('-c:a', 'aac', '-shortest');
      args.push('out.mp4');
      setStatus('Encoding MP4…', 0.65);
      try { await FF.exec(args, e => setStatus('Encoding MP4…', 0.65 + 0.3 * (e.progress || 0))); }
      catch (e) {
        const args2 = ['-framerate', String(project.fps), '-i', 'f%04d.png'];
        if (audio) args2.push('-i', 'audio.mp3');
        args2.push('-c:v', 'mpeg4', '-pix_fmt', 'yuv420p');
        if (audio) args2.push('-c:a', 'aac', '-shortest');
        args2.push('out.mp4');
        await FF.exec(args2, e => setStatus('Encoding MP4 (fallback codec)…', 0.65 + 0.3 * (e.progress || 0)));
      }
      outName = 'out.mp4'; mime = 'video/mp4';
    } else if (kind === 'webm') {
      if (audio) await FF.writeFile('audio.mp3', audio);
      const mkArgs = codec => {
        const a = ['-framerate', String(project.fps), '-i', 'f%04d.png'];
        if (audio) a.push('-i', 'audio.mp3');
        a.push('-c:v', codec, '-b:v', '1M', '-pix_fmt', 'yuv420p');
        if (audio) a.push('-c:a', codec === 'libvpx-vp9' ? 'libopus' : 'libvorbis', '-shortest');
        a.push('out.webm');
        return a;
      };
      setStatus('Encoding WebM (VP9)…', 0.65);
      try { await FF.exec(mkArgs('libvpx-vp9'), e => setStatus('Encoding WebM (VP9)…', 0.65 + 0.3 * (e.progress || 0))); }
      catch (e) {
        setStatus('Encoding WebM (VP8 fallback)…', 0.65);
        await FF.exec(mkArgs('libvpx'), e => setStatus('Encoding WebM (VP8 fallback)…', 0.65 + 0.3 * (e.progress || 0)));
      }
      outName = 'out.webm'; mime = 'video/webm';
    } else {
      setStatus('Building GIF palette…', 0.65);
      await FF.exec(['-framerate', String(project.fps), '-i', 'f%04d.png', '-vf', 'palettegen', '-y', 'palette.png']);
      setStatus('Encoding GIF…', 0.8);
      await FF.exec(['-framerate', String(project.fps), '-i', 'f%04d.png', '-i', 'palette.png', '-filter_complex', '[0:v][1:v]paletteuse=dither=bayer', '-y', 'out.gif'],
        e => setStatus('Encoding GIF…', 0.8 + 0.18 * (e.progress || 0)));
      outName = 'out.gif'; mime = 'image/gif';
    }
    const data = await FF.readFile(outName);
    const blob = new Blob([data.buffer], { type: mime });
    for (let i = 0; i < bufs.length; i++) await FF.deleteFile('f' + String(i).padStart(4, '0') + '.png');
    setStatus('Done — your download is ready.', 1);
    const a = $('exportDownload');
    a.href = URL.createObjectURL(blob);
    a.download = (project.name || 'toonmint').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + (kind === 'gif' ? '.gif' : kind === 'webm' ? '.webm' : '.mp4');
    a.style.display = ''; $('btnExportClose').style.display = '';
    $('exportTitle').textContent = 'Export complete';
    if (opts.autoDownload) a.click();
    return blob;
  } catch (e) {
    if (String(e.message).includes('cancelled') || exportCancel) { setStatus('Export cancelled.', 0); }
    else { setStatus('Export failed: ' + e.message, 0); toast('Export failed: ' + e.message, 4200); }
    $('btnExportClose').style.display = '';
    if (opts.throwOnError) throw e;
    return null;
  }
}
async function exportSprite() {
  await ensureAllImages();
  const n = project.frames.length;
  const tw = 320, th = Math.round(320 * project.h / project.w);
  const L = C.spriteLayout(n, tw, th);
  const cv = document.createElement('canvas'); cv.width = L.w; cv.height = L.h;
  const x = cv.getContext('2d');
  const tmp = document.createElement('canvas'); tmp.width = project.w; tmp.height = project.h;
  for (let i = 0; i < n; i++) {
    renderFrame(i, tmp.getContext('2d'), { forExport: true });
    x.drawImage(tmp, (i % L.cols) * tw, Math.floor(i / L.cols) * th, tw, th);
  }
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  downloadBlob(blob, 'toonmint-sprite-sheet.png');
}
function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- header / control wiring ---------- */
function syncHeader() {
  stage.width = project.w; stage.height = project.h;
  $('fpsInput').value = project.fps;
  $('projName').value = project.name;
  $('presetSel').value = project.preset || '16:9';
  $('bgColor').value = project.bgColor;
  $('transparentChk').checked = project.transparent;
  fitZoom();
}
function applyZoom() {
  stage.style.width = Math.round(project.w * zoom) + 'px';
  stage.style.height = Math.round(project.h * zoom) + 'px';
  $('zoomVal').textContent = Math.round(zoom * 100) + '%';
}
/* Fit the stage canvas to the stage-wrap's inner width (never above the
   0.5 default, never below the 0.1 zoom floor). Goes through the same
   zoom/applyZoom path as the +/− buttons, and pointer mapping derives
   from the canvas's rendered rect, so drawing stays exact after a fit. */
function fitZoom() {
  const wrap = $('stageWrap');
  if (!wrap || !project.w) return;
  const avail = wrap.clientWidth - 28; /* stage-wrap horizontal padding */
  if (avail <= 0) return;
  zoom = Math.min(0.5, Math.max(0.1, avail / project.w));
  applyZoom();
}
function wire() {
  document.querySelectorAll('#toolbar [data-tool]').forEach(b => {
    b.addEventListener('click', () => {
      tool = b.dataset.tool;
      document.querySelectorAll('#toolbar [data-tool]').forEach(x => x.classList.toggle('active', x === b));
    });
  });
  $('btnUndo').addEventListener('click', doUndo);
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      /* Ctrl+Z belongs to the text field while the user is typing in one. */
      const ae = document.activeElement;
      const typing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable);
      if (typing) return;
      e.preventDefault(); doUndo();
    }
    const map = { v: 'move', b: 'brush', p: 'pencil', e: 'eraser', l: 'line', r: 'rect', o: 'ellipse', g: 'fill', i: 'eyedropper' };
    if (!e.ctrlKey && !e.metaKey && map[e.key.toLowerCase()] && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'SELECT' && document.activeElement.tagName !== 'TEXTAREA') {
      tool = map[e.key.toLowerCase()];
      document.querySelectorAll('#toolbar [data-tool]').forEach(x => x.classList.toggle('active', x.dataset.tool === tool));
    }
  });
  $('sizeInput').addEventListener('input', () => $('sizeVal').textContent = $('sizeInput').value);
  $('opacityInput').addEventListener('input', () => $('opacityVal').textContent = $('opacityInput').value + '%');
  $('zoomIn').addEventListener('click', () => { zoom = Math.min(2, zoom * 1.25); applyZoom(); });
  $('zoomOut').addEventListener('click', () => { zoom = Math.max(0.1, zoom / 1.25); applyZoom(); });
  $('btnFitZoom').addEventListener('click', fitZoom);
  $('bgColor').addEventListener('input', () => { project.bgColor = $('bgColor').value; refreshStage(); scheduleSave(); });
  $('transparentChk').addEventListener('change', () => { project.transparent = $('transparentChk').checked; refreshStage(); scheduleSave(); });
  $('onionPrev').addEventListener('change', refreshStage);
  $('onionNext').addEventListener('change', refreshStage);
  $('onionOpacity').addEventListener('input', refreshStage);
  $('fpsInput').addEventListener('change', () => { project.fps = C.clamp(parseInt($('fpsInput').value, 10) || 12, 1, 30); $('fpsInput').value = project.fps; updatePos(); scheduleSave(); });
  $('projName').addEventListener('change', () => { project.name = $('projName').value; scheduleSave(); });
  $('presetSel').addEventListener('change', () => {
    const p = C.STAGE_PRESETS[$('presetSel').value];
    project.preset = $('presetSel').value; project.w = p.w; project.h = p.h;
    stage.width = p.w; stage.height = p.h;
    for (const cv of cells.values()) { /* cells keep old size; compositor scales */ }
    fitZoom(); rebuildStrip(); refreshStage(); scheduleSave();
    toast('Stage resized — existing drawings are scaled to fit');
  });
  $('btnPlay').addEventListener('click', playPlay);
  $('btnStop').addEventListener('click', stopPlay);
  $('btnNew').addEventListener('click', async () => {
    if (!confirm('Start a new project? This one stays saved under My Projects on this device — you can resume it any time.')) return;
    await saveNow(); // make sure the open project is safely in the library
    currentProjectId = C.uid('proj');
    freshProject('16:9', 1); selectFrame(0); refreshLayers(); refreshObjPanel(); rebuildStrip(); refreshScenesPanel(); scheduleSave();
    toast('New project started — the old one is in My Projects');
  });
  /* frames */
  $('btnAddFrame').addEventListener('click', () => {
    project.frames.splice(cur + 1, 0, C.makeFrame(1));
    project.scenes = C.sceneInsertFrame(project.scenes, cur);
    remapKeyframes(f => (f > cur ? f + 1 : f));
    rebuildStrip(); selectFrame(cur + 1); refreshScenesPanel(); scheduleSave();
  });
  $('btnDupFrame').addEventListener('click', () => {
    const src = project.frames[cur];
    const nf = C.makeFrame(src.hold);
    project.frames.splice(cur + 1, 0, nf);
    for (const layer of project.layers) {
      const cell = getCell(cur, layer.id);
      if (cell) { const copy = document.createElement('canvas'); copy.width = cell.width; copy.height = cell.height; copy.getContext('2d').drawImage(cell, 0, 0); cells.set(cellKey(nf.id, layer.id), copy); }
    }
    project.scenes = C.sceneInsertFrame(project.scenes, cur);
    remapKeyframes(f => (f > cur ? f + 1 : f));
    rebuildStrip(); selectFrame(cur + 1); refreshScenesPanel(); scheduleSave();
  });
  $('btnDelFrame').addEventListener('click', () => {
    if (project.frames.length <= 1) { toast('Keep at least one frame'); return; }
    if (!confirm('Delete frame ' + (cur + 1) + '? Its drawings are removed and object keyframes on it are dropped. This cannot be undone.')) return;
    project.scenes = C.sceneRemoveFrame(project.scenes, cur);
    const [gone] = project.frames.splice(cur, 1);
    for (const layer of project.layers) cells.delete(cellKey(gone.id, layer.id));
    remapKeyframes(f => (f === cur ? -1 : f > cur ? f - 1 : f));
    cur = Math.min(cur, project.frames.length - 1);
    rebuildStrip(); selectFrame(cur); refreshScenesPanel(); scheduleSave();
  });
  const moveFrame = dirn => {
    const j = cur + dirn; if (j < 0 || j >= project.frames.length) return;
    [project.frames[cur], project.frames[j]] = [project.frames[j], project.frames[cur]];
    remapKeyframes(f => (f === cur ? j : f === j ? cur : f));
    rebuildStrip(); selectFrame(j); scheduleSave();
  };
  $('btnFrameLeft').addEventListener('click', () => moveFrame(-1));
  $('btnFrameRight').addEventListener('click', () => moveFrame(1));
  $('holdInput').addEventListener('change', () => {
    project.frames[cur].hold = C.clamp(parseInt($('holdInput').value, 10) || 1, 1, 240);
    refreshThumb(cur); updatePos(); scheduleSave();
  });
  /* layers */
  $('btnAddLayer').addEventListener('click', () => {
    const l = C.makeLayer('Layer ' + (project.layers.length + 1));
    project.layers.push(l); activeLayerId = l.id;
    refreshLayers(); refreshStage(); scheduleSave();
  });
  $('btnDelLayer').addEventListener('click', () => {
    if (project.layers.length <= 1) { toast('Keep at least one layer'); return; }
    const lname = (project.layers.find(l => l.id === activeLayerId) || {}).name || 'this layer';
    if (!confirm('Delete layer "' + lname + '"? Its drawings on every frame and its objects are removed. This cannot be undone.')) return;
    const i = project.layers.findIndex(l => l.id === activeLayerId);
    const [gone] = project.layers.splice(i, 1);
    for (const f of project.frames) cells.delete(cellKey(f.id, gone.id));
    project.objects = project.objects.filter(o => o.layerId !== gone.id);
    activeLayerId = project.layers[Math.max(0, i - 1)].id;
    refreshLayers(); refreshObjPanel(); refreshStage(); scheduleSave();
  });
  $('layerOpacity').addEventListener('input', () => {
    const l = project.layers.find(x => x.id === activeLayerId);
    if (l) { l.opacity = parseInt($('layerOpacity').value, 10) / 100; refreshStage(); }
  });
  $('layerOpacity').addEventListener('change', scheduleSave);
  /* objects */
  $('btnAddRig').addEventListener('click', () => {
    addObject('rig', { color: $('colorInput').value, fill: '#ffffff' },
      { x: project.w / 2, y: project.h * 0.62, rotation: 0, scale: 2.1, opacity: 1, pose: C.defaultPose() });
    $('poseModeChk').checked = true;
    toast('Stickman added — enable Pose mode and drag its joints, or drag it with the Move tool');
  });
  $('btnAddRect').addEventListener('click', () => addObject('shape', { kind: 'rect', w: 220, h: 140, fill: $('colorInput').value, stroke: '#1a1a2e', strokeWidth: 0 },
    { x: project.w / 2, y: project.h / 2, rotation: 0, scale: 1, opacity: 1 }));
  $('btnAddEllipse').addEventListener('click', () => addObject('shape', { kind: 'ellipse', w: 110, h: 110, fill: $('colorInput').value, stroke: '#1a1a2e', strokeWidth: 0 },
    { x: project.w / 2, y: project.h / 2, rotation: 0, scale: 1, opacity: 1 }));
  $('btnAddText').addEventListener('click', () => {
    const t = prompt('Text:', 'Hello!');
    if (t === null) return;
    if (!t.trim()) { toast('Nothing added — the text was empty'); return; }
    addObject('text', { text: t, fontSize: 64, color: $('colorInput').value, font: 'Segoe UI, sans-serif' },
      { x: project.w / 2, y: project.h / 2, rotation: 0, scale: 1, opacity: 1 });
  });
  $('btnAddBubble').addEventListener('click', () => {
    const t = prompt('Speech bubble text:', 'Hello!');
    if (t === null) return;
    if (!t.trim()) { toast('Nothing added — the bubble text was empty'); return; }
    addObject('bubble', { text: t, fontSize: 40, fill: '#ffffff', stroke: '#1a1a2e', color: '#1a1a2e', style: 'rounded', tail: 'left' },
      { x: project.w / 2, y: project.h * 0.3, rotation: 0, scale: 1, opacity: 1 });
  });
  $('btnKeyframe').addEventListener('click', () => {
    const o = selObj(); if (!o) return;
    ensureKeyframe(o, cur);
    refreshObjPanel(); rebuildStrip(); scheduleSave();
    toast('Keyframe set on frame ' + (cur + 1));
  });
  $('btnDelObj').addEventListener('click', () => {
    const o = selObj(); if (!o) return;
    if (!confirm('Delete this ' + o.type + ' object and all its keyframes? This cannot be undone.')) return;
    project.objects = project.objects.filter(x => x.id !== o.id);
    selectedObjId = null;
    refreshObjPanel(); refreshStage(); rebuildStrip(); scheduleSave();
  });
  $('objText').addEventListener('change', () => { const o = selObj(); if (o) { o.props.text = $('objText').value; refreshStage(); scheduleSave(); } });
  $('objFontSize').addEventListener('change', () => { const o = selObj(); if (o) { o.props.fontSize = C.clamp(parseInt($('objFontSize').value, 10) || 44, 10, 200); refreshStage(); scheduleSave(); } });
  $('objFill').addEventListener('input', () => {
    const o = selObj(); if (!o) return;
    const v = $('objFill').value;
    /* D1: fill applies to shapes, bubbles, the rig (limbs + head) and text. */
    if (o.type === 'shape' || o.type === 'bubble') o.props.fill = v;
    else if (o.type === 'rig') { o.props.color = v; o.props.fill = v; }
    else if (o.type === 'text') o.props.color = v;
    else return;
    refreshStage(); scheduleSave();
  });
  $('objScale').addEventListener('input', () => { const o = selObj(); if (!o) return; ensureKeyframeAnnounced(o, cur).state.scale = parseInt($('objScale').value, 10) / 100; refreshStage(); });
  $('objScale').addEventListener('change', () => { refreshObjPanel(); scheduleSave(); });
  $('objRot').addEventListener('input', () => { const o = selObj(); if (!o) return; ensureKeyframeAnnounced(o, cur).state.rotation = parseInt($('objRot').value, 10); refreshStage(); });
  $('objRot').addEventListener('change', scheduleSave);
  let poseToastShown = false;
  $('poseModeChk').addEventListener('change', () => {
    refreshStage();
    if ($('poseModeChk').checked && !poseToastShown) {
      poseToastShown = true;
      toast('Pose mode is on: drag the stickman\'s joint handles (or drag it with the Move tool) to pose it. Your drawing tools still draw everywhere else on the stage.', 4600);
    }
  });
  $('btnApplyScene').addEventListener('click', () => {
    const k = $('sceneSel').value;
    if (!k) { toast('Choose a background scene first — pick one from the "Background scene…" list'); return; }
    applyScene(k, false);
  });
  $('btnSceneAll').addEventListener('click', () => {
    const k = $('sceneSel').value;
    if (!k) { toast('Choose a background scene first — pick one from the "Background scene…" list'); return; }
    applyScene(k, true);
  });
  /* audio */
  $('musicSel').addEventListener('change', () => {
    const v = $('musicSel').value;
    if (!v) { project.audio = null; audioEl.removeAttribute('src'); $('musicState').textContent = 'No track selected.'; }
    else {
      const name = $('musicSel').selectedOptions[0].textContent;
      project.audio = { kind: 'builtin', src: v, name };
      audioEl.src = v;
      $('musicState').textContent = 'Track: ' + name + ' (CC BY 4.0 — credit Kevin MacLeod if you publish)';
    }
    refreshWaveform();
    scheduleSave();
  });
  $('musicFile').addEventListener('change', async () => {
    const f = $('musicFile').files[0]; if (!f) return;
    audioFileBlob = f;
    project.audio = { kind: 'file', name: f.name };
    audioEl.src = URL.createObjectURL(f);
    $('musicSel').value = '';
    $('musicState').textContent = 'Track: ' + f.name + ' (your file — stays on your device)';
    refreshWaveform();
    scheduleSave();
  });
  /* props (U5) + image import (U2) */
  $('btnAddProp').addEventListener('click', () => {
    const kind = $('propSel').value;
    if (!C.PROP_KINDS.includes(kind)) { toast('Choose a prop first'); return; }
    const dims = { star: [130, 130], heart: [140, 130], tree: [150, 190], house: [200, 170], sun: [150, 150], cloud: [190, 120], flower: [110, 170], car: [230, 130] }[kind];
    addObject('shape', { kind, w: dims[0], h: dims[1], fill: $('colorInput').value, stroke: '#1a1a2e', strokeWidth: 0 },
      { x: project.w / 2, y: project.h / 2, rotation: 0, scale: 1, opacity: 1 });
    toast('Prop added — move, scale, rotate and keyframe it like any shape');
  });
  $('btnAddImage').addEventListener('click', () => $('imageFile').click());
  $('imageFile').addEventListener('change', async () => {
    const f = $('imageFile').files[0]; $('imageFile').value = '';
    if (!f) return;
    if (!/^image\/(png|jpeg)$/.test(f.type)) { toast('Please choose a PNG or JPG image'); return; }
    try {
      const dataUrl = await new Promise((res, rej) => {
        const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(f);
      });
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; });
      const maxDim = Math.min(560, project.w * 0.5);
      const k = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const o = addObject('image', { src: dataUrl, w: Math.round(img.naturalWidth * k), h: Math.round(img.naturalHeight * k), name: f.name },
        { x: project.w / 2, y: project.h / 2, rotation: 0, scale: 1, opacity: 1 });
      await ensureImage(o);
      refreshStage(); rebuildStrip();
      toast('Image added — it lives inside your project on this device and exports exactly as you see it');
    } catch (e) { toast('That image could not be loaded'); }
  });
  /* object styling controls (U6/U7/U9) */
  document.querySelectorAll('[data-pose]').forEach(b => b.addEventListener('click', () => applyPosePreset(b.dataset.pose)));
  $('rigVariant').addEventListener('change', () => {
    const o = selObj(); if (!o || o.type !== 'rig') return;
    o.props.variant = $('rigVariant').value;
    refreshStage(); scheduleSave();
    toast('Stickman proportions: ' + $('rigVariant').selectedOptions[0].textContent);
  });
  for (const f of C.TEXT_FONTS) {
    const op = document.createElement('option'); op.value = f.stack; op.textContent = f.name;
    $('objFont').appendChild(op);
  }
  $('objFont').addEventListener('change', () => {
    const o = selObj(); if (!o) return;
    o.props.font = $('objFont').value; refreshStage(); scheduleSave();
  });
  $('objOutline').addEventListener('change', () => {
    const o = selObj(); if (!o) return;
    o.props.outline = $('objOutline').checked; refreshStage(); scheduleSave();
  });
  $('objOutlineWidth').addEventListener('change', () => {
    const o = selObj(); if (!o) return;
    o.props.outlineWidth = C.clamp(parseInt($('objOutlineWidth').value, 10) || 6, 1, 30); refreshStage(); scheduleSave();
  });
  $('objBubbleStyle').addEventListener('change', () => {
    const o = selObj(); if (!o) return;
    o.props.style = $('objBubbleStyle').value; refreshStage(); scheduleSave();
  });
  $('objBubbleTail').addEventListener('change', () => {
    const o = selObj(); if (!o) return;
    o.props.tail = $('objBubbleTail').value; refreshStage(); scheduleSave();
  });
  /* project file export/import (U1) */
  $('btnExportProject').addEventListener('click', exportProjectFile);
  $('btnImportProject').addEventListener('click', () => $('projectFile').click());
  $('projectFile').addEventListener('change', async () => {
    const f = $('projectFile').files[0]; $('projectFile').value = '';
    if (!f) return;
    try { await importProjectFileData(await f.text()); }
    catch (e) { toast('That project file could not be read'); }
  });
  /* mic voiceover (U8) — recorded locally, becomes the project's audio */
  let mediaRec = null, mediaChunks = [], mediaStream = null;
  const stopRecUi = () => { $('btnRecordVoice').style.display = ''; $('btnStopVoice').style.display = 'none'; };
  $('btnRecordVoice').addEventListener('click', async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      toast('Voice recording is not supported in this browser — you can still add an MP3/WAV file above'); return;
    }
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      toast('Microphone permission was denied — your browser blocked it, so nothing was recorded'); return;
    }
    mediaChunks = [];
    try {
      mediaRec = new MediaRecorder(mediaStream);
    } catch (e) {
      mediaStream.getTracks().forEach(t => t.stop());
      toast('Voice recording is not supported in this browser'); return;
    }
    mediaRec.ondataavailable = e => { if (e.data && e.data.size) mediaChunks.push(e.data); };
    mediaRec.onstop = async () => {
      if (mediaStream) mediaStream.getTracks().forEach(t => t.stop());
      stopRecUi();
      if (!mediaChunks.length) { toast('Nothing was recorded'); return; }
      audioFileBlob = new Blob(mediaChunks, { type: mediaRec.mimeType || 'audio/webm' });
      project.audio = { kind: 'file', name: 'Voiceover recording' };
      audioEl.src = URL.createObjectURL(audioFileBlob);
      $('musicSel').value = '';
      $('musicState').textContent = 'Track: Voiceover recording (recorded on this device — it replaces any music track and is mixed into MP4/WebM exports)';
      refreshWaveform(); scheduleSave();
      toast('Voiceover saved as your project\'s audio track');
    };
    mediaRec.start();
    $('btnRecordVoice').style.display = 'none'; $('btnStopVoice').style.display = '';
    toast('Recording… speak now, then press Stop recording');
  });
  $('btnStopVoice').addEventListener('click', () => { if (mediaRec && mediaRec.state !== 'inactive') mediaRec.stop(); });
  /* tween assist */
  $('btnTween').addEventListener('click', applyTween);
  /* scenes */
  $('btnSplitScene').addEventListener('click', () => {
    const name = prompt('Name for the new scene starting at frame ' + (cur + 1) + ':', 'Scene ' + (project.scenes.length + 1));
    if (name === null) return;
    const split = C.splitScenesAt(project.scenes, cur, name.trim() || undefined);
    if (!split) { toast('The current frame is already the start of a scene — move to a later frame to split'); return; }
    project.scenes = split;
    refreshScenesPanel(); scheduleSave();
    toast('Scene split at frame ' + (cur + 1));
  });
  /* waveform seek: click the waveform to preview from that audio time */
  $('waveform').addEventListener('click', e => {
    if (!waveDur) return;
    const r = e.target.getBoundingClientRect();
    const t = ((e.clientX - r.left) / r.width) * waveDur;
    playTick = C.tickAtAudioTime(t, project.fps);
    const idx = C.frameAtAudioTime(project.frames, project.fps, t);
    if (idx >= 0) selectFrame(idx);
    if (playing) { try { audioEl.currentTime = t; } catch (err) {} }
    drawWaveform();
  });
  /* demos */
  document.querySelectorAll('[data-demo]').forEach(b => b.addEventListener('click', () => loadDemo(b.dataset.demo)));
  /* export */
  $('btnExportMp4').addEventListener('click', () => exportVideo('mp4'));
  $('btnExportWebm').addEventListener('click', () => exportVideo('webm'));
  $('btnExportGif').addEventListener('click', () => exportVideo('gif'));
  $('btnExportSprite').addEventListener('click', exportSprite);
  $('btnExportFrame').addEventListener('click', async () => downloadBlob(await renderFrameBlob(cur), 'toonmint-frame-' + (cur + 1) + '.png'));
  $('btnExportCancel').addEventListener('click', () => { exportCancel = true; FF.cancelCurrent(); });
  $('btnExportClose').addEventListener('click', () => $('exportModal').classList.remove('open'));
}

/* ---------- boot ---------- */
wire();
const restored = await restore();
if (!restored) loadDemo('wave');
syncHeader(); refreshLayers(); refreshObjPanel(); rebuildStrip(); selectFrame(0); refreshProjectsPanel(); refreshScenesPanel();
if (restored) { refreshStage(); toast('Your saved project was restored — all your cartoons live in My Projects'); }

/* Test/automation API */
window.ToonMint = {
  core: C, ff: FF,
  get project() { return project; },
  get currentFrame() { return cur; },
  selectFrame, loadDemo, renderFrameBlob,
  listProjects: () => projectIndex.map(m => ({ ...m })),
  resumeProject, deleteProject,
  applyTween, refreshScenesPanel, refreshWaveform,
  get scenes() { return project.scenes; },
  get sceneLibrary() { return sceneLibrary; },
  get currentProjectId() { return currentProjectId; },
  exportMP4: (opts = {}) => exportVideo('mp4', { throwOnError: true, ...opts }),
  exportWebM: (opts = {}) => exportVideo('webm', { throwOnError: true, ...opts }),
  exportGIF: (opts = {}) => exportVideo('gif', { throwOnError: true, ...opts }),
  exportProjectFile, importProjectFileData, applyPosePreset, applySceneKind: applyScene,
  ensureAllImages,
  get selectedObject() { return selObj(); },
  selectObject: id => { selectedObjId = id; refreshObjPanel(); refreshStage(); },
  version: '1.1.0',
};
