// Shirox anime source module: HiAnime
// Based on the AniDB-compatible Shirox module contract:
// global async searchResults / extractDetails / extractEpisodes / extractStreamUrl,
// using fetchv2 and returning JSON strings.

const SOURCE = {
    "id": "hianime",
    "name": "HiAnime",
    "host": "hianime.fm",
    "base": "https://hianime.fm",
    "searchPaths": [
        "/browse?keyword=",
        "/search?keyword="
    ],
    "animePathPattern": "^/(?!browse(?:/|$)|search(?:/|$)|watch(?:/|$)|ajax(?:/|$)|genre(?:/|$)|category(?:/|$)|random(?:/|$)|schedule(?:/|$)|community(?:/|$)|login(?:/|$))[a-z0-9-]+-\\d+/?$",
    "episodePathPattern": "^/watch/",
    "slugPrefix": "/",
    "hianimeAjax": true
};

const REQUEST_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": SOURCE.base + "/",
    "Origin": SOURCE.base
};

function hostOf(url) {
    const match = String(url || "").match(/^https?:\/\/([^/:?#]+)/i);
    return match ? match[1].toLowerCase().replace(/^www\./, "") : "";
}
function pathOf(url) {
    const value = String(url || "").replace(/^https?:\/\/[^/]+/i, "");
    const path = (value.split(/[?#]/)[0] || "/");
    return path.charAt(0) === "/" ? path : "/" + path;
}
function isProviderUrl(url) {
    return hostOf(url) === SOURCE.host;
}
function absoluteUrl(value, baseUrl) {
    if (!value) return "";
    let url = decodeHtml(String(value).trim()).replace(/\\\//g, "/");
    if (!url || /^(?:javascript:|data:|blob:|mailto:|#)/i.test(url)) return "";
    if (/^https?:\/\//i.test(url)) return url;
    if (url.indexOf("//") === 0) return "https:" + url;
    if (url.charAt(0) === "/") return SOURCE.base + url;
    const cleanBase = String(baseUrl || SOURCE.base + "/").split(/[?#]/)[0];
    const directory = cleanBase.slice(0, cleanBase.lastIndexOf("/") + 1);
    return directory + url;
}
async function fetchText(url, method, body, extraHeaders) {
    if (!isProviderUrl(url)) throw new Error("Blocked request outside provider domain: " + hostOf(url));
    const headers = {};
    let key;
    for (key in REQUEST_HEADERS) headers[key] = REQUEST_HEADERS[key];
    if (extraHeaders) for (key in extraHeaders) headers[key] = extraHeaders[key];
    const response = await fetchv2(url, headers, method || "GET", typeof body === "undefined" ? null : body);
    if (!response || typeof response.text !== "function") return "";
    if (response.ok === false && response.status >= 400) throw new Error("HTTP " + response.status + " for " + url);
    return await response.text();
}
function decodeHtml(value) {
    return String(value || "")
        .replace(/\\\//g, "/")
        .replace(/&amp;/gi, "&")
        .replace(/&quot;/gi, '"')
        .replace(/&#0*39;|&apos;/gi, "'")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&nbsp;/gi, " ")
        .replace(/&#(\d+);/g, function (m, n) { const c = Number(n); return c > 0 && c <= 0x10ffff ? String.fromCharCode(c) : m; })
        .replace(/&#x([0-9a-f]+);/gi, function (m, n) { const c = parseInt(n, 16); return c > 0 && c <= 0x10ffff ? String.fromCharCode(c) : m; });
}
function getAttribute(tag, name) {
    const escaped = String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = String(tag || "").match(new RegExp("\\b" + escaped + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
    return match ? decodeHtml(match[1] || match[2] || match[3] || "") : "";
}
function stripHtml(html) {
    return decodeHtml(String(html || "")
        .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
        .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(?:p|div|li|h[1-6]|section|article|tr|dd|dt)>/gi, "\n")
        .replace(/<[^>]*>/g, " "))
        .replace(/[\t\r ]+/g, " ")
        .replace(/ *\n */g, "\n")
        .replace(/\n{2,}/g, "\n")
        .trim();
}
function getQueryParam(url, name) {
    const query = String(url || "").split("?")[1] || "";
    const parts = query.split("#")[0].split("&");
    for (let i = 0; i < parts.length; i++) {
        const pair = parts[i].split("=");
        if (decodeURIComponent((pair[0] || "").replace(/\+/g, " ")) === name) {
            try { return decodeURIComponent((pair.slice(1).join("=") || "").replace(/\+/g, " ")); }
            catch (e) { return pair.slice(1).join("="); }
        }
    }
    return "";
}
function parseNumber(text, href) {
    const sourceText = String(text || "");
    const patterns = [
        /\b(?:episode|ep\.?|episode\s*no\.?|#)\s*(\d+(?:\.\d+)?)/i,
        /(?:^|\s)(\d+(?:\.\d+)?)\s*(?:\/\s*\d+)?\s*$/
    ];
    for (let i = 0; i < patterns.length; i++) {
        const match = sourceText.match(patterns[i]);
        if (match) { const n = Number(match[1]); if (n > 0) return n; }
    }
    const q = getQueryParam(href, "ep") || getQueryParam(href, "episode");
    if (q && /^\d+(?:\.\d+)?$/.test(q)) return Number(q);
    const path = pathOf(href);
    const pathMatch = path.match(/(?:episode|ep)[\/-]?(\d+(?:\.\d+)?)(?:[\/?#-]|$)/i);
    if (pathMatch) return Number(pathMatch[1]);
    const tail = path.match(/-(\d+(?:\.\d+)?)\/?$/);
    return tail ? Number(tail[1]) : null;
}
function getFirstImage(inner, baseUrl) {
    const imageMatch = String(inner || "").match(/<(?:img|source)\b[^>]*>/i);
    if (!imageMatch) return "";
    const tag = imageMatch[0];
    const candidate = getAttribute(tag, "data-src") || getAttribute(tag, "data-lazy-src") ||
        getAttribute(tag, "data-original") || getAttribute(tag, "src") || getAttribute(tag, "srcset").split(/\s+/)[0];
    return absoluteUrl(candidate, baseUrl);
}
function isAnimeHref(href) {
    return isProviderUrl(href) && new RegExp(SOURCE.animePathPattern, "i").test(pathOf(href));
}
function isEpisodeHref(href) {
    if (!isProviderUrl(href)) return false;
    if (new RegExp(SOURCE.episodePathPattern, "i").test(pathOf(href))) return true;
    return !!(getQueryParam(href, "ep") || getQueryParam(href, "episode"));
}
function cleanTitle(value) {
    let title = stripHtml(value).replace(/\s+/g, " ").trim();
    title = title.replace(/^\d+(?:\.\d+)?\s+(?:G|PG|PG-13|R|R\+|Rx)\s+/i, "");
    title = title.replace(/\s+(?:TV|MOVIE|OVA|ONA|SPECIAL|TV_SHORT)\s*[·•].*$/i, "");
    title = title.replace(/\s+\d+\s*\/\s*\d+\s*\/\s*\?*$/, "").trim();
    if (title.length > 180) title = title.slice(0, 180).trim();
    return title;
}
function usableTitle(title) {
    if (!title || title.length < 2 || title.length > 180) return false;
    return !/^(home|search|browse|filter|random|schedule|community|login|register|settings|watch now|read more|more|next|previous|all|anime|view detail)$/i.test(title);
}
function parseAnchorResults(html) {
    const results = [];
    const seen = Object.create(null);
    const anchors = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
    let match;
    while ((match = anchors.exec(String(html || ""))) !== null) {
        const block = match[0];
        const open = block.match(/^<a\b[^>]*>/i);
        if (!open) continue;
        const href = absoluteUrl(getAttribute(open[0], "href"), SOURCE.base + "/");
        if (!href || !isAnimeHref(href)) continue;
        const inner = block.slice(open[0].length).replace(/<\/a>\s*$/i, "");
        const img = inner.match(/<img\b[^>]*>/i);
        const title = cleanTitle(getAttribute(open[0], "title") || getAttribute(open[0], "aria-label") ||
            (img ? getAttribute(img[0], "alt") : "") || stripHtml(inner).split("\n")[0]);
        if (!usableTitle(title)) continue;
        const key = href.split("#")[0];
        if (seen[key]) {
            if (!seen[key].image) seen[key].image = getFirstImage(inner, href);
            continue;
        }
        const result = { title: title, image: getFirstImage(inner, href), href: href };
        seen[key] = result;
        results.push(result);
    }
    return results;
}
function readMeta(html, names) {
    const regex = /<meta\b[^>]*>/gi;
    let match;
    while ((match = regex.exec(String(html || ""))) !== null) {
        const tag = match[0];
        const key = (getAttribute(tag, "name") || getAttribute(tag, "property") || getAttribute(tag, "itemprop")).toLowerCase();
        if (names.indexOf(key) !== -1) {
            const value = getAttribute(tag, "content");
            if (value) return value;
        }
    }
    return "";
}
function readHeading(html) {
    const match = String(html || "").match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || String(html || "").match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    return match ? cleanTitle(match[1]).split(/[|–—]/)[0].trim() : "";
}
function labelValue(html, labels) {
    const text = stripHtml(html).replace(/\n{2,}/g, "\n");
    for (let i = 0; i < labels.length; i++) {
        const label = labels[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const match = text.match(new RegExp("(?:^|\\n)\\s*" + label + "\\s*:?\\s*([^\\n]{1,180})", "i"));
        if (match && match[1]) return match[1].trim();
    }
    return "";
}
function parseDetailsPage(html) {
    const description = readMeta(html, ["description", "og:description", "twitter:description"]) ||
        stripHtml((String(html || "").match(/<(?:div|section|p)[^>]*(?:class|id)=["'][^"']*(?:description|synopsis|overview|content-body|plot)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|section|p)>/i) || ["", ""])[1]);
    const aliases = labelValue(html, ["Synonyms", "Aliases", "Alternative Titles", "Alternative", "Titles"]);
    const airdate = labelValue(html, ["Aired", "Start Date", "Release Date", "Premiered", "Year"]);
    return {
        description: decodeHtml(description || "").trim(),
        aliases: aliases || "",
        airdate: airdate || ""
    };
}
function parseEpisodeAnchors(html) {
    const episodes = [];
    const seen = Object.create(null);
    const anchors = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
    let match;
    while ((match = anchors.exec(String(html || ""))) !== null) {
        const block = match[0];
        const open = block.match(/^<a\b[^>]*>/i);
        if (!open) continue;
        const href = absoluteUrl(getAttribute(open[0], "href"), SOURCE.base + "/");
        if (!href || !isEpisodeHref(href)) continue;
        const inner = block.slice(open[0].length).replace(/<\/a>\s*$/i, "");
        const label = stripHtml(inner) || getAttribute(open[0], "title") || getAttribute(open[0], "aria-label");
        let number = parseNumber(label, href);
        if (number === null && /watch\s+now/i.test(label)) number = 1;
        if (number === null || number <= 0) continue;
        const key = href.split("#")[0];
        if (seen[key]) continue;
        seen[key] = true;
        episodes.push({ href: href, number: number });
    }
    return episodes.sort(function (a, b) { return a.number - b.number; });
}
function parseCurrentEpisode(url, html) {
    if (!isEpisodeHref(url)) return null;
    const number = parseNumber(readHeading(html) || stripHtml(html).slice(0, 160), url);
    return number ? { href: url, number: number } : null;
}
function safeJson(text) {
    const source = decodeHtml(String(text || "")).trim();
    if (!source) return null;
    try { return JSON.parse(source); } catch (e) { return null; }
}
function embeddedJson(html) {
    const values = [];
    const scripts = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let match;
    while ((match = scripts.exec(String(html || ""))) !== null) {
        const attrs = match[1] || "";
        const body = (match[2] || "").trim();
        const type = (getAttribute("<script " + attrs + ">", "type") || "").toLowerCase();
        const id = (getAttribute("<script " + attrs + ">", "id") || "").toLowerCase();
        if (!body) continue;
        if (type.indexOf("json") !== -1 || /__next_data__|__nuxt|__initial_state__|__apollo_state__|__data/i.test(id)) {
            const parsed = safeJson(body);
            if (parsed) values.push(parsed);
        }
        const assignment = body.match(/(?:window\.)?(?:__NEXT_DATA__|__NUXT__|__INITIAL_STATE__|__APOLLO_STATE__|__INITIAL_DATA__)\s*=\s*([\[{][\s\S]*[\]}])\s*;?\s*$/i);
        if (assignment) {
            const parsed = safeJson(assignment[1]);
            if (parsed) values.push(parsed);
        }
    }
    return values;
}
function objectTitle(obj) {
    let title = obj.title || obj.name || obj.englishTitle || obj.romajiTitle || obj.displayName || obj.animeTitle || obj.seriesTitle;
    if (title && typeof title === "object") title = title.english || title.userPreferred || title.romaji || title.native || title.name || "";
    return typeof title === "string" ? cleanTitle(title) : "";
}
function objectImage(obj) {
    let image = obj.image || obj.poster || obj.cover || obj.thumbnail || obj.posterUrl || obj.coverUrl || obj.coverImage || obj.banner;
    if (image && typeof image === "object") image = image.large || image.extraLarge || image.medium || image.url || image.src || "";
    if (typeof image !== "string") return "";
    return absoluteUrl(image, SOURCE.base + "/");
}
function objectHref(obj) {
    let href = obj.href || obj.url || obj.link || obj.permalink || obj.webUrl || obj.path || obj.watchUrl || obj.animeUrl;
    if (href && typeof href === "object") href = href.url || href.href || "";
    if (typeof href !== "string" || !href) return "";
    return absoluteUrl(href, SOURCE.base + "/");
}
function walkSearchObjects(value, output, depth) {
    if (depth > 14 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) walkSearchObjects(value[i], output, depth + 1);
        return;
    }
    const title = objectTitle(value);
    const href = objectHref(value);
    if (title && usableTitle(title) && href && isAnimeHref(href)) {
        output.push({ title: title, image: objectImage(value), href: href });
    }
    for (const key in value) {
        if (Object.prototype.hasOwnProperty.call(value, key)) walkSearchObjects(value[key], output, depth + 1);
    }
}
function parseSearchPage(html) {
    const output = parseAnchorResults(html);
    const seen = Object.create(null);
    for (let i = 0; i < output.length; i++) seen[output[i].href.split("#")[0]] = output[i];
    const payloads = embeddedJson(html);
    for (let p = 0; p < payloads.length; p++) {
        const found = [];
        walkSearchObjects(payloads[p], found, 0);
        for (let i = 0; i < found.length; i++) {
            const key = found[i].href.split("#")[0];
            if (!seen[key]) { seen[key] = found[i]; output.push(found[i]); }
            else if (!seen[key].image && found[i].image) seen[key].image = found[i].image;
        }
    }
    return output;
}
function parseEpisodeObjects(value, output, depth) {
    if (depth > 14 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) parseEpisodeObjects(value[i], output, depth + 1);
        return;
    }
    const href = objectHref(value);
    const numberValue = value.number !== undefined ? value.number : (value.episodeNumber !== undefined ? value.episodeNumber : (value.episode !== undefined ? value.episode : value.ep));
    const number = Number(numberValue);
    if (href && isEpisodeHref(href) && number > 0 && isFinite(number)) output.push({ href: href, number: number });
    for (const key in value) {
        if (Object.prototype.hasOwnProperty.call(value, key)) parseEpisodeObjects(value[key], output, depth + 1);
    }
}
function uniqueEpisodes(items) {
    const result = [];
    const seen = Object.create(null);
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item || !item.href || !item.number || item.number <= 0) continue;
        const key = item.href.split("#")[0];
        if (seen[key]) continue;
        seen[key] = true;
        result.push({ href: item.href, number: Number(item.number) });
    }
    return result.sort(function (a, b) { return a.number - b.number; });
}
function mediaUrl(candidate, pageUrl) {
    const url = absoluteUrl(candidate, pageUrl);
    return /^https?:\/\//i.test(url) && /\.(?:m3u8|mp4)(?:[?#]|$)/i.test(url) ? url : "";
}
function parseDirectMedia(text, pageUrl) {
    const streams = [];
    const subtitles = [];
    const seenStreams = Object.create(null);
    const seenSubs = Object.create(null);
    function addStream(value) {
        const url = mediaUrl(value, pageUrl);
        if (!url || seenStreams[url]) return;
        seenStreams[url] = true;
        streams.push({ title: /\.mp4(?:[?#]|$)/i.test(url) ? "MP4" : "HLS", streamUrl: url, headers: { "Referer": SOURCE.base + "/" } });
    }
    function addSubtitle(value) {
        const url = absoluteUrl(value, pageUrl);
        if (!/^https?:\/\//i.test(url) || !/\.(?:vtt|srt)(?:[?#]|$)/i.test(url) || seenSubs[url]) return;
        seenSubs[url] = true;
        subtitles.push(url);
    }
    const normalized = decodeHtml(String(text || "")).replace(/\\\//g, "/");
    const mediaRegex = /https?:\/\/[^\s"'<>\\]+?\.(?:m3u8|mp4)(?:\?[^\s"'<>\\]*)?/gi;
    let match;
    while ((match = mediaRegex.exec(normalized)) !== null) addStream(match[0].replace(/[),;]+$/, ""));
    const tagRegex = /<(?:video|source)\b[^>]*>/gi;
    while ((match = tagRegex.exec(normalized)) !== null) addStream(getAttribute(match[0], "src"));
    const trackRegex = /<track\b[^>]*>/gi;
    while ((match = trackRegex.exec(normalized)) !== null) addSubtitle(getAttribute(match[0], "src"));
    const subRegex = /https?:\/\/[^\s"'<>\\]+?\.(?:vtt|srt)(?:\?[^\s"'<>\\]*)?/gi;
    while ((match = subRegex.exec(normalized)) !== null) addSubtitle(match[0].replace(/[),;]+$/, ""));
    const payloads = embeddedJson(normalized);
    for (let i = 0; i < payloads.length; i++) walkMediaObjects(payloads[i], addStream, addSubtitle, 0);
    return { streams: streams, subtitles: subtitles };
}
function walkMediaObjects(value, addStream, addSubtitle, depth) {
    if (depth > 14 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) walkMediaObjects(value[i], addStream, addSubtitle, depth + 1);
        return;
    }
    for (const key in value) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
        const item = value[key];
        if (typeof item === "string") {
            if (/^(?:file|src|source|url|hls|mp4|stream|streamUrl|video)$/i.test(key)) addStream(item);
            if (/^(?:subtitle|captions?|track|subtitleUrl)$/i.test(key)) addSubtitle(item);
        } else if (item && typeof item === "object") {
            walkMediaObjects(item, addStream, addSubtitle, depth + 1);
        }
    }
}
function parseServerIds(serverHtml) {
    const ids = [];
    const seen = Object.create(null);
    const tags = /<(?:a|button|div|li)\b[^>]*>/gi;
    let match;
    while ((match = tags.exec(String(serverHtml || ""))) !== null) {
        const tag = match[0];
        const id = getAttribute(tag, "data-id") || getAttribute(tag, "data-link-id") || getAttribute(tag, "data-server-id");
        if (id && /^\d+$/.test(id) && !seen[id]) { seen[id] = true; ids.push(id); }
    }
    return ids;
}
function getHtmlFromResponse(raw) {
    const parsed = safeJson(raw);
    if (!parsed) return String(raw || "");
    return parsed.html || parsed.result || (parsed.data && (parsed.data.html || parsed.data.result)) || String(raw || "");
}
async function hianimeEpisodeList(url) {
    const idMatch = pathOf(url).match(/-(\d+)\/?$/);
    if (!idMatch) return [];
    try {
        const raw = await fetchText(SOURCE.base + "/ajax/v2/episode/list/" + idMatch[1]);
        const html = getHtmlFromResponse(raw);
        const found = parseEpisodeAnchors(html);
        if (found.length) return found;
    } catch (e) { /* use the page fallback below */ }
    return [];
}
async function hianimeDirectStream(url, pageHtml) {
    const direct = parseDirectMedia(pageHtml, url);
    if (direct.streams.length) return direct;
    const episodeId = getQueryParam(url, "ep") || getQueryParam(url, "episodeId");
    if (!episodeId || !/^\d+$/.test(episodeId)) return direct;
    try {
        const serverRaw = await fetchText(SOURCE.base + "/ajax/v2/episode/servers?episodeId=" + encodeURIComponent(episodeId));
        const serverHtml = getHtmlFromResponse(serverRaw);
        const serverIds = parseServerIds(serverHtml);
        for (let i = 0; i < serverIds.length; i++) {
            const sourceRaw = await fetchText(SOURCE.base + "/ajax/v2/episode/sources?serverId=" + encodeURIComponent(serverIds[i]));
            const sourceData = safeJson(sourceRaw);
            if (sourceData) walkMediaObjects(sourceData, function (u) {
                const media = mediaUrl(u, url);
                if (media && !direct.streams.some(function (s) { return s.streamUrl === media; })) {
                    direct.streams.push({ title: /\.mp4(?:[?#]|$)/i.test(media) ? "MP4" : "HLS", streamUrl: media, headers: { "Referer": SOURCE.base + "/" } });
                }
            }, function (u) {
                const sub = absoluteUrl(u, url);
                if (/^https?:\/\//i.test(sub) && /\.(?:vtt|srt)(?:[?#]|$)/i.test(sub) && direct.subtitles.indexOf(sub) === -1) direct.subtitles.push(sub);
            }, 0);
        }
    } catch (e) { /* no direct source exposed by the provider response */ }
    return direct;
}

async function searchResults(keyword) {
    try {
        const query = String(keyword || "").trim();
        if (!query) return JSON.stringify([]);
        for (let i = 0; i < SOURCE.searchPaths.length; i++) {
            const url = SOURCE.base + SOURCE.searchPaths[i] + encodeURIComponent(query);
            try {
                const html = await fetchText(url);
                const results = parseSearchPage(html);
                if (results.length) return JSON.stringify(results);
            } catch (e) { /* try the next first-party search route */ }
        }
        return JSON.stringify([]);
    } catch (error) {
        return JSON.stringify([]);
    }
}
async function extractDetails(url) {
    const fallback = { description: "", aliases: "", airdate: "" };
    try {
        if (!isProviderUrl(url)) return JSON.stringify([fallback]);
        const html = await fetchText(url);
        return JSON.stringify([parseDetailsPage(html)]);
    } catch (error) {
        return JSON.stringify([fallback]);
    }
}
async function extractEpisodes(url) {
    try {
        if (!isProviderUrl(url)) return JSON.stringify([]);
        let html = await fetchText(url);
        let episodes = parseEpisodeAnchors(html);
        if (SOURCE.hianimeAjax && !isEpisodeHref(url)) {
            const ajaxEpisodes = await hianimeEpisodeList(url);
            if (ajaxEpisodes.length) episodes = ajaxEpisodes;
        }
        const payloads = embeddedJson(html);
        const objectEpisodes = [];
        for (let i = 0; i < payloads.length; i++) parseEpisodeObjects(payloads[i], objectEpisodes, 0);
        episodes = uniqueEpisodes(episodes.concat(objectEpisodes));
        const current = parseCurrentEpisode(url, html);
        if (current && !episodes.some(function (item) { return item.href === current.href; })) episodes.push(current);
        if (!episodes.length) {
            // Some detail pages expose only a single “Watch Now” link.
            const anchors = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
            let match;
            while ((match = anchors.exec(String(html || ""))) !== null) {
                const block = match[0];
                const open = block.match(/^<a\b[^>]*>/i);
                if (!open) continue;
                const label = stripHtml(block.slice(open[0].length));
                const href = absoluteUrl(getAttribute(open[0], "href"), SOURCE.base + "/");
                if (/watch\s+now/i.test(label) && href && isProviderUrl(href)) {
                    episodes.push({ href: href, number: 1 });
                    break;
                }
            }
        }
        return JSON.stringify(uniqueEpisodes(episodes));
    } catch (error) {
        return JSON.stringify([]);
    }
}
async function extractStreamUrl(url) {
    try {
        if (!isProviderUrl(url)) return JSON.stringify({ streams: [] });
        const html = await fetchText(url);
        const media = SOURCE.hianimeAjax ? await hianimeDirectStream(url, html) : parseDirectMedia(html, url);
        const result = { streams: media.streams };
        if (media.subtitles.length) result.subtitle = media.subtitles[0];
        return JSON.stringify(result);
    } catch (error) {
        return JSON.stringify({ streams: [] });
    }
}
