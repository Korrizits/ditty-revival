# ditty.it site and domain research (as of 2026-10-21/22)

## What is ditty.it today (status, content, brand)?

### Takeaway
ditty.it resolves and is a generic parked / "may be for sale" page (Above.com parking infrastructure) with no brand, product, pricing, or social links. Historically (c. 2016-2019 captures) it was used as a redirect vanity domain for the "Ditty by Zya" music-messaging app, which is a likely but unconfirmed (no WHOIS) link.

### Cited Findings
- Direct fetch of https://ditty.it returns HTTP 200, `server: Apache`. Page title "ditty.it", meta description "Find information, resources and relevant links for ditty.it. This domain may be for sale." Body: H1 "ditty.it", one line of text, footer links to /terms.html and /privacy.html only. Dark navy background (#101c36), English. No tagline, features, pricing, social, app store or GitHub links. — direct curl/WebFetch of [ditty.it](https://ditty.it)
- Page loads script `https://assets.abovedomains.com/javascript/forsale.min.js?d=ditty.it` (Above.com / abovedomains parking "for sale" script). — same fetch
- https://www.ditty.it also serves the same parked page (no redirect observed); https://www.ditty.it/terms.html returns 200. — direct fetch of [www.ditty.it](https://www.ditty.it)
- DNS: A record 103.224.182.244; NS ns1.abovedomains.com and ns2.abovedomains.com; MX park-mx.above.com (preference 10). Indicates the domain is delegated to Above.com's parking service. — nslookup run locally on 2026-10-21
- Web search for "ditty.it" returned only dictionary entries for the word "ditty" and an unrelated 2015 TidBITS article about a Facebook Messenger "Ditty" app; no independent coverage of the domain. — [TidBITS](https://tidbits.com/2015/05/08/funbits-send-your-friends-a-ditty/)

### Inferences
- The domain is parked (status: live but parked, "may be for sale"), not an active product or site. No pricing or broker contact is shown on the static page; the forsale.min.js script may inject an offer widget, which was not rendered/inspected.
- "ditty" is the English word for a short song; the .it TLD does not make this an Italian-language site (page is English).

### Gaps
- Registrant, registrar, creation/expiry dates: rdap.nic.it request returned no usable response (HTTP 000/timeout) and no `whois` binary was available; Registro.it (.it) WHOIS output is also privacy-limited for individuals. Not obtained.
- Tech stack beyond Apache + Above.com parking not checked (no BuiltWith lookup).
- Whether the for-sale widget shows a price was not checked.

## History (Wayback Machine)

### Takeaway
Wayback has captures from Nov 2015 through Jan 2026. Early on it was GoDaddy-parked; by 2019 it redirected visitors to the "Ditty by Zya" app (iOS App Store, Google Play, zyamusic.com); later captures are parking pages.

### Cited Findings
- CDX index shows first capture 2015-11-18 and yearly captures through 2026-01-14 (statuses mostly 200; 2019-04 shows "-", 2020-01 shows 403). — [Wayback CDX](https://web.archive.org/cdx/search/cdx?url=ditty.it&fl=timestamp,statuscode&collapse=timestamp:4)
- 2015-11-18 capture: page is only an iframe to a GoDaddy parking page (`mcc.godaddy.com/park/...`). — [Wayback 2015-11-18](https://web.archive.org/web/20151118200331id_/http://ditty.it/)
- 2019-07-17 capture: page has Google Analytics (UA-21937728-14) and JavaScript that redirects iPhone/iPod/iPad users to `apps.apple.com` "ditty-by-zya" (id957529556), Android users to Google Play `com.zya.ditty`, and all others to `http://zyamusic.com/products/ditty`. — [Wayback 2019-07-17](https://web.archive.org/web/20190717005417id_/http://ditty.it/)
- 2026-01-14 capture: a Sedo/parking-style page (adblockkey attribute, `window.park` payload), i.e. a different parking provider than today's Above.com page. — [Wayback 2026-01-14](https://web.archive.org/web/20260114202637id_/http://ditty.it/)

### Inferences
- Zya (music-messaging company; "Ditty" app turns text into songs/videos) apparently held ditty.it around 2016-2019 as a redirect domain. The 2015 TidBITS article about a "Ditty" app turning a short message into a music video is consistent with this app but does not mention ditty.it. The current owner is probably not Zya (domain now parked at Above.com), but ownership change is unverified.
- Intermediate captures (2016-2018, 2021-2025) were not individually inspected.

### Gaps
- Exact ownership transfer dates; whether Zya (or Ditty app) still exists; contents of 2016-2018 and 2021-2025 captures.
- Social accounts: none linked from the live page. The Ditty by Zya app listings are only known via the archived redirect code, not verified live.

## Addendum: Ditty app (Zya) history, shutdown, archive status, link to the domain

### Takeaway
The user's lead is largely corroborated in outline: Ditty was a Zya text-to-autotuned-song app (launched 2015), shut down around 2019, and "ditty.it" was its branding (Twitter handle @ditty_it; domain redirected to the app in 2019). The exact shutdown date 2019-10-15, the "pizza, pasta" meme peak, the Reddit/Fandom lost-media status, and playlist contents were NOT verified. The current parked page has no content link to the app.

### Cited Findings
- Ditty launched 2015-03-25 on iOS/Android as a Facebook Messenger third-party app and became standalone 2015-09-01; developer Zya (founded by Matt Serletic; investors Intel Capital, Liberty Global, Shea Ventures); won an Appy Award for Best Music App in Jan 2016; often topped App Store/Google Play trending charts. — [Know Your Meme](https://knowyourmeme.com/memes/sites/ditty)
- Know Your Meme lists a video titled "Pizza Pasta" but does not explain the meme or give a shutdown date; its Twitter link for Ditty is @ditty_it. — [Know Your Meme](https://knowyourmeme.com/memes/sites/ditty)
- TapSmart review (published 2018-01-16, updated 2019-01-23): free iPhone/iPad app, in-app purchases for popular songs, text-to-autotuned-song, GIF/photo/video additions, public hashtag feed; claims "100 million ditties"; lists developer as "Music Mastermind Inc" (differs from "Zya" elsewhere, possibly Zya's affiliated/legal entity name; unreconciled). — [TapSmart review](https://www.tapsmart.com/apps/review-ditty-turn-message-song)
- TapSmart "Ditty alternatives" (written ~July 2021) says Zya shut the app down, "Ditty died", about two years earlier; gives no exact date or reason. — [TapSmart alternatives](https://www.tapsmart.com/apps/ditty-alternatives/)
- CB Insights lists Zya as having ceased operations (per search summary; page not fetched directly). — [CB Insights](https://www.cbinsights.com/company/music-mastermind-board)
- Twitter/X: Wayback has captures of twitter.com/ditty_it from 2019-10-13/14 (title "ditty.it (@ditty_it) | Twitter") through at least 2024-12-07, so the handle existed and was named "ditty.it". Live x.com/ditty_it could not be fetched (HTTP 402), so current state/bio unverified. — [Wayback 2019-10-14](https://web.archive.org/web/20191014001345id_/https://twitter.com/ditty_it)
- Wayback has zyamusic.com/products/ditty captures from 2015 onward (the 2019 ditty.it redirect target). — [Wayback CDX](https://web.archive.org/cdx/search/cdx?url=zyamusic.com/products/ditty&limit=5&fl=timestamp,statuscode)
- The YouTube playlist PLsakGJGUSdonni_aUWWGN2hvq0B77gDrN exists, titled "Ditty.it Songs", by channel AWlpsSHOW36 (fan/uploader compilation). Contents not inspected. — [YouTube oEmbed](https://www.youtube.com/oembed?url=https://www.youtube.com/playlist?list=PLsakGJGUSdonni_aUWWGN2hvq0B77gDrN&format=json)
- Earlier finding: 2019-07-17 Wayback capture of ditty.it redirected to the Ditty by Zya App Store/Google Play/zyamusic.com pages. — see History section above.
- Search results include SEO-style "Is Ditty dead" pages making unverifiable claims (financial difficulties, "official statement"); not relied on.

### Inferences
- "ditty.it" was the app's public handle/branding and vanity domain, so the user's framing ("ditty.it was a mobile app") is plausible; Know Your Meme lists the app's own site as ditty.co.
- The current parked page (Above.com, "may be for sale") shows no content from the app; the connection is historical only (former redirect). Whether the present owner is Zya or a later registrant is unknown without WHOIS.
- Wayback capture of the Twitter page on 2019-10-13/14 is consistent with a mid-October 2019 shutdown but does not prove 2019-10-15.

### Gaps
- Exact shutdown date (2019-10-15) and reason: no reliable source fetched. Reddit (r/lostmedia/comments/1evmp3i) blocked for fetch; lostmediaarchive.fandom.com returned HTTP 402; so lost-media status and any archive/revival efforts are unverified.
- "Pizza, pasta" viral meme peak 2017-2019: only the video title appears on Know Your Meme; peak dates unverified.
- Contents of the YouTube playlist, and whether the app binaries/servers are archived anywhere: not checked.
- Current content of x.com/ditty_it: not accessible.
