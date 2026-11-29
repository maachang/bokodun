// ログイン・登録・再設定・冒険者作成ページの BGM（public/js/authBgm.js・public/data/bgm.json の title・login）のテスト。
// 音の良し悪しは、耳で確認する。ここでは、最初の操作の前は鳴らさず・操作で鳴り始めること、ON / OFF ボタン、各ページの組み込みを確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => fs.readFileSync(path.join(process.cwd(), f), 'utf-8');
const bgm = JSON.parse(read('public/data/bgm.json'));

function fakeAudioContext() {
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} });
    const node = (x = {}) => ({ connect() {}, disconnect() {}, ...x });
    return class {
        constructor() { this.currentTime = 0; this.sampleRate = 8000; this.destination = {}; this.state = 'running'; }
        createOscillator() { return node({ frequency: param(), detune: param(), type: '', setPeriodicWave() {}, start() {}, stop() {} }); }
        createGain() { return node({ gain: param() }); }
        createBiquadFilter() { return node({ frequency: param(), Q: param(), type: '' }); }
        createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; }
        createBufferSource() { return node({ start() {}, stop() {} }); }
        createConvolver() { return node({ buffer: null }); }
        createPeriodicWave() { return {}; }
    };
}
function fakeDoc() {
    const listeners = {}, body = { children: [], appendChild(c) { this.children.push(c); } };
    return { listeners, body, addEventListener(e, f) { (listeners[e] ??= []).push(f); }, removeEventListener(e, f) { listeners[e] = (listeners[e] ?? []).filter((x) => x !== f); }, createElement() { const el = { style: {}, textContent: '', remove() { el.removed = true; } }; return el; } };
}

test('BGM の曲データ: タイトルと、ログイン後の曲がある', () => {
    for (const n of ['title', 'login']) { assert.ok(bgm.tracks[n], n); assert.ok(bgm.tracks[n].level > 0, `${n}: 音量補正`); }
});

test('認証ページの BGM: 最初の操作の前は鳴らさず、操作で鳴り始める。一度鳴ったら、操作の監視をやめる。ボタンで ON / OFF', async () => {
    globalThis.window = { AudioContext: fakeAudioContext() };
    globalThis.fetch = async () => ({ json: async () => bgm });
    const store = {}; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
    try {
        const { startAuthBgm } = await import(path.join(copyGameModules('authbgm-'), 'authBgm.js'));
        const doc = fakeDoc();
        const s = await startAuthBgm('title', undefined, doc);
        assert.equal(s.ctx, null, '操作の前は、音を作らない'); assert.equal(s._bgmWant, 'title', '鳴らす曲は、覚えておく'); assert.equal(s._bgm, undefined);
        assert.ok(doc.listeners.pointerdown?.length && doc.listeners.keydown?.length, '最初の操作を待つ');
        const hint = doc.body.children[0]; assert.match(hint.textContent, /音が出ます/, '最初の操作までの案内が出る');
        const btn = doc.body.children[1]; assert.equal(btn.textContent, '♪ BGM: ON');
        for (const f of [...doc.listeners.keydown]) f();   // 最初のキー入力
        assert.ok(hint.removed, '操作で案内が消える');
        assert.ok(s.ctx, '音が使える'); assert.equal(s._bgm?.name, 'title', 'タイトル曲が鳴る');
        assert.equal(doc.listeners.pointerdown.length + doc.listeners.keydown.length, 0, '一度鳴ったら、監視をやめる');
        btn.onclick(); assert.equal(s._bgm, null, 'OFF で止まる'); assert.equal(btn.textContent, '♪ BGM: OFF'); assert.equal(store.bokodunBgmOn, '0', 'ブラウザに保存（ゲームの設定と同じ）');
        btn.onclick(); assert.equal(s._bgm?.name, 'title', 'ON に戻すと、また鳴る'); assert.equal(btn.textContent, '♪ BGM: ON');
        // OFF を保存済みなら、最初の操作でも鳴らない
        const doc2 = fakeDoc(); store.bokodunBgmOn = '0';
        const s2 = await startAuthBgm('login', undefined, doc2); for (const f of [...doc2.listeners.pointerdown]) f();
        assert.equal(s2._bgm ?? null, null, 'OFF を保存していたら、鳴らない'); assert.equal(doc2.body.children[1].textContent, '♪ BGM: OFF');
        // 曲データが取れなくても、ページは使える
        globalThis.fetch = async () => { throw new Error('offline'); };
        await assert.doesNotReject(() => startAuthBgm('title', undefined, fakeDoc()));
    } finally { delete globalThis.window; delete globalThis.fetch; delete globalThis.localStorage; }
});

test('各ページの組み込み: ログイン＝タイトル曲・登録・再設定・冒険者の作成＝ログイン後の曲', () => {
    assert.match(read('public/login.html'), /startAuthBgm\('title'\)/);
    assert.match(read('public/register.html'), /startAuthBgm\('login'\)/);
    assert.match(read('public/reset.html'), /startAuthBgm\('login'\)/);
    assert.match(read('public/create.html'), /startAuthBgm\('login', sound\)/);
});
