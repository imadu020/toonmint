# ToonMint — SEO / query pass, 11 Dec 2026

Live: https://toonmint.pages.dev · Ads site 6255146 settled, `assets/js/ads.js`
byte-untouched (verified: not in the diff). Halal verdict: PASS — original
stories, no gambling/adult/astrology/dating content; money story teaches
saving, not riba. No Search Console query data was available to this lane
(websites-account login parked fleet-wide), so queries below come from live
competitor/SERP research on 11 Dec, not from GSC. No volume numbers are
claimed where none were measured.

## Query research (evidence)

Searched 11 Dec 2026: "stickman animation maker free online story to
video", "faceless YouTube video maker AI free stickman story", "how to make
stickman animation videos for YouTube Shorts free".

Competitors found ranking for those queries:

| Competitor | What it offers | Weakness ToonMint exploits |
|---|---|---|
| Explainimate (explainimate.com/stickman-explainer-video-generator) | AI stickman explainer, consistent cast, 9 languages, 16:9/9:16, up to 5 min | Paid: free tier = 50 credits/7 days ≈ 15 s video, watermark, personal use only; plans from $9.90/mo |
| ConvertShorts Stickman Studio (convertshorts.com/stickman-studio) | Free in-browser, describe-a-scene, pose designer, flipbook, 7 art styles | WebM export only (Windows player may not open it); manual posing is the core workflow |
| DevAI Games studio (studio.devaigames.com) | Free, no sign-up/watermark, description builder + pose designer | Desktop/laptop recommended, phone posing "fiddly"; WebM only |
| TTSForFree stickman skill (ttsforfree.com/en/stickman-animation-video) | Claude + Remotion pipeline, AI voice | Needs Claude Code/terminal + account + paid voice credits; not a website a beginner can just open |
| Guide sites (pixteller, factozone, clippie, varg) | "How to make stickman videos" tutorials: script length (~130–160 words/60 s), hook first, consistent character, captions, faceless workflow | They teach multi-tool workflows (ChatGPT + image gen + CapCut); none is the tool itself |

ToonMint's genuine edges, now stated on-page: truly free with **no
watermark, no account, no credit meter**; **MP4** (not WebM-only);
**Urdu voices** alongside English; works on a phone; story never uploaded
(voice lines excepted, stated plainly); honest rule-based engine, not
"cloud AI" theatre.

### Target queries → page that answers them

| Query cluster | Page |
|---|---|
| stickman animation maker / stickman video maker free | `/` (title retargeted to "Stickman Animation Maker — Turn a Story into a Video Free") |
| faceless YouTube video maker / faceless channel stickman | `/faceless-youtube-video-maker/` (new) |
| how to make stickman videos for YouTube Shorts / stickman shorts maker / how many words for a 60-second Short | `/stickman-shorts-maker/` (new) |
| stickman explainer video / lesson to animated video | `/stickman-explainer-video/` (new) |
| stickman story ideas / ready scripts | `/story-ideas/` (new, 12 loadable stories) |
| story to video free / how it works / export MP4 | `/`, `/how-it-works/`, `/export-guide/` (existing, relinked) |

### Top how-to queries for the video lane (promotion videos)

Per the fleet promotion-video format (screen recording + voiceover, title =
plain search query), the five to film first:

1. "How to make stickman animation videos for YouTube Shorts free"
2. "How to turn a story into a video with voiceover free"
3. "How to start a faceless YouTube channel with stickman stories"
4. "How many words for a 60 second YouTube Short script"
5. "How to make a stickman explainer video for a lesson"

Each maps to a guide page above, so the video description can link the
matching page and the maker deep link (`/?example=rain#maker` etc.).

## What shipped

### New pages (genuine, ~900–1,150 words each, FAQ + breadcrumb schema;
HowTo schema on the two workflow guides)

- `/faceless-youtube-video-maker/` — full no-camera workflow, format table,
  honest monetisation/reused-content note (no income promises).
- `/stickman-shorts-maker/` — script-length numbers, hook writing, story
  shapes table with loadable examples.
- `/stickman-explainer-video/` — teaching script structure, classroom use,
  topic ideas, voice/caption/language facts.
- `/story-ideas/` — 12 original ready stories (4 existing + 8 new: village
  well, how rain works, ten coins, fisherman rescue, kind robot, exam
  night, planted tree, chasing the moon), each loading into the maker via
  `/?example=<id>#maker`.

### Maker features (query-driven)

- **Script meter** — live words/scenes/estimated seconds + honest verdict
  against format guidance (Short 85–165 words, Long 400–750). Pure
  `scriptStats()` in engine.js, unit-tested.
- **Publish pack** — after building, a ready title/description/hashtags
  block (music credit included only when a built-in track is selected),
  copy + .txt download. Pure `buildPublishPack()`, unit-tested.
- **Draft autosave** — story/title/format/voice/music in localStorage,
  restored on return, "Forget saved draft" button; privacy page updated to
  state this plainly.
- **Deep links** — `?example=<id>` and `?format=long|short` load a ready
  story with storyboard built (guide pages and future videos link these).
- **Bug fix found by own-result testing:** an explicit `Characters:` line
  merged into the first sentence during splitting and the first scene was
  then deleted. Cast line is now stripped before splitting; regression
  test added. This affected every explicit-cast story.

### On-page SEO audit / fixes

- Homepage title retargeted (animation + video), meta description trimmed
  237→~160 chars; privacy/how-it-works descriptions trimmed; guide titles
  ≤70 chars. One H1 per page verified on all 8 pages.
- Canonical, OG (+ `og:image:alt`), Twitter cards, theme-color on every
  page; JSON-LD parses on every page (WebSite/WebApplication/FAQ home;
  WebPage/Breadcrumb/FAQ/HowTo on guides).
- Internal linking: nav + footer on every page now reach the four guides;
  homepage guide-card section; guides cross-link each other and deep-link
  examples. Broken-link scan clean.
- Sitemap exact: 8 URLs, lastmod 2026-12-11. robots.txt already correct
  (allow all + sitemap line), unchanged.
- Speed/mobile: no new network assets; CSS +31 lines, JS additions are
  small and dependency-free; FFmpeg engine still lazy-loads only on
  export. Mobile 390 px: no horizontal overflow on home or guides
  (headless-verified); 44 px targets preserved.
- Alt text: only image is the decorative brand mark (`alt=""`,
  aria-hidden, next to the wordmark) — correct as-is.

## Verification (own-result)

- `npm test`: 26/26 (22 existing + story library, script meter, publish
  pack, cast-line regression).
- Headless Chromium journey 13/13: deep link loads rain explainer with
  9-scene storyboard + cards, meter live and accurate, publish pack with
  music credit, custom 4-scene story builds, draft restores after reload,
  4 guide pages 200 with H1s, 12 story cards, mobile 390 no overflow.
  Screenshots eyeballed (mobile home, story library).
- Export proof: 4-scene Mia story → storyboard → MP4 in 113 s with real
  relay voiceover (4/4 lines HTTP 200 audio/mpeg). ffprobe: h264
  1080×1920 24 fps + AAC 44.1 kHz stereo, 13.92 s, 3,500,237 bytes.
  Voice window mean volume −25.0 dB vs −34.0 dB music-only title window
  (+9 dB — narration really in the file). Frame grab eyeballed: glowing
  stickman in cave stage with burned-in caption. Relay origin note: the relay only serves allowlisted origins,
  so the local proof fetched real relay audio with the production Origin
  and handed it to the page — same pattern as the 10 Dec live proof,
  which verified the deployed site end-to-end (13.92 s h264 1080×1920 +
  AAC, voice RMS +9 dB over music-only window).
- IndexNow: key file `8c2d451b796b1246461a22264085facb.txt` already live;
  all 8 URLs submitted after deploy (result in lane report).

## Deferred / not done

- GSC query data: parked fleet-wide until the websites-account login is
  available; re-run this pass against real queries then.
- Pose designer / flipbook / art styles (competitor features): deliberately
  not copied — the owner's 9 Dec verdict removed manual animation; the
  prompt-to-video flow is the product.
- More narration languages than English/Urdu: relay-dependent, not
  promised on-page.
- Promotion videos: top-5 list above handed to the video lane.
