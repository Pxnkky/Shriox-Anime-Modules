const SOURCE = {
    id: "hianime",
    name: "HiAnime",
    host: "hianime.fm",
    base: "https://hianime.fm",
    searchUrl: (q) => "https://hianime.fm/browse?keyword=" + encodeURIComponent(q),
    resultPath: (path) => /^\/(?!browse(?:\/|$)|search(?:\/|$)|watch(?:\/|$)|ajax(?:\/|$)|genre(?:\/|$)|category(?:\/|$)|random(?:\/|$)|schedule(?:\/|$)|community(?:\/|$)|login(?:\/|$))[a-z0-9-]+-\d+\/?$/i.test(path)
};

const REQUEST_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36",
    "Accept": "text/html,application/json;q=0.9,*/*;q=0.8"
};

function getHost(url) {
    const match = String(url || "").match(/^https?:\/\/([^/:?#]+)/i);
    return match ? match[1].toLowerCase() : "";
}

function getPath(url) {
    const value = String(url || "");
    const withoutOrigin = value.replace(/^https?:\/\/[^/]+/i, "");
    const path = (withoutOrigin.split(/[?#]/)[0] || "/");
    return path.charAt(0) === "/" ? path : "/" + path;
}

function sourceForUrl(url) {
    const host = getHost(url).replace(/^www\./, "");
    return SOURCE.host === host ? SOURCE : null;
}

function isProviderUrl(url) {
    return !!sourceForUrl(url);
}

function absoluteUrl(value, baseUrl) {
    if (!value) return "";
    let url = decodeHtml(String(value).trim()).replace(/\\\//g, "/");
    if (!url || /^(?:javascript:|data:|blob:|mailto:|#)/i.test(url)) return "";
    if (/^https?:\/\//i.test(url)) return url;
    if (url.indexOf("//") === 0) return "https:" + url;
    const origin = String(baseUrl).match(/^https?:\/\/[^/]+/i);
    if (!origin) return "";
    if (url.charAt(0) === "/") return origin[0] + url;
    const basePath = String(baseUrl).split(/[?#]/)[0];
    const directory = basePath.slice(0, basePath.lastIndexOf("/") + 1);
    return directory + url;
}

async function getPageText(url) {
    if (!isProviderUrl(url)) {
        throw new Error("Blocked request outside the six configured provider domains");
    }
    const response = await fetchv2(url, REQUEST_HEADERS, "GET", null);
    if (!response || typeof response.text !== "function") return "";
    return await response.text();
}

function decodeHtml(value) {
    return String(value || "")
        .replace(/&amp;/gi, "&")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&nbsp;/gi, " ")
        .replace(/&#(\d+);/g, (match, number) => {
            const code = Number(number);
            return code > 0 && code <= 0x10ffff ? String.fromCharCode(code) : match;
        })
        .replace(/&#x([0-9a-f]+);/gi, (match, number) => {
            const code = parseInt(number, 16);
            return code > 0 && code <= 0x10ffff ? String.fromCharCode(code) : match;
        });
}

function getAttribute(tag, name) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = String(tag || "").match(new RegExp("\\b" + escaped + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
    return match ? decodeHtml(match[1] || match[2] || match[3] || "") : "";
}

function stripHtml(html) {
    return decodeHtml(String(html || "")
        .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
        .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(?:p|div|li|h[1-6]|section|article|tr)>/gi, "\n")
        .replace(/<[^>]*>/g, " "))
        .replace(/[\t\r ]+/g, " ")
        .replace(/ *\n */g, "\n")
        .trim();
}

function firstImage(innerHtml, baseUrl) {
    const imageTag = String(innerHtml || "").match(/<img\b[^>]*>/i);
    if (!imageTag) return "";
    const tag = imageTag[0];
    const candidate = getAttribute(tag, "data-src") ||
        getAttribute(tag, "data-lazy-src") ||
        getAttribute(tag, "data-original") ||
        getAttribute(tag, "src");
    const image = absoluteUrl(candidate, baseUrl);
    return /^https?:\/\//i.test(image) ? image : "";
}

function isUsefulTitle(title) {
    if (!title) return false;
    const value = title.toLowerCase().trim();
    if (value.length < 2 || value.length > 150) return false;
    return !/^(home|search|browse|filter|random|schedule|community|login|register|settings|watch now|read more|more|next|previous|all|anime)$/i.test(value);
}

function cleanCardTitle(value) {
    let title = stripHtml(value).replace(/\s+/g, " ").trim();
    title = title.replace(/^\d+(?:\.\d+)?\s+(?:G|PG|PG-13|R|R\+|Rx)\s+/i, "");
    title = title.replace(/\s+(?:TV|MOVIE|OVA|ONA|SPECIAL|TV_SHORT)\s*[·•].*$/i, "");
    title = title.replace(/\s+\d+\s*\/\s*\d+\s*\/\s*\?*$/, "").trim();
    if (title.length > 150) title = title.slice(0, 150).trim();
    return title;
}

function isResultLink(source, href) {
    if (!href || getHost(href).replace(/^www\./, "") !== source.host) return false;
    const path = getPath(href);
    if (/\.(?:png|jpe?g|webp|gif|svg|css|js|ico)$/i.test(path)) return false;
    return source.resultPath(path);
}

function parseSearchCards(html, source) {
    const output = [];
    const byHref = Object.create(null);
    const anchorRegex = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
    let match;

    while ((match = anchorRegex.exec(String(html || ""))) !== null) {
        const block = match[0];
        const openTag = block.match(/^<a\b[^>]*>/i);
        if (!openTag) continue;
        const rawHref = getAttribute(openTag[0], "href");
        const href = absoluteUrl(rawHref, source.base);
        if (!isResultLink(source, href)) continue;

        const inner = block.slice(openTag[0].length).replace(/<\/a>\s*$/i, "");
        const image = firstImage(inner, source.base);
        const imgTag = inner.match(/<img\b[^>]*>/i);
        const imageAlt = imgTag ? getAttribute(imgTag[0], "alt") : "";
        const title = cleanCardTitle(
            getAttribute(openTag[0], "title") ||
            getAttribute(openTag[0], "aria-label") ||
            imageAlt ||
            stripHtml(inner).split("\n")[0]
        );
        if (!isUsefulTitle(title)) continue;

        const key = href.split("#")[0];
        if (byHref[key]) {
            if (!byHref[key].image && image) byHref[key].image = image;
            if (title.length > byHref[key].title.length) byHref[key].title = title;
            continue;
        }

        const result = {
            title: title,
            image: image,
            href: href
        };
        byHref[key] = result;
        output.push(result);
    }

    return output;
}

function getMetaContent(html, names) {
    const metaRegex = /<meta\b[^>]*>/gi;
    let match;
    while ((match = metaRegex.exec(String(html || ""))) !== null) {
        const tag = match[0];
        const key = (getAttribute(tag, "name") || getAttribute(tag, "property") || getAttribute(tag, "itemprop")).toLowerCase();
        if (names.indexOf(key) !== -1) {
            const value = getAttribute(tag, "content");
            if (value) return value;
        }
    }
    return "";
}

function getFirstHeading(html) {
    const match = String(html || "").match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) ||
        String(html || "").match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    return match ? stripHtml(match[1]).split(/[|–—]/)[0].trim() : "";
}

function getDescription(html) {
    const meta = getMetaContent(html, ["description", "og:description", "twitter:description"]);
    if (meta) return decodeHtml(meta).trim();

    const patterns = [
        /<(?:div|section|p)[^>]*(?:class|id)=["'][^"']*(?:description|synopsis|overview|content-body)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|section|p)>/i,
        /<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i
    ];
    for (let i = 0; i < patterns.length; i++) {
        const match = String(html || "").match(patterns[i]);
        if (match && match[1]) {
            const value = stripHtml(match[1]);
            if (value.length > 30) return value;
        }
    }
    return "";
}

function getLabelValue(html, labels) {
    const text = stripHtml(html).replace(/\n{2,}/g, "\n");
    for (let i = 0; i < labels.length; i++) {
        const label = labels[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const match = text.match(new RegExp("(?:^|\\n)\\s*" + label + "\\s*:?\\s*([^\\n]{1,180})", "i"));
        if (match && match[1]) return match[1].trim();
    }
    return "";
}

function parseDetails(html) {
    return {
        description: getDescription(html),
        aliases: getLabelValue(html, ["Synonyms", "Aliases", "Alternative Titles"]),
        airdate: getLabelValue(html, ["Aired", "Start Date", "Release Date", "Premiered"])
    };
}

function parseEpisodeNumber(text, href) {
    const fromText = String(text || "").match(/\b(?:episode|ep\.?|chapter)\s*#?\s*(\d+(?:\.\d+)?)/i);
    if (fromText) return Number(fromText[1]);

    const fromPath = String(href || "").match(/(?:episode|ep)[\/-]?(\d+(?:\.\d+)?)(?:[/?#]|$)/i);
    if (fromPath) return Number(fromPath[1]);

    return null;
}

function parseEpisodeLinks(html, source) {
    const episodes = [];
    const seen = Object.create(null);
    const anchorRegex = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
    let match;

    while ((match = anchorRegex.exec(String(html || ""))) !== null) {
        const block = match[0];
        const openTag = block.match(/^<a\b[^>]*>/i);
        if (!openTag) continue;
        const href = absoluteUrl(getAttribute(openTag[0], "href"), source.base);
        if (!href || getHost(href).replace(/^www\./, "") !== source.host) continue;

        const path = getPath(href);
        const inner = block.slice(openTag[0].length).replace(/<\/a>\s*$/i, "");
        const label = stripHtml(inner) || getAttribute(openTag[0], "title");
        const isEpisode = /\/(?:watch|episode|episodes|play)\//i.test(path) ||
            /[?&](?:ep|episode)=/i.test(href) ||
            /\b(?:episode|ep\.?)[\s#-]*\d+/i.test(label) ||
            /watch\s+now/i.test(label);
        if (!isEpisode) continue;

        let number = parseEpisodeNumber(label, href);
        if (number === null && /watch\s+now/i.test(label)) number = 1;
        if (number === null) continue;

        const key = href.split("#")[0];
        if (seen[key]) continue;
        seen[key] = true;
        episodes.push({ href: href, number: number });
    }

    return episodes.sort((a, b) => a.number - b.number);
}

function parseCurrentEpisode(html, url, source) {
    const path = getPath(url);
    if (!/\/(?:watch|episode|play)\//i.test(path)) return null;
    const heading = getFirstHeading(html) || stripHtml(html).slice(0, 300);
    const number = parseEpisodeNumber(heading, url);
    return number === null ? null : { href: url, number: number };
}

function parseDirectStreams(html, pageUrl) {
    const streams = [];
    const subtitles = [];
    const seenStreams = Object.create(null);
    const seenSubs = Object.create(null);

    function addStream(candidate) {
        const url = absoluteUrl(candidate, pageUrl);
        if (!url || !/^https?:\/\//i.test(url)) return;
        if (!/\.m3u8(?:[?#]|$)/i.test(url)) return;
        if (seenStreams[url]) return;
        seenStreams[url] = true;
        streams.push({ title: "HLS", streamUrl: url, headers: {} });
    }

    function addSubtitle(candidate) {
        const url = absoluteUrl(candidate, pageUrl);
        if (!url || !/^https?:\/\//i.test(url) || !/\.(?:vtt|srt)(?:[?#]|$)/i.test(url)) return;
        if (seenSubs[url]) return;
        seenSubs[url] = true;
        subtitles.push(url);
    }

    const tagRegex = /<(?:video|source)\b[^>]*>/gi;
    let match;
    while ((match = tagRegex.exec(String(html || ""))) !== null) {
        const tag = match[0];
        addStream(getAttribute(tag, "src"));
    }

    const trackRegex = /<track\b[^>]*>/gi;
    while ((match = trackRegex.exec(String(html || ""))) !== null) {
        addSubtitle(getAttribute(match[0], "src"));
    }

    // Direct media URLs embedded in page data only. No iframe/player-site crawling.
    const mediaRegex = /(?:file|hls|source|url|src)\s*["']?\s*[:=]\s*["']([^"']+\.m3u8(?:\?[^"']*)?)["']/gi;
    while ((match = mediaRegex.exec(String(html || ""))) !== null) addStream(match[1]);

    const subtitleRegex = /(?:subtitle|captions?|file)\s*["']?\s*[:=]\s*["']([^"']+\.(?:vtt|srt)(?:\?[^"']*)?)["']/gi;
    while ((match = subtitleRegex.exec(String(html || ""))) !== null) addSubtitle(match[1]);

    return { streams: streams, subtitles: subtitles };
}

async function searchResults(keyword) {
    try {
        const query = String(keyword || "").trim();
        if (!query) return JSON.stringify([]);
        const html = await getPageText(SOURCE.searchUrl(query));
        return JSON.stringify(parseSearchCards(html, SOURCE));
    } catch (error) {
        return JSON.stringify([]);
    }
}

async function extractDetails(url) {
    try {
        if (!sourceForUrl(url)) return JSON.stringify([{ description: "", aliases: "", airdate: "" }]);
        const html = await getPageText(url);
        return JSON.stringify([parseDetails(html)]);
    } catch (error) {
        return JSON.stringify([{ description: "", aliases: "", airdate: "" }]);
    }
}

async function extractEpisodes(url) {
    try {
        const source = sourceForUrl(url);
        if (!source) return JSON.stringify([]);
        const html = await getPageText(url);
        const episodes = parseEpisodeLinks(html, source);
        const current = parseCurrentEpisode(html, url, source);
        if (current && !episodes.some((episode) => episode.href === current.href)) episodes.push(current);
        return JSON.stringify(episodes.sort((a, b) => a.number - b.number));
    } catch (error) {
        return JSON.stringify([]);
    }
}

async function extractStreamUrl(url) {
    try {
        if (!sourceForUrl(url)) return JSON.stringify({ streams: [] });
        const html = await getPageText(url);
        const media = parseDirectStreams(html, url);
        const result = { streams: media.streams };
        if (media.subtitles.length) result.subtitles = media.subtitles[0];
        return JSON.stringify(result);
    } catch (error) {
        return JSON.stringify({ streams: [] });
    }
}
