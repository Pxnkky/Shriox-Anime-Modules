# AnimePahe — Shirox module

Standalone Shirox-compatible module for **AnimePahe** (`animepahe.pw`).

## Install

1. Put `module.json` and `module.js` in a public GitHub repository folder named `animepahe`.
2. Replace `YOUR_USERNAME` in `module.json` with your GitHub username.
3. Commit the files.
4. Copy the raw URL of this folder's `module.json`.
5. In Shirox, open **Settings → Modules** and import the raw manifest URL.

## Functions

Implements `searchResults`, `extractDetails`, `extractEpisodes`, and `extractStreamUrl`. All return JSON strings and use Shirox's `fetchv2` bridge. Requests are restricted to `animepahe.pw`.

## Limitations

This is a best-effort parser. Search paths and HTML selectors are based on the earlier inspection and may need updates if the site changes. Client-rendered pages may return empty results. Stream extraction only returns direct HLS `.m3u8` URLs found in the provider's own fetched page; it does not crawl third-party player sites. It has not yet been tested in Shirox.
