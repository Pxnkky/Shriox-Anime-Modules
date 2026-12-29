// Shirox loads each provider as a standalone script.
const BASE = 'https://aniyan.to';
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
        const page = await json('/data/browse?keyword=' + encodeURIComponent(q).replace(/%20/g, '+') + '&view=search&page=1');
        const byId = new Map(page.anime.map(a => [a.id, a]));
        return JSON.stringify(page.ids.map(id => byId.get(id))
            .filter(a => a && a.title && a.poster && a.slug)
            .map(a => ({ title: clean(a.title), image: a.poster, href: BASE + '/anime/' + a.slug })));
    } catch (_) { return '[]'; }
}

async function show(slug) {
    const data = await json('/data/anime?slug=' + encodeURIComponent(slug));
    // Related shows accompany the requested record.
    return data.anime.find(a => a.slug === slug);
}

function animeSlug(url) {
    if (!String(url).startsWith(BASE + '/anime/')) throw new Error('Invalid anime URL');
    return url.slice(BASE.length + 7).split(/[/?#]/)[0];
}

async function extractDetails(url) {
    try {
        const a = await show(animeSlug(url));
        return details(a.description || a.short_description, [a.alternative, a.titles], a.aired || a.year);
    } catch (_) { return '[]'; }
}

async function extractEpisodes(url) {
    try {
        const a = await show(animeSlug(url));
        return episodes(a.chapters.filter(c => c.is_sub || c.is_dub).map(c => ({
            number: Number(c.chapter_number), href: BASE + '/watch/' + a.slug + '/' + c.chapter_number
        })));
    } catch (_) { return '[]'; }
}

async function extractStreamUrl(url) {
    try {
        const match = String(url).slice(BASE.length).match(/^\/watch\/([\w-]+)\/(\d+(?:\.\d+)?)(?:[?#]|$)/);
        if (!match || !url.startsWith(BASE + '/')) return media([]);
        const a = await show(match[1]);
        const chapter = a.chapters.find(c => Number(c.chapter_number) === Number(match[2]));
        if (!chapter || !chapter.id) return media([]);
        const data = await json('/data/servers?chapter=' + encodeURIComponent(chapter.id));
        if (!data.ok || String(data.chapter_id) !== String(chapter.id)) return media([]);
        const rows = [];
        for (const lang of Object.keys(data.servers)) {
            for (const server of data.servers[lang]) {
                rows.push({ title: server.name + ' ' + lang, url: server.link });
            }
        }
        return media(rows);
    } catch (_) { return media([]); }
}
