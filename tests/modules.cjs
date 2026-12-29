// Run with node tests/modules.cjs. No network, browser globals or credentials.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const raw = 'https://raw.githubusercontent.com/Pxnkky/Shriox-Anime-Modules/main/';
const folders = ['HiAnime', 'Miruro', 'AnimePahe', 'AniLight', 'ReAnime', 'Aniyan'];
const poster = 'https://example.invalid/image.jpg';
const playlist = 'https://example.invalid/master.m3u8?token=1';
const iframe = 'https://example.invalid/player?next=demo.mp4';

function load(folder, respond) {
    const read = file => fs.readFileSync(path.join(__dirname, '..', folder, file), 'utf8');
    const m = JSON.parse(read('module.json'));
    assert.equal(m.scriptUrl, raw + folder + '/module.js');
    assert.equal(m.type, 'anime');
    assert(m.supportsShirox && m.asyncJS && !m.combo && !m.streamAsyncJS);
    assert.match(m.version, /^\d+\.\d+\.\d+$/);
    assert(m.sourceName && m.author.name && m.language && m.streamType);
    for (const url of [m.iconUrl, m.baseUrl, m.searchBaseUrl]) assert.equal(new URL(url).protocol, 'https:');
    const calls = [];
    const ctx = { fetchv2: async (url, headers, method, body) => {
        calls.push({url, headers, method, body});
        const data = respond(url);
        const text = typeof data === 'string' ? data : JSON.stringify(data);
        return { status: 200, text: async () => text, json: async () => JSON.parse(text) };
    }};
    vm.runInNewContext(read('module.js'), ctx);
    for (const fn of ['searchResults', 'extractDetails', 'extractEpisodes', 'extractStreamUrl']) {
        assert.equal(typeof ctx[fn], 'function');
    }
    return { base: m.baseUrl, calls, call: async (fn, arg) => JSON.parse(await ctx[fn](arg)) };
}

async function test() {
    for (const folder of folders) {
        const {base, call} = load(folder, () => { throw new Error('offline'); });
        assert.deepEqual(await call('searchResults', 'Naruto'), []);
        assert.deepEqual(await call('searchResults', ' '), []);
        assert.deepEqual(await call('extractEpisodes', base + '/anime/test'), []);
        const d = await call('extractDetails', base + '/anime/test');
        assert(Array.isArray(d) && !d[0]?.description);
        assert.deepEqual((await call('extractStreamUrl', base + '/watch/test?ep=1')).streams, []);
    }
    const pahe = load('AnimePahe', () => ({data:[{title:'Test', poster, session:'show-1'}]}));
    assert.deepEqual(await pahe.call('searchResults','Test'),
        [{title:'Test', image:poster, href:pahe.base + '/anime/show-1'}]);

    const hi = load('HiAnime', url => ({status:true, html:url.includes('/list/')
        ? '<a class="ssl-item ep-item" data-number="2" href="https://hianime.fm/watch/show-3?ep=99">'
        : [iframe, playlist].map(link => '<div class="item server-item" data-hash="' +
            Buffer.from(link).toString('base64') + '">').join('')}));
    const [ep] = await hi.call('extractEpisodes', hi.base + '/show-3');
    assert.equal(ep.number, 2);
    const streams = (await hi.call('extractStreamUrl', ep.href)).streams;
    assert.deepEqual(streams.map(s => s.streamUrl), [playlist]);
    assert(hi.calls[1].url.endsWith('/servers?episodeId=99'));

    const aniyan = load('Aniyan', url => url.includes('/data/anime')
        ? {anime:[{slug:'other'}, {slug:'show',chapters:[{chapter_number:'2',id:90,is_sub:1}]}]}
        : {ok:true,chapter_id:90,servers:{sub:[{name:'HD',link:iframe}]}} );
    const [chapter] = await aniyan.call('extractEpisodes', aniyan.base + '/anime/show');
    assert.deepEqual((await aniyan.call('extractStreamUrl',chapter.href)).streams, []);
    assert(aniyan.calls.at(-1).url.endsWith('/servers?chapter=90'));

    const re = load('ReAnime', url => url.includes('/watch/')
        ? 'data:{anime:{anime_id:"show",anilist_id:12,mal_id:34,title:{}},episodes:[{episode_number:2,playable:true},{episode_number:3,playable:false}],currentEpisode:2'
        : {success:true,servers:[{dataLink:iframe}]});
    const eps = await re.call('extractEpisodes', re.base + '/anime/show');
    assert.deepEqual(eps, [{number:2,href:re.base + '/watch/show?ep=2'}]);
    assert.deepEqual((await re.call('extractStreamUrl',eps[0].href)).streams, []);
    assert(re.calls.at(-1).url.endsWith('/api/flix/12/2?mal=34'));

    const sub = 'https://example.invalid/en.vtt';
    const light = load('AniLight', url => {
        if (url.endsWith('/session')) return {sessionToken:'guest'};
        if (url.includes('language=dub')) throw new Error('Unavailable');
        return {sources:[{url:[iframe,playlist]}],tracks:[{kind:'captions',file:sub}]};
    });
    const player = await light.call('extractStreamUrl',light.base + '/watch/show?ep=2');
    assert.equal(light.calls[0].method, 'POST');
    assert.equal(light.calls[1].headers['x-source-session'], 'guest');
    assert.deepEqual(player.streams.map(s => s.streamUrl), [playlist]);
    assert.equal(player.subtitle,sub);
    console.log('Six manifests and script interfaces, offline errors and provider fixtures passed.');
}
test().catch(error => { console.error(error); process.exitCode = 1; });
