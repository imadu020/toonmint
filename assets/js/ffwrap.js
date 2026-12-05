/* ToonMint FFmpeg.wasm wrapper (same pattern as the fleet's CutMint).
   The engine (~32 MB) loads LAZILY from the pinned jsDelivr CDN only when
   an export needs it. The studio itself works fully without it. */
const CDN = 'https://cdn.jsdelivr.net/npm';
export const FF_VERSIONS = { ffmpeg: '0.12.15', util: '0.12.2', core: '0.12.10' };

let ff = null, loadPromise = null, cancelled = false;

export function engineReady() { return !!ff; }
export function cancelCurrent() {
  cancelled = true;
  if (ff) { try { ff.terminate(); } catch (e) {} ff = null; loadPromise = null; }
}

export async function loadEngine(onProgress) {
  if (ff) return ff;
  if (loadPromise) return loadPromise;
  cancelled = false;
  loadPromise = (async () => {
    const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
      import(/* @vite-ignore */ `${CDN}/@ffmpeg/ffmpeg@${FF_VERSIONS.ffmpeg}/dist/esm/index.js`),
      import(/* @vite-ignore */ `${CDN}/@ffmpeg/util@${FF_VERSIONS.util}/dist/esm/index.js`)
    ]);
    const inst = new FFmpeg();
    if (onProgress) inst.on('progress', onProgress);
    const baseC = `${CDN}/@ffmpeg/core@${FF_VERSIONS.core}/dist/esm`;
    await inst.load({
      /* The class worker is vendored same-origin (assets/js/ffworker/):
         @ffmpeg/ffmpeg's ESM worker.js uses RELATIVE imports, which cannot
         resolve inside a blob: module worker — a blob classWorkerURL leaves
         the worker dead on arrival and load() never resolves (proven
         headlessly). A real same-origin URL makes its imports resolve.
         The core has no relative imports, so blob URLs are fine for it. */
      classWorkerURL: new URL('./ffworker/worker.js', import.meta.url).href,
      coreURL: await toBlobURL(`${baseC}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${baseC}/ffmpeg-core.wasm`, 'application/wasm')
    });
    if (cancelled) { try { inst.terminate(); } catch (e) {} throw new Error('cancelled'); }
    ff = inst;
    return ff;
  })();
  try { return await loadPromise; }
  catch (e) { loadPromise = null; throw e; }
}

export async function exec(args, onProgress) {
  const inst = await loadEngine();
  let handler = null;
  if (onProgress) { handler = e => onProgress(e); inst.on('progress', handler); }
  let code;
  try { code = await inst.exec(args); }
  finally { if (handler) { try { inst.off('progress', handler); } catch (e) {} } }
  if (cancelled) throw new Error('cancelled');
  if (code !== 0) throw new Error('FFmpeg failed (code ' + code + ')');
  return code;
}
export async function writeFile(name, data) { const inst = await loadEngine(); return inst.writeFile(name, data); }
export async function readFile(name) { const inst = await loadEngine(); return inst.readFile(name); }
export async function deleteFile(name) { const inst = await loadEngine(); try { return await inst.deleteFile(name); } catch (e) { return false; } }
