# Shirox provider checks

Run `node tests/modules.cjs` for local manifest, global function, error and mock checks. The fixtures include invented media URLs under .invalid and make no requests. A passing test does not establish playback.

## Live results for the 2.1.0 changes

I ran the four entry points in a separate JavaScript context for each provider with a curl-backed fetchv2 adapter. Shirox itself was unavailable. Search counts below are for the first page. I checked the title and URL fields, without fetching third-party cover images.

| Provider | One Piece | Naruto | a | Source and limit |
| --- | ---: | ---: | ---: | --- |
| HiAnime | 30 | 28 | 30 | Browse grid, page parameter |
| AniLight | 24 | 24 | 24 | Filter API, page and pageInfo. Quick search also returned 8 per query |
| ReAnime | 36 | 36 | 36 | Search API, limit and offset |
| Aniyan | 21 | 21 | 21 | Browse data with view=search, page and has_more |
| AnimePahe | blocked | blocked | blocked | Cloudflare HTTP 403. The existing API route now has a mock-tested data/session parser. Its live schema, detail links, episodes and player remain unconfirmed |
| Miruro | blocked | blocked | blocked | Cloudflare HTTP 403. Both 2.0.0 files remain unchanged. No live downstream checks |

The four accessible providers returned descriptions, aliases and dates for both series. Each returned 1,180 One Piece and 220 Naruto episode URLs with sequential numeric episode numbers. I tested stream extraction for episode 1 of each series. No live playable media or subtitle URL was verified.

- HiAnime uses the theme episode list and server endpoints. Server data-hash values decoded to external player links.
- Aniyan uses a chapter ID from the matching show's chapters array. Its servers returned external embeds.
- ReAnime uses the watch page's serialized episode list and separate Flix server request. The response contained external embeds.
- AniLight rejected the guest source session with HTTP 403 and code automated_client. Source selection and caption handling after session creation have only mock coverage.

External players were outside the allowed domains. No external player requests, challenge bypasses or alternate providers were used. Direct media filtering cannot make an iframe playable.

## 2.1.1 external player follow-up

External player access was authorized for this round. I ran the official players in isolated Chromium sessions and checked video time, width, readiness and frame counts for episode 1. Each video reached readyState 4. These short samples demonstrate browser playback only. They do not verify an entire episode or playback in Shirox.

| Provider and player | Naruto sample | One Piece sample | Module result for both |
| --- | --- | --- | --- |
| HiAnime, ZokoAnime player page | 3.37 s, 82 frames | 3.37 s, 82 frames | No direct stream |
| Aniyan, embedded MegaPlay | 7.23 s, 180 frames | 7.10 s, 175 frames | No direct stream |
| ReAnime, embedded FlixCloud | 7.28 s, 178 frames | 7.32 s, 180 frames | No direct stream |

I observed English captions in Aniyan's Naruto player and HiAnime's One Piece player. I also verified a Naruto WebVTT response from MegaPlay and an ASS response from FlixCloud. This does not establish Shirox subtitle compatibility.

- HiAnime and Aniyan now follow assigned MegaPlay links through the embed file ID to the source API. The sub and dub requests returned HTTP 200 but the tested video responses used the encrypted player format. Only the plain sources branch is supported. ZokoAnime supplied a player-specific configuration without a plain video URL.
- ReAnime checks the selected episode's watch API for direct episode links before the Flix lookup. The tested responses lacked direct media and FlixCloud uses a protected manifest.
- Successful direct source cases in the regression tests are synthetic. The module tests used a fetchv2 adapter. The Shirox app was unavailable. Protected player payloads and HTML are never returned as video.
- The alternate download pages led to Cloudflare-blocked Kwik pages. AnimePahe and Miruro still returned HTTP 403 at their homepages. No Miruro files changed. AniLight's previous guest session rejection remains unresolved.

## 2.2.0 personal test builds

Only HiAnime, ReAnime, Aniyan, AnimePahe and AniLight changed. Device testing is pending. The latest provider checks used a JavaScript test harness with a curl-backed fetchv2 adapter. No verified Shirox playback yet.

| Module | Naruto / One Piece / a search hits | Episode 1 checks |
| --- | --- | --- |
| HiAnime | 28 / 30 / 30 | ZokoAnime and MegaPlay returned no plain source for either show |
| ReAnime | 36 / 36 / 36 | FlixCloud returned no plain source for either show |
| Aniyan | 21 / 21 / 21 | MegaPlay returned protected sources for both shows |
| AnimePahe | HTTP 403 on Naruto | Blocked before selecting a title |
| AniLight | HTTP 403 on Naruto | Blocked before selecting a title |

The three responsive catalogues returned descriptions and 220 Naruto and 1,180 One Piece episodes. The modules check the assigned players for explicit HTML video and JWPlayer sources. Successful direct media parsing, AniLight backup handling and retry after manual approval were tested with fixtures only.

For device verification, confirm version 2.2.0, search Naruto and One Piece, open each title and try episode 1. If Shirox offers manual Cloudflare verification, complete it inside the app and repeat the failed operation. Session sharing with fetchv2 is unconfirmed. If an error persists, record the provider, title, failing step and error message. Keep cookies, tokens and signed links private.

## AnimePahe 2.2.1 and the Aggretsuko special

The user confirmed that AnimePahe 2.2.0 search worked on mobile but the episode list failed. The new release-list code has fixture coverage for multiple pages, duplicate releases, fractional episode numbers, invalid IDs, interrupted requests, challenges and fallback links. Live AnimePahe search still returned HTTP 403 in the test environment, so its release request and watch URLs require device testing.

Using the 2.2.0 modules and a fetchv2 adapter, search for Aggretsuko returned the Christmas special on HiAnime, Aniyan and ReAnime. Each supplied one episode. The assigned servers responded, but none returned a direct playable source. AniLight search returned HTTP 403 here. Those four builds have not changed.

## One Piece playback retest and AnimePahe 2.2.2

AnimePahe 2.2.1 found episodes on the user's device and failed the One Piece stream test. Build 2.2.2 adds support for Kwik player choices, explicit video declarations, media headers and captions. Mock checks cover multiple resolutions, duplicate URLs, a failed embed, direct MP4, rejected iframe and download links, and stopping at a challenge. The page markup and live playback on animepahe.pw remain unverified.

A fresh One Piece check through the fetchv2 adapter received HTTP 403 during AnimePahe and AniLight search. HiAnime, Aniyan and ReAnime returned 1,180 episodes each. Their assigned players responded for episode 1 but returned no usable plain media link. No player protections were bypassed.
