# Re:ANIME Shirox module v2.0.0

- Manifest: `module.json`
- Script: `module.js`
- Search base: `https://reanime.cz/search?q=`
- Script URL: `https://raw.githubusercontent.com/Pxnkky/Shriox-Anime-Modules/main/ReAnime/module.js`

## Implementation notes

The search results and anime detail pages are server-rendered. The detail page currently exposes a Watch Now action but reports episode count as N/A; the module returns episode links present in the provider page and does not invent a complete episode list.

The module uses Shirox's `fetchv2(url, headers, method, body)` bridge and returns JSON strings from all four global anime functions. It does not call other catalogue APIs or use third-party mirrors. A playable stream is returned only when a direct HLS/MP4 URL is exposed by the provider page or its first-party API response; external iframe pages are not crawled.
