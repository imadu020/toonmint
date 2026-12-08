/* ToonMint core — pure animation logic (no DOM). Shared by the studio UI
   and the Node unit tests. Angles are degrees in screen space:
   direction(φ) = (cos φ, sin φ), so 90° points down, -90° points up. */

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;

/* Shortest-path angle interpolation (handles the 359° -> 1° wrap). */
export function lerpAngle(a, b, t) {
  let d = ((b - a) % 360 + 540) % 360 - 180;
  return a + d * t;
}
export const deg2rad = d => d * Math.PI / 180;
export const rad2deg = r => r * 180 / Math.PI;
export const dir = deg => ({ x: Math.cos(deg2rad(deg)), y: Math.sin(deg2rad(deg)) });

/* --- Easing curves: t in [0,1] -> eased t --- */
export const EASING = {
  linear: t => t,
  easeInQuad: t => t * t,
  easeOutQuad: t => 1 - (1 - t) * (1 - t),
  easeInOutQuad: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  easeInCubic: t => t * t * t,
  easeOutCubic: t => 1 - Math.pow(1 - t, 3),
  easeInOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  easeOutBack: t => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  easeOutBounce: t => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};
export const easingByName = name => EASING[name] || EASING.linear;
export const EASING_NAMES = Object.keys(EASING);

/* --- Stickman rig ---
   Pose: { x, y (hip point, stage units), torso, upperArmL, foreArmL,
           upperArmR, foreArmR, thighL, shinL, thighR, shinR }
   Every joint value is the ABSOLUTE direction (degrees) of that segment. */
export const RIG = {
  torso: 46, headR: 13, headGap: 5,
  upperArm: 30, foreArm: 28, thigh: 34, shin: 34,
};

export function defaultPose(x = 0, y = 0) {
  return {
    x, y,
    torso: -90,
    upperArmL: 78, foreArmL: 84,
    upperArmR: 102, foreArmR: 96,
    thighL: 84, shinL: 88,
    thighR: 96, shinR: 92,
  };
}
export const POSE_KEYS = ['torso', 'upperArmL', 'foreArmL', 'upperArmR', 'foreArmR', 'thighL', 'shinL', 'thighR', 'shinR'];

/* --- Preset pose library (U6) ---
   Named poses for the rig, in the same absolute-angle model as
   defaultPose. Applying one writes ordinary pose keyframes. */
export const POSE_PRESETS = {
  wave: { ...defaultPose(), upperArmR: -55, foreArmR: -15 },
  point: { ...defaultPose(), upperArmR: -35, foreArmR: -30 },
  jump: { ...defaultPose(), upperArmL: -150, foreArmL: -165, upperArmR: -30, foreArmR: -15, thighL: 55, shinL: 115, thighR: 125, shinR: 65 },
  sit: { ...defaultPose(), torso: -82, thighL: 2, shinL: 92, thighR: 8, shinR: 96, upperArmL: 70, foreArmL: 60, upperArmR: 110, foreArmR: 120 },
};
/* Walk cycle: four poses, applied two frames apart by the studio. */
export const WALK_CYCLE = [
  { ...defaultPose(), thighL: 55, shinL: 75, thighR: 118, shinR: 100, upperArmL: 115, foreArmL: 105, upperArmR: 65, foreArmR: 75 },
  { ...defaultPose(), thighL: 82, shinL: 95, thighR: 92, shinR: 88, upperArmL: 92, foreArmL: 88, upperArmR: 88, foreArmR: 92 },
  { ...defaultPose(), thighL: 118, shinL: 100, thighR: 55, shinR: 75, upperArmL: 65, foreArmL: 75, upperArmR: 115, foreArmR: 105 },
  { ...defaultPose(), thighL: 92, shinL: 88, thighR: 82, shinR: 95, upperArmL: 88, foreArmL: 92, upperArmR: 92, foreArmR: 88 },
];

/* --- Text styling (U7): local/system font stacks only, no downloads --- */
export const TEXT_FONTS = [
  { name: 'Default sans', stack: 'Segoe UI, Verdana, sans-serif' },
  { name: 'Arial', stack: 'Arial, Helvetica, sans-serif' },
  { name: 'Georgia serif', stack: 'Georgia, "Times New Roman", serif' },
  { name: 'Courier mono', stack: '"Courier New", Courier, monospace' },
  { name: 'Trebuchet', stack: '"Trebuchet MS", Verdana, sans-serif' },
  { name: 'Comic rounded', stack: '"Comic Sans MS", "Comic Neue", cursive, sans-serif' },
];
export const BUBBLE_STYLES = ['rounded', 'cloud', 'thought'];
export const BUBBLE_TAILS = ['left', 'right', 'none'];

/* --- Code-drawn prop kinds (U5) --- */
export const PROP_KINDS = ['star', 'heart', 'tree', 'house', 'sun', 'cloud', 'flower', 'car'];

/* Forward kinematics: pose -> named joint points. */
/* Proportion variants for the rig (U9): same joint model, different
   segment lengths, so FK/IK work unchanged — only the lengths differ. */
export const RIG_VARIANTS = {
  classic: { ...RIG },
  chunky: { torso: 40, headR: 17, headGap: 5, upperArm: 26, foreArm: 24, thigh: 30, shin: 28 },
};
export const rigLengths = name => RIG_VARIANTS[name] || RIG;

export function computeSkeleton(pose, rig = RIG) {
  const hip = { x: pose.x, y: pose.y };
  const td = dir(pose.torso);
  const chest = { x: hip.x + td.x * rig.torso, y: hip.y + td.y * rig.torso };
  const head = { x: chest.x + td.x * (rig.headR + rig.headGap), y: chest.y + td.y * (rig.headR + rig.headGap) };
  const limb = (root, a1, l1, a2, l2) => {
    const d1 = dir(a1);
    const mid = { x: root.x + d1.x * l1, y: root.y + d1.y * l1 };
    const d2 = dir(a2);
    return { mid, end: { x: mid.x + d2.x * l2, y: mid.y + d2.y * l2 } };
  };
  const armL = limb(chest, pose.upperArmL, rig.upperArm, pose.foreArmL, rig.foreArm);
  const armR = limb(chest, pose.upperArmR, rig.upperArm, pose.foreArmR, rig.foreArm);
  const legL = limb(hip, pose.thighL, rig.thigh, pose.shinL, rig.shin);
  const legR = limb(hip, pose.thighR, rig.thigh, pose.shinR, rig.shin);
  return {
    hip, chest, head,
    elbowL: armL.mid, handL: armL.end,
    elbowR: armR.mid, handR: armR.end,
    kneeL: legL.mid, footL: legL.end,
    kneeR: legR.mid, footR: legR.end,
  };
}

/* Two-bone IK: given root point, target, segment lengths and a bend side
   (+1 bends the mid joint to the left of the root->target line, -1 right),
   return absolute direction angles { a1, a2 } for the two segments. */
export function solveTwoBoneIK(root, target, l1, l2, bend = 1) {
  let dx = target.x - root.x, dy = target.y - root.y;
  let dist = Math.hypot(dx, dy);
  const maxDist = l1 + l2 - 1e-6;
  if (dist > maxDist) { dx *= maxDist / dist; dy *= maxDist / dist; dist = maxDist; }
  if (dist < 1e-6) { dx = 0; dy = 1e-6; dist = 1e-6; }
  const base = Math.atan2(dy, dx);
  const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const alpha = Math.acos(cosA);
  const a1 = base - bend * alpha;
  const mid = { x: root.x + Math.cos(a1) * l1, y: root.y + Math.sin(a1) * l1 };
  const a2 = Math.atan2(target.y - mid.y, target.x - mid.x);
  return { a1: rad2deg(a1), a2: rad2deg(a2), mid, end: { x: root.x + dx, y: root.y + dy } };
}

/* Interpolate two poses: positions lerp, joint angles take the short path. */
export function interpolatePose(a, b, t) {
  const out = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
  for (const k of POSE_KEYS) out[k] = lerpAngle(a[k], b[k], t);
  return out;
}

/* --- Generic object state tweening ---
   State: { x, y, rotation, scale, opacity, pose? } */
export function interpolateState(a, b, t) {
  const out = {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    rotation: lerpAngle(a.rotation || 0, b.rotation || 0, t),
    scale: lerp(a.scale ?? 1, b.scale ?? 1, t),
    opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, t),
  };
  if (a.pose && b.pose) out.pose = interpolatePose(a.pose, b.pose, t);
  else if (a.pose || b.pose) out.pose = a.pose || b.pose;
  return out;
}

/* Generate the in-between states between keyframe states A and B.
   `steps` = number of intervals; returns steps+1 states (A..B inclusive),
   with the easing applied to the interpolation parameter. */
export function generateInBetweens(a, b, steps, easingName = 'linear') {
  const ease = easingByName(easingName);
  const out = [];
  const n = Math.max(1, Math.round(steps));
  for (let i = 0; i <= n; i++) out.push(interpolateState(a, b, ease(i / n)));
  return out;
}

/* Evaluate an object's keyframed state at a (fractional) frame index.
   keyframes: [{ frame, state, easing }] sorted by frame; the easing stored
   on a keyframe drives the segment FROM that keyframe to the next.
   Before the first / after the last keyframe the end states hold. */
export function stateAtFrame(keyframes, frame) {
  if (!keyframes || keyframes.length === 0) return null;
  const kfs = keyframes;
  if (frame <= kfs[0].frame) return kfs[0].state;
  if (frame >= kfs[kfs.length - 1].frame) return kfs[kfs.length - 1].state;
  for (let i = 0; i < kfs.length - 1; i++) {
    const A = kfs[i], B = kfs[i + 1];
    if (frame >= A.frame && frame <= B.frame) {
      const span = B.frame - A.frame;
      const t = span === 0 ? 1 : (frame - A.frame) / span;
      return interpolateState(A.state, B.state, easingByName(A.easing)(t));
    }
  }
  return kfs[kfs.length - 1].state;
}

/* --- Timeline math ---
   A frame's `hold` = how many timeline ticks it stays on screen.
   One tick = 1/fps seconds. */
export const frameTicks = f => Math.max(1, Math.round(f.hold || 1));
export function totalTicks(frames) { return frames.reduce((s, f) => s + frameTicks(f), 0); }
export function totalSeconds(frames, fps) { return totalTicks(frames) / fps; }
export function frameIndexAtTick(frames, tick) {
  const total = totalTicks(frames);
  if (total === 0) return -1;
  let t = ((tick % total) + total) % total;
  for (let i = 0; i < frames.length; i++) {
    const d = frameTicks(frames[i]);
    if (t < d) return i;
    t -= d;
  }
  return frames.length - 1;
}
/* Expand frames into a per-tick list of frame indices (for export). */
export function tickMap(frames) {
  const out = [];
  frames.forEach((f, i) => { for (let k = 0; k < frameTicks(f); k++) out.push(i); });
  return out;
}

/* --- Tween Assist ---
   The user sets an end transform for frame B; the engine bakes one
   ordinary keyframe per frame from A to B, so every generated frame is a
   normal editable keyframe afterwards (it can be moved, re-eased or
   deleted like any hand-set keyframe). */
export function tweenEndState(stateA, dx = 0, dy = 0, scale = null, rotation = null) {
  return {
    ...JSON.parse(JSON.stringify(stateA)),
    x: (stateA.x || 0) + dx,
    y: (stateA.y || 0) + dy,
    scale: scale === null || scale === undefined ? (stateA.scale ?? 1) : scale,
    rotation: rotation === null || rotation === undefined ? (stateA.rotation || 0) : rotation,
  };
}
/* Bake keyframes for frames A..B (inclusive) into an object's keyframe
   list. Keyframes outside [A, B] are kept untouched; any keyframes that
   were inside the range are replaced by the baked ones. Returns a new
   sorted array; the input is not mutated. */
export function bakeTweenKeyframes(keyframes, frameA, frameB, stateB, easingName = 'linear') {
  const a = Math.min(frameA, frameB), b = Math.max(frameA, frameB);
  const stateA = stateAtFrame(keyframes, a);
  if (!stateA) return keyframes ? [...keyframes] : [];
  const steps = b - a;
  const baked = generateInBetweens(stateA, stateB, steps, easingName)
    .map((state, i) => ({ frame: a + i, state: JSON.parse(JSON.stringify(state)), easing: 'linear' }));
  const kept = (keyframes || []).filter(k => k.frame < a || k.frame > b);
  return [...kept, ...baked].sort((x, y) => x.frame - y.frame);
}

/* --- Audio timing + waveform ---
   Preview time and audio time are the same clock: one tick = 1/fps
   seconds, and frame holds are counted in ticks. */
export const audioTimeAtTick = (tick, fps) => tick / fps;
export const tickAtAudioTime = (seconds, fps) => seconds * fps;
export function frameAtAudioTime(frames, fps, seconds) {
  return frameIndexAtTick(frames, Math.floor(tickAtAudioTime(seconds, fps)));
}
/* Waveform peaks from decoded channel data: one {min, max} per bucket. */
export function peaksFromChannelData(data, buckets = 360) {
  const out = [];
  if (!data || !data.length || buckets < 1) return out;
  const per = data.length / buckets;
  for (let i = 0; i < buckets; i++) {
    const start = Math.floor(i * per), end = Math.max(start + 1, Math.floor((i + 1) * per));
    let min = Infinity, max = -Infinity;
    for (let j = start; j < end && j < data.length; j++) {
      const v = data[j];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    out.push({ min: min === Infinity ? 0 : min, max: max === -Infinity ? 0 : max });
  }
  return out;
}

/* --- Scenes ---
   A project is an ordered list of named scenes; each scene owns a
   contiguous run of frames (its `length`). The scenes always tile the
   whole timeline exactly: sum(lengths) === frames.length. Legacy
   projects (saved before scenes existed) migrate to a single scene
   named "Scene 1" covering every frame. */
export function makeScene(name, length = 1) {
  return {
    id: uid('scene'), name: name || 'Scene', length: Math.max(0, Math.round(length) || 0),
    /* Transition INTO this scene from the previous one (U3). `duration`
       is in frames. 'fade' and 'dissolve' are both rendered as an honest
       crossfade blend across the boundary. */
    transition: { type: 'none', duration: 6 },
  };
}
/* Crossfade blend for a frame that sits inside a scene's transition
   window. Returns { prevFrame, prevAlpha, alpha } — draw the current
   frame, then draw frame `prevFrame` over it at `prevAlpha` — or null
   when the frame is not in any transition window. Pure, so preview,
   thumbnails and every export agree by construction. */
export function transitionBlend(scenes, frameIdx) {
  const ranges = sceneRanges(scenes);
  const si = sceneIndexAtFrame(scenes, frameIdx);
  if (si <= 0) return null;
  const tr = (scenes || [])[si] && scenes[si].transition;
  if (!tr || !tr.type || tr.type === 'none') return null;
  const dur = Math.max(1, Math.round(tr.duration) || 0);
  const pos = frameIdx - ranges[si].start;
  if (pos < 0 || pos >= dur) return null;
  const alpha = (pos + 1) / (dur + 1);
  return { prevFrame: ranges[si].start - 1, prevAlpha: 1 - alpha, alpha };
}
export function scenesAreValid(scenes, frameCount) {
  return Array.isArray(scenes) && scenes.length > 0 &&
    scenes.every(s => s && typeof s.name === 'string' && Number.isFinite(s.length) && s.length >= 0) &&
    scenes.reduce((sum, s) => sum + s.length, 0) === frameCount;
}
export function ensureScenes(project) {
  const n = project && Array.isArray(project.frames) ? project.frames.length : 0;
  if (project && scenesAreValid(project.scenes, n)) return project.scenes;
  return [makeScene('Scene 1', n)];
}
/* [{ id, name, start, end, length }] with end exclusive. */
export function sceneRanges(scenes) {
  const out = []; let start = 0;
  for (const s of scenes || []) { out.push({ id: s.id, name: s.name, start, end: start + s.length, length: s.length }); start += s.length; }
  return out;
}
export function sceneIndexAtFrame(scenes, frameIdx) {
  const ranges = sceneRanges(scenes);
  for (let i = 0; i < ranges.length; i++) if (frameIdx >= ranges[i].start && frameIdx < ranges[i].end) return i;
  return ranges.length - 1;
}
/* Split the scene containing frameIdx so a new scene starts exactly at
   frameIdx. Returns a new array, or null when frameIdx is already a
   scene boundary (or outside the timeline). */
export function splitScenesAt(scenes, frameIdx, nameForNew) {
  const ranges = sceneRanges(scenes);
  const total = ranges.length ? ranges[ranges.length - 1].end : 0;
  if (frameIdx <= 0 || frameIdx >= total) return null;
  const i = sceneIndexAtFrame(scenes, frameIdx);
  const r = ranges[i];
  if (frameIdx === r.start) return null;
  const out = (scenes || []).map(s => ({ ...s }));
  const orig = out[i];
  const second = makeScene(nameForNew || ('Scene ' + (out.length + 1)), r.end - frameIdx);
  orig.length = frameIdx - r.start;
  out.splice(i + 1, 0, second);
  return out;
}
export function renameSceneIn(scenes, id, name) {
  return (scenes || []).map(s => (s.id === id ? { ...s, name: String(name || s.name) } : { ...s }));
}
/* Move the scene at fromIdx to toIdx. Returns a new array. */
export function reorderSceneList(scenes, fromIdx, toIdx) {
  const out = (scenes || []).map(s => ({ ...s }));
  if (fromIdx < 0 || fromIdx >= out.length || toIdx < 0 || toIdx >= out.length) return out;
  const [moved] = out.splice(fromIdx, 1);
  out.splice(toIdx, 0, moved);
  return out;
}
/* Reorder the frame array to match a new scene order. Returns
   { frames, map } where map[oldIndex] = newIndex (for keyframe remaps).
   Every frame appears exactly once — scenes tile the timeline, so the
   blocks partition the frames. */
export function frameOrderForScenes(frames, scenes, newScenes) {
  const rangesById = new Map(sceneRanges(scenes).map(r => [r.id, r]));
  const out = []; const map = new Array(frames.length);
  for (const s of newScenes) {
    const r = rangesById.get(s.id); if (!r) continue;
    for (let i = r.start; i < r.end; i++) { map[i] = out.length; out.push(frames[i]); }
  }
  return { frames: out, map };
}
/* A frame was inserted right after index `afterIdx` (or at the start
   when afterIdx < 0): the scene that owned that position grows by one. */
export function sceneInsertFrame(scenes, afterIdx) {
  const out = (scenes || []).map(s => ({ ...s }));
  if (!out.length) return [makeScene('Scene 1', 1)];
  const i = afterIdx < 0 ? 0 : sceneIndexAtFrame(out, afterIdx);
  out[Math.max(0, i)].length += 1;
  return out;
}
/* A frame at idx was deleted: its scene shrinks; an emptied scene is
   removed unless it is the only scene left. */
export function sceneRemoveFrame(scenes, idx) {
  const out = (scenes || []).map(s => ({ ...s }));
  if (!out.length) return out;
  const i = Math.max(0, sceneIndexAtFrame(out, idx));
  out[i].length = Math.max(0, out[i].length - 1);
  if (out[i].length === 0 && out.length > 1) out.splice(i, 1);
  return out;
}
/* Extract one scene as a portable payload (for the cross-project scene
   library). cellData is the studio's { "frameId|layerId": dataURL } map.
   Positions inside the payload are scene-relative (frame 0 = scene
   start, layers by index) so it can land in any project. */
export function extractSceneData(project, cellData, sceneIdx) {
  const scenes = ensureScenes(project);
  const range = sceneRanges(scenes)[sceneIdx];
  if (!range) return null;
  const cells = {};
  for (let f = range.start; f < range.end; f++) {
    project.layers.forEach((layer, li) => {
      const url = (cellData || {})[project.frames[f].id + '|' + layer.id];
      if (url) cells[(f - range.start) + '|' + li] = url;
    });
  }
  const objects = [];
  for (const o of project.objects || []) {
    const li = project.layers.findIndex(l => l.id === o.layerId);
    if (li < 0) continue;
    const inside = (o.keyframes || []).filter(k => k.frame >= range.start && k.frame < range.end);
    if (!inside.length) continue;
    const kfs = inside.map(k => ({ frame: k.frame - range.start, state: JSON.parse(JSON.stringify(k.state)), easing: k.easing || 'linear' }));
    if (kfs[0].frame !== 0) {
      const st = stateAtFrame(o.keyframes, range.start);
      if (st) kfs.unshift({ frame: 0, state: JSON.parse(JSON.stringify(st)), easing: 'linear' });
    }
    objects.push({ type: o.type, layerIdx: li, props: JSON.parse(JSON.stringify(o.props || {})), keyframes: kfs });
  }
  return {
    name: range.name,
    layerNames: project.layers.map(l => l.name),
    frames: project.frames.slice(range.start, range.end).map(f => ({ hold: f.hold || 1 })),
    cells, objects,
  };
}
/* Build the frames/objects/cells to append when a saved scene payload is
   inserted into `project` at frame index insertAt. layerIds[i] is the
   target layer for payload layer i. Pure: returns new objects; frame and
   object ids are freshly minted so nothing collides. */
export function insertSceneData(project, payload, insertAt, layerIds) {
  const frames = (payload.frames || []).map(f => { const nf = makeFrame(f.hold || 1); return nf; });
  const cellData = {};
  for (const [key, url] of Object.entries(payload.cells || {})) {
    const [rel, li] = key.split('|');
    const fr = frames[Number(rel)]; const layerId = layerIds[Number(li)];
    if (fr && layerId) cellData[fr.id + '|' + layerId] = url;
  }
  const objects = (payload.objects || []).map(o => ({
    id: uid('obj'), type: o.type, layerId: layerIds[o.layerIdx] || layerIds[0],
    props: JSON.parse(JSON.stringify(o.props || {})),
    keyframes: (o.keyframes || []).map(k => ({
      frame: insertAt + k.frame,
      state: JSON.parse(JSON.stringify(k.state)),
      easing: k.easing || 'linear',
    })).sort((a, b) => a.frame - b.frame),
  })).filter(o => o.layerId && o.keyframes.length);
  return { frames, cellData, objects, scene: makeScene(payload.name || 'Scene', frames.length) };
}

/* --- Project model --- */
let _uid = 1;
export const uid = (prefix = 'id') => prefix + '_' + (_uid++) + '_' + Math.random().toString(36).slice(2, 7);
export function setUidSeed(n) { _uid = n; }

export const STAGE_PRESETS = {
  '16:9': { w: 1280, h: 720, label: 'Landscape 16:9 · 1280×720' },
  '1080p': { w: 1920, h: 1080, label: 'Full HD 1080p · 1920×1080' },
  '9:16': { w: 720, h: 1280, label: 'Portrait 9:16 · 720×1280' },
  '1:1': { w: 720, h: 720, label: 'Square 1:1 · 720×720' },
};

export function makeLayer(name) {
  return { id: uid('layer'), name, visible: true, locked: false, opacity: 1 };
}
export function makeFrame(hold = 1) {
  return { id: uid('frame'), hold };
}
export function makeObject(type, layerId, frame, state, props = {}) {
  return {
    id: uid('obj'), type, layerId,
    keyframes: [{ frame, state, easing: 'linear' }],
    props,
  };
}
export function defaultObjectState(x = 0, y = 0) {
  return { x, y, rotation: 0, scale: 1, opacity: 1 };
}
export function makeProject(presetKey = '16:9') {
  const p = STAGE_PRESETS[presetKey] || STAGE_PRESETS['16:9'];
  const bg = makeLayer('Background');
  const main = makeLayer('Character');
  const fg = makeLayer('Foreground');
  return {
    name: 'Untitled animation',
    w: p.w, h: p.h, preset: presetKey,
    fps: 12,
    bgColor: '#ffffff',
    transparent: false,
    layers: [bg, main, fg],
    frames: [makeFrame(1)],
    scenes: [makeScene('Scene 1', 1)],
    objects: [],
    audio: null, // { kind:'builtin'|'file', src, name }
  };
}

/* Sprite-sheet layout for PNG export. */
export function spriteLayout(count, fw, fh, maxCols = 8) {
  const cols = Math.min(maxCols, Math.max(1, count));
  const rows = Math.ceil(count / cols);
  return { cols, rows, w: cols * fw, h: rows * fh };
}
