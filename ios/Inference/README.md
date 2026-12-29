# On-device singing

`DittyInference.mm` exposes the native CPU runtime to the app's private JavaScriptCore context. The engine reuses the web app's phoneme, pitch and mixing code. A preview runs the installed singer's duration, expression, acoustic and waveform models on the device. Each stage releases its session before the next stage loads. Audio stays in memory until the user saves or shares it.

## Building

The iOS build runs `bash ios/Inference/fetch-ort.sh` from the repository root. It verifies the SHA-256 digest of [Microsoft.ML.OnnxRuntime 1.31.1](https://www.nuget.org/packages/Microsoft.ML.OnnxRuntime/1.31.1) and extracts its static iOS XCFramework, C++ headers and notices into the ignored `vendor/` directory. Keep both text files in `vendor/Notices/` in the app bundle. To build offline, set `DITTY_ORT_NUPKG` to the absolute path of the original NuGet package.

Singers are installed separately. The native bridge accepts only ONNX files under the two supported voice directories. The Swift installer verifies the original archive data before placing files there. See the [voice credits and terms](../../backend/singers/diffsinger/README.md).

## Testing on Apple silicon

With the repository's [standard singers](../../backend/singers/diffsinger/README.md) and npm dependencies already installed, run these commands from the repository root.

```sh
npm ci --prefix ios/engine --ignore-scripts
bash ios/Inference/tests/run.sh
```

This test builds the iPhone engine and runs it in JavaScriptCore using the matching macOS runtime from `onnxruntime-node`. It renders the same phrase with Pop and Tenor, checks for vocal samples before mixing, and compares each cached WAV with the first response. It exercises typed arrays with nonzero offsets and rejects invalid model paths. It does not start a server or play audio.

Run the longer check to render all 19 presets in a single session. It uses a Spanish phrase for both Spanish voices and checks for audible vocals, distinct take IDs and byte-identical replays. You can also pass specific routes as separate quoted arguments.

```sh
bash ios/Inference/tests/run.sh --all-singers
bash ios/Inference/tests/run.sh '/studio' '/song/play.wav?song=textmeback&voice=pop&text=Hello'
```
