/* ToonMint headless proof — serves the repo, boots the real maker in
   Chromium, walks the stranger journey (story → storyboard → preview),
   then exports the prison-escape example to MP4 using the app's own code
   and verifies the file with ffprobe + frame grabs.
   Voice: requests to the tts relay are answered by route shim with REAL
   Edge-voice MP3s generated beforehand through the relay Worker's own
   handler (~/workspace/tts-relay/gen-toonmint-proof.mjs) — the same code
   and voices the deployed relay will serve. Only the transport differs.
   A second run with the relay unreachable proves the honest fallback.
   Needs playwright-core + a local Chromium build + /tmp/ffcdn packages.
   Run: node tools/render-proof.mjs */
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch (e) {
  const req = createRequire('/tmp/sm-net/package.json');
  ({ chromium } = req('playwright-core'));
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = '/tmp/toonmint-proof';
await mkdir(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.txt': 'text/plain', '.xml': 'text/xml', '.md': 'text/plain', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) { res.writeHead(404); res.end('nf'); }
});
await new Promise(r => server.listen(8983, r));

const exe = process.env.CHROME || path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell');
const args = ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'];
const proxyRaw = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.http_proxy;
if (proxyRaw) args.push('--proxy-server=' + proxyRaw.replace(/\/\/[^@]*@/, '//'));
const browser = await chromium.launch({ executablePath: exe, args });

const FFCDN = '/tmp/ffcdn/pkg';
const PKG_MAP = { 'ffmpeg@0.12.15': 'ffmpeg-ffmpeg-0.12.15', 'util@0.12.2': 'ffmpeg-util-0.12.2', 'core@0.12.10': 'ffmpeg-core-0.12.10' };
async function shimFFmpeg(page) {
  await page.route('https://cdn.jsdelivr.net/npm/@ffmpeg/**', async route => {
    try {
      const u = new URL(route.request().url());
      const rest = decodeURIComponent(u.pathname).replace('/npm/@ffmpeg/', '');
      const slash = rest.indexOf('/');
      const dir = PKG_MAP[rest.slice(0, slash)];
      if (!dir) throw new Error('unmapped ' + rest);
      const file = path.join(FFCDN, dir, rest.slice(slash + 1));
      const data = await readFile(file);
      await route.fulfill({ status: 200, contentType: file.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', body: data });
    } catch (e) { await route.abort(); }
  });
}

const results = [];
const check = (name, ok, extra = '') => { results.push([name, ok, extra]); console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra ? ' — ' + extra : '')); };

/* ---------- voice fixtures ---------- */
const manifestPath = '/tmp/voice-proof/manifest.json';
const haveVoice = existsSync(manifestPath);
const manifest = haveVoice ? JSON.parse(await readFile(manifestPath, 'utf8')) : {};
console.log('voice fixtures:', haveVoice ? Object.keys(manifest).length + ' real MP3s' : 'NONE — voice leg will be reported as not proven');

/* ---------- desktop journey + full export ---------- */
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
page.on('pageerror', e => console.log('PAGE ERROR:', e.message));
await shimFFmpeg(page);
const relayRequests = [];
await page.route('https://tts-relay.scholarpath.workers.dev/**', async route => {
  try {
    const body = route.request().postDataJSON();
    relayRequests.push(body);
    const file = manifest[body.text];
    if (!file) throw new Error('no fixture for: ' + body.text);
    const data = await readFile(file);
    await route.fulfill({ status: 200, contentType: 'audio/mpeg', body: data });
  } catch (e) { await route.abort(); }
});
await page.goto('http://localhost:8983/', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.ToonMint && window.ToonMint.storyboard, null, { timeout: 20000 });
const sbInfo = await page.evaluate(() => {
  const sb = window.ToonMint.storyboard;
  return { scenes: sb.scenes.length, chars: sb.characters.map(c => c.name), total: window.ToonMint.buildTimeline(sb).total,
    actions: sb.scenes.map(s => s.action), stages: sb.scenes.map(s => s.stage) };
});
check('auto-built storyboard from the loaded example', sbInfo.scenes === 11, sbInfo.scenes + ' scenes');
check('cast detected: Arman is the hero', sbInfo.chars[0] === 'Arman', sbInfo.chars.join(','));
check('escape arc present (dig + swim + celebrate)', sbInfo.actions.includes('dig') && sbInfo.actions.includes('swim') && sbInfo.actions[sbInfo.actions.length - 1] === 'celebrate', sbInfo.actions.join('>'));
const cardCount = await page.locator('.scene-card').count();
await page.evaluate(() => document.getElementById('boardSection').hidden = false);
check('one storyboard card per scene', cardCount === 11, cardCount + ' cards');
const thumbPixels = await page.evaluate(() => {
  const cv = document.querySelector('.scene-card canvas');
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  let lit = 0; for (let i = 0; i < d.length; i += 401) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
  return lit;
});
check('storyboard thumbnails are really drawn (not blank)', thumbPixels > 40, thumbPixels + ' lit samples');
await page.screenshot({ path: OUT + '/desktop-top.png' });
await page.locator('#maker').scrollIntoViewIfNeeded();
await page.screenshot({ path: OUT + '/desktop-maker.png' });

/* preview: play and grab a mid-scene frame */
await page.click('#btnPlay');
await page.waitForTimeout(4200);
await page.screenshot({ path: OUT + '/desktop-preview-playing.png' });
const sceneInfo = await page.textContent('#sceneInfo');
check('preview advances into scene 1 with caption info', /Scene 1 of 11/.test(sceneInfo || ''), (sceneInfo || '').trim());
await page.click('#btnPlay'); // pause

/* export the full example to MP4 */
console.log('exporting MP4 (full example — this takes minutes)…');
await page.evaluate(() => { window.ToonMint.exportVideo('mp4'); });
await page.waitForFunction(() => {
  const a = document.getElementById('exportDownload');
  return a && a.style.display !== 'none' && a.href.startsWith('blob:');
}, null, { timeout: 1500000 });
const exStatus = await page.textContent('#exportStatus');
check('export completed with a download', /Done/.test(exStatus || ''), (exStatus || '').trim().slice(0, 140));
check('export claims the generated voiceover', /generated voiceover/.test(exStatus || ''), '');
check('one relay request per scene, Aria voice', relayRequests.length === 11 && relayRequests.every(r => r.voice === 'en-US-AriaNeural'), relayRequests.length + ' requests');
const dlPromise = page.waitForEvent('download', { timeout: 30000 });
await page.click('#exportDownload');
const dl = await dlPromise;
const mp4Path = OUT + '/escape.mp4';
await dl.saveAs(mp4Path);
await page.click('#btnExportClose');

const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', mp4Path]).toString());
const vStream = probe.streams.find(s => s.codec_type === 'video');
const aStream = probe.streams.find(s => s.codec_type === 'audio');
check('MP4 video stream is H.264 1080×1920', vStream && vStream.codec_name === 'h264' && vStream.width === 1080 && vStream.height === 1920, vStream ? `${vStream.codec_name} ${vStream.width}×${vStream.height}` : 'no video');
check('MP4 has an AAC audio stream (voice + music)', !!aStream && aStream.codec_name === 'aac', aStream ? aStream.codec_name : 'none');
const dur = parseFloat(probe.format.duration);
check('MP4 duration matches the storyboard (±3s)', Math.abs(dur - sbInfo.total) <= 3, `file ${dur.toFixed(1)}s vs storyboard ${sbInfo.total.toFixed(1)}s`);

/* frame grabs vs storyboard */
const grab = (t, name) => execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4Path, '-frames:v', '1', '-y', OUT + '/' + name]);
grab(0.8, 'f-title.png');
grab(sbInfo.total * 0.30, 'f-dig.png');
grab(sbInfo.total * 0.78, 'f-swim.png');
grab(sbInfo.total - 1.2, 'f-final.png');
check('frame grabs extracted', ['f-title.png', 'f-dig.png', 'f-swim.png', 'f-final.png'].every(f => existsSync(OUT + '/' + f)));

/* audio evidence: voice window (scene 1) should be louder than the
   music-only title window, because voice is mixed at full level over a
   0.30-volume music bed. */
function rmsDb(file, ss, t) {
  const r = spawnSync('ffmpeg', ['-ss', String(ss), '-t', String(t), '-i', file, '-af', 'astats=metadata=1', '-f', 'null', '-'], { encoding: 'utf8' });
  const out = (r.stderr || '') + (r.stdout || '');
  const matches = [...out.matchAll(/RMS level dB:\s*(-?[\d.]+|-inf)/g)];
  const m = matches.length ? matches[matches.length - 1][1] : null;
  return m === null || m === '-inf' ? NaN : parseFloat(m);
}
try {
  const musicOnly = rmsDb(mp4Path, 0.15, 1.3);
  const voiceWin = rmsDb(mp4Path, 2.2, 3.2);
  check('voice window is louder than music-only title window', voiceWin > musicOnly + 2, `voice ${voiceWin} dB vs music-only ${musicOnly} dB`);
} catch (e) { check('audio RMS comparison ran', false, e.message.slice(0, 120)); }

/* ---------- mobile journey ---------- */
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const mpage = await mctx.newPage();
await shimFFmpeg(mpage);
await mpage.goto('http://localhost:8983/', { waitUntil: 'networkidle' });
await mpage.waitForFunction(() => window.ToonMint && window.ToonMint.storyboard, null, { timeout: 20000 });
const overflow = await mpage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('mobile 390px: no horizontal overflow', overflow <= 0, 'overflow ' + overflow + 'px');
await mpage.tap('[data-example="island"]');
await mpage.waitForTimeout(600);
const mScenes = await mpage.evaluate(() => window.ToonMint.storyboard.scenes.length);
check('mobile: tapping a ready story rebuilds the storyboard', mScenes === 11, mScenes + ' scenes');
await mpage.screenshot({ path: OUT + '/mobile-maker.png' });

/* ---------- fallback: relay unreachable ---------- */
const fctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
const fpage = await fctx.newPage();
await shimFFmpeg(fpage);
await fpage.route('https://tts-relay.scholarpath.workers.dev/**', route => route.abort());
await fpage.goto('http://localhost:8983/', { waitUntil: 'networkidle' });
await fpage.waitForFunction(() => window.ToonMint && window.ToonMint.storyboard, null, { timeout: 20000 });
await fpage.fill('#storyInput', 'Tom was locked in a dark room. He pushed the door with all his strength. The door flew open and Tom ran into the sun.');
await fpage.click('#btnBuild');
await fpage.waitForTimeout(400);
const fScenes = await fpage.evaluate(() => window.ToonMint.storyboard.scenes.length);
check('fallback run: custom 3-sentence story builds 3 scenes', fScenes === 3, fScenes + ' scenes');
await fpage.evaluate(() => { window.ToonMint.exportVideo('mp4'); });
await fpage.waitForFunction(() => {
  const a = document.getElementById('exportDownload');
  return a && a.style.display !== 'none' && a.href.startsWith('blob:');
}, null, { timeout: 600000 });
const fStatus = await fpage.textContent('#exportStatus');
check('fallback export still finishes (no dead button)', /Done/.test(fStatus || ''), (fStatus || '').trim().slice(0, 120));
check('fallback export states there is NO voiceover in the file', /no voiceover is in this file/.test(fStatus || ''), '');
const noticeVisible = await fpage.evaluate(() => { const n = document.getElementById('voiceNotice'); return !n.hidden && /voice service was unreachable/i.test(n.textContent); });
check('fallback shows the honest voice notice on the page', noticeVisible);
const fDlPromise = fpage.waitForEvent('download', { timeout: 30000 });
await fpage.click('#exportDownload');
const fDl = await fDlPromise;
const fPath = OUT + '/fallback.mp4';
await fDl.saveAs(fPath);
const fProbe = JSON.parse(execFileSync('ffprobe', ['-v', 'quiet', '-print_format', 'json', '-show_streams', fPath]).toString());
check('fallback MP4 still carries the music track', fProbe.streams.some(s => s.codec_type === 'audio'), fProbe.streams.map(s => s.codec_type).join(','));

await browser.close();
server.close();
const failed = results.filter(r => !r[1]);
console.log(`\n${results.length - failed.length}/${results.length} checks passed. Artifacts in ${OUT}`);
process.exit(failed.length ? 1 : 0);
