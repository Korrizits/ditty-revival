# The on-device engine

The iPhone app uses JavaScriptCore on a serial background queue. The score planner, text pronunciation, singer controls, instrumental arrangements, final mix and WAV tags come from the same modules as the web app. Native ONNX Runtime performs inference. AVFoundation decodes local recordings and exports video. Rendering uses no network connection or listening socket.

## Build and check

From the repository root, using Node 20.19 or newer, run

```sh
npm ci --prefix ios/engine --ignore-scripts
node ios/engine/build.mjs ios/engine/build/engine.js
npm test --prefix ios/engine
```

The build embeds score documents and third-party code notices. It reads dependencies from the separate iOS lockfile. Put the resulting `engine.js` at the root of the app resources alongside `song_catalog.csv`, `backend/assets` and `backend/instruments`. The voice models remain in the user's app storage.

The JavaScript tests use a controlled tensor fixture. They exercise the real timing, instrument player, mixer, WAV writer, file import and preview cache without installing the voice banks. Run the native tests under `ios/Inference` on an Apple Silicon Mac with both singers installed to check the actual models.

## Native interface

Call `DittyEngine.request(JSON.stringify({method, path, body}))` with a relative app route. It resolves to a JSON string containing `status`, response headers and either JSON `text` or WAV `base64`. The timing response also includes the singer's recording tags for video export. The routes are dispatched as function calls in the app process.

| Native hook | Contract |
| --- | --- |
| `__dittyFileSize(path)` | File size in bytes or null if missing |
| `__dittyReadText(path)` | UTF-8 resource text |
| `__dittyReadBytes(path)` | Optional mapped Uint8Array for instrument samples |
| `__dittyReadBase64(path)` | Base64 bytes for a binary resource |
| `__dittyORT(path, feeds)` | Named tensors with type, dimensions and typed array data in both directions |
| `__dittyDecodeRecording(key, start, seconds, rate)` | Mono Float32 little-endian PCM as base64 for the selected excerpt |
| `__dittyProgress(phase)` | Optional progress notification |
| `__dittyCancelled()` | Optional cancellation flag checked between inference passes |
| `__dittyLog(message)` | Optional local diagnostic callback |

The import body carries text options under `fields` and file descriptors under `files.source` and `files.backing`. Each descriptor includes the file name and size. Only a MIDI source includes the original bytes in `base64`. Swift holds recording handles for the duration of the request and supplies just the requested excerpts. Recreate the context after installing or removing a singer to release old voice data and preview caches.
