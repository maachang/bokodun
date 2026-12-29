// 宿屋に泊まる処理（public/js/game/inn.js・shops.json の inn・npcs.json の宿屋の主人）のテスト。
// 数値（宿代 村 5G・町 10G・城のある街 20G）は仮。ここでは、仕組み（場所で宿代が変わる・全回復・状態異常は治さない・満タンなら無料・お金が足りないと泊まれない・演出・E キーで話せる）を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), f), 'utf-8'));
const shops = read('public/data/shops.json'), npcs = read('public/data/npcs.json');

async function load() {
    const dir = copyGameModules('inn-');
    const { innMethods } = await import(path.join(dir, 'game/inn.js'));
    const { interactMethods } = await import(path.join(dir, 'game/interact.js'));
    return { innMethods, interactMethods };
}
function mkGame({ innMethods, interactMethods }, over = {}) {
    const calls = [];
    const g = Object.assign(Object.create(interactMethods), innMethods, {
        shops, currentMapId: 'city_inn', bgmMapType: 'indoor', bgmMapName: '宿屋・酒場',
        player: { hp: 10, maxHp: 100, mp: 5, maxMp: 60, stamina: 3, maxStamina: 43, staminaExhausted: true, gold: 200, status: { poison: { t: 5 } } },
        sound: { playInnJingle: () => calls.push('jingle') }, addPopup: (t) => calls.push(['popup', t]), updateUI: () => calls.push('ui'), closeShopMenu: () => calls.push('close'),
        shopMenu: { shopId: 'inn', screen: 'top', index: 0, note: '' }, ...over });
    g.calls = calls; return g;
}
function fakeEnv() {
    const timers = [], els = [];
    const mkEl = () => ({ style: {}, textContent: '', remove() { this.removed = true; } });
    globalThis.document = { createElement: () => { const e = mkEl(); els.push(e); return e; }, body: { appendChild() {} } };
    globalThis.requestAnimationFrame = (f) => f();
    const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms) => { timers.push({ f, ms }); return 0; };
    return { timers, els, restore() { globalThis.setTimeout = real; delete globalThis.document; delete globalThis.requestAnimationFrame; } };
}

test('宿屋のデータ: shops.json に inn がある。場所で宿代が変わる（村＜町＜城のある街）', async () => {
    const m = await load(); const g = mkGame(m); const inn = shops.inn;
    assert.ok(inn?.inn && inn.name && inn.price > 0); assert.ok(npcs[inn.keeper], '主人の定義がある');
    const at = (id, type = 'indoor', name = '') => { g.currentMapId = id; g.bgmMapType = type; g.bgmMapName = name; return g.innPrice(inn); };
    const village = at('village_pub'), town = at('town_pub'), city = at('city_inn');
    assert.deepEqual([village, town, city], [5, 10, 20]);
    assert.ok(village < town && town < city, `村 ${village} < 町 ${town} < 街 ${city}`);
    for (const id of ['city_inn_a', 'city_inn_c', 'city_inn_f', 'city_inn_g', 'city_inn_k']) assert.equal(at(id), city, `${id}: 城のある街の宿代`);
    assert.equal(at('somewhere_else'), inn.price, '規則に当たらなければ、既定の値段');
});

test('宿屋の主人は、E キーで話せる（定義に shopId: inn）。全マップの宿屋の主人が、対象になる', () => {
    for (const k of ['innkeeper', 'innkeeper_f', 'innkeeper_g', 'village_innkeeper']) { assert.equal(npcs[k].shopId, 'inn', k); assert.equal(npcs[k].stay, true, `${k}: カウンターの中で動かない`); }
    const dir = path.join(process.cwd(), 'public/data/maps'); let found = 0;
    for (const f of fs.readdirSync(dir)) {
        if (!/^(city_inn|village_pub|town_pub)/.test(f)) continue;
        for (const n of read(`public/data/maps/${f}`).npcs ?? []) if (/innkeeper/.test(n.id)) { found++; assert.ok(npcs[n.id]?.shopId === 'inn', `${f}: ${n.id}`); }
    }
    assert.ok(found >= 8, `宿屋の主人 ${found} 人`);
});

test('泊まる: HP・MP・スタミナが全回復する。状態異常は、治さない。宿代を払う', async () => {
    const env = fakeEnv();
    try {
        const g = mkGame(await load());
        const r = g.stayAtInn(shops.inn);
        assert.equal(r.ok, true); assert.equal(g.player.gold, 200 - 20, '宿代 20G（城のある街）');
        assert.ok(g.calls.includes('close'), '店のメニューを閉じる'); assert.ok(g.calls.includes('jingle'), '宿のジングルが鳴る');
        assert.equal(g.player.hp, 10, '暗転のあと（時間がたってから）に回復する');
        env.timers.find((t) => t.ms < 1500).f();   // 暗くなってしばらくして、回復
        assert.deepEqual([g.player.hp, g.player.mp, g.player.stamina], [100, 60, 43], '全回復'); assert.equal(g.player.staminaExhausted, false, 'スタミナ切れも治る');
        assert.deepEqual(g.player.status, { poison: { t: 5 } }, '状態異常は、治さない');
        assert.deepEqual(g.calls.filter((c) => Array.isArray(c)), [['popup', 'ゆっくり休んだ。全回復した']]);
        assert.ok(g.travelScene, '演出の間は、ゲームが止まる（travelScene）');
        env.timers.at(-1).f(); assert.equal(g.travelScene, null, '演出が終わると、動ける');
    } finally { env.restore(); }
});

test('泊まれない: お金が足りない（宿代を払わず・回復せず）／すでに全部満タン（お金を取らない）', async () => {
    const env = fakeEnv();
    try {
        const m = await load();
        const poor = mkGame(m); poor.player.gold = 15;
        const r1 = poor.stayAtInn(shops.inn); assert.equal(r1.ok, false); assert.match(r1.message, /お金が足りません（宿代 20G・所持 15G）/); assert.equal(poor.player.gold, 15); assert.equal(poor.player.hp, 10);
        assert.equal(env.timers.length, 0, '演出は、始まらない');
        const full = mkGame(m); Object.assign(full.player, { hp: 100, mp: 60, stamina: 43 });
        const r2 = full.stayAtInn(shops.inn); assert.equal(r2.ok, false); assert.match(r2.message, /休まなくても大丈夫/); assert.equal(full.player.gold, 200, 'お金は取らない');
        const part = mkGame(m); Object.assign(part.player, { hp: 100, mp: 60, stamina: 42 }); assert.equal(part.stayAtInn(shops.inn).ok, true, 'スタミナだけ減っていても、泊まれる');
    } finally { env.restore(); }
});

test('演出は、Enter・E・クリックで飛ばせる（すぐ全回復して、明ける）。二重に回復・二重に表示しない', async () => {
    const env = fakeEnv();
    try {
        const g = mkGame(await load()); g.stayAtInn(shops.inn);
        g.travelScene.skip(); assert.equal(g.player.hp, 100); assert.equal(g.travelScene, null);
        const popups = () => g.calls.filter((c) => Array.isArray(c)).length; assert.equal(popups(), 1);
        for (const t of env.timers) t.f();   // 残りのタイマーが来ても、二重にならない
        g.travelScene = null; assert.equal(popups(), 1, '二重に表示しない'); assert.equal(g.player.gold, 180, '二重に払わない');
    } finally { env.restore(); }
});

test('店のメニュー: 宿屋は、「泊まる ○G」と「やめる」。主人のセリフの案内は、宿泊の受付', async () => {
    const m = await load(); const g = mkGame(m);
    const choices = g.shopMenuChoices();
    assert.deepEqual(choices.map((c) => c.label), ['泊まる　20G', 'やめる']);
    choices[1].act(); assert.ok(g.calls.includes('close'));
    const npc = { name: '宿屋の主人', currentLine: 'ようこそ', shopId: 'inn', speechFor() { return '宿屋の主人「ようこそ」'; } };
    g.npcs = [npc]; g.player = { ...g.player, x: 0, z: 0 };
    assert.match(g.nearbyNpcSpeech(), /【Eキー】宿泊の受付/);
});
