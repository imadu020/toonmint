/* ToonMint unit tests — the story engine (engine.js) and the stick-figure
   rig (rig.js). Both are pure logic; run with `npm test`. */
import assert from 'node:assert';
import * as E from '../assets/js/engine.js';
import * as R from '../assets/js/rig.js';

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok  ' + name); }
  catch (e) { fail++; console.log('FAIL  ' + name + ' — ' + e.message); }
}
const finite = o => Object.values(o).every(v => typeof v !== 'object' || finite(v)) && Object.values(o).every(v => typeof v !== 'number' || Number.isFinite(v));

/* --- sentence splitting --- */
test('splitSentences: basic punctuation split', () => {
  const s = E.splitSentences('He ran. She hid! Did anyone see? Yes.');
  assert.strictEqual(s.length, 4);
});
test('splitSentences: newlines are beats, abbreviations survive', () => {
  const s = E.splitSentences('Dr. Rao opened the gate.\nThen he ran.');
  assert.strictEqual(s.length, 2);
  assert.ok(s[0].startsWith('Dr. Rao'));
});
test('splitSentences: empty input', () => {
  assert.deepStrictEqual(E.splitSentences('   '), []);
});

/* --- characters --- */
test('detectCharacters: finds repeated mid-sentence names, hero first', () => {
  const chars = E.detectCharacters('Arman dug a tunnel. The guard never saw Arman. One night Arman ran.');
  assert.strictEqual(chars[0].name, 'Arman');
  assert.ok(chars.length <= 3);
});
test('detectCharacters: explicit cast line wins', () => {
  const chars = E.detectCharacters('Characters: Ali, Sara\nAli ran home. Sara watched.');
  assert.deepStrictEqual(chars.map(c => c.name), ['Ali', 'Sara']);
});
test('detectCharacters: unnamed story gets a Hero, colours are distinct', () => {
  const chars = E.detectCharacters('A man walked far. He walked home.');
  assert.strictEqual(chars[0].name, 'Hero');
  const duo = E.detectCharacters('Characters: Ali, Sara\nAli ran. Sara ran.');
  assert.notStrictEqual(duo[0].color, duo[1].color);
});
test('detectCharacters: common sentence-starters are not names', () => {
  const chars = E.detectCharacters('The sun rose. Then the wind blew. Suddenly the rain came. The road ended.');
  assert.strictEqual(chars[0].name, 'Hero');
});

/* --- captions --- */
test('makeCaption: strips lead-ins, caps at 7 words, capitalises', () => {
  assert.strictEqual(E.makeCaption('Then he ran across the wide open field towards home.'), 'He ran across the wide open field');
  assert.strictEqual(E.makeCaption('Suddenly, the door opened.'), 'The door opened');
});

/* --- action + stage inference --- */
test('inferAction: verbs map to the right moves', () => {
  assert.strictEqual(E.inferAction('He swam across the river.'), 'swim');
  assert.strictEqual(E.inferAction('She climbed the wall.'), 'climb');
  assert.strictEqual(E.inferAction('They dug a tunnel all night.'), 'dig');
  assert.strictEqual(E.inferAction('He escaped and ran for the hills.'), 'run');
  assert.strictEqual(E.inferAction('The boat sailed at dawn.'), 'row');
  assert.strictEqual(E.inferAction('He fell from the ladder.'), 'fall');
  assert.strictEqual(E.inferAction('At last he was free.'), 'celebrate');
  assert.strictEqual(E.inferAction('He sat and waited quietly.'), 'sit');
  assert.strictEqual(E.inferAction('Nothing much happened that day.'), 'idle');
});
test('inferStage: places map, and the stage carries over', () => {
  assert.strictEqual(E.inferStage('The prison cell was cold.', null), 'prison');
  assert.strictEqual(E.inferStage('He looked at the wall.', 'prison'), 'prison'); // carry-over
  assert.strictEqual(E.inferStage('Then the sea swallowed the boat.', 'prison'), 'sea');
  assert.strictEqual(E.inferStage('A quiet meadow.', null), 'field');
});

/* --- durations --- */
test('sceneDuration: clamps to [2.4, 7] and grows with words', () => {
  assert.strictEqual(E.sceneDuration('Run!'), 2.4);
  assert.strictEqual(E.sceneDuration('word '.repeat(60)), 7);
  const mid = E.sceneDuration('He ran across the field and jumped over the wide river today.');
  assert.ok(mid > 2.4 && mid < 7);
});

/* --- storyboard --- */
test('buildStoryboard: escape example — scenes, cast, stages, actions', () => {
  const ex = E.EXAMPLES.find(e => e.id === 'escape');
  const sb = E.buildStoryboard(ex.story, { format: 'short', title: ex.title });
  assert.strictEqual(sb.scenes.length, 11);
  assert.strictEqual(sb.characters[0].name, 'Arman');
  assert.strictEqual(sb.scenes[0].stage, 'prison');
  assert.ok(sb.scenes.some(s => s.action === 'dig'), 'has a dig scene');
  assert.ok(sb.scenes.some(s => s.action === 'swim'), 'has a swim scene');
  assert.strictEqual(sb.scenes[sb.scenes.length - 1].action, 'celebrate');
  for (const s of sb.scenes) {
    assert.ok(E.ACTION_IDS.includes(s.action), 'valid action ' + s.action);
    assert.ok(E.STAGE_IDS.includes(s.stage), 'valid stage ' + s.stage);
    assert.ok(s.caption.length > 0 && s.duration >= 1.8);
    assert.ok(s.chars.length >= 1 && s.chars.length <= 3);
  }
});
test('buildStoryboard: heist casts two heroes + the guard; fight scenes get two people', () => {
  const ex = E.EXAMPLES.find(e => e.id === 'heist');
  const sb = E.buildStoryboard(ex.story, { format: 'short' });
  const names = sb.characters.map(c => c.name);
  assert.ok(names.includes('Rafi') && names.includes('Dev') && names.includes('Bruno'), 'cast: ' + names.join(','));
  const caught = sb.scenes.find(s => /caught them/.test(s.narration));
  assert.ok(caught && caught.chars.length >= 2, 'caught scene has 2+ figures');
});
test('buildStoryboard: character colours are consistent across scenes', () => {
  const ex = E.EXAMPLES.find(e => e.id === 'island');
  const sb = E.buildStoryboard(ex.story, { format: 'short' });
  const mina = sb.characters.find(c => c.name === 'Mina');
  assert.ok(mina, 'Mina cast');
  assert.strictEqual(mina.color, E.CHARACTER_COLORS[0]);
  assert.ok(sb.scenes.filter(s => s.chars.includes('Mina')).length >= 3);
});
test('buildStoryboard: short format caps total duration; long allows more', () => {
  const longStory = Array.from({ length: 30 }, (_, i) => `He walked a little further along the road on day ${i + 1} of the journey.`).join(' ');
  const short = E.buildStoryboard(longStory, { format: 'short' });
  assert.ok(short.scenes.length <= 20, 'short caps scenes at 20, got ' + short.scenes.length);
  assert.ok(short.totalDuration <= 78.5, 'short total ≤ ~78s, got ' + short.totalDuration);
  const long = E.buildStoryboard(longStory, { format: 'long' });
  assert.strictEqual(long.scenes.length, 30);
});
test('buildStoryboard: hero colour override applies to the hero only', () => {
  const sb = E.buildStoryboard('Characters: Ali, Sara\nAli ran. Sara ran.', { heroColor: '#123456' });
  assert.strictEqual(sb.characters[0].color, '#123456');
  assert.notStrictEqual(sb.characters[1].color, '#123456');
});
test('buildStoryboard: empty story yields no scenes, no crash', () => {
  const sb = E.buildStoryboard('', { format: 'short' });
  assert.strictEqual(sb.scenes.length, 0);
});

/* --- rig --- */
test('rig: every action returns a finite pose across its cycle', () => {
  for (const a of R.RIG_ACTIONS) {
    for (const t of [0, 0.3, 1.1, 2.7, 5.9]) {
      const p = R.poseFor(a, t, 6);
      for (const [k, v] of Object.entries(p)) assert.ok(Number.isFinite(v), `${a}@${t} ${k}`);
    }
  }
});
test('rig: skeleton joints are finite; standing head is above the pelvis', () => {
  const s = R.skeleton(R.poseFor('idle', 0.5, 4), 38);
  assert.ok(finite(s));
  assert.ok(s.head.y < s.pelvis.y, 'head above pelvis');
  assert.ok(s.ankleL.y > s.pelvis.y, 'feet below pelvis');
});
test('rig: walk cycle actually moves the legs (poses differ over time)', () => {
  const a = R.poseFor('walk', 0.1, 4), b = R.poseFor('walk', 0.45, 4);
  assert.ok(Math.abs(a.hipL - b.hipL) > 12, `hip swing ${a.hipL} vs ${b.hipL}`);
});
test('rig: swim is horizontal, sleep is lying, sit lowers the pelvis', () => {
  const swim = R.skeleton(R.poseFor('swim', 0.4, 4), 38);
  assert.ok(Math.abs(swim.head.x) > Math.abs(swim.head.y - swim.pelvis.y) + 6, 'swim body is horizontal');
  const stand = R.skeleton(R.poseFor('idle', 0.4, 4), 38);
  const sit = R.skeleton(R.poseFor('sit', 0.4, 4), 38);
  assert.ok(sit.pelvis.y > stand.pelvis.y + 4, 'sit pelvis lower');
  const sleep = R.skeleton(R.poseFor('sleep', 0.4, 4), 38);
  assert.ok(Math.abs(sleep.head.x) > 8, 'sleep head is out to the side (lying)');
});
test('rig: pose blending is a true midpoint', () => {
  const a = R.poseFor('idle', 0, 4), b = R.poseFor('celebrate', 0, 4);
  const m = R.lerpPose(a, b, 0.5);
  assert.ok(Math.abs(m.shL - (a.shL + b.shL) / 2) < 1e-9);
});


/* --- 11 Dec: story library, script meter, publish pack --- */
test('EXAMPLES: 12 original stories, unique ids, each builds a real storyboard', () => {
  assert.strictEqual(E.EXAMPLES.length, 12);
  assert.strictEqual(new Set(E.EXAMPLES.map(e => e.id)).size, 12);
  for (const ex of E.EXAMPLES) {
    const sb = E.buildStoryboard(ex.story, { format: 'short', title: ex.title });
    assert.ok(sb.scenes.length >= 8, ex.id + ' scenes ' + sb.scenes.length);
    assert.ok(sb.characters.length >= 1, ex.id + ' cast');
    for (const s of sb.scenes) {
      assert.ok(E.ACTION_IDS.includes(s.action) && E.STAGE_IDS.includes(s.stage), ex.id);
    }
  }
});
test('scriptStats: pacing estimate + honest verdicts', () => {
  const empty = E.scriptStats('', 'short');
  assert.strictEqual(empty.verdict, 'empty'); assert.strictEqual(empty.seconds, 0);
  const good = E.scriptStats('word '.repeat(130), 'short');
  assert.strictEqual(good.verdict, 'good');
  assert.ok(good.seconds >= 45 && good.seconds <= 60, 'seconds ' + good.seconds);
  assert.strictEqual(E.scriptStats('word '.repeat(40), 'short').verdict, 'short');
  assert.strictEqual(E.scriptStats('word '.repeat(300), 'short').verdict, 'long');
  assert.strictEqual(E.scriptStats('word '.repeat(500), 'long').verdict, 'good');
  const cast = E.scriptStats('Characters: Ali, Sara\nAli ran home today.', 'short');
  assert.strictEqual(cast.words, 4);
});
test('buildPublishPack: title, hook, music credit only when music used', () => {
  const ex = E.EXAMPLES.find(e => e.id === 'escape');
  const sb = E.buildStoryboard(ex.story, { format: 'short', title: ex.title });
  const withMusic = E.buildPublishPack(sb, { music: true });
  assert.ok(withMusic.includes('He Dug His Way Out'));
  assert.ok(withMusic.includes('Kevin MacLeod'));
  assert.ok(withMusic.includes('#shorts'));
  const silent = E.buildPublishPack(sb, { music: false });
  assert.ok(!silent.includes('Kevin MacLeod'));
});

test('buildStoryboard: explicit cast line does not eat the first scene', () => {
  const sb = E.buildStoryboard('Characters: Mia\nMia was trapped inside a dark cave.\nShe pushed a heavy rock.\nMia ran outside and cheered.', {});
  assert.strictEqual(sb.scenes.length, 3);
  assert.ok(sb.scenes[0].narration.includes('dark cave'));
  assert.strictEqual(sb.characters[0].name, 'Mia');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
