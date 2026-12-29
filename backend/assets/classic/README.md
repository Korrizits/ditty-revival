# Classic acoustic profiles

The revival generates a new vocal from lyrics and notes. It shares one acoustic network between nine timbres. Internally, each timbre is a separate input to the model. A preset can then add articulation, pitch gestures and effects to that timbre. The [research notes](../../../docs/voices.md) explain how the project relates to the original app.

## Reference and validation

I marked 4,940 speech sounds in 66 messages from two locally supplied 2018 compilations. For the repeated accompaniments I aligned excerpts and estimated the shared background. I also isolated the foreground, estimated echo on affected passages, marked the pronunciation by ear and refined the boundaries with speech recognition features and spectral changes. I excluded instrumental gaps, repeated tails and overlapping vocals where possible.

These groups are working descriptions of the sounds. They do not establish the number or identities of the performers. The settings in [voices.js](../../src/voices.js) map the groups to the editor.

| Profile | Centre, Hz | Fit clips | Check clips | Marked sounds |
| --- | ---: | ---: | ---: | ---: |
| Pop | 390 | 27 | 4 | 2,679 |
| Tenor | 224 | 3 | 1 | 191 |
| Opera | 255 | 2 | 1 | 214 |
| Alto | 365 | 3 | 1 | 544 |
| Light | 342 | 6 | 1 | 442 |
| Soul | 392 | 6 | 1 | 264 |
| Indie | 323 | 3 | 1 | 219 |
| Belt | 343 | 2 | 1 | 157 |
| Brass | 224 | 2 | 1 | 230 |

The 54 fitting clips cover 4,000 labelled sounds over 122,897 five-millisecond frames. I sampled 64,831 frames for training to limit the influence of the most common recordings. A further 12 clips with 940 sounds over 26,272 frames helped evaluate checkpoints. I compared versions on new lyrics as well. These checks cover unfamiliar words in a limited range of recordings. Some backing tracks repeat across the split. Several speakers and consonants have very little data. Background leakage, incomplete word endings and an overly smooth tone can still affect a render.

## Model and playback

The input has 161 elements. It describes the current phone, its neighbours, elapsed and remaining time, pitch relative to the register centre, and timbre. A phone is one speech sound such as the /m/ in “moon.” Two hidden layers have 183 and 147 units with leaky ReLU activations. The fit combined a robust level and spectral loss with a comparison of the relative energy in each harmonic. The tenth training pass was selected after listening tests.

The 103 outputs describe two levels, a spectral envelope at 77 frequencies from 80 to 18,400 Hz, and 24 bands of noise. The [decoder](../../src/synth/acoustic.js) samples the envelope at the requested fundamental and each overtone, for 30 or 46 partials per frame. This lets a note slide through the resonances of a vowel. The [oscillator and noise generator](../../src/synth/pulse.js) produce audio at 44.1 kHz.

Each timbre has its own [pulse shape](../../src/synth/pulse-shape.js). To compare the phase of partials without knowing where a cycle began, I measured the difference between the sum of two phases and the phase at their combined frequency. I fitted a weighted combination of the minimum-phase response and harmonic offsets, then tuned their variation by ear and by comparing the waveform statistics of sustained vowels. The phase offsets move smoothly through each sound. Breath and fricatives use a separate noise generator. The tests compare the portable renderer with the Accelerate implementation used on iPhone.

The version 2 file stores one row-major matrix per layer, signed eight-bit weights encoded in base64, one scale per output column and floating-point biases. The order of `phones` and `profiles` determines the input columns. `sp` denotes a rest and `gs` a brief separation. `knots` and `bands` are increasing frequencies in Hz.

The file contains no sound recordings, song scores, text transcripts, external bank data or links to the source videos. Inference runs offline. This is an independent approximation of the singers, with no original Voctro software or voice banks.
