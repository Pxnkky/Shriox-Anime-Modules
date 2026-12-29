# AnimePahe Shirox module v2.0.0

- Manifest: `module.json`
- Script: `module.js`
- Search base: `https://animepahe.pw/?q=`
- Script URL: `https://raw.githubusercontent.com/Pxnkky/Shriox-Anime-Modules/main/AnimePahe/module.js`

## Implementation notes

The supplied animepahe.pw host did not return an inspectable page during rebuilding. The module tries the common query-string page and API-shaped search route on that same host only.

The module uses Shirox's `fetchv2(url, headers, method, body)` bridge and returns JSON strings from all four global anime functions. It does not call other catalogue APIs or use third-party mirrors. A playable stream is returned only when a direct HLS/MP4 URL is exposed by the provider page or its first-party API response; external iframe pages are not crawled.
