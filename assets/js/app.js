/* ToonMint — prompt-to-stickman-video maker.
   Flow: paste a story → Build storyboard (1 click) → tweak cards if you
   like → Play preview → Export MP4/WebM (1 click). Everything runs in
   the browser; the only network calls are the optional voiceover relay
   (one short request per scene, when a generated voice is chosen) and
   the one-time FFmpeg engine download. */

import { buildStoryboard, sceneDuration, scriptStats, buildPublishPack, ACTIONS, STAGES, EXAMPLES } from './engine.js';
import { buildTimeline, segmentAt, drawFrame, drawThumb } from './render.js';
import * as FF from './ffwrap.js';

const RELAY_URL = 'https://tts-relay.scholarpath.workers.dev';
const FPS = 24;

const $ = id => document.getElementById(id);
const els = {
  story: $('storyInput'), title: $('titleInput'), color: $('colorInput'),
  voice: $('voiceSelect'), music: $('musicSelect'), ownVoice: $('ownVoiceInput'),
  previewVoice: $('previewVoice'), btnBuild: $('btnBuild'), buildHint: $('buildHint'),
  maker: $('maker'), board: $('boardSection'), boardList: $('boardList'),
  castRow: $('castRow'), boardMeta: $('boardMeta'),
  screen: $('screenCanvas'), btnPlay: $('btnPlay'), btnRestart: $('btnRestart'),
  sceneInfo: $('sceneInfo'), btnMp4: $('btnExportMp4'), btnWebm: $('btnExportWebm'),
  voiceNotice: $('voiceNotice'), toast: $('toast'),
  meter: $('scriptMeter'), meterBar: $('meterBar'), meterText: $('meterText'),
  draftNote: $('draftNote'), btnClearDraft: $('btnClearDraft'),
  publish: $('publishSection'), publishText: $('publishText'),
  btnCopyPack: $('btnCopyPack'), btnDownloadPack: $('btnDownloadPack'),
  modal: $('exportModal'), exTitle: $('exportTitle'), exStatus: $('exportStatus'),
  exBar: $('exportBar'), exDownload: $('exportDownload'), exClose: $('btnExportClose'),
  exCancel: $('btnExportCancel'), wordCount: $('wordCount'),
};

const state = { sb: null, playing: false, raf: 0, t0: 0, offset: 0, segKey: '', exporting: false, cancelled: false };

function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => els.toast.classList.remove('show'), 3400);
}

function formatOf() {
  const r = document.querySelector('input[name="fmt"]:checked');
  return r ? r.value : 'short';
}

function slug(s) {
  return String(s || 'stickman-story').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'stickman-story';
}

/* ---------------- storyboard ---------------- */

function build() {
  const text = els.story.value.trim();
  if (!text) { toast('Paste a story first — or tap one of the ready stories.'); els.story.focus(); return; }
  const sb = buildStoryboard(text, {
    format: formatOf(),
    title: els.title.value,
    heroColor: els.color.value,
  });
  if (!sb.scenes.length) { toast('That story came out empty — try a few full sentences.'); return; }
  state.sb = sb;
  stopPreview();
  sizeScreen();
  renderCast();
  renderBoard();
  drawFrame(els.screen.getContext('2d'), sb, buildTimeline(sb), 0);
  els.board.hidden = false;
  els.btnMp4.disabled = false;
  els.btnWebm.disabled = false;
  els.btnPlay.disabled = false;
  els.btnRestart.disabled = false;
  els.sceneInfo.textContent = `Storyboard ready — ${sb.scenes.length} scenes, ≈${Math.round(buildTimeline(sb).total)} seconds. Press Play, or Export.`;
  refreshPublish();
  els.board.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function sizeScreen() {
  const long = formatOf() === 'long';
  els.screen.width = long ? 960 : 540;
  els.screen.height = long ? 540 : 960;
}

function renderCast() {
  const sb = state.sb;
  els.castRow.innerHTML = '';
  for (const c of sb.characters) {
    const chip = document.createElement('span');
    chip.className = 'cast-chip';
    const dot = document.createElement('span');
    dot.className = 'cast-dot'; dot.style.background = c.color; dot.style.boxShadow = `0 0 8px ${c.color}`;
    chip.append(dot, document.createTextNode(c.name));
    els.castRow.appendChild(chip);
  }
  const note = document.createElement('span');
  note.className = 'small-note';
  note.textContent = 'Same colours in every scene — your characters stay consistent.';
  els.castRow.appendChild(note);
}

function updateMeta() {
  const sb = state.sb;
  const total = sb.scenes.reduce((a, s) => a + s.duration, 0);
  sb.totalDuration = +total.toFixed(1);
  els.boardMeta.textContent = `${sb.scenes.length} scenes · ≈${Math.round(total + 1.6)} seconds with the title card · ${sb.format === 'long' ? '16:9 long video' : '9:16 Short'}`;
}

function renderBoard() {
  const sb = state.sb;
  els.boardList.innerHTML = '';
  sb.scenes.forEach((scene, i) => {
    const card = document.createElement('article');
    card.className = 'scene-card';
    const cv = document.createElement('canvas');
    cv.width = sb.format === 'long' ? 384 : 216;
    cv.height = sb.format === 'long' ? 216 : 384;
    cv.className = 'scene-thumb';
    card.appendChild(cv);
    const body = document.createElement('div');
    body.className = 'scene-body';
    const head = document.createElement('div');
    head.className = 'scene-head';
    head.innerHTML = `<strong>Scene ${i + 1}</strong><span class="scene-dur">${scene.duration.toFixed(1)}s</span>`;
    const mv = document.createElement('div');
    mv.className = 'scene-move';
    const mkBtn = (label, fn, dis) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'icon-btn'; b.textContent = label; b.disabled = !!dis;
      b.addEventListener('click', fn); return b;
    };
    mv.append(
      mkBtn('↑', () => moveScene(i, -1), i === 0),
      mkBtn('↓', () => moveScene(i, 1), i === sb.scenes.length - 1),
      mkBtn('✕', () => { sb.scenes.splice(i, 1); afterEdit(true); }),
    );
    head.appendChild(mv);
    body.appendChild(head);
    const capL = document.createElement('label');
    capL.className = 'fld'; capL.append(document.createTextNode('Caption (big on-screen text)'));
    const cap = document.createElement('input');
    cap.type = 'text'; cap.value = scene.caption; cap.maxLength = 90;
    cap.addEventListener('input', () => { scene.caption = cap.value; refreshThumb(card, i); });
    capL.appendChild(cap); body.appendChild(capL);
    const narL = document.createElement('label');
    narL.className = 'fld'; narL.append(document.createTextNode('Story line (spoken + shown in preview)'));
    const nar = document.createElement('textarea');
    nar.rows = 2; nar.value = scene.narration;
    nar.addEventListener('input', () => {
      scene.narration = nar.value;
      scene.duration = sceneDuration(nar.value);
      head.querySelector('.scene-dur').textContent = scene.duration.toFixed(1) + 's';
      updateMeta();
    });
    narL.appendChild(nar); body.appendChild(narL);
    const row = document.createElement('div');
    row.className = 'scene-row';
    const mkSelect = (label, options, value, fn) => {
      const l = document.createElement('label');
      l.className = 'fld'; l.append(document.createTextNode(label));
      const sel = document.createElement('select');
      for (const o of options) {
        const op = document.createElement('option');
        op.value = o.id; op.textContent = o.label; sel.appendChild(op);
      }
      sel.value = value;
      sel.addEventListener('change', () => { fn(sel.value); refreshThumb(card, i); });
      l.appendChild(sel); return l;
    };
    row.append(
      mkSelect('Action', ACTIONS, scene.action, v => { scene.action = v; }),
      mkSelect('Place', STAGES, scene.stage, v => { scene.stage = v; }),
    );
    body.appendChild(row);
    const who = document.createElement('p');
    who.className = 'small-note';
    who.textContent = 'On stage: ' + scene.chars.join(', ');
    body.appendChild(who);
    card.appendChild(body);
    els.boardList.appendChild(card);
    drawThumb(cv, sb, i);
  });
  updateMeta();
}

let thumbTimer = 0;
function refreshThumb(card, i) {
  clearTimeout(thumbTimer);
  thumbTimer = setTimeout(() => {
    const cv = card.querySelector('canvas');
    if (cv && state.sb.scenes[i]) drawThumb(cv, state.sb, i);
  }, 220);
}
function moveScene(i, d) {
  const sb = state.sb, j = i + d;
  if (j < 0 || j >= sb.scenes.length) return;
  [sb.scenes[i], sb.scenes[j]] = [sb.scenes[j], sb.scenes[i]];
  afterEdit(true);
}
function afterEdit(rebuild) {
  stopPreview();
  refreshPublish();
  if (rebuild) renderBoard();
  updateMeta();
  if (state.sb.scenes.length) drawFrame(els.screen.getContext('2d'), state.sb, buildTimeline(state.sb), 0);
}


/* ---------------- script meter, draft, publish pack ---------------- */

const DRAFT_KEY = 'toonmint-draft-v1';

function refreshMeter() {
  if (!els.meter) return;
  const st = scriptStats(els.story.value, formatOf());
  els.meter.classList.toggle('good', st.verdict === 'good');
  const pct = st.words ? Math.min(100, Math.round(100 * st.words / st.hi)) : 0;
  els.meterBar.style.width = pct + '%';
  const fmtName = st.format === 'long' ? 'Long 16:9' : 'Short 9:16';
  const advice = st.verdict === 'empty'
    ? `Aim for ${st.lo}–${st.hi} words for a ${fmtName} video.`
    : st.verdict === 'short'
      ? `A little short for ${fmtName} — aim for ${st.lo}–${st.hi} words. Add a beat or two.`
      : st.verdict === 'long'
        ? `Long for ${fmtName} — scenes will be squeezed to fit. Trim towards ${st.lo}–${st.hi} words, or switch format.`
        : `Good length for ${fmtName}. Build the storyboard when ready.`;
  els.meterText.innerHTML = st.words
    ? `<strong>${st.words} words · ${st.sentences} scenes · ≈${st.seconds}s</strong> with the title card. ${advice}`
    : advice;
}

function saveDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      story: els.story.value, title: els.title.value, color: els.color.value,
      voice: els.voice.value, music: els.music.value, format: formatOf(),
    }));
    if (els.draftNote) els.draftNote.textContent = 'Draft saved on this device — it will be here when you come back.';
  } catch (e) { /* storage unavailable (private mode) — maker still works */ }
}
function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    return d && typeof d.story === 'string' && d.story.trim() ? d : null;
  } catch (e) { return null; }
}
function applyDraft(d) {
  els.story.value = d.story;
  if (d.title) els.title.value = d.title;
  if (d.color) els.color.value = d.color;
  if (d.voice !== undefined) els.voice.value = d.voice;
  if (d.music !== undefined) els.music.value = d.music;
  if (d.format) {
    const r = document.querySelector(`input[name="fmt"][value="${d.format}"]`);
    if (r) r.checked = true;
  }
}

function refreshPublish() {
  if (!els.publish || !state.sb || !state.sb.scenes.length) return;
  els.publish.hidden = false;
  els.publishText.value = buildPublishPack(state.sb, { music: !!els.music.value });
}

/* ---------------- preview ---------------- */

function speak(text) {
  if (!els.previewVoice.checked || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.04;
    speechSynthesis.speak(u);
  } catch (e) { /* device voice unavailable — captions still carry the story */ }
}
function stopSpeech() { try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {} }

function tick(now) {
  if (!state.playing) return;
  const sb = state.sb, tl = buildTimeline(sb);
  const t = state.offset + (now - state.t0) / 1000;
  if (t >= tl.total) { stopPreview(); drawFrame(els.screen.getContext('2d'), sb, tl, tl.total - 0.01); els.sceneInfo.textContent = 'Preview finished. Export when you are happy with it.'; return; }
  const seg = drawFrame(els.screen.getContext('2d'), sb, tl, t);
  const key = seg.kind + ':' + seg.index;
  if (key !== state.segKey) {
    state.segKey = key;
    if (seg.kind === 'scene') {
      els.sceneInfo.textContent = `Scene ${seg.index + 1} of ${sb.scenes.length} — ${sb.scenes[seg.index].caption}`;
      speak(sb.scenes[seg.index].narration);
    } else {
      els.sceneInfo.textContent = 'Title card';
      stopSpeech();
    }
  }
  state.raf = requestAnimationFrame(tick);
}
function playPreview() {
  if (!state.sb) return;
  if (state.playing) { // pause
    state.offset += (performance.now() - state.t0) / 1000;
    state.playing = false;
    cancelAnimationFrame(state.raf);
    try { speechSynthesis.pause(); } catch (e) {}
    els.btnPlay.textContent = '▶ Resume';
    return;
  }
  const tl = buildTimeline(state.sb);
  if (state.offset >= tl.total) state.offset = 0;
  state.playing = true;
  state.t0 = performance.now();
  state.segKey = '';
  try { speechSynthesis.resume(); } catch (e) {}
  els.btnPlay.textContent = '⏸ Pause';
  state.raf = requestAnimationFrame(tick);
}
function stopPreview() {
  state.playing = false;
  state.offset = 0;
  state.segKey = '';
  cancelAnimationFrame(state.raf);
  stopSpeech();
  els.btnPlay.textContent = '▶ Play preview';
}

/* ---------------- voiceover (relay) ---------------- */

function audioDuration(blob) {
  return new Promise(res => {
    const a = new Audio();
    const url = URL.createObjectURL(blob);
    a.preload = 'metadata';
    a.onloadedmetadata = () => { const d = a.duration; URL.revokeObjectURL(url); res(isFinite(d) && d > 0 ? d : 0); };
    a.onerror = () => { URL.revokeObjectURL(url); res(0); };
    a.src = url;
  });
}

async function fetchVoiceClips(sb, tl, onStep) {
  const voice = els.voice.value;
  const lang = voice.slice(0, 5);
  const clips = [];
  for (let i = 0; i < sb.scenes.length; i++) {
    const scene = sb.scenes[i];
    onStep(i + 1, sb.scenes.length);
    const resp = await fetch(RELAY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: scene.narration.slice(0, 1000), voice, lang, rate: '+0%', pitch: '+0Hz' }),
    });
    const ct = resp.headers.get('content-type') || '';
    if (!resp.ok || !ct.includes('audio')) throw new Error('relay did not return audio');
    const blob = await resp.blob();
    if (!blob.size) throw new Error('empty audio');
    const dur = await audioDuration(blob);
    clips.push({ start: tl.segments[i + 1].start, sceneDur: scene.duration, dur, blob });
  }
  return clips;
}

/* ---------------- export ---------------- */

function setExStatus(msg, frac) {
  els.exStatus.textContent = msg;
  if (typeof frac === 'number') els.exBar.style.width = Math.round(frac * 100) + '%';
}

async function buildAudioTrack(kind, sb, tl, voiceMode, voiceClips) {
  const inputs = [], filters = [];
  const parts = [];
  let idx = 0;
  if (voiceMode === 'relay' && voiceClips) {
    const labels = [];
    for (let i = 0; i < voiceClips.length; i++) {
      const clip = voiceClips[i];
      await FF.writeFile(`v${i}.mp3`, new Uint8Array(await clip.blob.arrayBuffer()));
      inputs.push('-i', `v${i}.mp3`);
      const atempo = clip.dur > clip.sceneDur + 0.05 ? Math.min(1.3, clip.dur / clip.sceneDur) : 1;
      const ms = Math.round(clip.start * 1000);
      filters.push(`[${idx}:a]atempo=${atempo.toFixed(3)},adelay=${ms}|${ms}[a${i}]`);
      labels.push(`[a${i}]`);
      idx++;
    }
    filters.push(`${labels.join('')}amix=inputs=${labels.length}:duration=longest:normalize=0,atrim=0:${tl.total.toFixed(2)}[voice]`);
    parts.push('voice');
  } else if (voiceMode === 'own') {
    const file = els.ownVoice.files[0];
    const ext = (file.name.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
    await FF.writeFile('ownvoice.' + ext, new Uint8Array(await file.arrayBuffer()));
    inputs.push('-i', 'ownvoice.' + ext);
    filters.push(`[${idx}:a]apad,atrim=0:${tl.total.toFixed(2)}[voice]`);
    parts.push('voice');
    idx++;
  }
  const musicPath = els.music.value;
  if (musicPath) {
    const resp = await fetch(musicPath);
    await FF.writeFile('music.mp3', new Uint8Array(await resp.arrayBuffer()));
    inputs.push('-stream_loop', '-1', '-i', 'music.mp3');
    filters.push(`[${idx}:a]volume=${parts.length ? '0.30' : '0.85'},atrim=0:${tl.total.toFixed(2)}[mus]`);
    parts.push('mus');
    idx++;
  }
  if (!parts.length) return null;
  let filter = filters.join(';');
  if (parts.length === 2) filter += ';[voice][mus]amix=inputs=2:duration=first:normalize=0[aout]';
  else filter = filter.replace(/\[(voice|mus)\](?![a-z])/, '[aout]');
  const out = kind === 'mp4' ? 'mix.m4a' : 'mix.opus';
  const codec = kind === 'mp4' ? ['-c:a', 'aac', '-b:a', '128k'] : ['-c:a', 'libopus', '-b:a', '96k'];
  await FF.exec([...inputs, '-filter_complex', filter, '-map', '[aout]', ...codec, '-y', out]);
  return out;
}

async function exportVideo(kind) {
  if (!state.sb || state.exporting) return;
  const sb = state.sb, tl = buildTimeline(sb);
  state.exporting = true;
  state.cancelled = false;
  els.modal.classList.add('open');
  els.exDownload.style.display = 'none';
  els.exClose.style.display = 'none';
  els.exCancel.style.display = '';
  els.exTitle.textContent = kind === 'mp4' ? 'Making your MP4…' : 'Making your WebM…';
  setExStatus('Starting…', 0.01);
  els.voiceNotice.hidden = true;

  const ext = kind; // 'mp4' | 'webm'
  try {
    /* 1 — voiceover first (so a failure is known before the long render) */
    let voiceMode = 'none', voiceClips = null, voiceFailed = false;
    if (els.ownVoice.files && els.ownVoice.files[0]) voiceMode = 'own';
    else if (els.voice.value) {
      try {
        voiceClips = await fetchVoiceClips(sb, tl, (n, tot) => setExStatus(`Recording the voiceover — line ${n} of ${tot}…`, 0.02 + 0.08 * (n / tot)));
        voiceMode = 'relay';
      } catch (e) { voiceFailed = true; }
    }
    if (state.cancelled) throw new Error('cancelled');

    /* 2 — render frames, one segment per scene, then join */
    setExStatus('Loading the video engine (one-time download)…', 0.1);
    await FF.loadEngine();
    const long = sb.format === 'long';
    const cv = document.createElement('canvas');
    cv.width = long ? 1920 : 1080;
    cv.height = long ? 1080 : 1920;
    const cx = cv.getContext('2d');
    const segNames = [];
    const totalFrames = Math.max(1, Math.round(tl.total * FPS));
    let doneFrames = 0;
    for (let si = 0; si < tl.segments.length; si++) {
      if (state.cancelled) throw new Error('cancelled');
      const seg = tl.segments[si];
      const frames = Math.max(1, Math.round(seg.dur * FPS));
      for (let f = 0; f < frames; f++) {
        drawFrame(cx, sb, tl, seg.start + f / FPS);
        const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
        await FF.writeFile(`s${si}f${String(f).padStart(4, '0')}.jpg`, new Uint8Array(await blob.arrayBuffer()));
      }
      const segName = `seg${si}.${ext}`;
      const vArgs = kind === 'mp4'
        ? ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p']
        : ['-c:v', 'libvpx', '-b:v', '2600k', '-pix_fmt', 'yuv420p'];
      try {
        await FF.exec(['-framerate', String(FPS), '-i', `s${si}f%04d.jpg`, ...vArgs, '-r', String(FPS), '-y', segName]);
      } catch (e) {
        if (kind !== 'mp4') throw e;
        await FF.exec(['-framerate', String(FPS), '-i', `s${si}f%04d.jpg`, '-c:v', 'mpeg4', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-y', segName]);
      }
      for (let f = 0; f < frames; f++) { try { await FF.deleteFile(`s${si}f${String(f).padStart(4, '0')}.jpg`); } catch (e) {} }
      segNames.push(segName);
      doneFrames += frames;
      setExStatus(`Animating scene ${si + 1} of ${tl.segments.length}…`, 0.12 + 0.58 * (doneFrames / totalFrames));
    }
    await FF.writeFile('list.txt', new TextEncoder().encode(segNames.map(n => `file '${n}'`).join('\n')));
    await FF.exec(['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', '-y', 'video.' + ext]);
    setExStatus('Adding sound…', 0.78);

    /* 3 — audio: voice + music bed */
    let audioName = null, audioFailed = false;
    try { audioName = await buildAudioTrack(kind, sb, tl, voiceMode, voiceClips); }
    catch (e) { audioName = null; }
    if (!audioName && (voiceMode !== 'none' || els.music.value)) {
      audioFailed = true;
      if (voiceMode !== 'none') voiceFailed = true;
    }
    if (state.cancelled) throw new Error('cancelled');

    /* 4 — final mux */
    const outName = 'toonmint.' + ext;
    if (audioName) {
      const args = ['-i', 'video.' + ext, '-i', audioName, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
        '-c:a', kind === 'mp4' ? 'aac' : 'libopus', '-b:a', '128k', '-shortest'];
      if (kind === 'mp4') args.push('-movflags', '+faststart');
      args.push('-y', outName);
      await FF.exec(args);
    } else if (kind === 'mp4') {
      await FF.exec(['-i', 'video.' + ext, '-c', 'copy', '-movflags', '+faststart', '-y', outName]);
    } else {
      await FF.exec(['-i', 'video.' + ext, '-c', 'copy', '-y', outName]);
    }
    setExStatus('Finishing…', 0.97);
    const data = await FF.readFile(outName);
    const blob = new Blob([data.buffer], { type: kind === 'mp4' ? 'video/mp4' : 'video/webm' });
    const url = URL.createObjectURL(blob);
    els.exDownload.href = url;
    els.exDownload.download = slug(sb.title) + '.' + ext;
    els.exDownload.style.display = '';
    els.exClose.style.display = '';
    els.exCancel.style.display = 'none';
    const soundNote = audioFailed && voiceMode === 'none'
      ? 'silent this time — the music track could not be added; the captions carry the story'
      : voiceMode === 'relay' && !audioFailed
        ? 'with the generated voiceover, music and captions'
        : voiceMode === 'own' && !audioFailed
          ? 'with your own voice recording, music and captions'
          : voiceFailed
            ? 'with music and captions — the voice service was unreachable, so no voiceover is in this file'
            : 'with music and captions (no voiceover selected)';
    setExStatus(`Done — your video is ready, ${soundNote}.`, 1);
    els.exTitle.textContent = 'Your video is ready';
    if (voiceFailed) {
      els.voiceNotice.textContent = 'The voice service was unreachable during that export, so the file has music and captions but no voiceover. Nothing is wrong with your story — try the export again when you are back online, or add your own voice recording above.';
      els.voiceNotice.hidden = false;
    }
    toast('Video ready — tap Download in the export window.');
  } catch (e) {
    if (String(e && e.message).includes('cancelled') || state.cancelled) {
      setExStatus('Export cancelled. Your storyboard is untouched — export again any time.', 0);
      els.exTitle.textContent = 'Export cancelled';
    } else {
      setExStatus('Something went wrong while rendering (' + (e && e.message ? e.message : 'unknown error') + '). Your storyboard is safe — try again, or try the other format.', 0);
      els.exTitle.textContent = 'Export hit a problem';
    }
    els.exClose.style.display = '';
    els.exCancel.style.display = 'none';
  } finally {
    state.exporting = false;
  }
}

/* ---------------- wiring ---------------- */

els.btnBuild.addEventListener('click', build);
els.btnPlay.addEventListener('click', playPreview);
els.btnRestart.addEventListener('click', () => { stopPreview(); if (state.sb) drawFrame(els.screen.getContext('2d'), state.sb, buildTimeline(state.sb), 0); });
els.btnMp4.addEventListener('click', () => exportVideo('mp4'));
els.btnWebm.addEventListener('click', () => exportVideo('webm'));
els.exCancel.addEventListener('click', () => { state.cancelled = true; FF.cancelCurrent(); });
els.exClose.addEventListener('click', () => els.modal.classList.remove('open'));
els.story.addEventListener('input', () => {
  const w = els.story.value.trim().split(/\s+/).filter(Boolean).length;
  els.wordCount.textContent = els.story.value.trim() ? `${w} words` : '';
  refreshMeter();
  saveDraft();
});
[els.title, els.voice].forEach(el => el.addEventListener('input', saveDraft));
els.music.addEventListener('change', () => { saveDraft(); refreshPublish(); });
if (els.btnClearDraft) els.btnClearDraft.addEventListener('click', () => {
  try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
  if (els.draftNote) els.draftNote.textContent = 'Saved draft forgotten. Your text above is untouched until you leave.';
  toast('Saved draft forgotten.');
});
if (els.btnCopyPack) els.btnCopyPack.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(els.publishText.value); toast('Publish pack copied.'); }
  catch (e) { els.publishText.select(); toast('Select the text and copy it manually.'); }
});
if (els.btnDownloadPack) els.btnDownloadPack.addEventListener('click', () => {
  const blob = new Blob([els.publishText.value], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = slug(state.sb ? state.sb.title : 'toonmint') + '-publish-pack.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});
document.querySelectorAll('[data-example]').forEach(btn => {
  btn.addEventListener('click', () => {
    const ex = EXAMPLES.find(e => e.id === btn.getAttribute('data-example'));
    if (!ex) return;
    els.story.value = ex.story;
    els.title.value = ex.title;
    els.story.dispatchEvent(new Event('input'));
    build();
  });
});
document.querySelectorAll('input[name="fmt"]').forEach(r => {
  r.addEventListener('change', () => { refreshMeter(); saveDraft(); if (els.story.value.trim()) build(); });
});
els.color.addEventListener('change', () => { saveDraft(); if (els.story.value.trim()) build(); });

/* First paint: load the prison-escape story and build it, so the maker
   is alive the moment the page opens. */
(function init() {
  const params = new URLSearchParams(location.search);
  const wanted = EXAMPLES.find(e => e.id === params.get('example'));
  const draft = wanted ? null : loadDraft();
  if (params.get('format') === 'long' || params.get('format') === 'short') {
    const r = document.querySelector(`input[name="fmt"][value="${params.get('format')}"]`);
    if (r) r.checked = true;
  }
  if (wanted) {
    els.story.value = wanted.story;
    els.title.value = wanted.title;
  } else if (draft) {
    applyDraft(draft);
  } else {
    const ex = EXAMPLES[0];
    els.story.value = ex.story;
    els.title.value = ex.title;
  }
  els.story.dispatchEvent(new Event('input'));
  if (draft && els.draftNote) els.draftNote.textContent = 'Welcome back — your saved draft was restored from this device.';
  build();
  if (!wanted) {
    els.board.hidden = true; // keep the page top clean; cards appear on Build
    window.scrollTo(0, 0);
  }
})();

/* Test hooks (used by tools/render-proof.mjs; harmless in production). */
window.ToonMint = {
  build, exportVideo, buildTimeline,
  get storyboard() { return state.sb; },
  drawAt(t) { if (state.sb) return drawFrame(els.screen.getContext('2d'), state.sb, buildTimeline(state.sb), t); },
};
