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

/* --- Tween Assist: baked in-betweens --- */
test('tween: midpoint frame gets the exact interpolated transform', () => {
  const kfs = [{ frame: 0, state: { x: 0, y: 100, rotation: 0, scale: 1, opacity: 1 }, easing: 'linear' }];
  const end = C.tweenEndState(kfs[0].state, 200, -100, 3, 90);
  assert.ok(near(end.x, 200) && near(end.y, 0) && near(end.scale, 3) && near(end.rotation, 90));
  const baked = C.bakeTweenKeyframes(kfs, 0, 4, end, 'linear');
  assert.equal(baked.length, 5, 'one baked keyframe per frame A..B');
  assert.deepEqual(baked.map(k => k.frame), [0, 1, 2, 3, 4]);
  const mid = baked.find(k => k.frame === 2).state;
  assert.ok(near(mid.x, 100) && near(mid.y, 50) && near(mid.scale, 2) && near(mid.rotation, 45),
    'midpoint is exactly halfway on every channel');
  // baked frames are ordinary keyframes: stateAtFrame reads them back exactly
  assert.ok(near(C.stateAtFrame(baked, 2).x, 100));
  assert.equal(kfs.length, 1, 'input keyframes not mutated');
});
test('tween: ease-in-out endpoints are exact, outside keyframes preserved', () => {
  const A = { x: 10, y: 20, rotation: 350, scale: 1, opacity: 1 };
  const B = { x: 110, y: 220, rotation: 10, scale: 2, opacity: 0.5 };
  const kfs = [
    { frame: 0, state: A, easing: 'linear' },
    { frame: 12, state: { x: 999, y: 0, rotation: 0, scale: 1, opacity: 1 }, easing: 'linear' },
  ];
  const baked = C.bakeTweenKeyframes(kfs, 0, 6, B, 'easeInOutQuad');
  const first = baked.find(k => k.frame === 0).state;
  const last = baked.find(k => k.frame === 6).state;
  assert.ok(near(first.x, A.x) && near(first.y, A.y) && near(first.scale, 1) && near(first.opacity, 1), 'eased start == A exactly');
  assert.ok(near(last.x, B.x) && near(last.y, B.y) && near(last.scale, 2) && near(last.opacity, 0.5), 'eased end == B exactly');
  assert.ok(near(last.rotation, 370), 'rotation takes the short path to the same angle');
  assert.ok(baked.some(k => k.frame === 12 && k.state.x === 999), 'keyframes outside the tween range survive');
  const easedMid = baked.find(k => k.frame === 2).state;
  assert.ok(easedMid.x < 10 + (100 * (2 / 6)) + 1e-9, 'ease-in-out starts slower than linear');
});

/* --- Audio: timing map, waveform peaks, persistence --- */
test('audio: preview frame timing maps to audio time (and back)', () => {
  const frames = [{ hold: 2 }, { hold: 1 }, { hold: 3 }]; // 6 ticks
  assert.ok(near(C.audioTimeAtTick(6, 12), 0.5), '6 ticks at 12fps = 0.5s');
  assert.ok(near(C.tickAtAudioTime(0.5, 12), 6), '0.5s at 12fps = tick 6');
  assert.equal(C.frameAtAudioTime(frames, 12, 0), 0);
  assert.equal(C.frameAtAudioTime(frames, 12, 2 / 12), 1, 'tick 2 is frame 1');
  assert.equal(C.frameAtAudioTime(frames, 12, 3 / 12), 2, 'tick 3 is frame 2');
  assert.equal(C.frameAtAudioTime(frames, 12, 5.9 / 12), 2);
  for (let tick = 0; tick < 6; tick++) {
    assert.equal(C.frameAtAudioTime(frames, 12, C.audioTimeAtTick(tick, 12)), C.frameIndexAtTick(frames, tick),
      'round-trip tick ' + tick);
  }
});
test('audio: waveform peaks are exact per bucket', () => {
  const data = new Float32Array([0, 0.5, -0.25, 1, -1, 0.25, 0, 0]);
  const peaks = C.peaksFromChannelData(data, 4);
  assert.equal(peaks.length, 4);
  assert.deepEqual(peaks[0], { min: 0, max: 0.5 });
  assert.deepEqual(peaks[1], { min: -0.25, max: 1 });
  assert.deepEqual(peaks[2], { min: -1, max: 0.25 });
  assert.deepEqual(peaks[3], { min: 0, max: 0 });
  assert.deepEqual(C.peaksFromChannelData(new Float32Array(0), 4), []);
});
test('audio: attachment persists with the project payload', () => {
  const p = C.makeProject('16:9');
  p.audio = { kind: 'file', name: 'my-track.mp3' };
  const payload = { project: p, cellData: {}, audioFileBlob: { fake: 'blob-stand-in' } };
  const stored = JSON.parse(JSON.stringify({ ...payload, audioFileBlob: null }));
  assert.equal(stored.project.audio.kind, 'file');
  assert.equal(stored.project.audio.name, 'my-track.mp3');
  assert.ok(P.isResumable(stored), 'project with an audio track still resumes');
  assert.equal(P.SCENE_LIB_KEY, 'scene-library-v1');
});

/* --- Scenes: migration, split, reorder, reuse --- */
test('scenes: legacy project migrates to a single "Scene 1"', () => {
  const p = C.makeProject('16:9');
  p.frames.push(C.makeFrame(1), C.makeFrame(2));
  delete p.scenes; // a pre-scenes save
  const scenes = C.ensureScenes(p);
  assert.equal(scenes.length, 1);
  assert.equal(scenes[0].name, 'Scene 1');
  assert.equal(scenes[0].length, 3, 'the one scene covers every frame');
  const fresh = C.makeProject('16:9');
  assert.equal(fresh.scenes.length, 1, 'new projects start with one scene');
  const corrupt = C.ensureScenes({ frames: p.frames, scenes: [{ name: 'X', length: 99 }] });
  assert.equal(corrupt[0].length, 3, 'a scenes list that does not tile the timeline is rebuilt');
});
test('scenes: split + reorder keeps every frame exactly once', () => {
  const p = C.makeProject('16:9');
  while (p.frames.length < 6) p.frames.push(C.makeFrame(1));
  p.scenes = C.ensureScenes(p);
  const split = C.splitScenesAt(p.scenes, 2, 'Middle');
  assert.equal(split.length, 2);
  assert.deepEqual(C.sceneRanges(split).map(r => [r.start, r.end]), [[0, 2], [2, 6]]);
  const split2 = C.splitScenesAt(split, 4, 'End');
  assert.equal(split2.length, 3);
  assert.equal(C.splitScenesAt(split2, 2), null, 'splitting on a boundary is a no-op');
  assert.equal(C.splitScenesAt(split2, 0), null);
  const idsBefore = p.frames.map(f => f.id).sort();
  const reordered = C.reorderSceneList(split2, 0, 2);
  const { frames, map } = C.frameOrderForScenes(p.frames, split2, reordered);
  assert.equal(frames.length, 6);
  assert.deepEqual(frames.map(f => f.id).sort(), idsBefore, 'every frame exactly once after reorder');
  frames.forEach((f, newIdx) => assert.equal(map[p.frames.indexOf(f)], newIdx, 'index map is consistent'));
  assert.deepEqual(C.sceneRanges(reordered).map(r => r.name), ['Middle', 'End', 'Scene 1']);
  // frame insert/delete bookkeeping keeps the tiling exact
  let sc = C.sceneInsertFrame(split2, 0);
  assert.equal(sc.reduce((s, x) => s + x.length, 0), 7);
  sc = C.sceneRemoveFrame(sc, 0);
  assert.equal(sc.reduce((s, x) => s + x.length, 0), 6);
  assert.equal(C.sceneIndexAtFrame(split2, 3), 1);
});
test('scenes: extract + insert reuses a scene in another project', () => {
  const src = C.makeProject('16:9');
  while (src.frames.length < 4) src.frames.push(C.makeFrame(1));
  src.scenes = C.splitScenesAt(C.ensureScenes(src), 2, 'Second half');
  const cellData = {};
  cellData[src.frames[2].id + '|' + src.layers[1].id] = 'data:image/png;base64,AAA';
  cellData[src.frames[0].id + '|' + src.layers[1].id] = 'data:image/png;base64,BBB';
  const obj = C.makeObject('shape', src.layers[1].id, 2, { x: 5, y: 6, rotation: 0, scale: 1, opacity: 1 }, { kind: 'rect' });
  obj.keyframes.push({ frame: 3, state: { x: 50, y: 6, rotation: 0, scale: 1, opacity: 1 }, easing: 'linear' });
  src.objects.push(obj);
  const payload = C.extractSceneData(src, cellData, 1);
  assert.equal(payload.name, 'Second half');
  assert.equal(payload.frames.length, 2);
  assert.deepEqual(Object.keys(payload.cells), ['0|1'], 'only the scene\'s own cells are extracted');
  assert.equal(payload.objects.length, 1);
  assert.deepEqual(payload.objects[0].keyframes.map(k => k.frame), [0, 1], 'keyframes become scene-relative');
  const dst = C.makeProject('1:1');
  const built = C.insertSceneData(dst, payload, dst.frames.length, dst.layers.map(l => l.id));
  assert.equal(built.frames.length, 2);
  assert.equal(built.scene.length, 2);
  assert.deepEqual(Object.keys(built.cellData), [built.frames[0].id + '|' + dst.layers[1].id],
    'cells land on the new frames and the target project\'s layers');
  assert.equal(built.objects[0].keyframes[0].frame, 1, 'keyframes shift to the insertion point');
  assert.ok(!src.frames.some(f => f.id === built.frames[0].id), 'inserted frames get fresh ids');
});

/* --- Phase 2: 1080p preset, transitions, pose library, rig variants, project files --- */
test('presets: 1080p stage preset is 1920x1080 and selectable', () => {
  assert.deepEqual([C.STAGE_PRESETS['1080p'].w, C.STAGE_PRESETS['1080p'].h], [1920, 1080]);
  const p = C.makeProject('1080p');
  assert.equal(p.w, 1920); assert.equal(p.h, 1080); assert.equal(p.preset, '1080p');
});
test('transitions: blend window covers the first N frames of a scene, fading in', () => {
  const scenes = [C.makeScene('A', 4), C.makeScene('B', 4)];
  assert.equal(C.transitionBlend(scenes, 4), null, 'no transition set = no blend');
  scenes[1].transition = { type: 'fade', duration: 3 };
  assert.equal(C.transitionBlend(scenes, 0), null, 'first scene never blends');
  assert.equal(C.transitionBlend(scenes, 3), null, 'last frame of scene A is pure A');
  const b0 = C.transitionBlend(scenes, 4);
  assert.equal(b0.prevFrame, 3, 'blends from the previous scene\'s last frame');
  assert.ok(near(b0.alpha, 0.25) && near(b0.prevAlpha, 0.75), 'first boundary frame is mostly the old scene');
  const b2 = C.transitionBlend(scenes, 6);
  assert.ok(near(b2.alpha, 0.75), 'blend progresses across the window');
  assert.equal(C.transitionBlend(scenes, 7), null, 'window ends after duration frames');
  scenes[1].transition = { type: 'dissolve', duration: 2 };
  assert.ok(C.transitionBlend(scenes, 4), 'dissolve uses the same honest crossfade window');
});
test('pose library: every preset + walk pose yields a finite skeleton', () => {
  for (const [name, pose] of Object.entries(C.POSE_PRESETS)) {
    const sk = C.computeSkeleton(pose);
    for (const k of Object.keys(sk)) assert.ok(Number.isFinite(sk[k].x) && Number.isFinite(sk[k].y), name + '.' + k);
  }
  assert.deepEqual(Object.keys(C.POSE_PRESETS).sort(), ['jump', 'point', 'sit', 'wave']);
  assert.equal(C.WALK_CYCLE.length, 4, 'walk cycle is a 4-pose set');
  assert.notEqual(C.WALK_CYCLE[0].thighL, C.WALK_CYCLE[2].thighL, 'walk poses alternate legs');
  for (const pose of C.WALK_CYCLE) {
    const sk = C.computeSkeleton(pose);
    assert.ok(Number.isFinite(sk.footL.x) && Number.isFinite(sk.footR.x));
  }
  assert.equal(C.POSE_PRESETS.wave.upperArmR, -55, 'wave preset matches the demo wave pose');
});
test('rig variants: chunky changes segment lengths, FK lengths follow the variant', () => {
  const pose = C.defaultPose(0, 0);
  const classic = C.computeSkeleton(pose, C.rigLengths('classic'));
  const chunky = C.computeSkeleton(pose, C.rigLengths('chunky'));
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  assert.ok(near(d(chunky.hip, chunky.chest), C.RIG_VARIANTS.chunky.torso, 1e-6));
  assert.ok(near(d(chunky.chest, chunky.elbowL), C.RIG_VARIANTS.chunky.upperArm, 1e-6));
  assert.ok(chunky.head.y !== classic.head.y, 'chunky head sits at a different height');
  assert.deepEqual(C.rigLengths('nope'), C.RIG, 'unknown variant falls back to classic lengths');
  assert.deepEqual(C.computeSkeleton(pose), classic, 'default skeleton is unchanged (classic)');
});
test('text styling + props: font stacks are local, prop kinds are the code-drawn set', () => {
  assert.ok(C.TEXT_FONTS.length >= 4);
  for (const f of C.TEXT_FONTS) assert.ok(!/https?:|url\(|@import/.test(f.stack), 'no webfont downloads: ' + f.name);
  assert.deepEqual(C.PROP_KINDS, ['star', 'heart', 'tree', 'house', 'sun', 'cloud', 'flower', 'car']);
  assert.deepEqual(C.BUBBLE_STYLES, ['rounded', 'cloud', 'thought']);
});
test('project files: build/parse round-trip is lossless, junk is rejected', () => {
  const p = C.makeProject('1080p'); p.name = 'File trip';
  const rig = C.makeObject('rig', p.layers[1].id, 0, { x: 5, y: 6, rotation: 0, scale: 1, opacity: 1, pose: C.defaultPose() }, { color: '#123456' });
  p.objects.push(rig);
  const cellData = { 'f1|l1': 'data:image/png;base64,AAA', 'bad': 'not-a-data-url' };
  const file = P.buildProjectFile(p, cellData, { name: 'voice.webm', type: 'audio/webm', base64: 'QUJD' });
  const text = JSON.stringify(file);
  const back = P.parseProjectFile(text);
  assert.ok(back, 'own file parses');
  assert.deepEqual(back.project, p, 'project model survives the round-trip exactly');
  assert.deepEqual(back.cellData, { 'f1|l1': 'data:image/png;base64,AAA' }, 'only real cell dataURLs are kept');
  assert.equal(back.audio.base64, 'QUJD');
  assert.equal(P.parseProjectFile('{"format":"other"}'), null, 'foreign JSON rejected');
  assert.equal(P.parseProjectFile('not json'), null, 'non-JSON rejected');
  assert.equal(P.parseProjectFile(JSON.stringify({ format: P.PROJECT_FILE_FORMAT, project: { frames: [] } })), null,
    'a project file with no frames/layers is not resumable');
  assert.equal(P.buildProjectFile(p, null).audio, null, 'audio is optional');
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
