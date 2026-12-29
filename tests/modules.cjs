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

    // Synthetic AnimePahe release data. Exercise the complete handoff from
    // search, preserving the show and release identifiers across pages.
    const series = load('AnimePahe', url => {
        const q = new URL(url).searchParams;
        if (q.get('m') === 'search') return {data:[{title:'Naruto', poster, session:'series-id'}]};
        if (q.get('m') !== 'release') throw new Error('Unexpected request');
        if (q.get('page') === '1') return {
            current_page:1, last_page:'2', data:[
                {episode:'2',session:'second'}, {episode:1,session:'first'}, null,
                {episode:3,session:'../different'}, {session:'unnumbered'}, {episode:5}
            ]
        };
        return {current_page:2,last_page:2,data:[
            {episode:'2',session:'second'}, {episode:'2.5',session:'special'}
        ]};
    });
    const [show] = await series.call('searchResults','Naruto');
    const releases = await series.call('extractEpisodes',show.href);
    assert.deepEqual(releases,[
        {number:1,href:series.base+'/play/series-id/first'},
        {number:2,href:series.base+'/play/series-id/second'},
        {number:2.5,href:series.base+'/play/series-id/special'}
    ]);
    assert.equal(series.calls.length,3);
    assert.equal(series.calls[1].headers.Referer,show.href);
    assert.equal(new URL(series.calls[2].url).searchParams.get('id'),'series-id');
    const retry = load('AnimePahe', () => '<title>Just a moment...</title>');
    assert.deepEqual(await retry.call('extractEpisodes',show.href),[]);
    assert.equal(retry.calls.length,1);
    const partial = load('AnimePahe', url => {
        if (url.endsWith('page=2')) throw new Error('offline');
        return {current_page:1,last_page:12,data:[{episode:'4',session:'four'}]};
    });
    assert.deepEqual(await partial.call('extractEpisodes',show.href),[
        {number:4,href:series.base+'/play/series-id/four'}
    ]);
    assert.equal(partial.calls.length,2);
    const fallback = load('AnimePahe', url => url.includes('m=release') ? {data:[]} :
        '<a href="/anime/other">Watch Now</a><a href="/play/other/episode-id">Episode 1</a>' +
        '<a href="/play/series-id/id-500">Watch Now</a><a href="/play/series-id/three">Episode 3</a>');
    assert.deepEqual(await fallback.call('extractEpisodes',show.href),[
        {number:3,href:series.base+'/play/series-id/three'}
    ]);

    // AnimePahe player handoff. No real video, cookies or player scripts are used.
    const kwik = 'https://kwik.cx/e/abc';
    const episode = series.base + '/play/series-id/first';
    const select = load('AnimePahe', url => {
        if (url === episode) return [
            '<iframe src="' + kwik + '"></iframe>',
            '<button data-resolution="720" data-audio="jpn" data-src="' + kwik + '"></button>',
            '<button data-src="https://kwik.cx/f/not-a-player"></button>',
            '<iframe src="https://kwik.cx.example.invalid/e/xyz"></iframe>',
            '<button data-src="https://kwik.cx/e/offline"></button>',
            '<button data-src="//kwik.cx/e/other" data-resolution="1080p" data-audio="eng"></button>'
        ].join('');
        if (url === kwik) return '<script>const source = "/stream/master.m3u8?key=test&amp;part=2";</script>' +
            '<track kind="thumbnails" src="/images.vtt"><track kind="captions" srclang="en" src="/english.vtt">';
        if (url.endsWith('/other')) return '<video><source src="'+playlist+'"></video>';
        throw new Error('Offline');
    });
    const picked = await select.call('extractStreamUrl',episode);
    assert.deepEqual(select.calls.map(x => x.url),[episode,kwik,'https://kwik.cx/e/offline','https://kwik.cx/e/other']);
    assert.equal(select.calls[0].headers.Referer,series.base+'/anime/series-id');
    assert.equal(select.calls[1].headers.Referer,series.base+'/');
    assert.deepEqual(picked.streams.map(s => s.streamUrl),['https://kwik.cx/stream/master.m3u8?key=test&part=2',playlist]);
    assert.deepEqual(picked.streams.map(s => s.title),['720p JPN HLS','1080p ENG HLS']);
    assert.equal(picked.streams[0].headers.Referer,'https://kwik.cx/');
    assert.equal(picked.subtitle,'https://kwik.cx/english.vtt');

    const paheChallenge = load('AnimePahe', url => url === episode ?
        '<iframe src="'+kwik+'"></iframe><button data-src="https://kwik.cx/e/other"></button>' :
        '<title>Just a moment...</title>');
    assert.deepEqual(await paheChallenge.call('extractStreamUrl',episode),{streams:[],subtitle:''});
    assert.equal(paheChallenge.calls.length,2);
    const paheInvalid = load('AnimePahe', () =>
        '<iframe src="https://example.invalid/ad?next=x.mp4"></iframe><a href="https://kwik.cx/f/download">Download</a>');
    assert.deepEqual(await paheInvalid.call('extractStreamUrl',episode),{streams:[],subtitle:''});
    assert.equal(paheInvalid.calls.length,1);
    const paheDirect = load('AnimePahe', () => '<video src="/episode.mp4"></video>');
    assert.equal((await paheDirect.call('extractStreamUrl',episode)).streams[0].streamUrl,series.base+'/episode.mp4');
    assert.equal(paheDirect.calls.length,1);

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

    const mega = 'https://megaplay.buzz';
    const video = mega + '/stream/s-2/12/sub?s=tcdn';
    const embedTag = '<div id="megaplay-player" data-id="42" data-realid="12">';
    const caption = 'https://example.invalid/en.vtt';
    const multi = load('HiAnime', url => {
        if (url.includes('/episode/servers')) {
            return { status:true, html:[video,video,video.replace('sub','dub'),iframe].map(u =>
                '<div class="server-item" data-hash="' + Buffer.from(u).toString('base64') + '">').join('') };
        }
        if (url.includes('/dub')) throw new Error('Unavailable');
        if (url === video) return embedTag;
        return { sources:{file:playlist}, tracks:[{kind:'thumbnails',file:caption},{kind:'captions',file:caption}] };
    });
    const selected = await multi.call('extractStreamUrl',multi.base + '/watch/test?ep=2');
    assert.equal(selected.subtitle,caption);
    assert.equal(selected.streams[0].streamUrl,playlist);
    assert.equal(selected.streams[0].headers.Origin,mega);
    assert.equal(multi.calls.length,4);
    assert(multi.calls.some(c => c.url === mega + '/stream/getSources?id=42&platform=OTHER&st=other&s=tcdn'
        && c.headers.Referer === video));
    const protectedPlayer = load('Aniyan', url => {
        if (url.includes('/data/anime')) return {anime:[{slug:'test',chapters:[{chapter_number:'1',id:9}]}]};
        if (url.includes('/data/servers')) return {ok:true,chapter_id:9,servers:{sub:[{link:video}]}};
        if (url.includes('/stream/s-2/')) return embedTag;
        return {enc:'protected',sources:playlist,tracks:[{file:caption}]};
    });
    assert.deepEqual(await protectedPlayer.call('extractStreamUrl',protectedPlayer.base + '/watch/test/1'),
        {streams:[],subtitle:''});
    assert.equal(protectedPlayer.calls.length,4);
    const direct = load('ReAnime', () => ({episode_links:[
        {serverName:'HD',dataType:'sub',dataLink:iframe}, {serverName:'AA',dataType:'sub',dataLink:playlist}
    ]}));
    const item = await direct.call('extractStreamUrl', direct.base + '/watch/test?ep=3');
    assert.deepEqual(item.streams.map(s => s.streamUrl),[playlist]);
    assert.equal(direct.calls.length,1);

    const sub = 'https://example.invalid/en.vtt';
    const light = load('AniLight', url => {
        if (url.includes('/watch/')) return {id:18};
        if (url.endsWith('/session')) return {sessionToken:'guest'};
        if (url.includes('language=dub')) throw new Error('Unavailable');
        return {sources:[{url:[iframe,playlist]}],tracks:[{kind:'captions',file:sub}]};
    });
    const player = await light.call('extractStreamUrl',light.base + '/watch/show?ep=2');
    assert.equal(light.calls[1].method, 'POST');
    assert.equal(light.calls[2].headers['x-source-session'], 'guest');
    assert.deepEqual(player.streams.map(s => s.streamUrl), [playlist]);
    assert.equal(player.subtitle,sub);
    assert(light.calls[2].url.includes('/sources?id=18&episode=2&language=sub'));
    // A browser challenge must stop retries. The next user-initiated call
    // can use the new session if the host shares it.
    let approved = false;
    const manual = load('AnimePahe', () => approved ?
        [{title:'Test', poster, url:'/anime/from-site'}] :
        '<html><title>Just a moment...</title></html>');
    assert.deepEqual(await manual.call('searchResults','Naruto'),[]);
    assert.equal(manual.calls.length,1);
    assert(!('User-Agent' in manual.calls[0].headers));
    assert(!('Cookie' in manual.calls[0].headers));
    assert.equal(manual.calls[0].headers.Accept,'application/json');
    approved = true;
    assert.equal((await manual.call('searchResults','Naruto'))[0].href,manual.base+'/anime/from-site');

    const zoko = 'https://zokoanime.video/stream/mal/20/1/sub';
    const hiEmbed = load('HiAnime', url => url === zoko
        ? '<video><source src="/episode.mp4"><track kind="captions" src="/sub.vtt"></video>'
        : {status:true,html:'<div class="server-item" data-hash="'+Buffer.from(zoko).toString('base64')+'">'});
    const hiVideo = await hiEmbed.call('extractStreamUrl',hiEmbed.base+'/watch/test?ep=3');
    assert.equal(hiVideo.streams[0].streamUrl,'https://zokoanime.video/episode.mp4');
    assert.equal(hiVideo.subtitle,'https://zokoanime.video/sub.vtt');
    const flix = 'https://flixcloud.cc/e/video?v=1';
    const flixTest = load('ReAnime', url => url === flix
        ? '<script>setup({sources:[{file:"'+playlist+'"}]})</script>'
        : {episode_links:[{dataLink:flix},{dataLink:flix}]});
    const flixResult = await flixTest.call('extractStreamUrl',flixTest.base+'/watch/show?ep=1');
    assert.equal(flixResult.streams[0].streamUrl,playlist);
    assert.equal(flixTest.calls.length,2);
    assert.equal(flixResult.streams[0].headers.Origin,'https://flixcloud.cc');
    const mpTest = load('Aniyan', url => {
        if (url.includes('/data/anime')) return {anime:[{slug:'test',chapters:[{chapter_number:'1',id:9}]}]};
        if (url.includes('/data/servers')) return {ok:true,chapter_id:9,servers:{sub:[null,{link:video}]}};
        if (url.includes('/stream/s-2/')) return embedTag;
        return {sources:[{url:'/master.m3u8'}],tracks:[{kind:'captions',url:'/en.vtt'}]};
    });
    const mp = await mpTest.call('extractStreamUrl',mpTest.base+'/watch/test/1');
    assert.equal(mp.streams[0].streamUrl,mega+'/master.m3u8');
    assert.equal(mp.subtitle,mega+'/en.vtt');
    const gated = load('AniLight', url => url.includes('/watch/') ? {id:18} : '<title>Just a moment...</title>');
    assert.deepEqual((await gated.call('extractStreamUrl',gated.base+'/watch/test?ep=1')).streams, []);
    assert.equal(gated.calls.length,2);
    const backup = load('AniLight', url => {
        if (url.includes('/watch/')) throw new Error('Metadata unavailable');
        if (url.endsWith('/session')) return {sessionToken:'guest'};
        if (!url.includes('language=sub&backup=true')) return {sources:[]};
        return {sources:[null,{url:'/fallback.m3u8'}],tracks:[{file:'/english.vtt'}]};
    });
    const recovered = await backup.call('extractStreamUrl',backup.base+'/watch/show?ep=2');
    assert(backup.calls[3].url.includes('/sources?slug=show&episode=2&language=sub&backup=true'));
    assert.equal(recovered.streams[0].streamUrl,'https://api.anilight.live/fallback.m3u8');
    assert.equal(recovered.subtitle,'https://api.anilight.live/english.vtt');
    console.log('Six manifests and script interfaces, offline errors and provider fixtures passed.');
}
test().catch(error => { console.error(error); process.exitCode = 1; });
