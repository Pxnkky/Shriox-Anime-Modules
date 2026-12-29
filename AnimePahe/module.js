// Shirox anime source module: AnimePahe
// Based on the AniDB-compatible Shirox module contract:
// global async searchResults / extractDetails / extractEpisodes / extractStreamUrl,
// using fetchv2 and returning JSON strings.

// Keep diagnostics free of search terms, episode URLs, cookies and session data.
function diagnostic(message) {
    if (typeof console !== 'undefined' && typeof console.log === 'function') {
        console.log('[AnimePahe 2.2.2] ' + message);
    }
}

const SOURCE = {
    "id": "animepahe",
    "name": "AnimePahe",
    "host": "animepahe.pw",
    "base": "https://animepahe.pw",
    "searchPaths": [
        "/api?m=search&q=",
        "/?q=",
        "/search?q="
    ],
    "animePathPattern": "^/(?:anime|a|play|watch)/",
    "episodePathPattern": "^/(?:play|watch|episode)/",
    "slugPrefix": "/anime/"
};

const REQUEST_HEADERS = {
    "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": SOURCE.base + "/",
    "Origin": SOURCE.base
};

function pathOf(url) {
    const value = String(url || "").replace(/^https?:\/\/[^/]+/i, "");
    const path = (value.split(/[?#]/)[0] || "/");
    return path.charAt(0) === "/" ? path : "/" + path;
}
function isProviderUrl(url) {
    return /^https:\/\/(?:www\.)?animepahe\.pw\//i.test(String(url || ''));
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
    if (!isProviderUrl(url)) throw new Error("Invalid provider URL");
    const headers = {};
    let key;
    for (key in REQUEST_HEADERS) headers[key] = REQUEST_HEADERS[key];
    if (extraHeaders) for (key in extraHeaders) headers[key] = extraHeaders[key];
    const response = await fetchv2(url, headers, method || "GET", typeof body === "undefined" ? null : body);
    if (!response) throw new Error("Network unavailable");
    if (response.ok === false || response.status >= 400) {
        const error = new Error("Provider request failed");
        error.status = Number(response.status);
        diagnostic("Provider HTTP " + (error.status || "unavailable"));
        throw error;
    }
    const raw = typeof response.text === "function" ? await response.text() : JSON.stringify(await response.json());
    if (/<title>\s*(?:Just a moment|Attention Required!.*Cloudflare)/i.test(raw)) {
        const error = new Error("Cloudflare challenge");
        error.status = 403;
        diagnostic("Open the provider in Shirox for verification, then retry.");
        throw error;
    }
    return raw;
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
    if (path.startsWith("/play/")) return null;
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
        const number = parseNumber(label, href);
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
// AnimePahe's resolution choices and the current player may reference the
// same embed. Keep its audio and quality label, and request each player once.
function playerChoices(html) {
    const choices = new Map();
    const tags = html.match(/<(?:button|iframe|a)\b[^>]*>/gi) || [];
    for (const tag of tags) {
        const raw = getAttribute(tag, "data-src") || (/^<iframe/i.test(tag) ? getAttribute(tag, "src") : "");
        if (!raw) continue;
        const url = raw.replace(/^\/\//, "https://");
        // No short links, download pages or third party ad frames.
        if (!/^https:\/\/kwik\.(?:cx|si|eu)\/e\/[a-z0-9_-]+\/?(?:\?[^\s"'<>\\]*)?$/i.test(url)) continue;
        const resolution = getAttribute(tag, "data-resolution").match(/^(\d{3,4})p?$/i);
        const audio = getAttribute(tag, "data-audio");
        const label = [resolution && resolution[1] + "p", /^[a-z]{2,3}$/i.test(audio) && audio.toUpperCase()]
            .filter(Boolean).join(" ");
        if (!choices.has(url) || label) choices.set(url, { url, label });
    }
    return Array.from(choices.values());
}

function playerResource(value, page) {
    const raw = decodeHtml(value).trim().replace(/\\u0026/gi, "&");
    const origin = page.match(/^https:\/\/[^/]+/i)[0];
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw)) return "";
    if (raw.startsWith("//")) return "https:" + raw;
    if (raw.startsWith("/")) return origin + raw;
    return absoluteUrl(raw, page);
}

function parsePlayer(html, page, label) {
    const origin = page.match(/^https:\/\/[^/]+/i)[0];
    const streams = [], captions = [];
    const seen = new Set();
    function source(value) {
        if (typeof value !== "string" || !value) return;
        const url = playerResource(value, page);
        if (!/^https?:\/\/[^/?#\s]+\/[^?#\s"'<>\\]+\.(m3u8|mp4)(?:[?#][^\s"'<>\\]*)?$/i.test(url)) return;
        if (seen.has(url)) return;
        seen.add(url);
        const type = /\.mp4(?:[?#]|$)/i.test(url) ? "MP4" : "HLS";
        streams.push({ title: label ? label + " " + type : type, streamUrl: url,
            headers: { Referer: origin + "/", Origin: origin } });
    }
    function caption(value, lang) {
        if (!value) return;
        const url = playerResource(value, page);
        if (/^https?:\/\/[^?#\s]+\.(vtt|srt)(?:[?#]\S*)?$/i.test(url)) {
            captions.push({ url, english: /^en/i.test(lang || "") });
        }
    }
    for (const tag of html.match(/<(?:video|source|track)\b[^>]*>/gi) || []) {
        const src = getAttribute(tag, "data-src") || getAttribute(tag, "src");
        if (/^<track/i.test(tag)) {
            if (/^(subtitles|captions)$/i.test(getAttribute(tag, "kind"))) {
                caption(src, getAttribute(tag, "srclang") || getAttribute(tag, "label"));
            }
        } else if (!/^<source/i.test(tag) || !/\btype=["'](?:image|audio)\//i.test(tag)) {
            source(src);
        }
    }
    // Read literal player declarations only. Never execute player scripts.
    const declarations = /\b(?:source|file|playlist|streamUrl|hls|mp4)["']?\s*[:=]\s*(["'])([^"'\s<>]+)\1/gi;
    const loads = /\bloadSource\(\s*(["'])([^"'\s<>]+)\1\s*\)/gi;
    for (const script of html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || []) {
        if (/^<script\b[^>]*\btype=["'][^"']*json/i.test(script)) continue;
        for (const pattern of [declarations, loads]) {
            let match;
            while ((match = pattern.exec(script))) source(match[2]);
        }
    }
    for (const config of embeddedJson(html)) {
        if (!config || config.enc) continue;
        for (const item of [].concat(config.sources || [])) {
            if (item) source(typeof item === "string" ? item : item.file || item.src || item.url);
        }
        if (Array.isArray(config.tracks)) {
            for (const t of config.tracks) {
                if (t && t.kind !== "thumbnails") caption(t.file || t.src || t.url, t.label || t.lang);
            }
        }
    }
    const sub = captions.find(t => t.english) || captions[0];
    return { streams, subtitle: sub ? sub.url : "" };
}

async function readKwik(choice) {
    const res = await fetchv2(choice.url, {
        Referer: SOURCE.base + "/", Accept: "text/html"
    }, "GET", null);
    if (!res || res.ok === false || res.status >= 400) {
        if (res && [401, 403, 429].includes(Number(res.status))) return { blocked: true };
        return null;
    }
    const html = await res.text();
    if (/<title>\s*(?:Just a moment|Attention Required!.*Cloudflare)/i.test(html)) return { blocked: true };
    return parsePlayer(html, choice.url, choice.label);
}

// Keep Shirox in charge of cookies and browser identity. Never copy a
// verification token from a page into the manifest, URL or diagnostic log.
function parsePaheSearch(raw) {
    const text = String(raw || "").trim();
    if (text.startsWith("<")) return parseSearchPage(text).filter(row => row.image);
    const page = JSON.parse(text);
    const items = Array.isArray(page) ? page : page && page.data;
    if (!Array.isArray(items)) return [];
    const results = [];
    const seen = new Set();
    for (const item of items) {
        if (!item) continue;
        const title = objectTitle(item);
        const image = objectImage(item);
        const href = /^[a-z0-9-]+$/i.test(item.session || "")
            ? SOURCE.base + "/anime/" + item.session : objectHref(item);
        if (!title || !image || !isAnimeHref(href) || seen.has(href)) continue;
        seen.add(href);
        results.push({ title, image, href });
    }
    return results;
}

async function searchResults(keyword) {
    const query = String(keyword || "").trim();
    if (!query) return "[]";
    for (const path of SOURCE.searchPaths) {
        try {
            const url = SOURCE.base + path + encodeURIComponent(query);
            const headers = path.startsWith("/api?") ? {
                "Accept": "application/json",
                "X-Requested-With": "XMLHttpRequest"
            } : {};
            const raw = await fetchText(url, "GET", null, headers);
            const results = parsePaheSearch(raw);
            if (results.length) return JSON.stringify(results);
        } catch (error) {
            if ([401, 403, 429].includes(error.status)) return "[]";
        }
    }
    diagnostic("Search returned no usable title, image and detail URL.");
    return "[]";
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
// Search provides the show session. Each release has its own playback session.
// An episode number is a label, never a substitute for either identifier.
function showSession(url) {
    const m = pathOf(url).match(/^\/anime\/([a-z0-9-]+)\/?$/i);
    return m ? m[1] : "";
}

function releaseRows(data, show) {
    const rows = [];
    if (!Array.isArray(data)) return rows;
    for (const release of data) {
        if (!release || typeof release.session !== "string" || !/^[a-z0-9-]+$/i.test(release.session)) continue;
        if (!/^\d+(?:\.\d+)?$/.test(String(release.episode))) continue;
        const number = Number(release.episode);
        if (!isFinite(number) || number <= 0) continue;
        rows.push({ number, href: SOURCE.base + "/play/" + show + "/" + release.session });
    }
    return rows;
}

async function releaseList(show) {
    const base = SOURCE.base + "/api?m=release&id=" + encodeURIComponent(show) + "&sort=episode_asc&page=";
    const headers = {
        "Accept": "application/json",
        "X-Requested-With": "XMLHttpRequest",
        "Referer": SOURCE.base + "/anime/" + show
    };
    const rows = [], seen = new Set();
    // Request subsequent pages only when the response advertises them.
    // Bound requests even when a provider reports a corrupt last_page.
    for (let page = 1; page <= 50; page++) {
        let result;
        try {
            result = JSON.parse(await fetchText(base + page, "GET", null, headers));
        } catch (error) {
            if (!rows.length && [401, 403, 429].includes(error.status)) throw error;
            if (rows.length) diagnostic("Release pagination interrupted. Returning available episodes.");
            break;
        }
        if (!result || !Array.isArray(result.data) || !result.data.length) break;
        if (result.current_page != null && Number(result.current_page) !== page) break;
        const previous = rows.length;
        for (const item of releaseRows(result.data, show)) {
            if (seen.has(item.href)) continue;
            seen.add(item.href);
            rows.push(item);
        }
        if (rows.length === previous) break;
        const last = Number(result.last_page);
        if (!Number.isSafeInteger(last) || page >= last) break;
    }
    return rows.sort((a, b) => a.number - b.number);
}

async function extractEpisodes(url) {
    try {
        if (!isProviderUrl(url)) return "[]";
        const show = showSession(url);
        if (show) {
            const releases = await releaseList(show);
            if (releases.length) return JSON.stringify(releases);
        }

        // Keep existing numbered page links when no release list is available.
        const html = await fetchText(url);
        const episodes = parseEpisodeAnchors(html);
        for (const payload of embeddedJson(html)) {
            if (show && payload) episodes.push(...releaseRows(payload.data, show));
            parseEpisodeObjects(payload, episodes, 0);
        }
        const current = parseCurrentEpisode(url, html);
        if (current) episodes.push(current);
        const own = episodes.filter(ep => {
            if (!show || !pathOf(ep.href).startsWith("/play/")) return true;
            return pathOf(ep.href).startsWith("/play/" + show + "/");
        });
        return JSON.stringify(uniqueEpisodes(own));
    } catch (error) {
        return "[]";
    }
}

async function extractStreamUrl(url) {
    const result = { streams: [], subtitle: "" };
    try {
        if (!isProviderUrl(url) || !isEpisodeHref(url)) return JSON.stringify(result);
        const match = pathOf(url).match(/^\/play\/([a-z0-9-]+)\/[a-z0-9-]+\/?$/i);
        const headers = match ? { Referer: SOURCE.base + "/anime/" + match[1] } : {};
        const html = await fetchText(url, "GET", null, headers);
        const local = parsePlayer(html, url, "");
        if (local.streams.length) return JSON.stringify(local);

        const choices = playerChoices(html);
        const seen = new Set();
        for (const choice of choices) {
            let media;
            try { media = await readKwik(choice); }
            catch (_) { continue; }
            if (!media) continue;
            if (media.blocked) {
                diagnostic("Player access was declined.");
                break;
            }
            for (const stream of media.streams) {
                if (seen.has(stream.streamUrl)) continue;
                seen.add(stream.streamUrl);
                if (!result.streams.length) result.subtitle = media.subtitle || local.subtitle;
                result.streams.push(stream);
            }
        }
        if (!result.streams.length) diagnostic(choices.length ?
            "No public video in the selected players." : "No supported player on this episode page.");
    } catch (_) { diagnostic("Could not load episode."); }
    return JSON.stringify(result);
}
