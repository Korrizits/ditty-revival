# Rebuilding Ditty

This independent revival of Zya's musical messenger runs in a browser and in iPhone, Mac and Windows apps. The project at `5f2b298` already contained a Kotlin/Jetpack Compose revival, a Node renderer, musical scores, an instrument bank, a catalog and notes on the original service. Its examples were earlier revival renders. They do not establish what the original singer sounded like.

## 1. What the original did

Zya's [March 2015 announcement](https://www.prnewswire.com/news-releases/ditty-debuts-musical-conversations-on-new-facebook-messenger-platform-300056012.html) describes a Messenger app that sang a typed message to a selected tune and sent a lyric video. By 2016, a [walkthrough with screenshots](https://edtechpicks.org/2016/11/make-music-music-video-awesome-app/) showed how capitalization affected the words and how to add media. The [Android 2.9 listing](https://www.malavida.com/es/soft/ditty/android/) shows a social feed, Discover, a centered editor, Enhance, GIF search and Filter + Share.

The [archived ditty.it entry point](https://web.archive.org/web/20190917044020id_/http://ditty.it/) chose an app store for mobile visitors and redirected desktop browsers to [Zya's product page](https://web.archive.org/web/20190917044020id_/http://zyamusic.com/products/ditty). It paired a three-phone illustration with a video and store links on a red palm-tree background. In this revival, [the app](http://localhost:8080/) is the home page. [The product page](http://localhost:8080/products/ditty) uses original artwork, working links to the editor, and a gallery of nine playable examples. The old newsletter, storefront and corporate navigation are omitted.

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
| A high lead had a median fundamental near 350–370 Hz. Faster notes were often only 100–250 ms. | Choose a register for each song and singer. Use stepped pitches in Hard tune and a rising attack on longer Natural notes. |
| Voice was prominent over full instrumentation | Balance the vocal against the band, briefly duck the band under syllables and let the instruments rise during the ending. |
| A fourth, slower delivery had sustained vowels and audible slides | Keep a separate Natural setting, detailed below. |

The revival’s [Classic engine](backend/assets/classic/README.md) has ten acoustic profiles. A compact network predicts the relative strength of harmonics and noise. A local synthesizer varies them with pitch, neighboring sounds and syllable duration. The presets combine those profiles with different pitch gestures, pronunciation and effects. Three [optional guests](backend/singers/utau/README.md) use recorded transitions.

I listened to two locally supplied 2018 compilations. For 31 different messages with a common accompaniment, I aligned the recordings and estimated the backing to hear the high lead more clearly. Its sustained opening notes climbed nearly eight semitones in about 180 ms. The [voice research notes](docs/voices.md) describe the measurements and list all 30 catalog voice identifiers. The two videos were the audio references. The earlier revival demos were excluded.

I marked 5,295 sounds in 72 excerpts, used 59 excerpts to fit the model and 13 to compare versions. The nearest profile agreed with the listening label on 12 of those 13 and on seven additional Pop passages. A Tenor sample scored closest to Belt. This tests how well the model distinguishes timbres. It cannot establish a percentage match with the original. The specific Voctro voice files, full commercial mixes and production code were unavailable.

## 3. Visual evidence and timing

I inspected silent YouTube storyboard images from the [requested compilation](https://www.youtube.com/watch?v=DWX2ptiGsds) at approximately five-second intervals and contact sheets of 100 storyboard frames for each of the 32 entries found in the [requested playlist](https://www.youtube.com/playlist?list=PLC6rNUYiX1I7RyjzwOsoYfTfyX-Msafrr). The images show the range of compositions. The separate listening pass covers the two local videos. I haven't verified the sound of every playlist entry.

- Shots alternate between animated type on solid colors, words over short loops and words over camera footage.
- The most common treatment is one uppercase word in the center. Repeated words can change font or position. Other treatments include script, colored outlines, large cropped letters, tiny labels and tiled copies.
- The closing frame stacks the message. One word can switch to script and the last word gets extra space. The mark stays at the lower right.
- The end card depends on the last note. A final held word can stay prominent before the full message fades in, while the same background and backing continue. The [title checks](backend/test/title.test.js) exercise that handoff.

### Word size over footage

I checked 66 legible centered words in silent previews from the requested compilation and four volumes of the playlist. This is a selected sample of ordinary words. I excluded closing cards, tiled layouts, strong motion and ambiguous backgrounds. I measured the near-white text region around the center of each square, trimming the outermost 1.4% of bright pixels on either side. The previews are only 90 pixels high. These proportions are approximate.

The median width was 53% of the square, with the middle half between 51% and 54%. The previous local renderer often filled about 78% for longer words. Fitting measured glyphs into a 273 × 170 region on the 480 × 480 canvas gave a local median of 53% across 264 comparable frames with varied fonts. The local median height was 20% versus 24% in the preview sample. The [centering test](backend/test/video.test.js) checks the rendered ink of narrow and wide words. Emphatic words, animated transitions and the end card can extend beyond that box.

## 4. Matching the editor

The two selectable layouts use the same saved data. **Ditty 2.9** follows the later social screens, including the red header, raised plus button, four tabs, song disc and circular Next control. **Android revival** follows the repository's Compose client, including its center create button and full-width action bars. Both share a browser-based song picker, editor, media tools and local profile. The camera and file picker use browser controls.

The reconstruction replaces third-party GIF search with 24 locally animated reactions and file import. Text 2 GIF chooses loops from the message. The feed and tag counts reflect this browser's posts. There is no public account, friend graph, remote feed or payment system.

## 5. Matching words to notes

Zya's [published patent application WO2018217790A1](https://patents.google.com/patent/WO2018217790A1/en) describes analyzing phrases and supplying a singer with syllable and note pairs. The implementation here uses its own alignment costs. It scores possible note assignments, favors stressed syllables on stronger beats, accounts for written rests and holds vowels across excess notes. For short lines, some sentence endings repeat. A recorded or MIDI import retains the timing of the user's notes.

The editor and video encoder share the [timing plan](backend/src/timing.js) and [drawing code](backend/src/video/scene.js). Seeking recomputes the frame at the selected audio time. The Classic engine seeds its small variations for repeatable playback. Font rasterization, compression and browser color handling can still produce small differences.

## 6. How to compare a render

1. Try the [local example gallery](http://localhost:8080/about#examples). Remix opens the same words, song, voice and background in the composer. The [offline comparison player](README.md#compare-singers) lets you listen to all installed presets without waiting between auditions.
2. Open the singer picker and audition two presets without changing the message. Compare the consonant just before a beat, the vowel on that beat, repeated words and the end of each phrase.
3. Save the WAV from Enhance, then export the MP4. Both use the same performance. The video carries AAC audio. The file metadata retains the singer credit. Guest singers also receive an on-screen credit.
4. The [browser tests](backend/tools/browser-test.mjs) check the preview, seeking, camera and microphone simulations, downloads, private posts and remixes. The [video tests](backend/test/video.test.js) inspect the encoded streams with FFprobe.

I auditioned locally generated takes without routing playback to the computer speakers. For an audio comparison, use an authorized local source. Match levels before comparing initial consonants, steady vowels, pitch changes, vibrato onset and releases. Instruments and compression in a finished video can affect both brightness and apparent pitch.

The [comparison builder](backend/tools/listen/record.mjs) calls the singer once per preset. It takes two passes through the mixer with that vocal, one with accompaniment and one without. It cuts both from the same sample. Each version is mastered separately, so the vocal can change level when switching. Compare timing and pronunciation within a pair. Changing singers can also change register and delivery.

## 7. Natural delivery

The [pitch planner](backend/src/synth/phrasing.js) treats the opening of a phrase separately from the transitions between notes. Pop scoops into a sustained first note. Short syllables have less time to slide. A held vowel keeps the closing consonant until the last note. Rap shortens the vowel and its tail.

[Pitch modulation](backend/src/synth/modulation.js) runs at 200 frames per second. A single continuous vibrato crosses notes in Opera and Soprano. Each new vowel ramps the effect back up. I used the repeated consonants of fresh messages to check the difference between “see” and “she” in Pop and Tenor. The [acoustic tests](backend/test/acoustic.test.js) measure the energy in that frequency band across four profiles.

## 8. Local listening and measurements

The [mastering stage](backend/src/master.js) aims for −14.25 LUFS. It measures overlapping 400 ms windows using [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770/en) weighting and gating. The filter parameters follow [libebur128](https://github.com/jiixyj/libebur128/blob/master/ebur128/ebur128.c). Two look-ahead limiters control sharp attacks. This narrows the jump in perceived level when switching voices.

I measured 23 full mixes with FFmpeg’s `ebur128=peak=true` filter. This covered all 19 Classic presets on *Left on Read* and the featured singers on *Last Train Home*, *Echo Room* and both versions of *Curtain Call*. Integrated loudness averaged −14.3 LUFS and ranged from −15.6 to −14.1 LUFS. The highest true peak was −1.9 dBTP. The quieter Low Rap take reached −15.6 LUFS.

On an Apple silicon Mac, all 23 WAVs from the optimized iPhone renderer matched the portable engine sample for sample. A fresh render took 1.13 to 2.03 seconds on this host. A second check used the [iPhone simulator](ios/README.md#testing) to sing two different messages across five songs. All 19 resulting files matched the WAVs downloaded from the web app byte for byte. Both checks measure agreement between the revival’s implementations. They do not measure similarity to the original Ditty singers.

## 9. Performance checks

- **Timing.** The [lead tests](backend/test/lead.test.js) fit a line to all 75 arrangements in three delivery modes. They check frame budgets, held vowels, pickups, written rests and Spanish sounds.
- **Pitch.** The [pitch test](backend/test/utau.test.js) measures five sustained hard-tuned notes from each installed preset. It uses the voiced portion from 140 to 350 ms after each onset. This tests pitch tracking independently of the accompaniment.
- **Switching voices** · [Render cache tests](backend/test/cache.test.js) check replay and cancellation. The [iPhone engine tests](ios/engine/tests/engine.test.mjs) check that the WAV behind a preview remains available after a memory warning.
- **On-device audio** · [The Swift harness](ios/Tests/SingingEngineTests.swift) compares the phone’s Accelerate kernels and JavaScriptCore renderer with the portable engine on a Mac, including all 19 voices on one song and the default singers for four others. It checks replay separately.
- **Privacy.** The renderer uses the local worker. Opening an external video takes you to YouTube. The app has no embedded third-party player. Locally supplied comparison recordings can stay in the ignored `videos/` folder, which is outside the web server’s file list.
