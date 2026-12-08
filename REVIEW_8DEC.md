# ToonMint — Deep Review + Masterpiece Build (8 Dec 2026)

Owner programme: deep review (Phase 1) → six-axis masterpiece build (Phase 2), with the owner's add-on (8 Dec 21:35 PKT): "enhance ToonMint MORE" — the six axes are the floor, not the ceiling; add the highest-value capability upgrades the review supports, all in ToonMint's own original art style. Depth over speed. Owner's rendered-eye verdict is the final acceptance test.

Live: https://toonmint.pages.dev · Repo HEAD at review start: `79ec4e6` · Live == repo byte-identical (MD5-verified on `/` and `studio.js`).

---

## PHASE 1 — DEEP REVIEW

### 1. Inventory (as actually built)

Static site, 5 indexable pages: Studio (home, full app), Pose Mode guide, Export guide, How It Works, Privacy; branded 404. Studio: frame-by-frame drawing (10 tools, layers, onion skin), one jointed stickman rig with two-bone IK + pose keyframes (9 easings), keyframed shapes/text/speech bubbles, Tween Assist, 4 procedural background scenes, scenes with split/reorder/library (IndexedDB), music (4 bundled Kevin MacLeod CC BY loops or own MP3/WAV, waveform, muxed into MP4 only), My Projects (IndexedDB autosave), 3 demos. Exports: MP4 (H.264 ≤ stage preset, max 1280×720), GIF (silent), PNG sprite sheet, PNG frame. Cap 3,600 ticks. FFmpeg.wasm ~32 MB on demand. Brand `#FF3D00` throughout; Inter; full favicon set. Test baseline: **29/29 unit tests pass** (pure logic only — no DOM/playback/export coverage in `npm test`; a Playwright render-proof exists at `tools/render-proof.mjs`).

### 2. Your-own-result test (headless Chromium, real UI driving, exports decoded with PIL/ffprobe)

**Exports: NO release-blocking divergence.** Preview and every export call the same `renderFrame`/`drawObject`/`drawRig`/`drawBubble` at full project resolution. 65 option checks: stage presets, background colour (pixel-exact), brush, shape fill repaint, scale/rotate keyframes, text create/edit/font-size, speech bubble, stickman colour, pose drag (IK angles changed truthfully), frame add/duplicate/hold/FPS/move/delete, Tween Assist (exact mid-frame interpolation), scene apply/split/rename/reorder/library, layer hide/opacity, playback, built-in + imported audio — all PASS. Export files decoded: PNG frame pixel-matches preview (editor overlays — onion ghost, pose handles — correctly absent); sprite sheet correct; GIF truly animated, 3 frames, per-frame content truthful; MP4 h264 1280×720 with the chosen music muxed as AAC. Downloads all genuine; Smartlink opened exactly one extra tab per session alongside the first download and never blocked/delayed/replaced any download (settled pattern — kept exactly).

**Two working defects found:**
- **D1 — Fill picker silently dead for stickman + text objects.** The Fill row shows for every selected object but the handler only applies to shape/bubble; a rig's head fill and a text object's colour can never be changed after creation.
- **D2 — All drawing tools silently dead while Pose mode is on with a rig selected.** `pointerdown` is hijacked by the pose/move drag, so strokes land nothing, with no toast or hint — hits the exact "add stickman, then draw" workflow.

Minor: Tween Assist "To frame" is 0-based while the rest of the UI counts frames from 1 (labelling ambiguity).

### 3. Stranger walk (code trace + headless probe, desktop + 360px mobile; zero pageerrors)

Core loop completable unaided (demo auto-loads, Play works, autosave works). Friction, severity H/M/L:
- **[M] Apply-scene buttons silently do nothing** when the scene dropdown is still on its placeholder (no toast, no hint).
- **[M] Hero copy contradicts first-run state** — hero says load the wave demo from the Demos panel; a first visit has already auto-loaded it.
- **[M] Pose mode undiscoverable** — checkbox hidden until an object is selected; no on-stage hint.
- **[M] No guided first action inside the studio** — no 1-2-3 hint or empty-state; panel order buries Export below the fold.
- **[M] Stage doesn't fit a phone** — default zoom 50% ⇒ 640px canvas in a scroll wrap at 360px; no auto-fit.
- **[M] Scene Apply overwrites the Background layer with no warning** ("Apply to all frames" destroys hand-drawn backgrounds; undo is one cell per Ctrl+Z).
- **[L]** Empty text/bubble creates an invisible object silently. **[L]** Move tool on empty space: zero feedback. **[L]** Scale/Rotate sliders silently create keyframes. **[L]** Destructive actions inconsistent (project delete confirms; layer/object/frame delete don't). **[L]** Ctrl+Z hijacks text-field editing. **[L]** Toolbar icon-only, tooltips hover-only (useless on touch), no aria-labels. **[L]** Position readout never shows playhead elapsed time. **[L]** Stage-preset change rescales old art with resolution drift. **[L]** First-export ~32 MB engine load has no time estimate.

### 4. Competitor comparison (web-grounded; full table + sources in the Phase 1C working notes)

ToonMint is the only tool in its set combining **no sign-up + no watermark + unlimited exports + IK pose tweening + frame-by-frame drawing + music in MP4, all local**. Wick Editor (free, open-source) matches free/no-account and beats it on export breadth + project files. Animaker/Powtoon/Vyond/Canva all paywall or watermark the equivalent output and require accounts/cloud. Pivot Animator (Windows-only) and Stick Nodes (mobile, Pro paywall) lead on figure libraries + virtual camera.

Ranked gaps: 1) Project file export/import **S** · 2) Import own images **S–M** · 3) Template/prop/background pack beyond 3 demos + 4 backgrounds **M** · 4) Mic voiceover per scene **M** · 5) Preset pose/action library **M** · 6) More characters/customisation **L** · 7) SFX library + second audio track **M** · 8) Virtual camera **M** · 9) WebM/APNG + 1080p export **S–M** · 10) Scene transitions **S** · 11) Text styling depth + mouth-flap **M/L** · 12) TTS **L — skip if it would break the nothing-uploaded promise**. Explicitly NOT adopted: cloud accounts/collaboration, AI prompt-to-video (off-brand, breaks the differentiator).

### 5. SEO audit (as found)

Titles/descriptions unique and honest on all 5 pages; canonicals all correct to `https://toonmint.pages.dev`; sitemap exactly the 5 indexable pages; robots sane; no invented counts/ratings/testimonials anywhere. Defects: **(a)** homepage carries TWO JSON-LD app entities (WebApplication + a @graph SoftwareApplication) — consolidate; **(b)** Twitter tags incomplete — home has only `twitter:card`, subpages have none; **(c)** one shared OG image for every page; **(d)** no FAQPage/HowTo schema on guide pages that suit it; **(e) HONESTY: privacy page claims "no tracking" while every page loads GA4 `G-9315EXVFN3`** — copy must be corrected to the truth (analytics on page visits; drawings/projects never leave the device); **(f)** README still says "No GA / Adsterra yet" — stale; **(g)** keyword coverage thin (5 pages; "stickman" only on the pose-mode page).

### 6. Ads audit (as found)

Adsterra site 6255146; slots: `page-top` 728×90 (all pages), `in-content` 300×250 (home, below studio), `page-bottom` 300×250 + Native (all pages). **Canvas safety PASS** — no slot inside the studio, nothing fixed/sticky/overlay, no popunder/social bar. Defects: **(a) NO reserved space** — `.ad-slot` has margin only, no min-height, so filled slots shift content (~90px top, ~250px+ bottom); on the home page the studio itself can jump after load. **(b) Same invoke key reused for all three slot sizes** — per-placement keys are the Adsterra norm; fill/size behaviour needs dashboard verification (owner-console item, cannot be settled from code). **(c) Dead-slot handling**: when code is configured but the network fails/blocks, the empty margined div remains forever (the 4.5s removal only fires when no code is configured). **(d)** Leader correctly hidden ≤760px; 300×250 slots tight but non-overflowing on mobile. Smartlink download pattern: settled, verified non-blocking in §2 — **kept exactly**.

### 7. Mobile baseline (release-blocking axis)

Body doesn't overflow at 360px, but **151 of 162 interactive elements render under 44px** in at least one dimension (Play/Stop ~35px tall, `.btn.small` ~27–29px, layer icon-buttons ~22×26px, native checkboxes ~13px, nav links ~22px). Toolbar buttons 40×40. Stage canvas 640px wide in a scroll wrap (finding §3). Filmstrip scrolls horizontally by design.

---

## PHASE 2 — BUILD PLAN (six axes as floor + owner "enhance MORE" upgrades)

**Working (fix every Phase 1 failure):** D1 fill applies to rig (head+limbs colour) and text; D2 pose-mode hijack fixed (drawing tools work with pose mode on; pose drag only starts on/near the rig or with Move tool) + toast guidance; apply-scene no-selection toast; scene-overwrite confirm; hero/demo copy corrected; Ctrl+Z guard in text fields; playhead elapsed time in readout; Tween Assist frame numbering made 1-based-consistent; empty-text guard; keyframe-creation announced by toast; destructive deletes get confirms; toolbar aria-labels + visible labels; export modal time estimate.

**Capability upgrades (owner add-on, ranked, each own-result + mobile verified):** U1 project file export/import (`.toonmint.json` incl. cell data + audio note) · U2 image import (PNG/JPG as an image object — background/sprite/reference) · U3 scene transitions (fade/dissolve — rendered in preview AND exports) · U4 export breadth: 1080p stage preset (1920×1080) + WebM export · U5 original content pack: +4 procedural backgrounds, a code-drawn prop set (star, heart, tree, house, sun, cloud, car-simple, flower) in ToonMint style, +2 starter template projects (blank-scene starters beyond the 3 demos) · U6 preset pose library (wave, walk-cycle poses, jump, sit, point — as pose keyframe presets for the existing rig) · U7 richer text/bubble styling (font family choice, text outline, bubble style variants) · U8 mic voiceover recording (MediaRecorder, stored as the project's audio, local-only) · U9 rig customisation subset (editable colours via D1 + proportion variant if the rig model allows without an engine rewrite). Deferred-ranked (logged, not faked): virtual camera, SFX library + multi-track audio, second full character rig if U9's subset is the honest limit, true lip-sync/TTS (privacy promise), APNG export.

**Interface:** hero keeps the working product up front (live studio on the same page; demo panel honest), studio gains a slim 1-2-3 starter hint bar; identity `#FF3D00` unchanged.
**Animation (UI):** one motion token/easing family in CSS, transform/opacity only, reveals on marketing bands only, nothing auto-moving inside the studio, `prefers-reduced-motion` honoured (existing block extended).
**Mobile:** all interactive targets ≥44px (buttons, small buttons, icon-buttons, layer controls, nav, form fields ≥16px font), stage auto-fit-to-width on load + a Fit button, touch drawing unchanged (`touch-action:none`).
**SEO:** JSON-LD consolidated to one app entity; full Twitter tags on all pages; FAQPage/HowTo schema on the three guide pages; privacy copy corrected to the truth; README corrected; sitemap `lastmod` added; 404 gains description.
**Ads:** CLS reserves (min-heights per slot at all breakpoints), dead-slot collapse when the network fails to fill, placements unchanged, formats unchanged, Smartlink exactly as settled. Same-key item flagged as an owner-console verification, not changed blindly.

---

## PHASE 2 — RESULTS (independent verification + ship, 8 Dec 2026)

Verified independently of the build workers (fresh headless-Chromium probes driving the real UI; exports decoded with PIL/ffprobe — worker claims re-proved, not trusted). Diff audit: changes confined to the expected files (studio.js, core.js, projects.js, index.html, style.css, new motion.js, ads.js, subpages, 404, README, sitemap, tests; ffwrap.js needed no change — WebM is driven through the existing wrapper). In ads.js the ONLY behavioural change is the collapse-on-timeout for configured-but-unfilled slots (+ documenting comments); SMARTLINK_URL, ADS_CONFIG, openSmartlinkOnce and wireDownloads are functionally identical. No external/borrowed image or character assets were added — all new art is code-drawn. index.html still loads GA `G-9315EXVFN3` and ads.js; the privacy page's false "no tracking" claim is gone (copy now states GA page-visit analytics + Adsterra truthfully).

**Fixes landed (Phase 1 defects):** D1 fill picker now applies to rigs (colour + head fill) and text objects; D2 drawing tools work while Pose mode is on (pose drag only starts on/near the rig or with the Move tool); apply-scene no-selection toast; scene-overwrite confirm; hero/demo copy corrected; Ctrl+Z guarded in text fields; playhead elapsed time in the readout; Tween Assist frame numbering 1-based-consistent; empty-text guard; keyframe creation announced; destructive deletes confirm; toolbar aria-labels + visible labels; export modal time estimate; README staleness corrected.

**Upgrades landed:** U1 project file export/import (`.toonmint.json`) · U2 image import (PNG/JPG as an image object) · U3 scene transitions (fade, rendered in preview AND exports) · U4 1080p stage preset (1920×1080) + WebM export (VP9, VP8 fallback) · U5 content pack (+4 procedural backgrounds, code-drawn prop set, +2 starter templates incl. a two-scene transition template) · U6 preset pose library (wave/walk-cycle/jump/sit/point) · U7 text/bubble styling (font family, outline, bubble style/tail variants) · U8 mic voiceover recording (local-only, becomes the project audio) · U9 rig customisation subset (editable colours via D1 + proportion variant).

**Deferred, ranked (logged, not faked):** 1) Virtual camera — needs a render-pipeline change, not a patch. 2) SFX library + multi-track/second audio track — current single-track mux is honest; a second track is an engine programme. 3) True lip-sync / TTS — skipped deliberately: it would break the nothing-uploaded, everything-local promise. 4) Second full character rig — U9's subset (colours + proportion variant) is the honest limit without an engine rewrite. 5) APNG export — lowest demand of the export-breadth list; GIF/WebM/MP4 cover the use cases.

**Per-axis evidence:**
- **Working / own-result:** unit tests **35/35** (`npm test`). Independent retest, all PASS: (a) D1 — Fill picker set to `#12ab34` after creation: exported PNG's rig is exactly (18,171,52) over 10,114 px, creation colour `#5e35b1` = 0 px (PIL). (b) D2 — with Pose mode ON, a brush stroke drawn away from the rig appears in the export: 1,466 px of `#ff00a8` (PIL). (c) U1 — project exported, a different demo loaded, file re-imported: frame-0 PNG **byte-identical** (MD5 match) to the pre-import export. (d) U3 — two-scene fade: boundary frame 8 pixel (126,169,208) vs pure scene A (143,201,238) and pure scene B (62,45,90) — a true blend, neither pure scene (PIL). (e) U4 — 1080p PNG export is exactly 1920×1080 (PIL); WebM export ffprobe-verified `vp9, 1280, 720`. (f) Regression sweep — background colour pixel-exact in export (32,48,64); text wording stored exactly and renders in export (blue px 6,901 → 9,127 after a wording edit); GIF truly animated (8 frames; frames 1–6 differ from frame 0 by 1,306–1,871 px; frame 7 == frame 0 because the wave demo is a seamless loop); MP4 is h264 1280×720 **with the chosen music muxed as AAC** (ffprobe). (g) Downloads genuine (frame PNG + sprite sheet complete); Smartlink opened exactly **one** extra tab across the whole session and never blocked a download. No pageerrors in any probe.
- **Mobile:** at 360/390/412px on `/`, `/pose-mode/`, `/how-it-works/`: horizontal body overflow = 0px everywhere; stage canvas fully visible on load at 360px (rendered left 103 / right 325, stage wrap has no internal horizontal scroll); sub-44px effective controls = 0 — the five toggle checkboxes show a 20×20 glyph but sit in flex label rows measured 44px tall × 65–261px wide, and the label is the tap target.
- **Interface/animation:** motion.js + one CSS motion-token family added; reveals on marketing bands only, nothing auto-moving inside the studio, `prefers-reduced-motion` honoured.
- **SEO:** JSON-LD consolidated to one app entity; full Twitter tags on all pages; FAQPage/HowTo schema on the guide pages; sitemap `lastmod` added; 404 gained a description; new homepage title "ToonMint — Free Online Stickman & 2D Animation Studio (No Sign-Up)".
- **Ads:** CLS min-height reserves per slot; configured-but-unfilled slots now collapse after 4.5s (see diff audit above); placements/formats unchanged; Smartlink exactly as settled.

**Honest open items:** (1) Adsterra same-invoke-key-per-slot behaviour still needs dashboard verification — owner-console-owed, not changed blindly. (2) Live ad fill and real-creative CLS are not measurable from the sandbox. (3) One non-reproduced anomaly: in a single long headless session, a GIF export attempted after a 16-frame WebM export stalled (>10 min, killed); both export orders were then re-tested in fresh sessions and completed in seconds (WebM 11s, GIF-after-WebM 1s, GIF→MP4 clean) — no defect reproduced, noted here for the record. (4) The owner's rendered-eye verdict is outstanding and remains the final acceptance test.
