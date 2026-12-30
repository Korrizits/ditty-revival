# Where Ditty's voices came from

[Voctro's project page](https://hector.github.io/voiceful.io/index.html) identifies the work as custom singing voices for Zya's Ditty. [Voicemod later acquired Voctro Labs](https://www.voicemod.com/latest-press-releases/voicemod-acquires-voctro-labs-to-power-the-ai-singing-generation).

[Blaauw and Bonada's 2017 paper, section 4.1](https://www.mdpi.com/2076-3417/7/12/1313) describes proprietary English male and female datasets called M1 and F1. The performers sang 524 short sentences apiece, holding one pitch and a roughly even rhythm. The sentences covered a wide variety of transitions between sounds. The [companion research page](https://mtg.github.io/singing-synthesis-demos/) credits Zya for both datasets. Neither source links a particular research voice to a shipped preset or names the actors.

[Zya's patent application](https://patents.google.com/patent/WO2018217790A1/en) separates the task of fitting syllables to music from the task of synthesizing the singer. It discusses interchangeable synthesis methods including hidden Markov models, diphones and unit selection. It leaves open which method produced a particular clip. I found no verified public release of the production models.

## What the catalog identifies

All 271 [catalog entries](../song_catalog.csv) have a voice field. The 30 exact strings group into 15 language and role pairs. The counts describe song listings. Several roles could share a performer. To recover a complete identifier, join `voctro`, language, role and suffix with underscores. For example, `voctro_en_fpop2_2pitches_v2_1` occurs ten times.

| Language | Role | Suffix and number of listings | Total |
| --- | --- | --- | ---: |
| en | `darkforce1` | `v1_1` (5) | 5 |
| en | `fpop1` | `v1_1` (19), `v2` (1), `v2_1` (6) | 26 |
| en | `fpop2` | `2pitches_v1_1` (3), `2pitches_v2_1` (10), `2pitches_v3_1` (8) | 21 |
| en | `fpop3` | `v1_1` (7), `v2_1` (14) | 21 |
| en | `frnb1` | `v1_1` (15), `v2_1` (21) | 36 |
| en | `mcntry1` | `v1_1` (1), `v2_1` (5), `v3_1` (1) | 7 |
| en | `mdracul1` | `v2_1` (6), `v3_ghost1` (1) | 7 |
| en | `mopera1` | `v1_1` (11), `v2_1` (30) | 41 |
| en | `mpop1` | `v1_1` (2), `v2` (2), `v2_1` (13) | 17 |
| en | `mpop2` | `v1_1` (1), `v2_1` (9) | 10 |
| en | `mrap1` | `v1_1` (3), `v2_1` (31) | 34 |
| en | `mrap2` | `v1` (1) | 1 |
| en | `mrnb1` | `v1_1` (3), `v2_1` (29) | 32 |
| es | `maika` | `v1` (5) | 5 |
| es | `mpop1` | `v2` (8) | 8 |

## Listening and measuring the high lead

The two supplied 2018 meme compilations ran about 11 and 13 minutes. Both used stereo AAC at 44.1 kHz. I listened to excerpts from both, then checked the separated lead against the mix. No source clips, extracted stems or transcriptions are included here.

1. Find examples that share the accompaniment. Refine their offsets by cross-correlation. Estimate the shared component of each time and frequency bin across takes, adjust for local gain, and subtract it. Check for repeats across compilations. A near-duplicate pair in a different group reached 0.97 waveform correlation over the entire excerpt.
2. In the high-lead group, 31 distinct messages have matching backing. Analyze the first 15.1 seconds from each aligned entrance. Measure fundamental frequency by Praat autocorrelation every 5 ms, using a 142–800 Hz search range. Retain estimates over 160 Hz with strength at least 0.76 and local level above −34 dBFS. This favors the sustained parts of notes.
3. Compare attacks relative to each clip's own median pitch between 190 and 350 ms. Compare steady portions between 250 and 600 ms. The first few estimates sit at an analysis boundary. A second measurement between 15 and 35 ms checks sensitivity to that boundary.

| Measurement | Result |
| --- | ---: |
| Retained pitch frames | 76,021 |
| Median across retained frames | 425 Hz |
| Middle half of frame frequencies | 373–450 Hz |
| Median rise from the aligned boundary | 7.9 semitones |
| Median rise from 15–35 ms | 7.3 semitones |
| Median first approach to within 27 cents of the plateau | 180 ms |
| Median within-take pitch standard deviation on the steady portion | 8 cents |

Two takes with the same initial sound reached 0.98 waveform correlation over 530 ms and then diverged. This is evidence for highly repeatable attacks. A single accompaniment also constrains the pitch and timing of every message in this set. The 425 Hz figure describes this passage only. It should never be used to retune every voice or transpose every song.

The earlier [listening notes](../REFERENCE_ANALYSIS.md#2-audio-evidence) describe lower examples. A meaningful listening test uses fresh words, checks the sound of each vowel and consonant, and measures pitch motion separately from the key of the arrangement.

## Separating the echo

The lower recordings include at least two different effects. Some have a diffuse room tail. In others, whole syllables repeat at regular intervals. To locate the latter, measure peaks in the real cepstrum of the isolated voice and check the delayed signal against the original across frequency bands. Six excerpts had strong peaks near 126, 197, 400, 400, 606 and 667 ms. The repeated 400 ms interval occurred on two separate messages.

In those six examples the return near 950 Hz was roughly 22–30% of the direct amplitude. Above 5 kHz the estimate was usually below 2%. The effect in the app uses a high-pass at 390 Hz, a low-pass at 1,780 Hz and a separate feedback path. It leaves the first attack alone. For a new arrangement the repeat follows a fraction or a multiple of the beat. These settings approximate the measurements and do not identify the original effect or its controls.

## English Tenor vowel colour

For the sustained vowel in words such as ?my? and ?sky?, the English Tenor changes the balance of its harmonics during the glide. The profile interpolates between three points in time and five octave bands from 400 Hz to 6.4 kHz. Each gain stays within 1.45 dB. The adjustment fades over six frames at each edge and skips vowels shorter than 160 ms. Pitch, timing and breath stay unchanged. Other presets that use the same acoustic layer keep their own delivery.

The fit reduced spectral error on five tuning phrases with the articulation scheduler enabled. The three smallest changes were under 0.006 dB. These measurements describe the tuning set and do not establish a perceptible improvement on new text.

## Opera vibrato and lyric pacing

In natural delivery, Opera estimates the typical time between connected vowel starts across the take. It excludes rests and counts a syllable held over several pitches once. Fast passages use a narrower, faster vibrato. At slower pacing the swing widens and slows. The oscillator keeps running through consonants inside each phrase.

With fewer than six linked intervals, Opera keeps the original 5.42 Hz setting. The adjustment gradually reaches full strength at ten intervals. Median intervals of 400 to 420 ms keep the original setting. Hard tune, rap and other singers retain their own pitch behavior.

This relationship is a heuristic based on four reference performances. A different lyric can change the result on the same arrangement. Matching vibrato rate and width alone does not establish that a whole performance sounds identical.
