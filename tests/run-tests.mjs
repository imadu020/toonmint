/* ToonMint unit tests — pure logic in assets/js/core.js. Run: npm test */
import assert from 'node:assert';
import * as C from '../assets/js/core.js';
import * as P from '../assets/js/projects.js';

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok  ' + name); }
  catch (e) { fail++; console.log('FAIL  ' + name + ' — ' + e.message); }
}
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const nearPt = (p, x, y, tol = 1e-6) => near(p.x, x, tol) && near(p.y, y, tol);

/* --- Easing --- */
test('easing: every curve starts at 0 and ends at 1', () => {
  for (const n of C.EASING_NAMES) {
    assert.ok(near(C.EASING[n](0), 0, 1e-9), n + '(0)');
    assert.ok(near(C.EASING[n](1), 1, 1e-9), n + '(1)');
  }
});
test('easing: known mid values', () => {
  assert.ok(near(C.EASING.easeInQuad(0.5), 0.25));
  assert.ok(near(C.EASING.easeOutQuad(0.5), 0.75));
  assert.ok(near(C.EASING.easeInOutQuad(0.5), 0.5));
  assert.ok(near(C.EASING.easeInCubic(0.5), 0.125));
  assert.ok(near(C.EASING.easeOutCubic(0.5), 0.875));
  assert.ok(C.EASING.easeOutBack(0.5) > 1, 'easeOutBack overshoots past 1 mid-way');
  assert.ok(near(C.EASING.easeOutBounce(0.5), 0.765625, 1e-6));
});

/* --- Angle + state interpolation --- */
test('lerpAngle: takes the short path across the 0/360 seam', () => {
  assert.ok(near(C.lerpAngle(350, 10, 0.5), 360));
  assert.ok(near(C.lerpAngle(10, 350, 0.5), 0));
  assert.ok(near(C.lerpAngle(0, 90, 0.5), 45));
  assert.ok(near(C.lerpAngle(0, -90, 0.25), -22.5));
});
test('interpolateState: exact mid values, defaults for missing fields', () => {
  const a = { x: 0, y: 100, rotation: 350, scale: 1, opacity: 0 };
  const b = { x: 200, y: 300, rotation: 10, scale: 3, opacity: 1 };
  const m = C.interpolateState(a, b, 0.5);
  assert.ok(near(m.x, 100) && near(m.y, 200) && near(m.scale, 2) && near(m.opacity, 0.5));
  assert.ok(near(m.rotation, 360), 'rotation wraps the short way');
  const d = C.interpolateState({ x: 0, y: 0 }, { x: 10, y: 10 }, 0.5);
  assert.ok(near(d.scale, 1) && near(d.opacity, 1) && near(d.rotation, 0));
});
test('generateInBetweens: steps+1 states, eased mid differs from linear mid', () => {
  const a = { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1 };
  const b = { x: 100, y: 0, rotation: 0, scale: 1, opacity: 1 };
  const lin = C.generateInBetweens(a, b, 4, 'linear');
  assert.equal(lin.length, 5);
  assert.ok(near(lin[0].x, 0) && near(lin[2].x, 50) && near(lin[4].x, 100));
  const quad = C.generateInBetweens(a, b, 4, 'easeInQuad');
  assert.ok(near(quad[2].x, 25), 'easeInQuad mid = 0.25 of the way');
  assert.ok(near(quad[4].x, 100));
});

/* --- Rig FK --- */
test('skeleton: default pose geometry (torso up, head above, feet below hip)', () => {
  const sk = C.computeSkeleton(C.defaultPose(0, 0));
  assert.ok(nearPt(sk.hip, 0, 0));
  assert.ok(nearPt(sk.chest, 0, -46), 'chest = hip + torso dir(-90) * 46');
  assert.ok(nearPt(sk.head, 0, -64), 'head sits above chest');
  assert.ok(sk.footL.y > sk.hip.y && sk.footR.y > sk.hip.y, 'feet below hip');
  const armLen = Math.hypot(sk.handL.x - sk.chest.x, sk.handL.y - sk.chest.y);
  assert.ok(armLen <= C.RIG.upperArm + C.RIG.foreArm + 1e-6, 'hand within arm reach');
  const elbowLen = Math.hypot(sk.elbowL.x - sk.chest.x, sk.elbowL.y - sk.chest.y);
  assert.ok(near(elbowLen, C.RIG.upperArm, 1e-6), 'elbow exactly one upper-arm from chest');
});
test('skeleton: FK round-trip — segment lengths are preserved at any pose', () => {
  const pose = { ...C.defaultPose(10, 20), torso: -40, upperArmL: 200, foreArmL: 260, thighR: 45, shinR: 130 };
  const sk = C.computeSkeleton(pose);
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  assert.ok(near(d(sk.hip, sk.chest), C.RIG.torso, 1e-6));
  assert.ok(near(d(sk.chest, sk.elbowL), C.RIG.upperArm, 1e-6));
  assert.ok(near(d(sk.elbowL, sk.handL), C.RIG.foreArm, 1e-6));
  assert.ok(near(d(sk.hip, sk.kneeR), C.RIG.thigh, 1e-6));
  assert.ok(near(d(sk.kneeR, sk.footR), C.RIG.shin, 1e-6));
});

/* --- Two-bone IK --- */
test('IK: reachable target is hit exactly, segment lengths preserved', () => {
  const root = { x: 0, y: 0 }, target = { x: 30, y: 40 };
  const r = C.solveTwoBoneIK(root, target, 34, 34, 1);
  assert.ok(nearPt(r.end, 30, 40, 1e-4), 'end effector lands on target');
  assert.ok(near(Math.hypot(r.mid.x, r.mid.y), 34, 1e-4), 'first segment length');
  assert.ok(near(Math.hypot(target.x - r.mid.x, target.y - r.mid.y), 34, 1e-4), 'second segment length');
  // and the returned angles reproduce the same points through FK-style math
  const midFromAngle = { x: root.x + Math.cos(C.deg2rad(r.a1)) * 34, y: root.y + Math.sin(C.deg2rad(r.a1)) * 34 };
  assert.ok(nearPt(midFromAngle, r.mid.x, r.mid.y, 1e-4));
});
test('IK: unreachable target clamps to full extension toward it', () => {
  const r = C.solveTwoBoneIK({ x: 0, y: 0 }, { x: 0, y: 100 }, 34, 34, 1);
  assert.ok(near(Math.hypot(r.end.x, r.end.y), 68 - 1e-6, 1e-3), 'end at max reach');
  assert.ok(near(r.end.x, 0, 1e-3) && r.end.y > 67, 'pointing at the target');
});
test('IK: bend side flips the mid joint to the other side', () => {
  const root = { x: 0, y: 0 }, target = { x: 50, y: 0 };
  const a = C.solveTwoBoneIK(root, target, 34, 34, 1);
  const b = C.solveTwoBoneIK(root, target, 34, 34, -1);
  assert.ok(Math.sign(a.mid.y) !== Math.sign(b.mid.y), 'mid joints on opposite sides');
  assert.ok(nearPt(a.end, 50, 0, 1e-4) && nearPt(b.end, 50, 0, 1e-4));
});

/* --- Pose interpolation --- */
test('interpolatePose: exact mid pose (positions lerp, angles short-path)', () => {
  const a = C.defaultPose(0, 0);
  const b = { ...C.defaultPose(100, 50), torso: 0, upperArmR: -90 };
  const m = C.interpolatePose(a, b, 0.5);
  assert.ok(near(m.x, 50) && near(m.y, 25));
  assert.ok(near(m.torso, -45), 'torso -90 -> 0 passes -45');
  assert.ok(near(m.upperArmR, C.lerpAngle(102, -90, 0.5)));
  const q = C.interpolatePose(a, b, 0.25);
  assert.ok(near(q.x, 25) && near(q.torso, -67.5));
});

/* --- Keyframe evaluation --- */
test('stateAtFrame: holds ends, interpolates middle, honours segment easing', () => {
  const kfs = [
    { frame: 0, state: { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1 }, easing: 'linear' },
    { frame: 10, state: { x: 100, y: 0, rotation: 0, scale: 1, opacity: 1 }, easing: 'linear' },
  ];
  assert.ok(near(C.stateAtFrame(kfs, -3).x, 0), 'before first holds');
  assert.ok(near(C.stateAtFrame(kfs, 99).x, 100), 'after last holds');
  assert.ok(near(C.stateAtFrame(kfs, 5).x, 50), 'linear mid');
  assert.ok(near(C.stateAtFrame(kfs, 0).x, 0) && near(C.stateAtFrame(kfs, 10).x, 100));
  const eased = [{ ...kfs[0], easing: 'easeInQuad' }, kfs[1]];
  assert.ok(near(C.stateAtFrame(eased, 5).x, 25), 'easeInQuad mid = 25');
  assert.equal(C.stateAtFrame([], 3), null);
  const single = [kfs[0]];
  assert.ok(near(C.stateAtFrame(single, 7).x, 0), 'single keyframe always holds');
});
test('stateAtFrame: rig poses tween through keyframes', () => {
  const pA = C.defaultPose(0, 0);
  const pB = { ...C.defaultPose(0, 0), upperArmR: -90, foreArmR: -90 };
  const kfs = [
    { frame: 0, state: { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1, pose: pA }, easing: 'linear' },
    { frame: 8, state: { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1, pose: pB }, easing: 'linear' },
  ];
  const mid = C.stateAtFrame(kfs, 4);
  assert.ok(mid.pose, 'mid state carries a pose');
  assert.ok(near(mid.pose.upperArmR, C.lerpAngle(102, -90, 0.5)));
  const sk = C.computeSkeleton(mid.pose);
  assert.ok(Number.isFinite(sk.handR.x) && Number.isFinite(sk.handR.y), 'mid skeleton is finite');
});

/* --- Timeline --- */
test('timeline: ticks, seconds, frame lookup with wrap-around', () => {
  const frames = [{ hold: 2 }, { hold: 1 }, { hold: 3 }];
  assert.equal(C.totalTicks(frames), 6);
  assert.ok(near(C.totalSeconds(frames, 12), 0.5));
  assert.equal(C.frameIndexAtTick(frames, 0), 0);
  assert.equal(C.frameIndexAtTick(frames, 1), 0);
  assert.equal(C.frameIndexAtTick(frames, 2), 1);
  assert.equal(C.frameIndexAtTick(frames, 3), 2);
  assert.equal(C.frameIndexAtTick(frames, 5), 2);
  assert.equal(C.frameIndexAtTick(frames, 6), 0, 'wraps');
  assert.equal(C.frameIndexAtTick(frames, -1), 2, 'negative wraps to last');
  assert.deepEqual(C.tickMap(frames), [0, 0, 1, 2, 2, 2]);
  assert.equal(C.frameTicks({ hold: 0 }), 1, 'hold clamps to at least 1');
  assert.equal(C.frameIndexAtTick([], 0), -1);
});

/* --- Project model + sprite layout --- */
test('project model: presets, layers, frames', () => {
  const p = C.makeProject('9:16');
  assert.equal(p.w, 720); assert.equal(p.h, 1280);
  assert.equal(p.layers.length, 3);
  assert.equal(p.frames.length, 1);
  const s = C.makeProject('1:1');
  assert.equal(s.w, 720); assert.equal(s.h, 720);
  const l = C.spriteLayout(10, 320, 180);
  assert.deepEqual([l.cols, l.rows, l.w, l.h], [8, 2, 2560, 360]);
  const l1 = C.spriteLayout(1, 100, 100);
  assert.deepEqual([l1.cols, l1.rows], [1, 1]);
});

/* --- Project library (saved projects, this device only) --- */
test('projects: storage keys are namespaced per project', () => {
  assert.equal(P.INDEX_KEY, 'projects-index-v2');
  assert.equal(P.LEGACY_KEY, 'project-v1');
  assert.equal(P.projectKey('abc'), 'proj:abc');
  assert.notEqual(P.projectKey('abc'), P.projectKey('abd'));
});
test('projects: makeMeta reads name/frames/preset from the project model', () => {
  const p = C.makeProject('9:16'); p.name = 'Cat cartoon'; p.frames.push(C.makeFrame(2));
  assert.deepEqual(P.makeMeta('id1', p, 1234),
    { id: 'id1', name: 'Cat cartoon', frames: 2, preset: '9:16', updatedAt: 1234 });
  const d = P.makeMeta('id2', null, 5);
  assert.equal(d.name, 'Untitled animation'); assert.equal(d.frames, 0);
});
test('projects: upsert replaces by id, sorts newest first, never mutates input', () => {
  const a = P.makeMeta('a', { name: 'A', frames: [], preset: '16:9' }, 100);
  const b = P.makeMeta('b', { name: 'B', frames: [], preset: '16:9' }, 200);
  let idx = P.upsertMeta([], a);
  idx = P.upsertMeta(idx, b);
  assert.deepEqual(idx.map(m => m.id), ['b', 'a'], 'newest save first');
  const before = idx;
  idx = P.upsertMeta(idx, { ...a, name: 'A edited', updatedAt: 300 });
  assert.deepEqual(idx.map(m => m.id), ['a', 'b'], 're-saved project floats to the top');
  assert.equal(idx[0].name, 'A edited');
  assert.equal(idx.length, 2, 'no duplicate entry for the same id');
  assert.equal(before.length, 2, 'input index untouched');
  assert.equal(P.findMeta(idx, 'b').name, 'B');
  assert.equal(P.findMeta(idx, 'nope'), null);
});
test('projects: removeMeta deletes only the named project', () => {
  let idx = P.upsertMeta([], P.makeMeta('a', null, 1));
  idx = P.upsertMeta(idx, P.makeMeta('b', null, 2));
  idx = P.removeMeta(idx, 'a');
  assert.deepEqual(idx.map(m => m.id), ['b']);
  assert.deepEqual(P.removeMeta(idx, 'missing').map(m => m.id), ['b'], 'unknown id is a no-op');
});
test('projects: save/resume round-trip — payload survives serialisation, meta lists it', () => {
  const p = C.makeProject('1:1'); p.name = 'Round trip';
  p.frames.push(C.makeFrame(3));
  const payload = { project: p, cellData: { 'f|l': 'data:image/png;base64,x' }, audioFileBlob: null };
  const stored = JSON.parse(JSON.stringify(payload)); // what a fresh page load reads back
  assert.ok(P.isResumable(stored), 'stored payload is resumable');
  assert.equal(stored.project.name, 'Round trip');
  assert.equal(stored.project.frames.length, 2);
  const idx = P.upsertMeta([], P.makeMeta('rt', stored.project, 42));
  assert.equal(P.findMeta(idx, 'rt').frames, 2, 'list shows the resumed project');
  assert.ok(!P.isResumable(null) && !P.isResumable({}) && !P.isResumable({ project: { frames: [] } }),
    'empty or corrupt saves are not resumable');
});
test('projects: legacy single-project autosave migrates into the library', () => {
  const p = C.makeProject('16:9'); p.name = 'Old cartoon';
  const mig = P.migrateLegacy({ project: p, cellData: {}, audioFileBlob: null }, 'new-id', 99);
  assert.equal(mig.meta.id, 'new-id'); assert.equal(mig.meta.name, 'Old cartoon');
  assert.ok(P.isResumable(mig.payload), 'migrated payload can be resumed');
  assert.equal(P.migrateLegacy(null, 'x', 1), null);
  assert.equal(P.migrateLegacy({ cellData: {} }, 'x', 1), null, 'no project = nothing to migrate');
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
