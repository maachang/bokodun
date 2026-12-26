// エンディングのあとの街の人の反応（public/js/game/heroTalk.js。docs/places-ledger-spec.md 12.3）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const dir = copyGameModules('hero-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const { Npc } = await import(path.join(dir, 'npc.js'));
const def = D('heroTalk.json'), npcs = D('npcs.json');
function engine(events = ['ending'], o = {}) {
    return Object.assign(Object.create(GameEngine.prototype), { heroTalkDef: def, characterName: 'テスト$&', quest: { current: null, done: [], events }, npcs: [], shops: D('shops.json'), currentMapId: 'village', player: { x: 0, z: 0 } }, o);
}
const npc = (id, x = 1) => new Npc(id, x, 0, { isTexture: true }, npcs[id]);
function withRandom(v, fn) { const r = Math.random; Math.random = () => v; try { return fn(); } finally { Math.random = r; } }

test('表: 全部の人が、どれか 1 つの組か silent に入っている。セリフは短く、埋め込みは {name} だけ', () => {
    const all = [...def.silent, ...def.groups.flatMap((g) => g.npcs)];
    assert.deepEqual([...all].sort(), Object.keys(npcs).sort());
    assert.ok(def.rate > 0 && def.rate < 1, 'ふだんのセリフも残る');
    for (const g of def.groups) {
        assert.ok(g.lines.length, g.who);
        for (const l of g.lines) { assert.ok(l.length <= 45, l); assert.ok(!/[{}]/.test(l.replaceAll('{name}', '')), l); }
    }
});

test('英雄になる前は、ふだんのセリフと見出しのまま。なったあとは、割合で混ざり、名前が入る', () => {
    const before = engine([]), g = engine();
    assert.equal(before.heroTalk(npc('village_chief')), null); assert.equal(before.heroGreet('guild'), null);
    assert.ok(before.guildTitle({ screen: 'top' }).includes('いらっしゃいませ'));
    assert.ok(g.guildTitle({ screen: 'top' }).includes('英雄 テスト$& さま')); assert.equal(g.guildTitle({ screen: 'store' }), '預ける（持ち物）');
    const say = (e, r) => { e.npcs = [npc('village_chief')]; return withRandom(r, () => e.nearbyNpcSpeech()); };
    assert.equal(say(before, 0), `村長「${npcs.village_chief.lines[0]}」`);
    assert.ok(say(g, 0).includes('テスト$&どの')); assert.ok(npcs.village_chief.lines.some((l) => say(g, 0.99).includes(l)));
    for (const id of def.silent) assert.equal(g.heroTalk(npc(id)), null);
});

test('近くにいる間は、同じセリフ。離れて戻ると、選び直す', () => {
    const g = engine(), n = npc('village_chief'); g.npcs = [n];
    const first = withRandom(0, () => g.nearbyNpcSpeech());
    assert.equal(withRandom(0.99, () => g.nearbyNpcSpeech()), first);
    g.player.x = 50; assert.equal(g.nearbyNpcSpeech(), null);
    g.player.x = 0; assert.notEqual(withRandom(0.99, () => g.nearbyNpcSpeech()), first);
});

test('依頼や魔女のイベントのセリフが、英雄用のセリフより優先する', () => {
    const g = engine(['ending'], { storyBrief: () => '大事な話' }); g.npcs = [npc('village_chief')];
    assert.equal(withRandom(0, () => g.nearbyNpcSpeech()), '村長「大事な話」');
});

test('表が読めなくても、ふだんのセリフで続く。読みに行くのは 1 回だけ', async () => {
    const g = engine(['ending'], { heroTalkDef: undefined }); let n = 0;
    const f = globalThis.fetch, w = console.warn; globalThis.fetch = async () => { n++; return { ok: false, status: 404 }; }; console.warn = () => {};
    try { for (let i = 0; i < 3; i++) { assert.equal(g.heroTalk(npc('village_chief')), null); await null; await null; } } finally { globalThis.fetch = f; console.warn = w; }
    assert.equal(n, 1); assert.equal(g.heroGreet('guild'), null);
});
