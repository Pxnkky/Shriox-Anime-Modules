# Miruro Shirox module v2.0.0

- Manifest: `module.json`
- Script: `module.js`
- Search base: `https://miruro.tv/search?keyword=`
- Script URL: `https://raw.githubusercontent.com/Pxnkky/Shriox-Anime-Modules/main/Miruro/module.js`

## Implementation notes

The current page view exposes watch/detail routes but its catalogue and source panels display client-side loading states. This parser handles rendered HTML and embedded JSON when returned by fetchv2.

The module uses Shirox's `fetchv2(url, headers, method, body)` bridge and returns JSON strings from all four global anime functions. It does not call other catalogue APIs or use third-party mirrors. A playable stream is returned only when a direct HLS/MP4 URL is exposed by the provider page or its first-party API response; external iframe pages are not crawled.
