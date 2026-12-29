// Shirox loads each provider as a standalone script.
const BASE = 'https://anilight.live';
const API = 'https://api.anilight.live/api';
const HEADERS = { Referer: BASE + '/', Origin: BASE, Accept: 'application/json, text/html' };

async function request(path, headers, body) {
    const res = await fetchv2(API + path, Object.assign({}, HEADERS, headers),
        body === undefined ? 'GET' : 'POST', body === undefined ? null : body);
    if (!res || res.ok === false || res.status >= 400) {
        const error = new Error('Provider request failed');
        error.status = res && res.status;
        throw error;
    }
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
        const q = String(keyword || '').trim().toLowerCase();
        if (!q) return '[]';
        let hits;
        try {
            const page = await json('/filter?page=1&sort=POPULARITY_DESC&search=' + encodeURIComponent(q) + '&hideAdult=true');
            hits = page.media;
        } catch (_) { /* Quick search is also available on the site. */ }
        if (!Array.isArray(hits) || !hits.length) {
            hits = await json('/search?q=' + encodeURIComponent(q) + '&hideAdult=true');
        }
        return JSON.stringify(hits.filter(a => a.slug && a.title && a.coverImage).map(a => ({
            title: clean(a.title.english || a.title.romaji || a.title.native),
            image: a.coverImage.large || a.coverImage.extraLarge,
            href: BASE + '/anime/' + a.slug
        })).filter(a => a.title && a.image));
    } catch (_) { return '[]'; }
}

function slug(url) {
    if (!String(url).startsWith(BASE + '/anime/')) throw new Error('Invalid anime URL');
    return encodeURIComponent(url.slice(BASE.length + 7).split(/[/?#]/)[0]);
}

async function extractDetails(url) {
    try {
        const a = await json('/anime/' + slug(url));
        return details(a.description, [a.title.romaji, a.title.native], a.startDate || a.seasonYear);
    } catch (_) { return '[]'; }
}

async function extractEpisodes(url) {
    try {
        const id = slug(url);
        const data = await json('/watch/' + id);
        return episodes(data.episodes.map(e => ({
            number: Number(e.number), href: BASE + '/watch/' + id + '?ep=' + e.number
        })));
    } catch (_) { return '[]'; }
}

async function extractStreamUrl(url) {
    try {
        const m = String(url).slice(BASE.length).match(/^\/watch\/([\w-]+)\?ep=(\d+(?:\.\d+)?)(?:&|$)/);
        if (!m || !url.startsWith(BASE + '/')) return media([]);
        // Use only the site's normal guest session. Stop if the provider declines it.
        const session = await json('/sources/session', { 'Content-Type': 'application/json' }, '{}');
        if (!session.sessionToken) return media([]);
        const headers = { 'x-source-session': session.sessionToken };
        const rows = [], tracks = [];
        for (const language of ['sub', 'dub']) {
            const path = '/sources?slug=' + m[1] + '&episode=' + m[2] + '&language=' + language;
            for (const suffix of ['', '&backup=true']) {
                let data;
                try {
                    data = await json(path + suffix, headers);
                } catch (error) {
                    if ([401, 403, 429].includes(error.status)) return media(rows, tracks);
                    continue;
                }
                const before = rows.length;
                for (const source of data.sources || []) {
                    for (const link of [].concat(source.url)) {
                        if (isMedia(link)) rows.push({ url: link, title: language + ' ' + (source.quality || 'Auto') });
                    }
                }
                if (rows.length > before) {
                    if (!before) tracks.push(...(data.tracks || []));
                    break;
                }
            }
        }
        return media(rows, tracks);
    } catch (_) { return media([]); }
}
