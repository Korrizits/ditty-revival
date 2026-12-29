# Rebuilding Ditty

This independent revival of Zya's musical messenger runs in a browser and in iPhone, Mac and Windows apps. The project at `5f2b298` already contained a Kotlin/Jetpack Compose revival, a Node renderer, musical scores, an instrument bank, a catalog and notes on the original service. Its examples were earlier revival renders. They do not establish what the original singer sounded like.

## 1. What the original did

Zya's [March 2015 announcement](https://www.prnewswire.com/news-releases/ditty-debuts-musical-conversations-on-new-facebook-messenger-platform-300056012.html) describes a Messenger app that sang a typed message to a selected tune and sent a lyric video. By 2016, a [walkthrough with screenshots](https://edtechpicks.org/2016/11/make-music-music-video-awesome-app/) showed how capitalization affected the words and how to add media. The [Android 2.9 listing](https://www.malavida.com/es/soft/ditty/android/) shows a social feed, Discover, a centered editor, Enhance, GIF search and Filter + Share.

The [archived ditty.it entry point](https://web.archive.org/web/20190917044020id_/http://ditty.it/) chose an app store for mobile visitors and redirected desktop browsers to [Zya's product page](https://web.archive.org/web/20190917044020id_/http://zyamusic.com/products/ditty). It paired a three-phone illustration with a video and store links on a red palm-tree background. In this revival, [the app](http://localhost:8080/) is the home page. [The product page](http://localhost:8080/products/ditty) uses original artwork, working links to the editor, and a new six-take gallery. The old newsletter, storefront and corporate navigation are omitted.

### Watch the original app

The [watch guide](http://localhost:8080/about#originals) separates six uploads from [Ditty’s channel](https://www.youtube.com/channel/UCknDSh41Lm-zlaoSOtvGnpQ/videos) and six from the community. The links open in a separate tab. The app loads neither a third-party player nor remote audio in the background.

| Source | What to look for |
| --- | --- |
| [March 2015 launch](https://www.youtube.com/watch?v=kutPArVfQVE) and [Engadget hands-on](https://www.youtube.com/watch?v=_W1WUEOOrIA&t=42s) | The first Messenger version. The hands-on shows the transition from composing to animated words around 0:42–0:48 and a full-message ending around 1:04. |
| [2.0 preview](https://www.youtube.com/watch?v=Em3qXLSmlWc&t=3s) · September 2015 | The keyboard, track artwork and the switch from graphic backgrounds to camera footage. |
| [30 Dittys in 30 Days](https://www.youtube.com/watch?v=G6WGx5pVczk) · November 2015 | Eight and a half minutes of examples. Compare the lettering, watermark and lyric placement over footage. |
| [2.4 trailer](https://www.youtube.com/watch?v=dDe2nTgRv5Y&t=3s) · March 2016 | Message entry around 0:03, songs at 0:06, image search around 0:09 and sharing around 0:15. Also embedded in the [voice developer’s portfolio](https://hector.github.io/voiceful.io/index.html). |
| [Classroom example](https://www.youtube.com/watch?v=ZnkTN3KYZaw) · November 2016 | A single 17-second square clip. Solid colors and shapes alternate before the complete message settles at about 0:14. |
| [Holiday trailer](https://www.youtube.com/watch?v=Htg43ZRKOhI&t=12s) · December 2017 | The later app framing, including a shared clip viewed on a phone. |
| [2018 collection](https://www.youtube.com/watch?v=tsOc52xVRQE&t=15s) and [the requested 2018 compilation](https://www.youtube.com/watch?v=DWX2ptiGsds) | Later user edits with square video, GIFs and a lowercase ditty.it watermark. Some user edits contain explicit language. |
| [First Foxfleep compilation](https://www.youtube.com/watch?v=bUdQpDvfhvA), [volume 31](https://www.youtube.com/watch?v=YNC7MGUo8iE) and [The End of Ditty](https://www.youtube.com/watch?v=OKr-s2e9lyA) | January to October 2019. The last upload includes phone footage from the shutdown. |

Try [the birthday clip at 2:15](https://www.youtube.com/watch?v=G6WGx5pVczk&t=135s) in the 2015 reel for the script lettering and early DITTY.CO mark. In the [2018 compilation at 1:15](https://www.youtube.com/watch?v=DWX2ptiGsds&t=75s), a large centered word gives way to a tiled layout and a stacked closing message above the later ditty.it mark.

These observations use public page details and silent preview frames. They do not establish how any of these soundtracks were synthesized.

## 2. Audio evidence

[Voctro Labs](https://voctrolabs.com/) lists Ditty for Messenger in its portfolio. [Voicemod](https://www.voicemod.net/en/about/) describes the later acquisition of Voctro. The repository's [catalog](song_catalog.csv) names roles and versions such as `voctro_en_fpop1_v2_1`. A role identifier does not supply its voice model, source recordings or backing track. The repository does not contain the original production service.

[Voctro’s project description](https://hector.github.io/voiceful.io/index.html) says it developed custom singers for Ditty. [Blaauw and Bonada, section 4.1](https://www.mdpi.com/2076-3417/7/12/1313), describe male and female English recordings of sentences sung at one pitch. They credit Zya for the English data. The paper does not establish which recordings or synthesis method produced any particular Ditty clip.

The following targets come from the [original project notes at 5f2b298](https://github.com/Korrizits/ditty-revival/blob/5f2b298/REFERENCE_ANALYSIS.md). They describe separate clips previously studied by the project author. They have not been independently measured on the linked YouTube videos.

| Earlier observation | Decision in the web version |
| --- | --- |
| Three fast performances were close to 15.9 seconds, 480 × 480 at 30 fps, with 44.1 kHz AAC | Encode square H.264/AAC. Vary the ending to fit the score and the selected cut. |
| A high lead had a median fundamental near 350–370 Hz. Faster notes were often only 100–250 ms. | Center the high part near F♯4, select a register for the tune and use stepped pitches in Hard tune. |
| Voice was prominent over full instrumentation | Balance the vocal against the band, briefly duck the band under syllables and let the instruments rise during the ending. |
| A fourth, slower delivery had sustained vowels and audible slides | Keep a separate Natural setting, detailed below. |

The 0.3.0 release uses two separately released DiffSinger banks. [Nishiren DS v2.1](https://github.com/Gardanana/Nishiren-AI-Diffsinger) provides the higher voices and [Aceloid 01](https://utaudb.cc/vb.php?id=181) the lower ones. Both accept phonemes, note durations and a continuous pitch curve. The [voice guide](backend/singers/diffsinger/README.md) lists the modes, performers and terms. Three optional [recorded guests](backend/singers/utau/README.md) use a different synthesis method.

For a second listening pass I used two locally supplied 2018 compilations. I found 31 different messages sung over the same accompaniment. Their high lead reached a steady pitch about 180 ms after the start, climbing nearly eight semitones. The [voice research notes](docs/voices.md) give the measurements, their limits and a breakdown of all 30 voice identifiers. The repository's revival demos were excluded from the reference set. The production Voctro models and Zya’s commercial music catalog are unavailable here. An exact voice match cannot be verified.

## 3. Visual evidence and timing

I inspected silent YouTube storyboard images from the [requested compilation](https://www.youtube.com/watch?v=DWX2ptiGsds) at approximately five-second intervals and contact sheets of 100 storyboard frames for each of the 32 entries found in the [requested playlist](https://www.youtube.com/playlist?list=PLC6rNUYiX1I7RyjzwOsoYfTfyX-Msafrr). The images show the range of compositions. The separate listening pass covers the two local videos. I haven't verified the sound of every playlist entry.

- Shots alternate between animated type on solid colors, words over short loops and words over camera footage.
- The most common treatment is one uppercase word in the center. Repeated words can change font or position. Other treatments include script, colored outlines, large cropped letters, tiny labels and tiled copies.
- The closing frame stacks the message. One word can switch to script and the last word gets extra space. The mark stays at the lower right.
- The earlier project measurements put the end card near the last 3.5 seconds of a normal clip. This version uses the final note time and shows the message as the backing continues.

### Word size over footage

I checked 66 legible centered words in silent previews from the requested compilation and four volumes of the playlist. This is a selected sample of ordinary words. I excluded closing cards, tiled layouts, strong motion and ambiguous backgrounds. I measured the near-white text region around the center of each square, trimming the outermost 1.4% of bright pixels on either side. The previews are only 90 pixels high. These proportions are approximate.

The median width was 53% of the square, with the middle half between 51% and 54%. The previous local renderer often filled about 78% for longer words. Fitting measured glyphs into a 273 × 170 region on the 480 × 480 canvas gave a local median of 53% across 264 comparable frames with varied fonts. The local median height was 20% versus 24% in the preview sample. The [centering test](backend/test/video.test.js) checks the rendered ink of narrow and wide words. Emphatic words, animated transitions and the end card can extend beyond that box.

## 4. Matching the editor

The two selectable layouts use the same saved data. **Ditty 2.9** follows the later social screens, including the red header, raised plus button, four tabs, song disc and circular Next control. **Android revival** follows the repository's Compose client, including its center create button and full-width action bars. Both share a browser-based song picker, editor, media tools and local profile. The camera and file picker use browser controls.

The reconstruction replaces third-party GIF search with 24 locally animated reactions and file import. Text 2 GIF chooses loops from the message. The feed and tag counts reflect this browser's posts. There is no public account, friend graph, remote feed or payment system.

## 5. Matching words to notes

Zya's [published patent application WO2018217790A1](https://patents.google.com/patent/WO2018217790A1/en) describes analyzing phrases and supplying a singer with syllable and note pairs. The implementation here uses its own alignment costs. It scores possible note assignments, favors stressed syllables on stronger beats, accounts for written rests and holds vowels across excess notes. For short lines, some sentence endings repeat. A recorded or MIDI import retains the timing of the user's notes.

Both the browser and the video encoder use the same [timing plan](backend/src/timing.js) and [drawing code](backend/src/video/scene.js). Seeking recomputes a frame at the selected audio time. Each planned frame is deterministic. The neural singers can vary between fresh performances. Font rasterization, compression and how a browser handles color can still produce small pixel differences.

## 6. How to compare a render

1. Try the [local example gallery](http://localhost:8080/about#examples). Remix opens the same words, song, voice and background in the composer. The [offline comparison player](README.md#compare-singers) lets you listen to all installed presets without waiting between auditions.
2. Open the singer picker and audition two presets without changing the message. Compare the consonant just before a beat, the vowel on that beat, repeated words and the end of each phrase.
3. In Enhance, save the WAV. Then export the MP4. The video uses the same mix with AAC compression. The artist and comment fields preserve the bank credit.
4. The [browser tests](backend/tools/browser-test.mjs) check the preview, seeking, camera and microphone simulations, downloads, private posts and remixes. The [video tests](backend/test/video.test.js) inspect the encoded streams with FFprobe.

I auditioned locally generated takes without routing playback to the computer speakers. For an audio comparison, use an authorized local source. Match levels before comparing initial consonants, steady vowels, pitch changes, vibrato onset and releases. Instruments and compression in a finished video can affect both brightness and apparent pitch.

The [comparison builder](backend/tools/listen/record.mjs) calls the singer once per preset. It takes two passes through the mixer with that vocal, one with accompaniment and one without. It cuts both from the same sample. Each version is mastered separately, so the vocal can change level when switching. Compare timing and pronunciation within a pair. Changing singers can also change register and delivery.

## 7. Natural delivery

The earlier notes describe a fourth render with a median pitch near MIDI 66, glides of roughly 40–140 ms, small overshoots, a two-semitone pickup into phrases and vibrato near 6 Hz that begins around half a second into longer notes. The web version uses [phrase-level pitch contours](backend/src/synth/phrasing.js) with a delayed vibrato and per-role variations. A held vowel keeps its final consonant until the end of the last note. Rap uses short attacks and shorter vowel tails. The result is an approximation of the performance styles.

## 8. Local listening and measurements

The [mastering stage](backend/src/master.js) aims for −14.25 LUFS. It measures overlapping 400 ms windows using [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770/en) weighting and gating. The filter parameters follow [libebur128](https://github.com/jiixyj/libebur128/blob/master/ebur128/ebur128.c). Two look-ahead limiters control sharp attacks. This narrows the jump in perceived level when switching voices.

For version 0.3.0 I checked eight local mixes of **Text Me Back**. FFmpeg’s `ebur128=peak=true` filter analyzed each 44.1 kHz mono WAV before AAC encoding. Each lasted 15.92 seconds.

| Preset | Delivery | Integrated loudness | True peak |
| --- | --- | --- | --- |
| Pop · video games | Hard tune | −14.2 LUFS | −2.4 dBTP |
| Pop · pick up the phone | Hard tune | −14.1 LUFS | −2.3 dBTP |
| Pop · banana | Natural | −14.3 LUFS | −2.7 dBTP |
| Tenor | Hard tune | −14.2 LUFS | −1.3 dBTP |
| Tenor ES | Natural | −14.2 LUFS | −2.2 dBTP |
| Español | Natural | −14.3 LUFS | −2.8 dBTP |
| Rap | Rap | −14.4 LUFS | −2.2 dBTP |
| Low Rap | Rap | −14.4 LUFS | −2.4 dBTP |

In some Pop takes “hate” sounded like “ate.” The [singer controls](backend/src/synth/lead-delivery.js) now reduce voicing and bring out air during a voiced-over English /h/. They leave the quiet start of “he” alone. I listened to both lines again, then checked “pick up the phone” for the opening /p/ and final /n/. For Tenor I checked “sing,” “laugh” and “play.” I also listened to separate Spanish phrases using both banks.

The repository’s [earlier analysis](https://github.com/Korrizits/ditty-revival/blob/5f2b298/REFERENCE_ANALYSIS.md) describes a high voice with strong upper harmonics. I compared seven local Pop lines in Hard tune before and after changing vowel delivery and EQ. I measured the isolated vocal at 16 ms intervals inside notes, using 2,048-sample Hann windows and the score pitch to locate harmonic peaks. Across the voiced windows the sixth harmonic was about 12 dB below the fundamental before tuning and 3 dB below afterward. The repeated-vowel line still had a larger gap than most lines. These figures compare two revival builds. They do not measure the original recordings or establish a voice match.

## 9. Performance checks

- **Timing.** The [lead tests](backend/test/lead.test.js) fit a line to all 70 arrangements in three delivery modes. They check frame budgets, held vowels, pickups, written rests and Spanish sounds.
- **Pitch.** The [pitch test](backend/test/utau.test.js) measures five sustained hard-tuned notes from each installed preset. It uses the voiced portion from 140 to 350 ms after each onset. This tests pitch tracking independently of the accompaniment.
- **Switching voices.** Selecting Pop, Bright and then Pop again returned an identical first and last WAV. The same happened when switching between Tenor and both Spanish roles. The worker retains recent takes in memory. Fresh diffusion renders can differ after eviction or a server restart.
- **Acceleration.** With the same mel spectrogram and pitch as inputs, the largest sample difference between the Nishiren vocoder’s CPU and WebGPU outputs in a 5.71-second test was one unit in 16-bit PCM. The other model stages use the CPU.
- **Privacy.** The renderer uses the local worker. Opening an external video takes you to YouTube. The app has no embedded third-party player. Locally supplied comparison recordings can stay in the ignored `videos/` folder, which is outside the web server’s file list.
