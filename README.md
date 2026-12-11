# ToonMint

**Live:** https://toonmint.pages.dev · **Hard colour:** #FF3D00 (vivid orange-red — checked against the fleet list: distinct from Dreamland #FF6A00, Text Tools #FF6600 and Playpocket #FF1744)

A free **stickman video maker**: paste a story, get a finished glowing
stickman video. Rebuilt 9 Dec 2026 (queue 74) — the old frame-by-frame
drawing studio was removed on the owner's order ("who will take the time
and make shaking handing a stickman"); git history preserves it.

How it works: a rule-based story engine (100% client-side, honestly
labelled as such — not a cloud AI) splits the story into scenes, casts
named characters as consistent coloured stickmen, picks an action + stage
per scene from its verb/place library, and paces scenes to narration
speed. A jointed stick-figure rig animates procedurally (sine gait
cycles, eased one-shots — smooth, never hand-drawn shake). Preview and
export share one renderer. Export = MP4 (H.264) or WebM via FFmpeg.wasm,
with burned-in captions, a Kevin MacLeod music bed, and a **real
voiceover**: English/Urdu Microsoft Edge voices fetched line-by-line from
the fleet tts-relay at export time (or the visitor's own uploaded
narration). If the relay is unreachable, the export finishes with music +
captions and says so plainly. Formats: Short 1080×1920 (≈1 min, ≤20
scenes) and Long 1920×1080 (≈5 min, ≤40 scenes).

## Layout
- `index.html` — the maker is the homepage (story in → storyboard → video out)
- `how-it-works/`, `export-guide/`, `privacy/` — guide pages (privacy names the voiceover data flow)
- `faceless-youtube-video-maker/`, `stickman-shorts-maker/`, `stickman-explainer-video/`, `story-ideas/` — query guides + 12-story library (11 Dec SEO pass, see `SEO_11DEC.md`); maker supports `?example=<id>` deep links, a live script meter, draft autosave and a publish pack
- `assets/js/engine.js` — pure story engine (splitting, casting, action/stage inference, pacing) — Node-testable
- `assets/js/rig.js` — pure stick-figure rig: FK skeleton + procedural action library (17 actions incl. flinch)
- `assets/js/stages.js` — 10 code-drawn vector stages
- `assets/js/render.js` — the single frame renderer used by preview AND export
- `assets/js/app.js` — UI, preview playback (device-voice narration), voice-relay client, export pipeline
- `assets/js/ffwrap.js` — lazy FFmpeg.wasm loader (jsDelivr CDN, pinned versions; vendored class worker in `ffworker/`)
- `assets/js/ads.js` — settled Adsterra loader (DO NOT EDIT — see Notes)
- `assets/audio/` — bundled Kevin MacLeod CC BY loops (see LICENCES.md)
- `tests/` — Node unit tests (`npm test`) — engine + rig
- `tools/render-proof.mjs` — headless Chromium proof: stranger journey
  (desktop + 390px mobile), full example export with real relay-voiced
  MP3s (route-shimmed from the relay Worker's own handler), ffprobe +
  frame-grab verification, and the relay-unreachable fallback run

## Tests
```
npm test
node tools/render-proof.mjs   # needs playwright-core + a Chromium build + /tmp/ffcdn (fleet pattern)
```

## Notes
- IndexNow key file: `8c2d451b796b1246461a22264085facb.txt`
- GA4 (`G-9315EXVFN3`) and Adsterra (site 6255146) are wired. Ads load via
  `assets/js/ads.js` (byte-untouched in the rebuild): `page-top` 728×90,
  `in-content` 300×250 below the maker, `page-bottom` 300×250 + Native
  below content — never over the preview or controls. The footer Smartlink
  opens once per session, in a new tab, alongside the genuine export
  download (the download anchor keeps id `exportDownload`, which ads.js
  wires); the download itself is never blocked or delayed. No popunder,
  no social bar.
- Voice relay: `https://tts-relay.scholarpath.workers.dev` — its
  ALLOWED_ORIGINS gained `https://toonmint.pages.dev` in
  `~/workspace/tts-relay/worker.js` (one-line change, prepared 9 Dec,
  awaiting the parent's dashboard deploy of the relay itself).
