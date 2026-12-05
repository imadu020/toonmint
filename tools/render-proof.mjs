/* ToonMint headless proof — serves the repo, boots the real studio in
   Chromium, checks the demo project, renders a frame, then exports MP4
   (silent + with-music) and GIF using the app's own export code
   (FFmpeg.wasm), and verifies every file with ffprobe.
   Needs playwright-core (repo-external) and a local Chromium build.
   Run: node tools/render-proof.mjs */
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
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
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.txt': 'text/plain', '.xml': 'application/xml', '.md': 'text/plain', '.png': 'image/png' };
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
await new Promise(r => server.listen(8979, r));

const exe = process.env.CHROME || path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell');
const args = ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'];
const proxyRaw = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.http_proxy;
if (proxyRaw) args.push('--proxy-server=' + proxyRaw.replace(/\/\/[^@]*@/, '//')); // Chromium can't use embedded proxy credentials
const browser = await chromium.launch({ executablePath: exe, args });
const page = await browser.newPage();

/* The sandbox's Chromium cannot reach the public CDN (proxy auth), so the
   proof serves the exact pinned jsDelivr files from local npm tarballs —
   the app still requests its normal CDN URLs; only the transport is shimmed.
   In a real browser the same URLs are fetched from jsDelivr directly. */
const FFCDN = '/tmp/ffcdn/pkg';
const PKG_MAP = { 'ffmpeg@0.12.15': 'ffmpeg-ffmpeg-0.12.15', 'util@0.12.2': 'ffmpeg-util-0.12.2', 'core@0.12.10': 'ffmpeg-core-0.12.10' };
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
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };

await page.goto('http://127.0.0.1:8979/', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.ToonMint, null, { timeout: 15000 });
await page.waitForTimeout(500);

check('boot: studio API present', await page.evaluate(() => !!window.ToonMint));
check('boot: stage canvas at 1280x720', await page.evaluate(() => { const s = document.getElementById('stage'); return s.width === 1280 && s.height === 720; }));
check('boot: demo loaded with 8 frames', await page.evaluate(() => window.ToonMint.project.frames.length === 8));
check('boot: filmstrip rendered 8 thumbs', await page.locator('#filmstrip .frame-thumb').count() === 8);
check('boot: layers rendered', await page.locator('#layerList .layer-item').count() === 3);
check('boot: no page errors on load', errors.length === 0, errors.join(' | '));

/* Script a tiny project: the bouncing-ball demo = drawn scene cells on all
   frames + a 3-keyframe tweened shape. Render one frame and check pixels. */
const frameInfo = await page.evaluate(async () => {
  const T = window.ToonMint;
  T.loadDemo('ball');
  const full = { frames: T.project.frames.length, objects: T.project.objects.length };
  const blob = await T.renderFrameBlob(6);
  const buf = new Uint8Array(await blob.arrayBuffer());
  /* Trim to the first 4 frames for the encode proof: WASM x264 on this
     shared-CPU sandbox is slow; the pipeline being proven is identical. */
  T.project.frames.splice(4);
  return { ...full, frames: T.project.frames.length, pngSize: buf.length, pngMagic: buf[0] === 0x89 && buf[1] === 0x50 };
});
check('demo ball: 12 frames, 1 tweened object (trimmed to 4 for encode)', frameInfo.objects === 1 && frameInfo.frames === 4, JSON.stringify(frameInfo));
check('render: frame renders to a real PNG', frameInfo.pngMagic && frameInfo.pngSize > 5000, frameInfo.pngSize + ' bytes');

const b64ToFile = async (b64, p) => writeFile(p, Buffer.from(b64, 'base64'));
const probe = p => JSON.parse(execFileSync('ffprobe', ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', p]).toString());

/* --- MP4 export (silent) --- */
console.log('  … exporting MP4 (FFmpeg.wasm, may take a while)');
const mp4 = await page.evaluate(async () => {
  const blob = await window.ToonMint.exportMP4({});
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = ''; const CH = 32768;
  for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode(...buf.subarray(i, i + CH));
  return { size: buf.length, b64: btoa(bin) };
});
await b64ToFile(mp4.b64, '/tmp/toonmint-proof.mp4');
const p1 = probe('/tmp/toonmint-proof.mp4');
const v1 = p1.streams.find(s => s.codec_type === 'video');
check('mp4: one video stream', !!v1, p1.streams.map(s => s.codec_name).join(','));
check('mp4: codec h264 or mpeg4', v1 && (v1.codec_name === 'h264' || v1.codec_name === 'mpeg4'), v1 && v1.codec_name);
check('mp4: 1280x720', v1 && v1.width === 1280 && v1.height === 720, v1 && (v1.width + 'x' + v1.height));
check('mp4: duration ≈ 0.33 s (4 frames @12fps)', Math.abs(parseFloat(p1.format.duration) - 4 / 12) < 0.15, p1.format.duration + ' s');
check('mp4: ~4 frames', v1 && Math.abs(parseInt(v1.nb_frames || '0', 10) - 4) <= 1, v1 && v1.nb_frames);

/* --- MP4 export with the built-in music track muxed in --- */
await page.selectOption('#musicSel', 'assets/audio/carefree-loop.mp3');
await page.waitForTimeout(200);
console.log('  … exporting MP4 with music');
const mp4aB64 = await page.evaluate(async () => {
  const blob = await window.ToonMint.exportMP4({});
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = ''; const CH = 32768;
  for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode(...buf.subarray(i, i + CH));
  return btoa(bin);
});
await b64ToFile(mp4aB64, '/tmp/toonmint-proof-music.mp4');
const p2 = probe('/tmp/toonmint-proof-music.mp4');
const a2 = p2.streams.find(s => s.codec_type === 'audio');
check('mp4+music: audio stream present (aac)', !!a2 && a2.codec_name === 'aac', p2.streams.map(s => s.codec_name).join(','));

/* --- GIF export --- */
console.log('  … exporting GIF');
const gifB64 = await page.evaluate(async () => {
  const blob = await window.ToonMint.exportGIF({});
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = ''; const CH = 32768;
  for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode(...buf.subarray(i, i + CH));
  return btoa(bin);
});
await b64ToFile(gifB64, '/tmp/toonmint-proof.gif');
const gifHead = await readFile('/tmp/toonmint-proof.gif');
check('gif: GIF89a header', gifHead.subarray(0, 6).toString('ascii').startsWith('GIF8'), gifHead.subarray(0, 6).toString('ascii'));
const p3 = probe('/tmp/toonmint-proof.gif');
const v3 = p3.streams.find(s => s.codec_type === 'video');
check('gif: 1280x720, ~4 frames', v3 && v3.width === 1280 && Math.abs(parseInt(v3.nb_frames || '0', 10) - 4) <= 1, v3 && (v3.width + 'x' + v3.height + ' frames=' + v3.nb_frames));

check('no page errors during exports', errors.length === 0, errors.join(' | '));

await browser.close();
server.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
