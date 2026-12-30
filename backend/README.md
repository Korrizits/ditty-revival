# Web app and rendering API

Run `npm run setup` and `npm start` in the repository root. The Node server serves the [composer](http://localhost:8080/), the [product page](http://localhost:8080/products/ditty) at both `/products/ditty` and `/about`, and the API below. The [main guide](../README.md) covers the browser, dependencies and tests. This is a local, single-user service. It has no public accounts, uploads directory or external song service.

## Web updates

After the standalone studio opens, the local server checks the latest stable [Korrizits release](https://github.com/Korrizits/ditty-revival/releases/latest) in the background. It caches successful checks for a day per server process and retries failed checks after an hour while the studio is open. GitHub receives a public release metadata request from the server. Lyrics, local files and server keys stay local. Set `DITTY_WEB_UPDATES=0` before starting the server to disable checks. Offline creation works either way.

When a newer Web ZIP is available, download it from Home or **My Profile → Settings**. **Later** hides that version on Home. Unpack it in a new folder, stop the old server, run `npm run setup` and `npm start` in the new folder and reopen the same browser address, including the port. The library belongs to that browser profile and origin. The server never replaces your working tree.

## Try a render

The browser uses the same calls. With the server running, these examples write a timing document, a song and a lyric video into the current working directory.

```sh
base=http://localhost:8080
query='song=readreceipt&voice=pop&text=You+left+me+on+read+so+I+taught+my+cat+to+sing+about+you'
curl -fsS "$base/song/timing?$query" -o timing.json
curl -fsS "$base/song/play.wav?$query" -o ditty.wav
curl -fsS "$base/song/video.mp4?$query&loop=auto&look=pop" -o ditty.mp4
```

A `GET` request to `/song/play.mp4` returns **audio only** for compatibility with the previous client. Use `/song/video.mp4` for a lyric video. Request paths below are relative to the server root.

| Method and path | Result |
| --- | --- |
| `GET /health` | Simple liveness check. No key required. |
| `GET /studio` | Engine, default credit, installed voice presets and FFmpeg availability. |
| `GET /web-update` | When enabled, returns the newer stable Web ZIP version or `null`. |
| `GET /song/list` | Built-in arrangements under `data`. Each includes an ID, song details and the default voice when available. |
| `GET /song/archive` | Catalog rows. `playableId` links a local arrangement. `listedOnly` indicates a row excluded from imports. |
| `GET /song/timing` | Word and chord timing, first note lengths, repeated words, effective voice, style, watermark, credit and duration in seconds. |
| `GET /song/progress/{id}` | Current render phase for the timing ID. Returns `ready` while the WAV is cached or `null` when the ID is unknown. |
| `GET /song/play.wav` | Mono 16-bit PCM with RIFF INFO title and available performer credits. |
| `GET /song/play.aac` or `GET /song/play.mp4` | The same mix encoded as AAC in ADTS or MP4. |
| `GET /song/play/{id}.wav` | A recent mix by render ID. `.mp4` and `.aac` work too. A cache miss returns 404. |
| `GET /song/video.mp4` | Square lyric video on a generated background. |
| `POST /song/video.mp4` | Lyric video over the image, GIF or silent footage in the raw request body. |
| `POST /media/loop.mp4` | Prepare a raw local media file for framing or looping. |
| `POST /song/import` | Analyze a multipart song and return a temporary song ID with track choices, origin, note count and syllable capacity. |
| `DELETE /song/import/{id}` | Remove the server copy of an imported song and evict its rendered audio. |

## Song parameters

For timing, playback by song and video, send an encoded query string. `song` is a built-in ID, a supported archive alias or a live import ID. `text` is required. Optional `cleantext` takes precedence for the performance. The web editor allows 140 characters. The API allows up to 500 characters per field and 90 syllables. Imports may have a smaller limit.

- `voice` defaults to `auto`. Get valid IDs from `/studio`. The [voice map](src/voices.js) maps archive roles to the built-in singer presets. Guests must be chosen explicitly.
- `style` accepts `auto`, `natural`, `hardtune` or `rap`. Auto considers the singer and the tempo and density of the resulting vocal line.
- `loop` can be omitted, set to `auto` for text-matched reactions, or set to a [local GIF subject](src/video/loops.js) such as `hearts`. Omit this parameter when posting media.
- `look` accepts `fresh` (the default), `pop`, `noir`, `honey`, `mint` and `berry`. [The same color settings](src/video/filters.js) drive the preview and encoder.

Timing returns the audio key as `id`. Rendered responses carry `X-Render-Id`. Background and color choices can reuse the same audio. A timing request alone does not create the recording.

## Backgrounds and recordings

Send raw JPEG, PNG, WebP, GIF, QuickTime, MP4 or WebM bytes with the correct Content-Type. The maximum request body is 50 MB. The video endpoint center-crops and loops the media without its sound. To reframe footage, first post it to `/media/loop.mp4`. Use `view=full` for an overview or `x` and `y` between 0 and 1 for the position in the available crop space. The default is centered. `zoom` ranges from 1 to 3, `start` from 0 to 86,400 seconds and `length` from 0.03 to 20 seconds. Post the resulting MP4 as the background so the preview and export use the same crop.

```sh
curl -fsS -H 'Content-Type: image/jpeg' --data-binary @web/cat.jpg \
  "$base/song/video.mp4?$query" -o cat.mp4
```

For `/song/import`, send multipart form data with a required `source` file. The [song guide](../SONGS.md) describes supported MIDI and recording formats. `title`, `archive`, `start` and `track` are optional. The archive selection supplies metadata. Use pitch=source to preserve the imported register. The whole line moves by octaves only if needed to fit G2 through G5. Omit pitch or use pitch=singer for legacy singer fitting. For audio, `tempo` is 40–280 BPM. Choose `mix=auto` for MIDI instrumentation, `mix=source` to retain the supplied audio or `mix=solo` for vocals only. A separate `backing` audio file overrides that choice. Both files and multipart headers must fit in 50 MB.

The browser stores saved imports in IndexedDB and restores them when needed. The server keeps up to eight most recently used imported scores in memory. Each has a `local-` ID. A new server needs the source again. Temporary conversion files are removed when the request finishes.

## Rendering and capacity

1. [Lyrics](src/lyrics.js) expands numbers and common shorthand, then the selected language provides syllables and stress. [Arrangement](src/arrange.js) chooses phrase repetitions. [Alignment](src/alignment.js) and [melody](src/melody.js) fit the result to notes and rests.
2. [Timing](src/timing.js) supplies a common plan for the singer, word cards, harmony and end card. The planner divides long notes first and can add beats for dense messages. Standard cuts often have about 12 seconds of vocals and a 3.5-second ending. *Echo Room* gives the voice more room to decay. Micro and short cuts have shorter endings.
3. A [worker](src/render-worker.js) uses the [Classic engine](src/synth/classic.js) to predict timbre at five-millisecond intervals and synthesize the voice. The optional [guest singers](singers/utau/README.md) use recorded transitions. The [mixer](src/render.js) lowers the accompaniment under the words. [Mastering](src/master.js) smooths the level and limits peaks.
4. [Scene drawing](src/video/scene.js) runs in both the browser and Node with the same fonts and timing. Node streams 480 × 480 RGBA frames to FFmpeg and encodes H.264 at 30 fps with 44.1 kHz AAC. The browser uses the decoded WAV clock to draw the preview.

Requests for the same performance share a job. A server holds 24 recent mixes and accepts up to eight distinct pending renders, two concurrent video or loop requests and two imports. Playback, export and the camera can share a take. After the last listener leaves, a new request can interrupt a superseded preview between stages.

After three minutes without a new render, the server stops the worker to free its instrument samples and other caches. Recent WAVs stay available for playback and export. Classic uses seeded variations so rendering a take again on the same build is repeatable.

Progress can move through `queued`, `preparing`, `timing`, `expression`, `singing`, `band`, `mix` and `ready`. Some stages repeat when phrases have long rests between them. Poll the status with the ID from the timing endpoint. The status call itself never starts a render.

A busy server or missing default singer returns 503. Error responses include a JSON `error` message. Invalid song choices return 404, unavailable singer IDs or unsupported settings return 400, oversized files return 413, unsupported media types return 415 and unreadable media returns 422. FFmpeg-dependent operations return 501 if the binary is unavailable.

## Settings

Set environment variables before starting Node. There is no separate configuration file.

| Variable | Default or purpose |
| --- | --- |
| `HOST`, `PORT` | `127.0.0.1` and `8080`. Keep the default loopback binding for local use. |
| `API_KEY` | If set, send `x-api-key` on API calls except health. The static web app remains accessible. |
| `LOG_REQUESTS` | Set to `0` to disable request logs. Logs omit query strings. |
| `FFMPEG_PATH` | Path to the FFmpeg executable if it's outside PATH. |
| `WATERMARK` | Defaults to `ditty.it`. Guest credits stay on screen. The singer credit also goes into the audio and video metadata. |
| `SINGING_STYLE` | Optional override for Auto. |
| `DITTY_SINGERS_DIR` | Absolute path for optional guest singers, shared between setup and rendering. Defaults to `backend/singers`. All 19 Classic presets are built in. |
| `DITTY_INSTALL_PROGRESS` | Set to `1` for throttled `DITTY_PROGRESS <bank> <received bytes> <total bytes>` lines from the installer. A zero exit status confirms verification and installation. |
| `UTAU_VOICE` | Path to a compatible [ARPAsing bank](singers/utau/README.md). Replaces the picker. |
| `SOUNDFONT` | Alternative GM SoundFont. [GeneralUser GS](instruments/README.md) is included. |
| `BAND` | `off` uses synthesized accompaniment for built-in songs. MIDI backing requires the instrument bank. |
| `SAMPLE_RATE` | `44100` Hz for WAV synthesis. |
| `VOCAL_CENTER_MIDI`, `INTRO_BARS` | Default vocal center 66 and one bar of lead-in. Scores can override these. |
| `FILL_SEC`, `OUTRO_SEC` | 12.2 and 3.5 seconds for standard arrangements. |
| `SINGER_CMD` | Optional external voice program, described below. |

## External singer

Set `SINGER_CMD` only to a trusted local program. Node launches it through the shell for each uncached render. It receives one JSON object on stdin with `sampleRate`, `tempo` and `notes`. Each note includes `lyric`, `word`, `wordIndex`, `lastInWord`, `hold`, `midi`, `startSec` and `durationSec`. A hold continues the previous vowel. Preserve silence up to each onset.

Return a 16-bit PCM WAV at the requested rate on stdout with the vocal alone. Send diagnostics to stderr and exit with zero on success. The built-in singer menu is hidden in this mode. The external implementation is responsible for its own credits. See [the protocol implementation](src/synth/index.js).
