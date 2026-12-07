# ToonMint

**Live:** https://toonmint.pages.dev · **Hard colour:** #FF3D00 (vivid orange-red — checked against the fleet list: distinct from Dreamland #FF6A00, Text Tools #FF6600 and Playpocket #FF1744)

A free, client-side 2D animation studio. Static site; no server, no uploads.
Draw frame by frame (onion skin, layers, holds), pose a jointed stickman rig
with two-bone IK and automatic in-between tweening, keyframe shapes / text /
speech bubbles, add music (bundled Kevin MacLeod CC BY loops or your own
file), and export MP4 / GIF / PNG sprite sheets via FFmpeg.wasm. Projects
autosave to IndexedDB on the user's device; the My Projects library keeps
multiple cartoons per visitor with resume + delete — saved on that device
only, never uploaded (the pre-library single-project autosave migrates in
automatically).

## Layout
- `index.html` — the studio (the app is the homepage)
- `how-it-works/`, `pose-mode/`, `export-guide/`, `privacy/` — guide pages
- `assets/js/core.js` — pure animation logic (tween math, rig FK/IK, timeline) — Node-testable
- `assets/js/studio.js` — the studio UI
- `assets/js/projects.js` — pure project-library logic (saved-project index, resume guard, legacy migration) — Node-testable
- `assets/js/ffwrap.js` — lazy FFmpeg.wasm loader (jsDelivr CDN, pinned versions)
- `assets/audio/` — bundled CC BY loops (see LICENCES.md)
- `tests/` — Node unit tests (`npm test`)
- `tools/render-proof.mjs` — headless Chromium proof: boots the studio, builds
  a scripted project, exports MP4 + GIF with the app's own code and verifies
  the files with ffprobe

## Tests
```
npm test
node tools/render-proof.mjs   # needs playwright-core + a Chromium build (fleet pattern)
```

## Notes
- IndexNow key file: `8c2d451b796b1246461a22264085facb.txt`
- No GA / Adsterra yet (fleet chain runs later, as with CutMint/SoundMint).
