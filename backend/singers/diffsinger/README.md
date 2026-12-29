# Neural singers

The 19 standard presets use two performers. The selector names describe different ways to sing. Each export credits the singer used, including the Home example and the two Spanish presets. Keep these credits on shared work. These voices have separate terms from the project code.

## Sources and use

- **Nishiren DS v2.1 (Nishiren Gard) by Gardanana** supplies the high voices. Read the [creator’s terms](https://github.com/Gardanana/Nishiren-AI-Diffsinger/blob/main/terms-of-service.md) and [v2.1 release](https://github.com/Gardanana/Nishiren-AI-Diffsinger/releases/tag/v2.1). Commercial, sexual and violent uses require permission. Political, religious, illegal and hateful content, voice conversion, certain AI uses, NFTs and cryptocurrency uses are prohibited.
- **Aceloid 01 by ArtSpace 02 /Aden 03** supplies the lower voices. See the [creator’s listing](https://utaudb.cc/vb.php?id=181) and the terms in `readme.txt` in the [original Act 4 DiffSinger 1.3 release](https://www.mediafire.com/file/fpolh2b4tooeq9t/Aceloid_01_Act_4_Diffsinger_1.3.zip/file). Keep the exact bank name. Commercial, religious and violent uses require permission. The terms prohibit political, illegal and hateful material, combining the voice with artwork of other characters, NFTs and cryptocurrency uses.
- Aceloid’s [PC-NSF-HiFiGAN 2025.02 vocoder](https://github.com/openvpi/vocoders/releases/tag/pc-nsf-hifigan-44.1k-hop512-128bin-2025.02) comes from the **OpenVPI Team** under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Preserve its release notices. The local setup is for noncommercial use.

Check the full terms before use. The renderer uses the creators’ unchanged model files solely for singing synthesis. Model files, dictionaries and embeddings stay in the ignored `voices/` directory. Never distribute the local extraction as a bank. The app writes the singer credit to each video and adds the attribution to WAV and MP4 metadata.

## Install

From the repository root, run `npm run setup`. If npm packages are already installed, `npm run setup:singers` installs just the voices. The lead needs 444 MB of downloads. Aceloid’s model files and vocoder add about 182 MB. Allow at least 1 GB for setup in addition to npm packages. After extraction, the two singers occupy around 670 MiB combined. Setup skips complete installations and preserves incomplete folders when replacing them.

For offline installation after installing dependencies, use the original archives. For the vocoder, use the OpenUTAU dependency ending in `.oudep`. The ordinary ZIP release contains a different model format.

```sh
npm run setup:lead -- --file "/path/to/Nishiren.Diffsinger.v2.1.zip"
npm run setup:tenor -- --file "/path/to/Aceloid_01_Act_4_Diffsinger_1.3.zip" --vocoder "/path/to/pc_nsf_hifigan_44.1k_hop512_128bin_2025.02.oudep"
npm start
```

The [installer](../../tools/models.mjs) requests only the blocks containing the models, configuration, terms and ZIP index. It skips the bundled audio previews. The [Nishiren](nishiren.json), [Aceloid](aceloid.json) and [vocoder](vocoder.json) manifests specify the original URLs, byte ranges and expected SHA-256 digests. Setup checks each block before extracting any files from the archive. It can resume an interrupted transfer and stops if a host ignores the requested ranges or a digest changes. Local archives use the same checks.

## Presets

| Preset | Bank and mode | Performance |
| --- | --- | --- |
| Pop | Nishiren · Standard and Power | Clear lead with quick steps on fast hooks |
| R&B | Nishiren · Emotional | Lower placement with connected pitch bends |
| Power | Nishiren · Power | Stronger tension and a higher register |
| Falsetto | Nishiren · Sweet | Light, airy upper register |
| Whisper | Nishiren · Soft | Reduced tension with added breath |
| Soprano | Nishiren · Standard | Higher register and wider vibrato |
| Español | Nishiren · Standard and Power | Spanish vowels, consonants and stress |
| Bright | Nishiren · 2P | Animated, more nasal vowels |
| Tenor | Aceloid 01 · Normal and Clear | Clear lower lead |
| Tenor ES | Aceloid 01 · Normal and Clear | Spanish sounds in a lower register |
| Baritone | Aceloid 01 · Firm | Deeper color and smooth bends |
| Country | Aceloid 01 · Clear | Bright twang with quick scoops |
| Opera | Aceloid 01 · Firm | Sustained notes and wide vibrato |
| Rap | Aceloid 01 · Rythmatic and Clear | Percussive attacks and clipped syllables |
| Spooky | Aceloid 01 · Breathy, Firm in Hard tune | Dark tone, slow slides, voiced low notes in Hard tune |
| Indie | Aceloid 01 · Soft | Mellow lower register |
| Bass | Aceloid 01 · Normal | Deep, rounded vowels |
| Low Rap | Aceloid 01 · Rythmatic and Clear | Darker consonants and stronger accents |
| Metallic | Aceloid 01 · Firm | Hard tuning and a modulated echo |

The [voice map](../../src/voices.js) selects a preset based on the song’s archived role. The microphone button overrides it. The adjacent delivery menu changes phrasing. Installing the [optional guests](../utau/README.md) adds more choices without replacing the two main singers.

## Rendering

The [timing code](../../src/synth/lead-timing.js) maps pronunciations to vowels, consonants and rests. A consonant can lead into the beat. A vowel can span several notes. The duration predictor distributes frames within each syllable. Quantizing absolute note boundaries keeps the performance in time with the lyric cards.

The [delivery controls](../../src/synth/lead-delivery.js) bring in a second mode from the same singer on the vowel, then fade back to the base mode before the next consonant. Natural delivery uses less of the second mode. Nishiren’s English presets use the singer’s breath and voicing controls to help distinguish words such as “hate” and “ate.” The Spanish presets keep their own consonant sounds.

The [renderer](../../src/synth/diffsinger.js) loads each singer’s ONNX files and voice vectors locally. Both singers predict tension. Nishiren also predicts breath and voicing. Each model and its vocoder share one pitch curve sampled every 512 samples at 44.1 kHz. No synthesis request sends the words, images or audio to a third-party service.

On Apple silicon Macs the vocoder tries WebGPU and can retry on CPU. Set `DITTY_VOICE_DEVICE=cpu` before startup to force CPU inference in the web edition. The [iPhone app](../../../ios/) uses a native ONNX Runtime session. The first take loads the models and may take tens of seconds. A repeated take can reuse audio in memory. A new performance after eviction or restart can differ slightly because the models sample noise. Save the WAV or MP4 to preserve a particular performance.
