// Shirox loads each provider as a standalone script.
const BASE = 'https://reanime.cz';
const API = BASE;
const HEADERS = { Referer: BASE + '/', Origin: BASE, Accept: 'application/json, text/html' };

async function request(path, headers, body) {
    const res = await fetchv2(API + path, Object.assign({}, HEADERS, headers),
        body === undefined ? 'GET' : 'POST', body === undefined ? null : body);
    if (!res || res.ok === false || res.status >= 400) throw new Error('Provider request failed');
    return res.text();
}

async function json(path, headers, body) {
    return JSON.parse(await request(path, headers, body));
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
        streams.push({ title: row.title, streamUrl: url, headers: { Referer: BASE + '/', Origin: BASE } });
    }
    const captions = (tracks || []).filter(t => t && t.kind !== 'thumbnails' &&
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

async function extractStreamUrl(url) {
    try {
        const match = String(url).slice(BASE.length).match(/^\/watch\/([\w-]+)\?ep=(\d+(?:\.\d+)?)(?:&|$)/);
        if (!match || !url.startsWith(BASE + '/')) return media([]);
        // The watch API can include episode_links on episode changes.
        // Keep the separate Flix lookup for shows that only expose embeds.
        try {
            const episode = await json('/api/v1/watch/' + match[1] + '?ep=' + match[2] + '&tz=UTC');
            const links = (episode.episode_links || []).filter(s => s && isMedia(s.dataLink));
            if (links.length) return media(links.map(s => ({
                title: s.serverName + ' ' + s.dataType, url: s.dataLink
            })));
        } catch (_) { /* The page and server list are independent of the watch API. */ }
        const a = await watch(match[1]);
        if (!a.numbers.includes(Number(match[2])) || !(a.anilist || a.mal || a.tmdb)) return media([]);
        const params = [];
        if (a.mal) params.push('mal=' + a.mal);
        if (!a.anilist && a.tmdb) params.push('tmdb=' + a.tmdb, 'season=' + a.season);
        const path = '/api/flix/' + a.anilist + '/' + match[2];
        const data = await json(path + (params.length ? '?' + params.join('&') : ''));
        if (!data.success) return media([]);
        return media(data.servers.map(s => ({ title: s.serverName + ' ' + s.dataType, url: s.dataLink })));
    } catch (_) { return media([]); }
}
