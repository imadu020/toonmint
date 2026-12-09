/* ToonMint stick-figure rig — a jointed skeleton animated procedurally.
   No hand-drawn frames and no shake: every action is maths (sine gait
   cycles, eased one-shots, pose blending), so motion is smooth at any
   frame rate. Pure geometry — testable in Node, drawn on canvas.

   Angle convention (degrees): 0 = limb pointing straight down,
   positive rotates the limb forwards (towards the facing direction).
   Elbows bend forwards (+), knees bend backwards (−), like a real body.
   Pose field `drop` lowers the pelvis (crouch / sit / lying), negative
   raises it (jump / bounce). `rot` rotates the whole figure around the
   pelvis (fall, swim, sleep). */

export const RIG_ACTIONS = ['idle', 'walk', 'run', 'jump', 'climb', 'swim', 'dig', 'row',
  'push', 'fall', 'sit', 'point', 'celebrate', 'scared', 'fight', 'sleep', 'flinch'];

const IDLE = { lean: 2, drop: 0, head: 0, rot: 0, shL: 15, elL: 14, shR: -15, elR: 14, hipL: 5, kneeL: -4, hipR: -5, kneeR: -4 };

const lerp = (a, b, k) => a + (b - a) * k;
export function lerpPose(a, b, k) {
  const o = {};
  for (const key of Object.keys(IDLE)) o[key] = lerp(a[key] ?? 0, b[key] ?? 0, k);
  return o;
}
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const bump = x => { x = Math.min(1, Math.max(0, x)); return Math.sin(x * Math.PI); };

export function poseFor(action, t, dur) {
  const p = dur > 0 ? Math.min(1, t / dur) : 0;
  // Settle envelope: actions ease in/out at scene edges so cuts never snap.
  const amp = Math.min(smooth(t / 0.28), smooth((dur - t) / 0.28), 1);
  let P;
  switch (action) {
    case 'walk': {
      const w = t * Math.PI * 2 * 0.85;
      const kL = Math.pow(Math.max(0, Math.sin(w + 0.7)), 1.5);
      const kR = Math.pow(Math.max(0, Math.sin(w + Math.PI + 0.7)), 1.5);
      P = { ...IDLE, lean: 7, drop: -0.55 * Math.abs(Math.sin(w)),
        hipL: 30 * Math.sin(w), hipR: -30 * Math.sin(w), kneeL: -42 * kL, kneeR: -42 * kR,
        shL: 26 * Math.sin(w + Math.PI), shR: 26 * Math.sin(w), elL: 12, elR: 12 };
      break;
    }
    case 'run': {
      const w = t * Math.PI * 2 * 1.35;
      const kL = Math.pow(Math.max(0, Math.sin(w + 0.6)), 1.3);
      const kR = Math.pow(Math.max(0, Math.sin(w + Math.PI + 0.6)), 1.3);
      P = { ...IDLE, lean: 17, drop: -0.9 * Math.abs(Math.sin(w)),
        hipL: 52 * Math.sin(w), hipR: -52 * Math.sin(w), kneeL: -78 * kL, kneeR: -78 * kR,
        shL: 36 * Math.sin(w + Math.PI), shR: 36 * Math.sin(w), elL: 62, elR: 62 };
      break;
    }
    case 'jump': {
      const lp = (t % 1.3) / 1.3, air = Math.sin(lp * Math.PI);
      P = { ...IDLE, lean: 5, drop: -9.5 * air,
        hipL: 26 * air, hipR: 18 * air, kneeL: -58 * air, kneeR: -48 * air,
        shL: 150 * air, shR: 158 * air, elL: 14, elR: 10 };
      break;
    }
    case 'climb': {
      const w = t * Math.PI * 2 / 1.1;
      P = { ...IDLE, lean: -4, drop: -7 * Math.min(1, p * 1.15) + 0.4 * Math.sin(w),
        shL: 155 + 22 * Math.sin(w), shR: 155 + 22 * Math.sin(w + Math.PI),
        elL: 28 + 18 * Math.max(0, Math.sin(w + Math.PI)), elR: 28 + 18 * Math.max(0, Math.sin(w)),
        hipL: 34 * Math.sin(w), hipR: -34 * Math.sin(w),
        kneeL: -50 * Math.pow(Math.max(0, Math.sin(w + 0.5)), 1.4), kneeR: -50 * Math.pow(Math.max(0, Math.sin(w + Math.PI + 0.5)), 1.4) };
      break;
    }
    case 'swim': {
      const cyc = (t * 150) % 360;
      P = { ...IDLE, rot: 90, drop: 12.5 + 0.7 * Math.sin(t * 2.2),
        shL: cyc - 180, shR: ((cyc + 180) % 360) - 180, elL: 22, elR: 22,
        hipL: 13 * Math.sin(t * 11), hipR: -13 * Math.sin(t * 11), kneeL: -16 * Math.max(0, Math.sin(t * 11 + 1)), kneeR: -16 * Math.max(0, Math.sin(t * 11 + Math.PI + 1)),
        head: -18 };
      return P; // no settle blend — the body must stay horizontal
    }
    case 'dig': {
      const w = t * Math.PI * 2 / 0.9, s = Math.sin(w);
      P = { ...IDLE, lean: 26 + 13 * s, drop: 2 + 0.7 * s,
        shL: 58 + 17 * s, shR: 50 + 17 * s, elL: 16, elR: 22,
        hipL: 13, hipR: -15, kneeL: -9, kneeR: -9 };
      break;
    }
    case 'row': {
      const w = t * Math.PI * 2 / 1.6, s = Math.sin(w);
      P = { ...IDLE, lean: 7 + 9 * s, drop: 8.5,
        hipL: 85, hipR: 85, kneeL: -82, kneeR: -82,
        shL: 38 + 23 * s, shR: 38 + 23 * s, elL: 34 + 16 * s, elR: 34 + 16 * s };
      break;
    }
    case 'push': {
      const w = t * Math.PI * 2 * 0.55;
      P = { ...IDLE, lean: 27, drop: 1,
        shL: 84, shR: 88, elL: 5, elR: 5,
        hipL: 17 * Math.sin(w), hipR: -17 * Math.sin(w),
        kneeL: -24 * Math.pow(Math.max(0, Math.sin(w + 0.6)), 1.4), kneeR: -24 * Math.pow(Math.max(0, Math.sin(w + Math.PI + 0.6)), 1.4) };
      break;
    }
    case 'fall': {
      const cyc = Math.min(2.6, dur * 0.9), lp = (t % (cyc + 0.9)) / cyc, k = Math.min(1, lp);
      const e = k * k;
      P = { ...IDLE, rot: -82 * e, drop: 12.5 * e, lean: -6 * e,
        shL: 60 + 60 * e + 14 * Math.sin(t * 19) * (1 - e), shR: 40 + 80 * e - 12 * Math.sin(t * 17) * (1 - e),
        elL: 20, elR: 26, hipL: 18 * e, hipR: -12 * e, kneeL: -20 * e, kneeR: -14 * e, head: -10 * e };
      break;
    }
    case 'sit': {
      P = { ...IDLE, lean: 4, drop: 8.3, hipL: 86, hipR: 86, kneeL: -84, kneeR: -84,
        shL: 27, shR: 24, elL: 20, elR: 16, head: 5 * Math.sin(t * 0.7) };
      break;
    }
    case 'point': {
      P = { ...IDLE, lean: 3, shR: 92 + 3 * Math.sin(t * 2), elR: 2, shL: -14, elL: 58, head: 4 };
      break;
    }
    case 'celebrate': {
      P = { ...IDLE, lean: -2, head: -4, drop: -1.9 * Math.abs(Math.sin(t * 4.4)),
        shL: 143 + 9 * Math.sin(t * 5), shR: 217 - 9 * Math.sin(t * 5 + 1), elL: 10, elR: 10,
        hipL: 11, hipR: -11, kneeL: -7, kneeR: -7 };
      break;
    }
    case 'scared': {
      const j = Math.sin(t * 27) * 1.7;
      P = { ...IDLE, lean: 10 + j * 0.3, drop: 3.6, head: -6,
        shL: 118 + j, shR: 124 - j, elL: 68, elR: 60,
        hipL: 22, kneeL: -38, hipR: 18, kneeR: -34 };
      break;
    }
    case 'fight': {
      const w = t * Math.PI * 2 / 0.55;
      const pr = Math.max(0, Math.sin(w)), pl = Math.max(0, Math.sin(w + Math.PI));
      P = { ...IDLE, lean: 13, drop: -0.6 * Math.abs(Math.sin(w)),
        shR: 52 + 42 * pr, elR: 30 - 28 * pr, shL: 52 + 42 * pl, elL: 30 - 28 * pl,
        hipL: 15, hipR: -11, kneeL: -10, kneeR: -8 };
      break;
    }
    case 'flinch': {
      const w = t * Math.PI * 2 / 0.55 + Math.PI;
      const r = Math.max(0, Math.sin(w));
      P = { ...IDLE, lean: -13 - 5 * r, drop: 1.6, head: -8,
        shL: 106, shR: 112, elL: 78, elR: 82, hipL: 10, hipR: -8, kneeL: -14, kneeR: -12 };
      break;
    }
    case 'sleep': {
      P = { ...IDLE, rot: -90, drop: 13.6, shL: 24, shR: -18, elL: 30, elR: 22,
        hipL: 7, hipR: -5, kneeL: -9, kneeR: -6, head: 8 };
      return P;
    }
    case 'idle':
    default: {
      const g = bump(((t % 3.4) / 3.4 - 0.72) / 0.24); // a small gesture every few seconds
      P = { ...IDLE, lean: 2 + 1.1 * Math.sin(t * 1.5),
        shL: 15 + 2 * Math.sin(t * 1.5), shR: -15 + 46 * g, elL: 14, elR: 14 + 12 * g };
      break;
    }
  }
  return lerpPose(IDLE, P, Math.max(0.25, amp));
}

/* Forward kinematics: returns joint points in figure-local units.
   Local space: origin at the ground point under the figure, y DOWN,
   figure height h units, facing +x. */
export function skeleton(pose, h = 38) {
  const headR = h * 0.113, neck = h * 0.042, torso = h * 0.29;
  const ua = h * 0.20, fa = h * 0.185, thigh = h * 0.225, shin = h * 0.225;
  const legLen = thigh + shin;
  const pelvis = { x: 0, y: -(legLen) + (pose.drop || 0) };
  const rad = d => d * Math.PI / 180;
  const dir = a => ({ x: Math.sin(rad(a)), y: Math.cos(rad(a)) });
  const leanA = rad(pose.lean || 0);
  const chest = { x: pelvis.x + Math.sin(leanA) * torso, y: pelvis.y - Math.cos(leanA) * torso };
  const headBase = { x: chest.x + Math.sin(leanA + rad(pose.head || 0)) * (neck + headR), y: chest.y - Math.cos(leanA + rad(pose.head || 0)) * (neck + headR) };
  const limb = (from, a1, l1, a2, l2) => {
    const d1 = dir(a1), mid = { x: from.x + d1.x * l1, y: from.y + d1.y * l1 };
    const d2 = dir(a1 + a2), end = { x: mid.x + d2.x * l2, y: mid.y + d2.y * l2 };
    return [mid, end];
  };
  const [elbowL, wristL] = limb(chest, pose.shL, ua, pose.elL, fa);
  const [elbowR, wristR] = limb(chest, pose.shR, ua, pose.elR, fa);
  const [kneeL, ankleL] = limb(pelvis, pose.hipL, thigh, pose.kneeL, shin);
  const [kneeR, ankleR] = limb(pelvis, pose.hipR, thigh, pose.kneeR, shin);
  const pts = { pelvis, chest, head: headBase, headR, elbowL, wristL, elbowR, wristR, kneeL, ankleL, kneeR, ankleR };
  const rot = rad(pose.rot || 0);
  if (rot) {
    const cos = Math.cos(rot), sin = Math.sin(rot);
    for (const k of Object.keys(pts)) {
      if (k === 'headR') continue;
      const pt = pts[k], dx = pt.x - pelvis.x, dy = pt.y - pelvis.y;
      pts[k] = { x: pelvis.x + dx * cos - dy * sin, y: pelvis.y + dx * sin + dy * cos };
    }
  }
  return pts;
}

export function drawFigure(ctx, o) {
  // o: {x, groundY, h, facing, color, pose, glow}
  const s = skeleton(o.pose, o.h);
  const px = p => ({ x: o.x + p.x * o.facing, y: o.groundY + p.y });
  const P = {}; for (const k of Object.keys(s)) if (k !== 'headR') P[k] = px(s[k]);
  ctx.save();
  ctx.strokeStyle = o.color;
  ctx.lineWidth = o.h * 0.062;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (o.glow !== false) { ctx.shadowColor = o.color; ctx.shadowBlur = o.glowPx || 16; }
  const seg = (a, b) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
  seg(P.pelvis, P.kneeL); seg(P.kneeL, P.ankleL);
  seg(P.pelvis, P.kneeR); seg(P.kneeR, P.ankleR);
  seg(P.pelvis, P.chest);
  seg(P.chest, P.elbowL); seg(P.elbowL, P.wristL);
  seg(P.chest, P.elbowR); seg(P.elbowR, P.wristR);
  // Head: dark-filled circle with a glowing outline — the classic
  // stickman read, so the figure never melts into a solid blob.
  ctx.beginPath();
  ctx.arc(P.head.x, P.head.y, s.headR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,10,18,.92)';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  return P;
}
