// 船のイベント（海賊の襲撃。public/js/game/shipRaid.js・public/data/maps/ship_raid.json・shops.json の ship_deck）のテスト。数値は仮
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const shops = read('shops.json'), map = read('maps/ship_raid.json'), foes = read('enemies.json'), objects = read('objects.json'), D = shops.ship_deck.deck;
const dir = copyGameModules('raid-');
const { shipRaidMethods } = await import(path.join(dir, 'game/shipRaid.js'));
const { travelMethods } = await import(path.join(dir, 'game/travel.js'));
const route = shops.ferry_e.routes[0];

function mk(level = 20, over = {}) {
    const log = [], sound = new Proxy({}, { get: () => () => {} });
    const g = Object.assign(Object.create({ ...travelMethods, ...shipRaidMethods }), {
        shops, mapData: map, currentTileSize: 4, currentMapId: 'town_e', enemyDefinitions: foes, colliders: [], monsters: [], npcs: [{ shopId: 'ship_deck', lines: ['a'] }], sound, quest: { done: [] }, nav: { stack: [{}] },
        player: { x: 30, z: 58, level, gold: 100 }, questState() { return this.quest; }, closeShopMenu() {}, addPopup: (t) => log.push(t),
        enterMap(id) { this.currentMapId = id; log.push(`map:${id}`); }, playTravelEvent(ev, go) { log.push(`絵:${ev.image}`); assert.ok(!this.shipRaid, '絵の間は、まだ始まらない'); go(); }, spawnEnemyChest: (rank) => log.push(`chest:${rank}`),
        placeEnemy(type, r, c) { const m = { type, x: c * 4 + 2, z: r * 4 + 2, speed: 1.5, active: true, stunTimer: 0, checkWallCollision: () => false }; this.monsters.push(m); return m; }, ...over });
    g.log = log;
    g.run = (sec) => { for (let t = 0; t < sec; t += 0.05) { for (const m of g.monsters) m.stunTimer -= 0.05; g.updateShipRaid(0.05); } };
    g.kill = () => { for (const m of g.monsters) m.active = false; };
    return g;
}

test('襲われる確率: 5 回に 1 回。襲われたあと 3 回の乗船は出ない。記録は quest.events に残り、ほかの記録を消さない', () => {
    const g = mk(); g.quest.events = ['ending'];
    assert.equal(D.chance, 0.2); assert.equal(g.rollShipRaid(() => 0.2), false); assert.deepEqual(g.quest.events, ['ending']);
    assert.equal(g.rollShipRaid(() => 0.19), true); assert.deepEqual(g.quest.events, ['ending', 'ship_rest_3']);
    for (let i = 0; i < 3; i++) assert.equal(g.rollShipRaid(() => 0), false, `${i + 1} 回目`);
    assert.deepEqual(g.quest.events, ['ending']); assert.equal(g.rollShipRaid(() => 0), true);
});

test('乗船: 襲われなければ、これまでどおり目的の港へ着く。襲われると、船の上へ', () => {
    for (const [raid, to] of [[false, 'town_k1'], [true, 'ship_raid']]) { const g = mk(20, { rollShipRaid: () => raid }); assert.ok(g.boardFerry({ ...route, event: null })); assert.equal(g.currentMapId, to); assert.equal(!!g.shipRaid, raid); }
});

test('海賊船の絵: 乗船の絵のあと、船の上へ行く前に、1 回だけ出る。襲われないときは出ない。画像がある', () => {
    const E = D.event, pics = (raid) => { const g = mk(20, { rollShipRaid: () => raid }); g.boardFerry(route); return g.log.filter((t) => /^(絵|map):/.test(t)); };
    assert.ok(fs.existsSync(path.join(process.cwd(), 'public', E.image))); assert.ok(E.caption && E.seconds > 0);
    assert.deepEqual(pics(true), [`絵:${route.event.image}`, `絵:${E.image}`, 'map:ship_raid']); assert.deepEqual(pics(false), [`絵:${route.event.image}`, 'map:town_k1']);
});

test('Lv15 以上: 部下 3 人 → 3 人 → 海賊船長。全部倒すと、宝箱が出て、船頭に話すと港へ着く', () => {
    const g = mk(15); g.startShipRaid(route); const types = () => g.monsters.filter((m) => m.active).map((m) => m.type);
    g.run(1); assert.equal(types().length, 0); g.run(1); assert.deepEqual(types(), D.waves[0]);
    g.run(6); assert.equal(types().length, 3, '倒すまでは、次が来ない'); assert.equal(g.shipDeckChoices().length, 1, '勝つまでは、港へ行けない');
    g.kill(); g.run(3); assert.deepEqual(types(), D.waves[1]); g.kill(); g.run(3); assert.deepEqual(types(), ['pirate_captain']); assert.ok(!g.shipRaid.cleared);
    g.kill(); g.run(3); assert.ok(g.shipRaid.cleared); assert.ok(g.log.includes('chest:copper')); assert.equal(g.log.filter((t) => t.startsWith('chest')).length, 1);
    g.chestStore = { ship_raid: [1], other: [2] }; g.shipDeckChoices()[0].act(); assert.equal(g.currentMapId, 'town_k1'); g.run(0.1); assert.equal(g.shipRaid, null); assert.deepEqual(g.chestStore, { other: [2] });
});

test('Lv15 未満は、部下だけで、船長は出ない', () => {
    const g = mk(14); g.startShipRaid(route); for (let i = 0; i < 4; i++) { g.run(3); assert.ok(!g.monsters.some((m) => m.type === 'pirate_captain')); g.kill(); }
    assert.ok(g.shipRaid.cleared); assert.ok(g.log.includes('chest:wood')); assert.equal(g.monsters.length, 6);
    const w = mk(9); w.startShipRaid(route); w.run(2); assert.equal(w.monsters.length, 2, 'Lv10 未満は、1 回に 2 人');
});

test('海賊は、渡し板を通って、プレイヤーのいる船へ来る（海の上は通らない）。逃げて海賊船へ移っても、追ってくる', () => {
    const g = mk(20); g.startShipRaid(route); g.run(1.6);
    const onDeck = () => { for (const m of g.monsters) assert.notEqual(map.legend[map.layout[Math.floor(m.z / 4)][Math.floor(m.x / 4)]], 'sea', `${m.x},${m.z}`); };
    for (const [px, side] of [[30, 'own'], [66, 'foe']]) { g.player.x = px; for (let i = 0; i < 200; i++) { g.run(0.05); onDeck(); } for (const m of g.monsters) { assert.equal(g.shipSide(m.x), side); assert.ok(side === 'own' ? m.x < 43 : m.x > 53, `縁の内側まで入る ${m.x}`); } }
    for (const m of g.monsters) assert.ok(Math.hypot(m.x - g.player.x, m.z - g.player.z) < 18, '離れていても、追える距離まで来る');
    const at0 = g.monsters.map((m) => m.x); g.player.buffs = { smoke: { t: 5 } }; g.player.x = 30; g.run(1); assert.deepEqual(g.monsters.map((m) => m.x), at0, '煙玉の間は、追わない'); g.player.buffs = {};
    const m = g.monsters[0]; m.bossAtk = { state: 'dash' }; const x = m.x; g.run(1); assert.equal(m.x, x, '攻撃の途中は、触らない');
});

test('レアの個体も、船の上では逃げない', () => {
    const g = mk(20), put = g.placeEnemy; g.placeEnemy = function (...a) { return Object.assign(put.apply(this, a), { variant: 'rare', fleeing: true }); };
    g.startShipRaid(route); g.run(2); assert.equal(g.monsters.length, 3); for (const m of g.monsters) { assert.equal(m.fleeing, false); assert.equal(m.variant, 'rare'); }
});

test('帆柱を挟んで一直線に並んでも、回り込んで来る（プレイヤーも、護衛の商人を狙うときも）', () => {
    const R = 0.42 + 0.5, hit = (x, z) => map.ship[0].mast.some(([c, r]) => Math.abs(x - (c + 0.5) * 4) < R && Math.abs(z - (r + 0.5) * 4) < R);
    for (const [c, r] of map.ship[0].mast) for (const [dx, dz] of [[0, 9], [0, -9], [9, 0], [-9, 0], [0.3, 9], [-0.3, -9]]) {
        const g = mk(20); g.startShipRaid(route); g.run(1.6); g.monsters.length = 1; const m = g.monsters[0], x = (c + 0.5) * 4, z = (r + 0.5) * 4;
        m.radius = 0.5; m.checkWallCollision = hit; m.x = x + dx; m.z = z + dz; g.player.x = x - dx; g.player.z = z - dz;
        const own = (t) => { if (m.stunTimer > 0) return; const ex = g.player.x - m.x, ez = g.player.z - m.z, d = Math.hypot(ex, ez), nx = m.x + ex / d * m.speed * t, nz = m.z + ez / d * m.speed * t; if (!hit(nx, m.z)) m.x = nx; if (!hit(m.x, nz)) m.z = nz; };   // ふつうの追う動き（walk_chase）
        let t = 0; for (; t < 25 && Math.hypot(m.x - g.player.x, m.z - g.player.z) > 1.5; t += 0.05) { g.run(0.04); own(0.05); }
        assert.ok(t < 25, `柱 ${c},${r} 向き ${dx},${dz}: ${m.x.toFixed(1)},${m.z.toFixed(1)}`);
    }
});

test('マップ: 物・敵・宝箱・渡し板は、甲板の上。甲板は海より 2 段高い。名前は、全部定義にある', () => {
    const at = (c, r) => map.layout[r][c];
    for (const v of Object.values(map.legend)) assert.ok(objects[v], v);
    for (const [c, r] of [...D.spots, D.chestSpot, [map.spawn.x, map.spawn.z], ...map.npcs.map((n) => [n.x, n.z]), ...map.ship.flatMap((s) => s.mast)]) assert.equal(at(c, r), '0', `${c},${r}`);
    for (const r of map.planks) for (let c = map.ship[0].cols[1] + 1; c < map.ship[1].cols[0]; c++) assert.equal(at(c, r), '=');
    map.layout.forEach((row, r) => [...row].forEach((ch, c) => assert.equal(map.heights[r][c], ch === 's' ? '0' : '2')));
    for (const t of [...D.waves.flat(), ...D.captain]) assert.ok(foes[t], t);
});
