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

/* Forward kinematics: pose -> named joint points. */
export function computeSkeleton(pose) {
  const hip = { x: pose.x, y: pose.y };
  const td = dir(pose.torso);
  const chest = { x: hip.x + td.x * RIG.torso, y: hip.y + td.y * RIG.torso };
  const head = { x: chest.x + td.x * (RIG.headR + RIG.headGap), y: chest.y + td.y * (RIG.headR + RIG.headGap) };
  const limb = (root, a1, l1, a2, l2) => {
    const d1 = dir(a1);
    const mid = { x: root.x + d1.x * l1, y: root.y + d1.y * l1 };
    const d2 = dir(a2);
    return { mid, end: { x: mid.x + d2.x * l2, y: mid.y + d2.y * l2 } };
  };
  const armL = limb(chest, pose.upperArmL, RIG.upperArm, pose.foreArmL, RIG.foreArm);
  const armR = limb(chest, pose.upperArmR, RIG.upperArm, pose.foreArmR, RIG.foreArm);
  const legL = limb(hip, pose.thighL, RIG.thigh, pose.shinL, RIG.shin);
  const legR = limb(hip, pose.thighR, RIG.thigh, pose.shinR, RIG.shin);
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

/* --- Project model --- */
let _uid = 1;
export const uid = (prefix = 'id') => prefix + '_' + (_uid++) + '_' + Math.random().toString(36).slice(2, 7);
export function setUidSeed(n) { _uid = n; }

export const STAGE_PRESETS = {
  '16:9': { w: 1280, h: 720, label: 'Landscape 16:9 · 1280×720' },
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
