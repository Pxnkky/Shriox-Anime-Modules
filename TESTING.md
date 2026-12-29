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
