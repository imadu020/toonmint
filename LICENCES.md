# ToonMint — licences and credits

## Built-in music tracks (assets/audio/)
All tracks are 90-second loops cut from works by **Kevin MacLeod** (incompetech.com),
licensed under **Creative Commons Attribution 4.0 International (CC BY 4.0)**
— https://creativecommons.org/licenses/by/4.0/
They are shared with the Playpocket fleet library, where the same attribution applies.

| File | Track |
|---|---|
| carefree-loop.mp3 | "Carefree" — Kevin MacLeod |
| bit-quest-loop.mp3 | "Bit Quest" — Kevin MacLeod |
| chill-wave-loop.mp3 | "Chill Wave" — Kevin MacLeod |
| call-to-adventure-loop.mp3 | "Call to Adventure" — Kevin MacLeod |

If you publish a video that uses a built-in track, keep the credit
("Music by Kevin MacLeod, CC BY 4.0") in your description.

## Video/GIF encoding
MP4 and GIF export use **FFmpeg** (https://ffmpeg.org) via **FFmpeg.wasm**
(@ffmpeg/ffmpeg 0.12.15, @ffmpeg/core 0.12.10, @ffmpeg/util 0.12.2), loaded at
runtime from the jsDelivr CDN. FFmpeg is licensed under the LGPL/GPL (the wasm
core build includes libx264, a GPL component). ToonMint's own code calls
FFmpeg as a separate program/library and does not modify it.
The @ffmpeg/ffmpeg class worker (`assets/js/ffworker/worker.js`, `const.js`,
`errors.js`) is vendored verbatim from the @ffmpeg/ffmpeg 0.12.15 npm package
(MIT © FFmpeg.wasm authors) because its relative imports cannot resolve inside
a blob-URL module worker; it is served same-origin, unmodified.

## Voiceover
The optional generated voiceover is spoken by Microsoft's Edge read-aloud
voices (e.g. en-US-AriaNeural, ur-PK-UzmaNeural), fetched line by line at
export time through the fleet's keyless tts-relay Worker. The voices are a
Microsoft service, used under Microsoft's terms; ToonMint bundles no voice
recordings. The visitor's own uploaded narration remains their own work.

## Artwork
All stage backdrops (prison, island, city, forest, mountain, desert, room,
cave, sea, field) and the stick figures themselves are generated in code by
ToonMint itself — no third-party art is bundled. The four built-in example
stories are original works written for ToonMint.

## ToonMint code
ToonMint's own source in this repository is the product of the WebMint fleet.
