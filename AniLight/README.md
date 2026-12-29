# AniLight Shirox module v2.0.0

- Manifest: `module.json`
- Script: `module.js`
- Search base: `https://anilight.live/browse?q=`
- Script URL: `https://raw.githubusercontent.com/Pxnkky/Shriox-Anime-Modules/main/AniLight/module.js`

## Implementation notes

The browse page currently renders a client-side “Loading…” state in the page view. The module parses server-rendered cards and common embedded JSON payloads if they are returned by fetchv2.

The module uses Shirox's `fetchv2(url, headers, method, body)` bridge and returns JSON strings from all four global anime functions. It does not call other catalogue APIs or use third-party mirrors. A playable stream is returned only when a direct HLS/MP4 URL is exposed by the provider page or its first-party API response; external iframe pages are not crawled.
