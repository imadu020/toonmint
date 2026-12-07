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
