/* ToonMint project library — pure logic for the visitor's saved projects.
   No DOM, no IndexedDB here: the studio stores one payload per project
   under projectKey(id) and the index (array of metas) under INDEX_KEY.
   Everything lives in the visitor's own browser storage — projects are
   saved on this device only and are never uploaded. */

/* Storage keys (IndexedDB 'kv' store, shared with the legacy autosave). */
export const INDEX_KEY = 'projects-index-v2';
export const LEGACY_KEY = 'project-v1'; // pre-library single-project autosave
export const SCENE_LIB_KEY = 'scene-library-v1'; // reusable scenes, shared across projects
export const projectKey = id => 'proj:' + id;

/* One index entry: just enough to render the "My Projects" list without
   loading the (potentially large) payload. */
export function makeMeta(id, project, now) {
  return {
    id,
    name: (project && project.name) || 'Untitled animation',
    frames: project && Array.isArray(project.frames) ? project.frames.length : 0,
    preset: (project && project.preset) || '16:9',
    updatedAt: now,
  };
}

/* Newest first. Returns a new array; never mutates the input. */
export function sortIndex(index) {
  return [...(index || [])].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

/* Insert or replace the meta for its id, keeping newest-first order. */
export function upsertMeta(index, meta) {
  const rest = (index || []).filter(m => m.id !== meta.id);
  return sortIndex([meta, ...rest]);
}

export function removeMeta(index, id) {
  return (index || []).filter(m => m.id !== id);
}

export function findMeta(index, id) {
  return (index || []).find(m => m.id === id) || null;
}

/* Turn a legacy single-project autosave payload ({ project, cellData,
   audioFileBlob }) into a library entry, or null when there is nothing
   worth migrating. `id` is supplied by the caller (the studio's uid). */
export function migrateLegacy(legacy, id, now) {
  if (!legacy || !legacy.project) return null;
  return { meta: makeMeta(id, legacy.project, now), payload: legacy };
}

/* A saved payload is resumable only if it carries a project whose frames
   and layers are arrays — guards resume against corrupt/partial saves. */
export function isResumable(payload) {
  return !!payload && !!payload.project &&
    Array.isArray(payload.project.frames) && payload.project.frames.length > 0 &&
    Array.isArray(payload.project.layers) && payload.project.layers.length > 0;
}

/* --- Project files (U1): export/import a whole project as one JSON file ---
   The file carries the full project model plus every drawing cell as a
   dataURL — the same payload shape IndexedDB autosave stores — so an
   imported file goes through exactly the same validation/migration path
   as a restore. A file-kind audio track travels as base64 (optional). */
export const PROJECT_FILE_FORMAT = 'toonmint-project';
export const PROJECT_FILE_VERSION = 1;

export function buildProjectFile(project, cellData, audio = null) {
  return {
    format: PROJECT_FILE_FORMAT,
    version: PROJECT_FILE_VERSION,
    project: JSON.parse(JSON.stringify(project)),
    cellData: { ...(cellData || {}) },
    audio: audio || null, // { name, type, base64 } | null
  };
}

/* Parse + validate a project file. Returns { project, cellData, audio }
   or null for anything that is not a resumable ToonMint project file. */
export function parseProjectFile(text) {
  let data = text;
  if (typeof text === 'string') { try { data = JSON.parse(text); } catch (e) { return null; } }
  if (!data || data.format !== PROJECT_FILE_FORMAT) return null;
  if (!isResumable(data)) return null;
  const cellData = {};
  for (const [k, v] of Object.entries(data.cellData || {})) {
    if (typeof v === 'string' && v.startsWith('data:image/')) cellData[k] = v;
  }
  const audio = data.audio && typeof data.audio.base64 === 'string'
    ? { name: String(data.audio.name || 'audio'), type: String(data.audio.type || ''), base64: data.audio.base64 }
    : null;
  return { project: data.project, cellData, audio };
}
