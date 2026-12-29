# The on-device engine

The iPhone app uses JavaScriptCore on a serial background queue. The score planner, text pronunciation, singer controls, instrumental arrangements, final mix and WAV tags come from the same modules as the web app. A compact acoustic network drives a harmonic and noise synthesizer in the same context. AVFoundation decodes local recordings and exports video. Rendering uses no network connection or listening socket.

## Build and check

From the repository root, using Node 20.19 or newer, run

```sh
npm ci --prefix ios/engine --ignore-scripts
node ios/engine/build.mjs ios/engine/build/engine.js
npm test --prefix ios/engine
```

The build embeds score documents, [Classic singer profiles](../../backend/assets/classic/README.md) and third-party code notices. It reads dependencies from the separate iOS lockfile. Put the resulting `engine.js` at the root of the app resources alongside `song_catalog.csv`, `backend/assets` and `backend/instruments`.

The JavaScript tests render a selection of voices with the bundled instruments, validate timing, import local songs, verify cancellation and compare previews with their cached WAVs. On a Mac, `bash ios/build.sh test` also compiles a Swift test harness and runs the same singing engine in JavaScriptCore. It compares all 19 voices on *Left on Read* and the default singers for [four other arrangements](../Tests/Arrangements.json) against fresh PCM from the portable engine. The harness checks exact replay, simulates memory pressure and starts a fresh context.

## Native interface

Call `DittyEngine.request(JSON.stringify({method, path, body}))` with a relative app route. It resolves to a JSON string containing `status`, response headers and either JSON `text` or WAV `base64`. The timing response also includes the singer's recording tags for video export. The routes are dispatched as function calls in the app process.

| Native hook | Contract |
| --- | --- |
| `__dittyFileSize(path)` | File size in bytes or null if missing |
| `__dittyReadText(path)` | UTF-8 resource text |
| `__dittyReadBytes(path)` | Uint8Array for the bundled SoundFont |
| `__dittyDecodeRecording(key, start, seconds, rate)` | Mono Float32 little-endian PCM as base64 for the selected excerpt |
| `__dittyDense` | One dense layer of the acoustic model, in frame order |
| `__dittyPulse` | Pitch-continuous harmonics and seeded inverse FFT noise |
| `__dittyInstrument` | One part of a score with resolved SoundFont generators |
| `__dittySection`, `__dittyRoom`, `__dittyLimit` | Stateful filtering, room reverb and lookahead limiting |
| `__dittyHall` | Four diffusion stages and an eight-line feedback network for long vocal reverb |
| `__dittySum`, `__dittyPower` | Accumulate tracks and measure 50 or 100 ms blocks |
| `__dittyDuck`, `__dittyGain` | Lower the band under the vocal and follow the final gain curve |
| `__dittyWAV` | Base64 transport of the finished recording |
| `__dittyProgress(phase)` | Optional progress notification |
| `__dittyCancelled()` | Optional cancellation flag checked between rendering stages |
| `__dittyLog(message)` | Optional local diagnostic callback |

The import body carries text options under `fields` and file descriptors under `files.source` and `files.backing`. Each descriptor includes the file name and size. Only a MIDI source includes the original bytes in `base64`. Swift holds recording handles for the duration of the request and supplies just the requested excerpts. On a memory warning, call `DittyEngine.trimMemory()` to discard older mixes without losing the selected preview or imported songs.
