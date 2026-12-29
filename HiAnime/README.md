# HiAnime Shirox module v2.0.0

- Manifest: `module.json`
- Script: `module.js`
- Search base: `https://hianime.fm/browse?keyword=`
- Script URL: `https://raw.githubusercontent.com/Pxnkky/Shriox-Anime-Modules/main/HiAnime/module.js`

## Implementation notes

Search/detail pages are server-rendered. Episode lists use the first-party /ajax/v2/episode/list endpoint. The first-party server/source API is queried only for direct media URLs; third-party embed pages are not followed.

The module uses Shirox's `fetchv2(url, headers, method, body)` bridge and returns JSON strings from all four global anime functions. It does not call other catalogue APIs or use third-party mirrors. A playable stream is returned only when a direct HLS/MP4 URL is exposed by the provider page or its first-party API response; external iframe pages are not crawled.
