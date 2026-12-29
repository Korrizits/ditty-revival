# Classic acoustic profiles

These are independent models for the revival. Their inputs are the current phone, its neighbours, where the singer is within the sound, and a continuous pitch. A phone is a single speech sound such as the /m/ in “moon.” The output describes the changing strengths of harmonics and noise. The [oscillator and noise generator](../../src/synth/pulse.js) produce new audio at 44.1 kHz.

## High lead

The reference set was 31 different messages over a common accompaniment in two locally supplied 2018 compilations. The [research notes](../../../docs/voices.md) describe how the voice was isolated. A beat-by-beat listening pass, speech recognition features and a duration-constrained alignment assigned 2,679 individual phone regions. Four messages were held out. The acoustic network was fit on the other 27, using 64,107 five-millisecond frames. Validation used 9,720 frames from the four held-out messages. These share the backing, so this checks different words at a familiar range of pitches. It does not establish how well the singer generalizes to every tune.

The profile predicts two levels, 30 harmonic amplitudes and 24 noise bands. It has two hidden layers of 160 and 132 units. The fitting process used a weighted robust loss, reduced the influence of ambiguous boundaries, and kept the best validation checkpoint. A few phones were rare. In particular, the source material provided little coverage of /ɔɪ/ and /tʃ/.

## File format

- `reference` gives the register centre in Hz. Pitch features use semitone distances from it.
- `phones` gives the ordered inventory. `sp` is a rest and `gs` is a brief separation.
- `order` is the number of harmonic partials and `bands` are the noise band centres in Hz.
- Each dense layer stores a row-major matrix of signed eight-bit weights in base64, one scale per output column and floating-point biases. [The decoder](../../src/synth/acoustic.js) checks the dimensions before inference.

The profiles contain no recordings, texts, original scores, speaker embeddings from other banks or source-video links. The application needs no training tools or network connection for inference. The profiles approximate a sound. They do not identify the original performers or recover the original Voctro software.
