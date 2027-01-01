// 街道の馬車（public/js/game/coach.js・shops.json の coach_*・街の御者）のテスト。料金・秒数・文章は仮
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const shops = read('shops.json'), objects = read('objects.json'), npcs = read('npcs.json');
const { GameEngine } = await import(path.join(copyGameModules('coach-'), 'game.js'));
const stops = Object.entries(shops).filter(([, s]) => s.coach), town = (id) => read(`maps/${id}.json`);

function mk(events = [], gold = 300, shopId = 'coach_d') {
    const log = [], g = Object.assign(Object.create(GameEngine.prototype), {
        shops, currentMapId: shops[shopId].coach, quest: { current: null, done: [], events }, player: { gold }, sound: { playCarriage: () => log.push('音') }, shopMenu: { shopId, screen: 'top', index: 0, note: '' },
        rollCoachRaid: () => false, closeShopMenu() { this.shopMenu = null; }, playTravelEvent(ev, go) { assert.ok(fs.existsSync(path.join(process.cwd(), 'public', ev.image)), ev.image); log.push(ev.caption); go(); }, enterMap(id, link) { log.push([id, link.spawn]); } });
    return Object.assign(g, { log });
}
const pick = (g, re) => g.shopMenuChoices().find((c) => re.test(c.label)).act();

test('路線: 7 本が両方向で、料金は行きと帰りで同じ。帝国・精霊国・島には行かない', () => {
    const lines = stops.flatMap(([, s]) => s.routes.map((r) => [s.coach, r.nextMap, r.price])), key = (a, b, p) => `${a}>${b}:${p}`, all = new Set(lines.map((l) => key(...l)));
    assert.equal(stops.length, 8); assert.equal(all.size, 14); for (const [a, b, p] of lines) { assert.ok(p > 0); assert.ok(all.has(key(b, a, p)), `${b} → ${a}`); }
    for (const t of ['town_a', 'town_g', 'town_k', 'town_k1']) assert.ok(!lines.some((l) => l.includes(t)), t);
});

test('御者: 8 つの町の門のそばの、歩ける所に 1 人ずついる。着く場所も歩ける所で、着いたとたんに話しかけられない。夜も立っている', () => {
    for (const [id, s] of stops) {
        const m = town(s.coach), c = m.npcs.filter((n) => n.id === 'coachman'), solid = (x, z) => objects[m.legend[m.layout[z][x]]]?.solid;
        assert.equal(c.length, 1, id); assert.equal(c[0].shopId, id); assert.ok(!solid(c[0].x, c[0].z) && !solid(c[0].x - 1, c[0].z), `${id}: 立つ所`);
        assert.ok(!m.npcs.some((n) => n !== c[0] && n.x === c[0].x && n.z === c[0].z)); assert.equal(m.name.startsWith(s.place), true, m.name);
        for (const r of s.routes) { const to = town(r.nextMap), at = to.npcs.find((n) => n.id === 'coachman'); assert.ok(!objects[to.legend[to.layout[r.spawn.z][r.spawn.x]]]?.solid); assert.ok(Math.hypot(at.x - r.spawn.x, at.z - r.spawn.z) * to.tileSize > 3); assert.ok(to.name.startsWith(r.name)); }
    }
    assert.ok(npcs.coachman); assert.match(fs.readFileSync('public/js/game/life.js', 'utf-8'), /const GUARD = .*coachman/);
});

test('行ったことのない町へは乗れない。町に入ると記録が付き（1 回だけ）、乗れるようになる。馬車の通わない所では付かない', () => {
    const g = mk(['ending']); pick(g, /ダマスカス/); assert.match(g.shopMenu.note, /まだ行ったことがありません/); assert.equal(g.player.gold, 300); assert.deepEqual(g.log, []);
    for (const id of ['town_h', 'town_h', 'w_05_05', 'town_a']) g.coachArrive(id);
    assert.deepEqual(g.quest.events, ['ending', 'been_town_h']); assert.doesNotMatch(g.shopMenuChoices()[0].label, /まだ/);
    const pat = new RegExp(fs.readFileSync('validates/character.js', 'utf-8').match(/KEY_PATTERN = \/(.+)\/;/)[1]); assert.match('been_town_h', pat, '保存データの決まりに合う');
});

test('乗る: 料金を払い、2 枚の絵のあと、行き先の門の前に着く。お金が足りなければ乗れない', () => {
    const g = mk(['been_town_h']), r = shops.coach_d.routes.find((x) => x.nextMap === 'town_h'); pick(g, /ダマスカス/);
    assert.equal(g.player.gold, 300 - r.price); assert.equal(g.shopMenu, null); assert.deepEqual(g.log, ['音', 'グリーン王国 → ダマスカス自治領', '街道を、馬車がゆく……', ['town_h', r.spawn]]);
    const p = mk(['been_town_h'], r.price - 1); pick(p, /ダマスカス/); assert.match(p.shopMenu.note, /お金が足りません/); assert.equal(p.player.gold, r.price - 1); assert.deepEqual(p.log, []);
});
