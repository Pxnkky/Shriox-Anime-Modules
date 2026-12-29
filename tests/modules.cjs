// Run with node tests/modules.cjs. No network, browser globals or credentials.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const raw = 'https://raw.githubusercontent.com/Pxnkky/Shriox-Anime-Modules/main/';
const folders = ['Miruro'];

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
    console.log('Miruro manifest, script interface and offline checks passed.');
}
test().catch(error => { console.error(error); process.exitCode = 1; });
