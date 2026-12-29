# Aniyan Shirox module v2.0.0

- Manifest: `module.json`
- Script: `module.js`
- Search base: `https://aniyan.to/search?keyword=`
- Script URL: `https://raw.githubusercontent.com/Pxnkky/Shriox-Anime-Modules/main/Aniyan/module.js`

## Implementation notes

The page view exposes a browse/search interface whose results are client-side loaded. The parser checks HTML cards and embedded JSON on the supplied Aniyan host only.

The module uses Shirox's `fetchv2(url, headers, method, body)` bridge and returns JSON strings from all four global anime functions. It does not call other catalogue APIs or use third-party mirrors. A playable stream is returned only when a direct HLS/MP4 URL is exposed by the provider page or its first-party API response; external iframe pages are not crawled.
