/* ToonMint story engine — pure logic, no DOM. Runs identically in the
   browser and in the Node unit tests.
   It turns a plain-English story into a storyboard: scenes with a caption,
   an action for the stick-figure rig, a stage, the characters on stage,
   and a duration paced to natural narration speed (~156 words/minute).
   It is a rule-based builder that runs 100% on the visitor's device —
   the site says exactly that; nothing here pretends to be a cloud AI. */

export const CHARACTER_COLORS = ['#FFEA00', '#40C4FF', '#FF4081', '#69F0AE', '#E040FB', '#FFAB40'];
export const HERO_DEFAULT_COLOR = '#FFEA00';

export const ACTIONS = [
  { id: 'idle',      label: 'Stand / talk' },
  { id: 'walk',      label: 'Walk' },
  { id: 'run',       label: 'Run / chase' },
  { id: 'jump',      label: 'Jump' },
  { id: 'climb',     label: 'Climb' },
  { id: 'swim',      label: 'Swim' },
  { id: 'dig',       label: 'Dig' },
  { id: 'row',       label: 'Row / sail' },
  { id: 'push',      label: 'Push' },
  { id: 'fall',      label: 'Fall' },
  { id: 'sit',       label: 'Sit / wait' },
  { id: 'point',     label: 'Point / look' },
  { id: 'celebrate', label: 'Celebrate' },
  { id: 'scared',    label: 'Scared' },
  { id: 'fight',     label: 'Fight' },
  { id: 'sleep',     label: 'Sleep' },
];
export const ACTION_IDS = ACTIONS.map(a => a.id);

export const STAGES = [
  { id: 'field',    label: 'Open field' },
  { id: 'prison',   label: 'Prison' },
  { id: 'sea',      label: 'Sea' },
  { id: 'island',   label: 'Island' },
  { id: 'city',     label: 'City street' },
  { id: 'forest',   label: 'Forest' },
  { id: 'mountain', label: 'Mountain' },
  { id: 'desert',   label: 'Desert' },
  { id: 'room',     label: 'Room' },
  { id: 'cave',     label: 'Cave / tunnel' },
];
export const STAGE_IDS = STAGES.map(s => s.id);

/* ---------------- sentence splitting ---------------- */

const ABBREV = /\b(Mr|Mrs|Ms|Dr|St|vs|etc)\.?$/i;

export function splitSentences(text) {
  const clean = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return [];
  const raw = [];
  for (const line of clean.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    // Split a line into sentences on . ! ? followed by space/end.
    const parts = t.match(/[^.!?]+[.!?]+["'”’)]*\s*|[^.!?]+$/g) || [t];
    for (const p of parts) {
      const s = p.trim();
      if (s) raw.push(s);
    }
  }
  // Re-join fragments that end in an abbreviation ("Dr." + "Smith").
  const joined = [];
  for (const s of raw) {
    if (joined.length && ABBREV.test(joined[joined.length - 1])) {
      joined[joined.length - 1] += ' ' + s;
    } else joined.push(s);
  }
  // Split over-long beats on commas/semicolons; merge tiny fragments forward.
  const beats = [];
  for (const s of joined) {
    const words = s.split(/\s+/).length;
    if (words > 34 && /[,;]/.test(s)) {
      const chunks = s.split(/(?<=[,;])\s+/);
      let buf = '';
      for (const c of chunks) {
        if ((buf + ' ' + c).split(/\s+/).length > 26 && buf) { beats.push(buf.trim()); buf = c; }
        else buf = buf ? buf + ' ' + c : c;
      }
      if (buf.trim()) beats.push(buf.trim());
    } else beats.push(s);
  }
  // Merge only true continuations (a beat that does not end a sentence);
  // short punchy sentences ("He ran.") are real beats and stay separate.
  const merged = [];
  for (const b of beats) {
    if (merged.length && !/[.!?]["'”’)]?$/.test(merged[merged.length - 1])) {
      merged[merged.length - 1] += ' ' + b;
    } else merged.push(b);
  }
  return merged;
}

/* ---------------- characters ---------------- */

const NOT_NAMES = new Set(('The A An And But Then One He She It They We His Her Hers Their When After Before Suddenly Finally Every Each This That There Here In On At To For With From Into Over Under Day Night Morning Evening Years Year Time Way World Life Man Woman Boy Girl People Story Chapter Part Sun Moon Sky Sea Land Water Wind Rain Snow Fire Door Room House Home City Town Road Street Wall Window Light Dark Hand Hands Head Eye Eyes Heart Mind Voice Sound Word Words Way Back Front End Start First Second Third Last Next Same Other Much Many More Most Less Very Just Only Also Even Still Now Today Tomorrow Yesterday Always Never Often Sometimes Prison Guard Guards King Queen Mr Mrs Ms Dr St January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday')
  .split(/\s+/));

export function detectCharacters(text, opts = {}) {
  const found = [];
  const explicit = String(text).match(/^\s*characters?\s*[:\-]\s*(.+)$/im);
  if (explicit) {
    for (const n of explicit[1].split(/,|\band\b/i).map(s => s.trim()).filter(Boolean)) {
      if (found.length < 3 && !found.some(c => c.name === n)) found.push({ name: n });
    }
  }
  if (!found.length) {
    const counts = new Map();
    // A name counts when it appears capitalised away from a sentence start,
    // or capitalised anywhere at least twice.
    const sentences = splitSentences(text);
    for (const s of sentences) {
      const words = s.split(/\s+/);
      words.forEach((w, i) => {
        const clean = w.replace(/^[^A-Za-z]+|[^A-Za-z'’-]+$/g, '');
        if (!/^[A-Z][a-z]{1,}$/.test(clean)) return;
        if (NOT_NAMES.has(clean)) return;
        const rec = counts.get(clean) || { mid: 0, total: 0 };
        rec.total++;
        if (i > 0) rec.mid++;
        counts.set(clean, rec);
      });
    }
    const names = [...counts.entries()]
      .filter(([, r]) => r.mid >= 1 || r.total >= 2)
      .sort((a, b) => (b[1].mid + b[1].total) - (a[1].mid + a[1].total))
      .map(([name]) => name)
      .slice(0, 3);
    for (const n of names) found.push({ name: n });
  }
  if (!found.length) found.push({ name: 'Hero' });
  return found.map((c, i) => ({
    name: c.name,
    color: i === 0 && opts.heroColor ? opts.heroColor : CHARACTER_COLORS[i % CHARACTER_COLORS.length],
  }));
}

/* ---------------- captions ---------------- */

const CAPTION_LEAD = /^(then|but|and|so|suddenly|finally|meanwhile|after that|one day|one night|one evening|one morning|at last|at first|later|next|soon|when|while|as)\b[\s,]*/i;

export function makeCaption(sentence) {
  let s = String(sentence || '').replace(/["“”]/g, '').trim();
  let prev;
  do { prev = s; s = s.replace(CAPTION_LEAD, ''); } while (s !== prev);
  s = s.replace(/[.!?,;:]+$/, '');
  const words = s.split(/\s+/).filter(Boolean);
  if (!words.length) return '…';
  const cap = words.length <= 7 ? words.join(' ') : words.slice(0, 7).join(' ');
  return cap.charAt(0).toUpperCase() + cap.slice(1);
}

/* ---------------- action + stage inference ---------------- */

const ACTION_RULES = [
  ['sleep',     /\b(slept|sleep|sleeping|asleep|dream|dreamt|tired|lay down|laid down|rested his eyes|closed his eyes)\b/i],
  ['swim',      /\b(swam|swim|swimming|drown|drowning|underwater|dived|dove|plunged into the (sea|water|river))\b/i],
  ['row',       /\b(boat|raft|ship|sail|sails|sailed|sailing|rowed|rowing|ferry|anchor)\b/i],
  ['fall',      /\b(fell|fall|falling|fallen|dropped|slipped|slid|tumbled|tripped)\b/i],
  ['climb',     /\b(climb|climbed|climbing|scaled|ladder|rope)\b/i],
  ['dig',       /\b(dug|dig|digging|tunnel|shovel|spade|buried|bury)\b/i],
  ['jump',      /\b(jump|jumped|jumping|leap|leapt|leaped|vaulted)\b/i],
  ['fight',     /\b(fight|fought|fighting|punch|punched|hit|struck|attack|attacked|kicked|beat|beaten|caught them|caught him|caught her|grabbed)\b/i],
  ['push',      /\b(push|pushed|pushing|shoved|shove|heaved)\b/i],
  ['run',       /\b(ran|run|running|escape|escaped|escaping|chase|chased|chasing|fled|flee|sprinted|raced|hurried|alarm)\b/i],
  ['scared',    /\b(afraid|scared|terrified|terrified|feared|fear|shaking|trembled|trembling|shivered|ghost|shadow moved)\b/i],
  ['celebrate', /\b(free|freedom|won|victory|celebrat\w+|rescued|triumph|at last.*home|finally.*home|did it|made it)\b/i],
  ['sit',       /\b(sat|sit|sitting|waited|waiting|rested|paused)\b/i],
  ['point',     /\b(saw|seen|looked|looking|pointed|pointing|noticed|watched|watching|spotted|stared|found|discovered)\b/i],
  ['walk',      /\b(walk|walked|walking|went|crossed|crossing|travel|travelled|traveled|journey|headed|marched|stepped|wandered|followed)\b/i],
];

export function inferAction(text) {
  for (const [id, re] of ACTION_RULES) if (re.test(text)) return id;
  return 'idle';
}

const STAGE_RULES = [
  ['prison',   /\b(prison|jail|cell|bars|barred|captive|captain's cell)\b/i],
  ['cave',     /\b(cave|tunnel|underground|mine)\b/i],
  ['island',   /\b(island|palm|stranded|shore of the island)\b/i],
  ['sea',      /\b(sea|ocean|waves|wave|river|lake|shore|beach|coast|water|storm|boat|ship)\b/i],
  ['mountain', /\b(mountain|cliff|snow|peak|summit|ice|glacier|slope)\b/i],
  ['desert',   /\b(desert|dunes|dune)\b/i],
  ['forest',   /\b(forest|jungle|woods|trees|tree)\b/i],
  ['city',     /\b(city|street|streets|town|market|road|village|corner)\b/i],
  ['room',     /\b(room|house|home|kitchen|door of his house|inside the house)\b/i],
];

export function inferStage(text, current) {
  for (const [id, re] of STAGE_RULES) if (re.test(text)) return id;
  return current || 'field';
}

/* ---------------- durations ---------------- */

export function sceneDuration(narration) {
  const words = String(narration || '').split(/\s+/).filter(Boolean).length;
  const d = words / 2.6; // ≈156 wpm narration pace
  return Math.min(7, Math.max(2.4, d));
}

/* ---------------- storyboard ---------------- */

const TWO_PERSON = new Set(['fight', 'push']);

export function buildStoryboard(storyText, opts = {}) {
  const format = opts.format === 'long' ? 'long' : 'short';
  const maxScenes = format === 'long' ? 40 : 20;
  const maxTotal = format === 'long' ? 300 : 78;
  const characters = detectCharacters(storyText, opts);
  const hero = characters[0].name;
  // Strip the cast line BEFORE splitting: it has no full stop, so the
  // splitter would merge it into the first sentence and the filter
  // below would then delete scene one.
  const bodyText = String(storyText || '').replace(/^\s*characters?\s*[:\-].*$/im, '');
  let sentences = splitSentences(bodyText)
    .filter(s => !/^\s*characters?\s*[:\-]/i.test(s));
  if (!sentences.length) return { title: opts.title || 'My Story', format, characters, scenes: [], totalDuration: 0 };
  // Merge overflow sentences into the tail scenes so nothing is dropped.
  while (sentences.length > maxScenes) {
    const last = sentences[sentences.length - 2] + ' ' + sentences[sentences.length - 1];
    sentences.splice(sentences.length - 2, 2, last);
  }
  let stage = null;
  const scenes = sentences.map((narration, i) => {
    stage = inferStage(narration, stage);
    const action = inferAction(narration);
    const present = characters
      .filter(c => new RegExp('\\b' + c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(narration))
      .map(c => c.name);
    if (!present.length) present.push(hero);
    if (TWO_PERSON.has(action) && present.length < 2) {
      const other = characters.find(c => !present.includes(c.name));
      if (other) present.push(other.name);
    }
    return {
      id: 'sc' + (i + 1),
      narration,
      caption: makeCaption(narration),
      action,
      stage,
      chars: present.slice(0, 3),
      duration: sceneDuration(narration),
    };
  });
  // Pace to the format's length: scale all scenes evenly if over target.
  let total = scenes.reduce((a, s) => a + s.duration, 0);
  if (total > maxTotal) {
    const k = maxTotal / total;
    for (const s of scenes) s.duration = Math.max(1.8, +(s.duration * k).toFixed(2));
    total = scenes.reduce((a, s) => a + s.duration, 0);
  }
  const title = (opts.title || '').trim()
    || (makeCaption(sentences[0]) || 'My Story').toUpperCase();
  return { title, format, characters, scenes, totalDuration: +total.toFixed(1) };
}

/* ---------------- example stories (all original) ---------------- */

export const EXAMPLES = [
  {
    id: 'escape', kind: 'Survival story',
    title: 'HE DUG HIS WAY OUT',
    blurb: 'A prisoner, a stolen spoon, and one long tunnel.',
    story: `Arman had spent six years inside a cold prison cell.
Every night he listened to the guard walk past his door.
One evening he found a loose stone behind his bed.
He dug a little more every night with a stolen spoon.
The tunnel grew longer under the prison yard.
At last his hand broke through into the open air.
He climbed out under the moon and ran across the field.
Behind him, the alarm bells began to ring.
He jumped into the river and swam with the current.
He climbed onto the far bank, shaking and laughing.
For the first time in six years, Arman was free.`,
  },
  {
    id: 'island', kind: 'Survival story',
    title: 'ALONE ON THE ISLAND',
    blurb: 'Nine days of sea, sand and watching the horizon.',
    story: `A storm smashed Mina's boat against the rocks.
She swam through the black waves towards a dark island.
She dragged herself onto the sand, cold and shaking.
In the morning she climbed a palm tree to look around.
There was no ship, no town, nothing but sea.
She dug a pit and built a small fire from dry wood.
She caught rain in a shell and ate bitter green fruit.
For nine days she watched the horizon and waited.
On the tenth morning she saw a sail far away.
She jumped and waved both arms above her head.
The boat turned towards her, and Mina laughed and cried at once.`,
  },
  {
    id: 'heist', kind: 'Comedy story',
    title: 'THE HEIST THAT FAILED',
    blurb: 'The perfect plan lasted exactly nine minutes.',
    story: `Rafi and Dev planned the perfect bank robbery in the city.
At midnight they crossed the empty street to the bank door.
Dev pushed the heavy door while Rafi kept watch.
Inside, they filled two bags with gold and notes.
Then a light came on, and Bruno the guard stepped out.
Bruno pointed his torch and shouted at them to stop.
Rafi and Dev ran through the streets with the bags.
Dev slipped on the wet road and fell hard.
Bruno caught them both before they reached the corner.
The perfect plan had failed in nine minutes.`,
  },
  {
    id: 'climber', kind: 'Motivation',
    title: 'THE LAST CLIMBER',
    blurb: 'A father\u2019s flag waited twenty years on the summit.',
    story: `Yusuf climbed the white mountain alone, chasing a flag left by his father.
The wind pushed him sideways at every step.
He dug his axe into the ice and pulled himself up.
Near the top, the snow slipped under his boots.
He fell and slid down the slope, grabbing at the rocks.
His hand caught a stone edge and held.
He sat in the snow, breathing hard, too scared to move.
Then he stood up and climbed again, slower this time.
At sunset he reached the summit and found the old flag.
He raised both arms to the orange sky.
Yusuf had done what his father could not.`,
  },
  {
    id: 'well', kind: 'Moral story',
    title: 'THE VILLAGE WELL',
    blurb: 'A dry well, a long rope, and a village that shares.',
    story: `Characters: Omar, Lina
The village well ran dry in the hottest week of summer.
Omar walked to the old well beyond the fields every morning.
He dug deeper with Lina while the sun climbed higher.
On the third day they heard water moving under the stones.
Omar climbed down the rope and filled the first bucket.
Lina pulled the bucket up and ran to tell the village.
Soon every family carried water home from the old well.
Omar and Lina sat in the shade, tired and smiling.
The village had water again because two people kept digging.`,
  },
  {
    id: 'rain', kind: 'Explainer',
    title: 'HOW RAIN REALLY WORKS',
    blurb: 'A simple science explainer a child can follow.',
    story: `Characters: Zara
Zara watched a puddle shrink under the warm morning sun outside her house.
The warm water rose into the air as invisible vapour.
High above the field, the vapour cooled and gathered into a cloud.
Tiny drops joined together until they grew too heavy to float.
Then the cloud let go, and rain fell over the whole village.
Zara ran outside and caught the drops in her hands.
The rain filled the puddle, the river, and the roots of every tree.
Zara pointed at the cloud and explained it to her brother.
Tomorrow the sun would lift the water up into the sky and start the whole journey again.`,
  },
  {
    id: 'coins', kind: 'Money lesson',
    title: 'SARA AND THE TEN COINS',
    blurb: 'Saving a little, often — a gentle money story.',
    story: `Characters: Sara
Sara earned ten coins helping her neighbour carry shopping home.
She wanted a red kite from the market that same day.
Instead, Sara put five coins in a tin under her bed.
Every week she added a few more coins and waited.
Her friends laughed, but Sara watched the tin grow heavier.
One morning she opened the tin and counted slowly.
There was enough for the kite and a gift for her mother.
Sara flew the kite over the field, proud and patient.
Saving a little had bought more than spending everything.`,
  },
  {
    id: 'rescue', kind: 'Survival story',
    title: 'THE FISHERMAN AND THE STORM',
    blurb: 'A small boat, a big sea, one brave turn back.',
    story: `Characters: Bilal
Bilal pushed his small boat into the sea before sunrise.
By noon, black waves were rising higher than his boat.
He saw a swimmer waving far from the shore.
Bilal rowed towards the swimmer through the driving rain.
He pulled the tired man into the boat with both arms.
Together they rowed for the beach as the storm shouted.
At last the boat slid onto the sand and both men fell down, laughing.
Bilal sat on the wet sand, breathing hard and grateful.
Bilal had gone out for fish and come home with a friend.`,
  },
  {
    id: 'robot', kind: 'Kids story',
    title: 'THE KIND LITTLE ROBOT',
    blurb: 'A city robot learns what helping really means.',
    story: `Characters: Bolt, Amara
Bolt was a little robot who swept the city street every day.
One morning Amara dropped her books across the road.
Bolt pushed the books into a neat pile with his metal arms.
Then he saw an old man waiting to cross the busy street.
Bolt stood in the road and pointed until every cart stopped.
The old man crossed slowly and patted Bolt on the head.
That evening Amara drew a smiling face on Bolt with chalk.
Bolt could not smile back, but his lights glowed brighter.
A kind heart can shine through metal too.`,
  },
  {
    id: 'exam', kind: 'Motivation',
    title: 'THE NIGHT BEFORE THE EXAM',
    blurb: 'One scared student, one honest plan, one good morning.',
    story: `Characters: Hamza
Hamza sat at his desk the night before the big exam, scared.
His books looked taller than a mountain.
He wrote a short plan and studied one small part at a time.
Every hour he walked around the room and drank some water.
At ten o'clock he closed the books and slept.
In the morning Hamza walked to school calm and ready.
He read each question slowly and answered what he knew.
When the results came, Hamza jumped and cheered with joy.
Small steps had carried him over the mountain.`,
  },
  {
    id: 'tree', kind: 'Nature story',
    title: 'THE TREE HE PLANTED AT SEVEN',
    blurb: 'Twenty years of shade from one small seed.',
    story: `Characters: Idris
When Idris was seven, he dug a hole behind his house.
He planted a tiny seed and watered it every evening.
The seed became a sprout, then a thin green tree.
Idris climbed its branches and read books in its shade.
Years later, his own children played under the same tree.
Birds built nests in the forest of leaves above them.
On hot days the whole street sat in its cool shadow.
Idris smiled at the giant tree he had planted at seven.
The best time to plant a tree was years ago, and he had.`,
  },
  {
    id: 'moon', kind: 'Adventure',
    title: 'THE GIRL WHO CHASED THE MOON',
    blurb: 'A hill, a ladder of stars, and a promise kept.',
    story: `Characters: Noor
Noor promised her little brother she would touch the moon.
That night she climbed the tallest hill behind the village.
She jumped from the highest rock, but the moon stayed far away.
Noor sat in the grass and watched it climb the sky.
Then she ran home and drew the moon on her brother's wall.
She painted silver stars all around the big round moon.
Her brother touched the drawing and laughed with joy.
Noor had not reached the moon, but she had brought it home.
Some promises are kept in ways we never expect.`,
  },
];

/* ---------------- script meter + publish pack (pure) ---------------- */

/* Honest pacing estimate: narration runs at ~156 words/minute in this
   engine (2.6 words/second), plus the 1.6s title card. Guidance ranges
   are the lengths that fill each format without scene-squeezing. */
export function scriptStats(text, format = 'short') {
  const clean = String(text || '').replace(/^\s*characters?\s*[:\-].*$/im, '').trim();
  const words = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
  const sentences = splitSentences(clean).length;
  const seconds = words ? Math.round(words / 2.6 + 1.6) : 0;
  const long = format === 'long';
  const lo = long ? 400 : 85, hi = long ? 750 : 165;
  const verdict = !words ? 'empty'
    : words < lo ? 'short' : words > hi ? 'long' : 'good';
  return { words, sentences, seconds, verdict, lo, hi, format: long ? 'long' : 'short' };
}

export function buildPublishPack(sb, opts = {}) {
  const titleCase = String(sb.title || 'My Stickman Story').toLowerCase()
    .replace(/\b\w/g, c => c.toUpperCase());
  const hook = sb.scenes && sb.scenes[0] ? sb.scenes[0].narration : '';
  const tags = sb.format === 'long'
    ? '#stickman #animation #storytime #facelessyoutube'
    : '#shorts #stickman #animation #storytime';
  const lines = [
    'TITLE',
    titleCase + (sb.format === 'long' ? ' | Stickman Story' : ' #shorts'),
    '',
    'DESCRIPTION',
    hook,
    '',
    'Made with ToonMint — a free stickman video maker: paste a story, get a video with captions, music and voiceover. https://toonmint.pages.dev/',
  ];
  if (opts.music) lines.push('', 'Music by Kevin MacLeod (CC BY 4.0) — incompetech.com');
  lines.push('', 'TAGS / HASHTAGS', tags + ' #toonmint');
  return lines.join('\n');
}
