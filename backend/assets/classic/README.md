# Classic acoustic profiles

The revival generates a new vocal from lyrics and notes. It shares one acoustic network between ten timbres. Internally, each timbre is a separate input to the model. A preset can then add articulation, pitch gestures and effects to that timbre. The [research notes](../../../docs/voices.md) explain how the project relates to the original app.

## Reference and validation

I marked 5,295 speech sounds in 72 messages from two locally supplied 2018 compilations. For the repeated accompaniments I aligned excerpts and estimated the shared background. I also isolated the foreground, estimated echo on affected passages, marked the pronunciation by ear and refined the boundaries with speech recognition features and spectral changes. I excluded instrumental gaps, repeated tails and overlapping vocals where possible.

These groups are working descriptions of the sounds. They do not establish the number or identities of the performers. The settings in [voices.js](../../src/voices.js) map the groups to the editor.

| Profile | Centre, Hz | Fit clips | Check clips | Marked sounds |
| --- | ---: | ---: | ---: | ---: |
| Pop | 390 | 27 | 4 | 2,679 |
| Tenor | 224 | 4 | 1 | 244 |
| Opera | 255 | 3 | 1 | 312 |
| Alto | 365 | 3 | 1 | 544 |
| Light | 342 | 8 | 1 | 557 |
| Soul | 392 | 6 | 1 | 264 |
| Indie | 323 | 3 | 1 | 219 |
| Belt | 343 | 2 | 1 | 157 |
| Brass | 224 | 2 | 1 | 230 |
| Power | 371 | 1 | 1 | 89 |

The 59 clips used for fitting cover 4,325 labelled sounds over 133,937 five-millisecond frames. Training used all of those frames, with lower weights on examples from the most common recordings. A further 13 clips with 970 sounds over 27,000 frames helped evaluate checkpoints. I compared versions on new lyrics as well. These checks cover unfamiliar words in a limited range of recordings. Some backing tracks repeat across the split. Several speakers and consonants have very little data. Background leakage, incomplete word endings and an overly smooth tone can still affect a render.

I also checked each held-out message against all ten profiles. I used the labelled vowels and measured pitch as input, then compared the distribution of energy among the strongest harmonics and the error in their levels in dB. The closest group agreed with the listening label on 12 of 13 messages. One Tenor clip scored closer to Belt. The same examples informed model selection. In a separate set of seven Pop passages, all seven scored closest to Pop. The total of 364 labelled sounds in those extra passages is separate from the table above. This small check measures the acoustic model’s ability to distinguish the groups. It cannot establish the identity of a singer or the fidelity of the whole performance.

## Final calibration

I adjusted the network on the same 59 training messages. I compared the energy in each harmonic with a dry prediction and with the rendered voice. A separate loss measured level changes through a syllable. I averaged three fits before quantizing the weights. Playback still uses one network. The Alto preset also gives shorter vowels more presence and softens bursts from stop consonants.

To check the result, I used the same phone boundaries and pitch for both renderers on 24 messages outside training. These include the 13 checkpoint messages and 11 additional excerpts. I matched the 85th percentile of the active levels, compared log power in 56 frequency bands every 5 ms and weighted louder bands more heavily. Mean absolute error across the messages fell from 6.67 to 6.57 dB relative to [the previous rendering code](https://github.com/Korrizits/ditty-revival/tree/38b37afa64d201b10d34200234a88fa07b0f51f3). Error fell in 23 clips. The Belt example was 0.06 dB worse. This is a small change in spectral error. The check uses known timing and contributed to model selection. It does not test pronunciation from new text or measure how often a listener mistakes the revival for the original.

## Consonant calibration

A later fit used 12 phrases spanning the ten timbres. It adjusted the existing noise level and 15 noise bands between 1,650 and 10,700 Hz. Both hidden layers, all harmonic outputs, model dimensions and sampling rate stayed fixed. Short lower-register /v/ sounds also receive up to 1.5 dB less friction, except for a fresh Tenor attack.

Relative to [the previous engine](https://github.com/Korrizits/ditty-revival/commit/31f1c80), mean spectral error on nine additional phrases moved from 5.132 to 5.131 dB. Six improved. On 25 short /v/ excerpts, 17 improved and the mean moved from 5.884 to 5.874 dB. The excerpts include overlaps and helped select the settings. These small differences do not establish an audible improvement on unfamiliar lyrics.

## Model and playback

The input has 262 elements. It describes the current phone, its neighbours, elapsed and remaining time, pitch relative to the register centre, and timbre. A phone is one speech sound such as the /m/ in “moon.” Each phone has two time curves so a voiced sound can open and close differently from a stop. Another input models the change of vowel in sounds like the one in “my”. Longer notes delay that shift. Two hidden layers have 256 and 192 units with leaky ReLU activations. Training compared levels, spectral shape, differences between neighbouring partials and the relative energy in each harmonic. During training similar phonemes shared information about their vowel or consonant class. Related timbres shared register and brightness features. The first weight matrix incorporates both transformations for playback. I started the final calibration with an exponential moving average of the weights from the fifth training pass. The tests compare how quickly a held and a short /ay/ move from the first vowel toward the second.

The 103 outputs describe two levels, a spectral envelope at 77 frequencies from 80 to 18,400 Hz, and 24 bands of noise. The [decoder](../../src/synth/acoustic.js) samples the envelope at the requested fundamental and each overtone, for 30 or 46 partials per frame. This lets a note slide through the resonances of a vowel. The [oscillator and noise generator](../../src/synth/pulse.js) produce audio at 44.1 kHz.

Each timbre has its own [pulse shape](../../src/synth/pulse-shape.js). To compare the phase of partials without knowing where a cycle began, I measured the difference between the sum of two phases and the phase at their combined frequency. I fitted a weighted combination of the minimum-phase response and harmonic offsets, then tuned their variation by ear and by comparing the waveform statistics of sustained vowels. The phase offsets move smoothly through each sound. Breath and fricatives use a separate noise generator. The tests compare the portable renderer with the Accelerate implementation used on iPhone.

The version 3 file stores one row-major matrix per layer, signed eight-bit weights encoded in base64, one scale per output column and floating-point biases. The order of `phones` and `profiles` determines the input columns. `sp` denotes a rest and `gs` a brief separation. `knots` and `bands` are increasing frequencies in Hz.

The file contains no sound recordings, song scores, text transcripts, external bank data or links to the source videos. Inference runs offline. This is an independent approximation of the singers, with no original Voctro software or voice banks.
