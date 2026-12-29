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

## Model and playback

The input has 262 elements. It describes the current phone, its neighbours, elapsed and remaining time, pitch relative to the register centre, and timbre. A phone is one speech sound such as the /m/ in “moon.” Each phone has two time curves so a voiced sound can open and close differently from a stop. Another input models the change of vowel in sounds like the one in “my”. Longer notes delay that shift. Two hidden layers have 256 and 192 units with leaky ReLU activations. Training compared levels, spectral shape, differences between neighbouring partials and the relative energy in each harmonic. During training similar phonemes shared information about their vowel or consonant class. Related timbres shared register and brightness features. The first weight matrix incorporates both transformations for playback. I used an exponential moving average of the weights from the fifth training pass. The tests compare how quickly a held and a short /ay/ move from the first vowel toward the second.

The 103 outputs describe two levels, a spectral envelope at 77 frequencies from 80 to 18,400 Hz, and 24 bands of noise. The [decoder](../../src/synth/acoustic.js) samples the envelope at the requested fundamental and each overtone, for 30 or 46 partials per frame. This lets a note slide through the resonances of a vowel. The [oscillator and noise generator](../../src/synth/pulse.js) produce audio at 44.1 kHz.

Each timbre has its own [pulse shape](../../src/synth/pulse-shape.js). To compare the phase of partials without knowing where a cycle began, I measured the difference between the sum of two phases and the phase at their combined frequency. I fitted a weighted combination of the minimum-phase response and harmonic offsets, then tuned their variation by ear and by comparing the waveform statistics of sustained vowels. The phase offsets move smoothly through each sound. Breath and fricatives use a separate noise generator. The tests compare the portable renderer with the Accelerate implementation used on iPhone.

The version 3 file stores one row-major matrix per layer, signed eight-bit weights encoded in base64, one scale per output column and floating-point biases. The order of `phones` and `profiles` determines the input columns. `sp` denotes a rest and `gs` a brief separation. `knots` and `bands` are increasing frequencies in Hz.

The file contains no sound recordings, song scores, text transcripts, external bank data or links to the source videos. Inference runs offline. This is an independent approximation of the singers, with no original Voctro software or voice banks.
