# Guest singers

The [19 default presets](../../assets/classic/README.md) work without any of the banks here. The optional guests provide three more performers, each with its own recorded transitions. Adding one leaves **Match the song** and all existing presets unchanged.

## Setup

Review the bank terms below and run `npm run setup:voices` after standard setup. Allow another 466 MB of downloads and 460 MiB installed, plus temporary extraction space. Setup processes one archive at a time. It needs libarchive's `tar` on macOS or Windows, or `bsdtar` on Linux.

To install one bank, use its option in the table. The command accepts the original archive from its creator if a host is unavailable.

```sh
node backend/tools/voice.mjs --jlyn
node backend/tools/voice.mjs --canary --file "/path/to/Canary Arpasing 1.0.zip"
```

The installer verifies a pinned SHA-256 checksum before extracting files under `backend/singers/utau/voices/`. Existing installations are skipped. A failed download leaves the other banks usable. The command reports which bank failed and exits with a nonzero status. Keep this ignored directory out of source control, deployment bundles and shared zip files.

## Available guests

| Source | Option | Picker name |
| --- | --- | --- |
| [Canary Arpasing](https://jaevocalproject.weebly.com/canary.html) by JAE VOCAL PROJECT and Mina Moonrise | `--canary` | Canary |
| [Ser0](https://jaevocalproject.weebly.com/ser0.html) by Purpled and JAE VOCAL PROJECT | `--ser0` | Ser0 |
| [J-LYN](https://vlbonnieutauvoice.carrd.co/) by vlbonnie | `--jlyn` | J-LYN |

After changing banks, restart the server and reload the page. **Match the song** checks the current voice assignments for saved imports. Previously exported videos keep their original audio and credits.

## Usage and attribution

The app displays the bank name on the video and in the exported file's artist and comment fields. Preserve these notices when sharing. The software license does not grant rights to other creators' banks. This project uses the banks locally and makes no claim of commercial approval. Check each creator's current terms and the downloaded readme before sharing work.

- **Canary Arpasing** has [restrictions on redistribution, sample editing, political content, offensive uses and AI](https://jaevocalproject.weebly.com/canary.html). Commercial use needs permission.
- **Ser0** permits sample-based UTAU-derived synthesis. [The rules](https://jaevocalproject.weebly.com/ser0.html) cover offensive content, voice repurposing, AI and self-published commercial work.
- **J-LYN** requires its name on work using the voice. [The current terms](https://vlbonnieutauvoice.carrd.co/) supersede older instructions in the archive, require asking before commercial or indie use and prohibit AI synthesis.

## How it sings

The English banks use ARPAsing aliases such as `- k`, `k ae` and `ae t`. Each `oto.ini` maps a transition to a portion of a WAV and specifies consonant duration, preutterance and overlap. The renderer places the vowel on the beat and fits the consonants into the preceding interval. It varies the recorded pitch layer, uses pitch-synchronous overlap and add to sustain vowels, and crossfades neighboring samples. Natural uses glides and delayed vibrato. Hard tune makes quick steps. Rap shortens vowels and uses a pitch accent on each attack. See [the renderer](../../src/synth/utau.js) and [phrasing](../../src/synth/phrasing.js).

For a compatible English ARPAsing bank you have permission to use, `UTAU_VOICE` accepts a directory containing `prefix.map` and pitch folders, or a single `oto.ini`. Custom banks replace the picker. Check its `character.txt` name and attribution in a sample export. [The backend guide](../../README.md) also describes the external singer interface.
