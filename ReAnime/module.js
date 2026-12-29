// Shirox loads each provider as a standalone script.
// Keep diagnostics free of search terms, episode URLs, cookies and session data.
function diagnostic(message) {
    if (typeof console !== 'undefined' && typeof console.log === 'function') {
        console.log('[ReAnime 2.2.0] ' + message);
    }
}

const BASE = 'https://reanime.cz';
const API = BASE;
const HEADERS = { Referer: BASE + '/', Origin: BASE, Accept: 'application/json, text/html' };

async function request(path, headers, body) {
    const res = await fetchv2(API + path, Object.assign({}, HEADERS, headers),
        body === undefined ? 'GET' : 'POST', body === undefined ? null : body);
    if (!res || res.ok === false || res.status >= 400) {
        const error = new Error('Provider request failed');
        error.status = res && res.status;
        diagnostic('Provider HTTP ' + (error.status || 'unavailable'));
        throw error;
    }
    const text = typeof res.text === 'function' ? await res.text() : JSON.stringify(await res.json());
    if (/<title>\s*(?:Just a moment|Attention Required!.*Cloudflare)/i.test(text)) {
        diagnostic('Cloudflare challenge. Open the provider in Shirox, then retry.');
        const error = new Error('Challenge');
        error.status = 403;
        throw error;
    }
    return text;
}

async function json(path, headers, body) {
    return JSON.parse(await request(path, Object.assign({ Accept: 'application/json' }, headers), body));
}

function clean(value) {
    return String(value || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&')
        .replace(/&#0*39;|&apos;/g, "'").replace(/&quot;/g, '"')
        .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

function details(description, aliases, date) {
    if (date && typeof date === 'object') {
        date = [date.year, date.month, date.day].filter(Boolean).join('-');
    }
    return JSON.stringify([{ description: clean(description),
        aliases: Array.from(new Set(aliases.map(clean).filter(Boolean))).join(', '),
        airdate: clean(date) }]);
}

function episodes(rows) {
    const seen = new Set();
    return JSON.stringify(rows.filter(row => {
        if (!isFinite(row.number) || row.number <= 0 || seen.has(row.number)) return false;
        seen.add(row.number);
        return true;
    }).sort((a, b) => a.number - b.number));
}

// Only read explicit player sources. Never evaluate scripts or treat a player URL as media.
function playerURL(value, origin) {
    const url = String(value || '').trim().replace(/\\\//g, '/').replace(/&amp;|\\u0026/gi, '&');
    if (url.startsWith('//')) return 'https:' + url;
    return url.startsWith('/') ? origin + url : url;
}

function publicSources(html, origin, title) {
    const rows = [], tracks = [];
    const headers = { Referer: origin + '/', Origin: origin };
    function add(value) {
        const url = playerURL(value, origin);
        if (isMedia(url)) rows.push({ title, url, headers, tracks });
    }
    function attribute(tag, name) {
        const match = tag.match(new RegExp('\\s' + name + '\\s*=\\s*(["\x27])([^"\x27]+)\\1', 'i'));
        return match ? match[2] : '';
    }
    for (const block of html.match(/<video\b[^>]*>[\s\S]*?<\/video>/gi) || []) {
        for (const tag of block.match(/<(?:video|source|track)\b[^>]*>/gi) || []) {
            const src = attribute(tag, 'src') || attribute(tag, 'data-src');
            if (/^<track/i.test(tag)) {
                if (/^(captions|subtitles)$/i.test(attribute(tag, 'kind'))) {
                    tracks.push({ file: playerURL(src, origin), label: attribute(tag, 'label') || attribute(tag, 'srclang') });
                }
            } else add(src);
        }
    }
    // AniDB-style JWPlayer source arrays, scoped to file fields inside the array.
    for (const list of html.match(/["']?\bsources["']?\s*:\s*\[[^\]]*\]/gi) || []) {
        const files = /["']?\bfile["']?\s*:\s*(["'])([^"']+)\1/gi;
        let m;
        while ((m = files.exec(list))) add(m[2]);
    }
    return rows;
}

function isMedia(url) {
    return typeof url === 'string' && /^https?:\/\/[^/?#\s]+\/[^?#\s]*\.(m3u8|mp4)([?#]\S*)?$/i.test(url);
}

function media(rows, tracks) {
    const streams = [];
    const seen = new Set();
    for (const row of rows) {
        const url = row.url;
        // A server link normally opens an iframe. Only accept explicit media paths.
        if (!isMedia(url) || seen.has(url)) continue;
        seen.add(url);
        streams.push({ title: row.title, streamUrl: url, headers: row.headers || { Referer: BASE + '/', Origin: BASE } });
    }
    const captions = (Array.isArray(tracks) ? tracks : []).filter(t => t && t.kind !== 'thumbnails' &&
        /^https?:\/\/[^?#\s]+\.(vtt|srt)([?#]\S*)?$/i.test(t.file || t.url));
    const sub = captions.find(t => /^en/i.test(t.label || t.lang)) || captions[0];
    return JSON.stringify({ streams, subtitle: streams.length && sub ? sub.file || sub.url : '' });
}

async function searchResults(keyword) {
    try {
        const q = String(keyword || '').trim();
        if (!q) return '[]';
        const page = await json('/api/v1/search?q=' + encodeURIComponent(q) + '&limit=36&offset=0');
        return JSON.stringify(page.results.filter(a => a.anime_id && a.title && a.cover_image).map(a => ({
            title: clean(a.title.english || a.title.romaji || a.title.native),
            image: a.cover_image.large || a.cover_image.medium || a.cover_image.extra_large,
            href: BASE + '/anime/' + a.anime_id
        })).filter(a => a.title && a.image));
    } catch (_) { return '[]'; }
}

function slug(url) {
    if (!String(url).startsWith(BASE + '/anime/')) throw new Error('Invalid anime URL');
    return encodeURIComponent(url.slice(BASE.length + 7).split(/[/?#]/)[0]);
}

async function extractDetails(url) {
    try {
        const data = await json('/api/v1/watch/' + slug(url) + '?ep=1&tz=UTC');
        const a = data.anime;
        return details(a.description, [a.title.romaji, a.title.native], a.start_date || a.season_year);
    } catch (_) { return '[]'; }
}

// SvelteKit serializes the catalogue as JavaScript, not JSON. Read only
// the show identifiers and the dedicated episodes array. Never execute page code.
async function watch(id) {
    const html = await request('/watch/' + id);
    const data = html.split('data:{anime:{anime_id:"' + id + '"')[1];
    const list = data.match(/\},episodes:\[([\s\S]*?)\],currentEpisode:/)[1];
    const numbers = [];
    for (const row of list.split(/\},\{/)) {
        const match = row.match(/\bepisode_number:(\d+(?:\.\d+)?)/);
        if (match && !/\bplayable:false/.test(row)) numbers.push(Number(match[1]));
    }
    const fields = data.split(',title:{')[0];
    function field(key, fallback) {
        const m = fields.match(new RegExp('\\b' + key + ':(\\d+)'));
        return m ? Number(m[1]) : fallback || 0;
    }
    return { numbers, anilist: field('anilist_id'), mal: field('mal_id'),
        tmdb: field('themoviedb_id'), season: field('tmdb', 1) };
}

async function extractEpisodes(url) {
    try {
        const id = slug(url);
        const data = await watch(id);
        return episodes(data.numbers.map(number => ({ number, href: BASE + '/watch/' + id + '?ep=' + number })));
    } catch (_) { return '[]'; }
}

async function resolveFlix(links) {
    const rows = [];
    const seen = new Set();
    for (const s of links) {
        if (!s || !s.dataLink || seen.has(s.dataLink)) continue;
        seen.add(s.dataLink);
        rows.push({ title: [s.serverName, s.dataType].filter(Boolean).join(' ') || 'Re:Anime', url: s.dataLink });
    }
    const direct = rows.filter(r => isMedia(r.url));
    if (direct.length) return direct;
    // Sub and dub often share the same player. Request each version once.
    const players = rows.filter(r => /^https:\/\/flixcloud\.cc\/e\/[\w-]+(?:\?v=\d+)?$/.test(r.url));
    const results = await Promise.all(players.map(async row => {
        try {
            const res = await fetchv2(row.url, { Referer: BASE + '/', Accept: 'text/html' }, 'GET', null);
            if (!res || res.ok === false || res.status >= 400) return [];
            return publicSources(await res.text(), 'https://flixcloud.cc', row.title);
        } catch (_) { return []; }
    }));
    return [].concat(...results);
}

async function extractStreamUrl(url) {
    try {
        const match = String(url).slice(BASE.length).match(/^\/watch\/([\w-]+)\?ep=(\d+(?:\.\d+)?)(?:&|$)/);
        if (!match || !url.startsWith(BASE + '/')) return media([]);
        // The watch API can include episode_links on episode changes.
        // Keep the separate Flix lookup for shows that only expose embeds.
        try {
            const episode = await json('/api/v1/watch/' + match[1] + '?ep=' + match[2] + '&tz=UTC');
            const rows = await resolveFlix(episode.episode_links || []);
            if (rows.length) return media(rows, rows[0].tracks);
        } catch (_) { /* The page and server list are independent of the watch API. */ }
        const a = await watch(match[1]);
        if (!a.numbers.includes(Number(match[2])) || !(a.anilist || a.mal || a.tmdb)) return media([]);
        const params = [];
        if (a.mal) params.push('mal=' + a.mal);
        if (!a.anilist && a.tmdb) params.push('tmdb=' + a.tmdb, 'season=' + a.season);
        const path = '/api/flix/' + a.anilist + '/' + match[2];
        const data = await json(path + (params.length ? '?' + params.join('&') : ''));
        if (!data.success) return media([]);
        const rows = await resolveFlix(data.servers || []);
        if (!rows.length) diagnostic('No public HLS or MP4 in FlixCloud players.');
        return media(rows, rows.length ? rows[0].tracks : []);
    } catch (_) { return media([]); }
}
