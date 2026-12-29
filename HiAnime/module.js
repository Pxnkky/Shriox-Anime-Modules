// Shirox loads each provider as a standalone script.
const BASE = 'https://hianime.fm';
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
        streams.push({ title: row.title, streamUrl: url, headers: row.headers || { Referer: BASE + '/', Origin: BASE } });
    }
    const captions = (tracks || []).filter(t => t && t.kind !== 'thumbnails' &&
        /^https?:\/\/[^?#\s]+\.(vtt|srt)([?#]\S*)?$/i.test(t.file || t.url));
    const sub = captions.find(t => /^en/i.test(t.label || t.lang)) || captions[0];
    return JSON.stringify({ streams, subtitle: streams.length && sub ? sub.file || sub.url : '' });
}

function attr(tag, key) {
    const match = tag.match(new RegExp('\\s' + key + '="([^"]*)"'));
    return match ? match[1].replace(/&amp;/g, '&') : '';
}

async function searchResults(keyword) {
    try {
        const q = String(keyword || '').trim();
        if (!q) return '[]';
        const html = await request('/browse?keyword=' + encodeURIComponent(q));
        const grid = html.split('class="film_list-wrap"')[1].split('</section>')[0];
        const results = [];
        for (const card of grid.split(/<div class="flw-item\b[^"]*">/).slice(1)) {
            // The poster and the detail link are siblings, with separate watch and detail URLs.
            const img = (card.match(/<img\b[^>]+>/) || [''])[0];
            const link = (card.match(/<h3 class="film-name">\s*(<a\b[^>]+>)/) || [])[1];
            if (!link) continue;
            const href = attr(link, 'href');
            const title = clean(attr(link, 'title') || attr(img, 'alt'));
            const image = attr(img, 'data-src') || attr(img, 'src');
            if (title && image && href.startsWith(BASE + '/')) results.push({ title, image, href });
        }
        return JSON.stringify(results);
    } catch (_) { return '[]'; }
}

function showPath(url) {
    const path = String(url).slice(BASE.length);
    if (!url.startsWith(BASE + '/') || !/^\/[\w-]+-\d+$/.test(path)) throw new Error('Invalid title');
    return path;
}

async function extractDetails(url) {
    try {
        const html = await request(showPath(url));
        const desc = html.match(/class="film-description[^"]*">\s*<div class="text">([\s\S]*?)<\/div>/);
        if (!desc) return '[]';
        function field(label) {
            const match = html.match(new RegExp(label + ':<\\/span>\\s*<span class="name">([^<]+)'));
            return match ? match[1] : '';
        }
        return details(desc[1], [field('Japanese'), field('Synonyms')], field('Aired'));
    } catch (_) { return '[]'; }
}

async function episodeData(path) {
    const data = await json('/api/theme/episode/' + path, { 'X-Requested-With': 'XMLHttpRequest' });
    return data.status ? data.html : '';
}

async function extractEpisodes(url) {
    try {
        const path = showPath(url);
        const html = await episodeData('list/' + path.split('-').pop());
        const rows = [];
        for (const tag of html.match(/<a\b[^>]*>/g) || []) {
            const href = attr(tag, 'href');
            if (href.startsWith(BASE + '/watch' + path + '?ep=') && /\bep-item\b/.test(attr(tag, 'class'))) {
                rows.push({ number: Number(attr(tag, 'data-number')), href });
            }
        }
        return episodes(rows);
    } catch (_) { return '[]'; }
}

// The watch script uses atob(data-hash). JSCore may lack atob.
function serverLink(hash) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let bits = 0, buffer = 0, result = '';
    for (const ch of hash.replace(/=+$/, '')) {
        const n = alphabet.indexOf(ch);
        if (n < 0) return '';
        buffer = (buffer << 6) | n;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            result += String.fromCharCode((buffer >>> bits) & 255);
        }
    }
    return result;
}

// MegaPlay's public player uses the embed's file ID, not the provider's episode ID.
const MEGA = 'https://megaplay.buzz';

async function megaPlayer(row) {
    const match = String(row.url).match(/^https:\/\/megaplay\.buzz\/stream\/s-2\/\d+\/(?:sub|dub)(?:\?s=([a-z0-9_-]+))?$/i);
    if (!match) return [];
    const embed = row.url;
    const page = await fetchv2(embed, { Referer: BASE + '/', Accept: 'text/html' }, 'GET', null);
    if (!page || page.ok === false || page.status >= 400) return [];
    const tag = (await page.text()).match(/<div\b[^>]*\sid="megaplay-player"[^>]*>/i);
    const id = tag && tag[0].match(/\sdata-id="(\d+)"/);
    if (!id) return [];

    const api = MEGA + '/stream/getSources?id=' + id[1] + '&platform=OTHER&st=other' +
        (match[1] ? '&s=' + match[1] : '');
    const response = await fetchv2(api, {
        Referer: embed, Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest'
    }, 'GET', null);
    if (!response || response.ok === false || response.status >= 400) return [];
    const data = JSON.parse(await response.text());
    // e1-player handles both plain sources and protected player-only payloads.
    if (!data || data.error || data.enc || !data.sources) return [];
    return [].concat(data.sources).filter(Boolean).map(source => ({
        title: row.title,
        url: typeof source === 'string' ? source : source.file,
        tracks: Array.isArray(data.tracks) ? data.tracks : [],
        headers: { Referer: MEGA + '/', Origin: MEGA }
    })).filter(item => isMedia(item.url));
}

async function resolveServers(rows) {
    const direct = rows.filter(row => isMedia(row.url));
    if (direct.length) return media(direct);
    const seen = new Set();
    const jobs = [];
    for (const row of rows) {
        if (seen.has(row.url)) continue;
        seen.add(row.url);
        jobs.push(megaPlayer(row).catch(() => []));
    }
    const resolved = [].concat(...await Promise.all(jobs));
    return media(resolved, resolved.length ? resolved[0].tracks : []);
}

async function extractStreamUrl(url) {
    try {
        const match = String(url).match(/\?ep=(\d+)(?:&|$)/);
        if (!match || !url.startsWith(BASE + '/watch/')) return media([]);
        const html = await episodeData('servers?episodeId=' + match[1]);
        const tags = html.match(/<div\b[^>]*\bserver-item\b[^>]*>/g) || [];
        return await resolveServers(tags.map(tag => ({
            title: attr(tag, 'data-server-name') + ' ' + attr(tag, 'data-type'),
            url: serverLink(attr(tag, 'data-hash'))
        })));
    } catch (_) { return media([]); }
}
