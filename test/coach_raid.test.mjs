// 街道の馬車の、山賊の襲撃（public/js/game/coachRaid.js・public/data/maps/coach_raid.json・shops.json の coach_road）のテスト。数値は仮
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const shops = read('shops.json'), map = read('maps/coach_raid.json'), foes = read('enemies.json'), objects = read('objects.json'), npcs = read('npcs.json'), D = shops.coach_road.raid;
const dir = copyGameModules('coachraid-');
const { coachRaidMethods, cornerAround, crossesBox } = await import(path.join(dir, 'game/coachRaid.js'));
const { coachMethods } = await import(path.join(dir, 'game/coach.js'));
const { shipRaidMethods } = await import(path.join(dir, 'game/shipRaid.js'));
const shop = shops.coach_d, route = shop.routes[0], BOX = { x: 1.7, n: 7.6, s: 3.2 };

function mk(level = 20, over = {}) {
    const log = [], sound = new Proxy({}, { get: () => () => {} });
    const g = Object.assign(Object.create({ ...shipRaidMethods, ...coachMethods, ...coachRaidMethods }), {
        shops, mapData: map, currentTileSize: 4, currentMapId: 'town_d', enemyDefinitions: foes, colliders: [], monsters: [], npcs: [{ shopId: 'coach_road', lines: ['a'] }], sound, quest: { done: [], events: [] }, nav: { stack: [{}] },
        player: { x: 54, z: 98, level, gold: 100 }, questState() { return this.quest; }, closeShopMenu() {}, updateUI() {}, addPopup: (t) => log.push(t),
        coachBox([c, r], ts) { const x = (c + 0.5) * ts, z = (r + 0.5) * ts; return { minX: x - BOX.x, maxX: x + BOX.x, minZ: z - BOX.n, maxZ: z + BOX.s }; },
        enterMap(id, o) { this.currentMapId = id; this.entered = o; log.push(`map:${id}`); }, playTravelEvent(ev, go) { log.push(`絵:${ev.image}`); go(); }, spawnEnemyChest: (rank) => log.push(`chest:${rank}`),
        placeEnemy(type, r, c) { const m = { type, x: c * 4 + 2, z: r * 4 + 2, speed: 1.5, radius: 0.5, active: true, stunTimer: 0, profile: { steal: true }, checkWallCollision: () => false }; this.monsters.push(m); return m; }, ...over });
    g.log = log;
    g.run = (sec) => { for (let t = 0; t < sec; t += 0.05) { for (const m of g.monsters) m.stunTimer -= 0.05; g.updateCoachRaid(0.05); } };
    g.kill = () => { for (const m of g.monsters) m.active = false; };
    return g;
}

test('襲われる確率: 10 回に 1 回。襲われたあと 3 回の乗車は出ない。ほかの記録（行った町・船の襲撃）を消さない', () => {
    const g = mk(); g.quest.events = ['been_town_h', 'ship_rest_2'];
    assert.equal(D.chance, 0.1); assert.equal(g.rollCoachRaid(() => 0.1), false); assert.equal(g.rollCoachRaid(() => 0.09), true);
    assert.deepEqual(g.quest.events, ['been_town_h', 'ship_rest_2', 'coach_rest_3']);
    for (let i = 0; i < 3; i++) assert.equal(g.rollCoachRaid(() => 0), false, `${i + 1} 回目`);
    assert.deepEqual(g.quest.events, ['been_town_h', 'ship_rest_2']); assert.equal(g.rollCoachRaid(() => 0), true);
});

test('乗車: 襲われると、乗る絵 → 山賊の絵 → 森の道。襲われなければ、これまでどおり町へ着く。画像がある', () => {
    const ride = (raid) => { const g = mk(20, { rollCoachRaid: () => raid }); g.quest.events = [`been_${route.nextMap}`]; g.boardCoach(shop, route); assert.equal(g.player.gold, 100 - route.price); return g.log.filter((t) => /^(絵|map):/.test(t)); };
    assert.ok(fs.existsSync(path.join(process.cwd(), 'public', D.event.image)));
    assert.deepEqual(ride(true), ['絵:/images/events/sd_373.png', `絵:${D.event.image}`, 'map:coach_raid']); assert.equal(ride(false).at(-1), `map:${route.nextMap}`);
});

test('人数: Lv10 未満は 2 人、Lv30 未満は 3 人 → 3 人、Lv30 以上は 4 人 → 5 人。「山賊の下っ端」だけ。全部倒すと、木の宝箱が出て、町へ行ける', () => {
    for (const [lv, want] of [[1, [2]], [9, [2]], [10, [3, 3]], [29, [3, 3]], [30, [4, 5]], [99, [4, 5]]]) {
        const g = mk(lv), got = []; g.startCoachRaid(route);
        for (let i = 0; i < want.length; i++) { g.run(3); assert.equal(g.coachRoadChoices().length, 1, '勝つまでは、町へ行けない'); got.push(g.monsters.filter((m) => m.active).length); g.run(3); g.kill(); }
        assert.ok(!g.coachRaid.cleared); g.run(3); assert.deepEqual(got, want, `Lv${lv}`); assert.ok(g.coachRaid.cleared);
        assert.ok(g.monsters.every((m) => m.type === 'bandit_grunt')); assert.deepEqual(g.log.filter((t) => t.startsWith('chest')), ['chest:wood']);
        g.chestStore = { coach_raid: [1], other: [2] }; g.coachRoadChoices()[0].act(); assert.equal(g.currentMapId, route.nextMap); assert.deepEqual(g.entered, { spawn: route.spawn });
        g.run(0.1); assert.equal(g.coachRaid, null); assert.deepEqual(g.chestStore, { other: [2] });
    }
});

test('山賊は、お金を盗んで逃げない（レアの個体も逃げない）。煙玉の間は、追わない', () => {
    const g = mk(), put = g.placeEnemy; g.placeEnemy = function (...a) { return Object.assign(put.apply(this, a), { fleeing: true }); };
    g.startCoachRaid(route); g.run(1.6); assert.equal(g.monsters.length, 3); for (const m of g.monsters) { assert.equal(m.fleeing, false); assert.equal(m.profile.steal, false); }
    const at = () => g.monsters.map((m) => m.z), before = at(); g.player.buffs = { smoke: { t: 5 } }; g.run(1); assert.deepEqual(at(), before); g.player.buffs = {}; g.run(1); assert.notDeepEqual(at(), before);
});

test('馬車と木を挟んでも、角を回って、プレイヤーの所まで来る。物の中は通らない', () => {
    for (const [px, pz] of [[54, 98], [38, 90], [46, 78], [46, 110], [22, 100], [72, 104]]) {
        const g = mk(40, {}); const list = g.coachObstacles(), hit = (x, z) => list.some((B) => x + 0.5 > B.minX && x - 0.5 < B.maxX && z + 0.5 > B.minZ && z - 0.5 < B.maxZ);
        assert.equal(hit(px, pz), false, '立つ場所が、物の中でない');
        g.startCoachRaid(route); g.player.x = px; g.player.z = pz; g.run(1.6); g.spawnBandits(5); for (const m of g.monsters) m.checkWallCollision = hit;
        for (let i = 0; i < 1200; i++) {
            g.run(0.05);
            for (const m of g.monsters) { if (m.stunTimer > 0) continue; const ex = px - m.x, ez = pz - m.z, d = Math.hypot(ex, ez); if (d < 1.3) continue; const nx = m.x + ex / d * 0.075, nz = m.z + ez / d * 0.075; if (!hit(nx, m.z)) m.x = nx; if (!hit(m.x, nz)) m.z = nz; }   // ふつうの敵の、まっすぐ追う動き
        }
        for (const m of g.monsters) { assert.ok(Math.hypot(m.x - px, m.z - pz) < 2, `(${px},${pz}) へ来ない: ${m.x.toFixed(1)},${m.z.toFixed(1)}`); assert.equal(hit(m.x, m.z), false); }
    }
});

test('角の選び方: 間に何もなければ null。あれば、近い回り道の角', () => {
    const B = { minX: -1, maxX: 1, minZ: -5, maxZ: 5 };
    assert.equal(cornerAround({ x: 4, z: 0 }, { x: 4, z: 9 }, B, 0.5), null);
    const c = cornerAround({ x: -4, z: 3 }, { x: 4, z: 3 }, B, 0.5); assert.ok(c.x < 0 && c.z > 5);
    assert.ok(crossesBox({ x: -4, z: 0 }, { x: 4, z: 0 }, B)); assert.ok(!crossesBox({ x: -4, z: 0 }, { x: -2, z: 0 }, B));
});

test('マップ: 行の長さがそろい、凡例がある。置く場所は歩ける。外へは、崖と倒木で出られない。木の間は通れる', () => {
    const W = map.layout[0].length, foot = (c, r) => map.heights[r]?.[c] === '0' && !objects[map.legend[map.layout[r][c]]]?.solid;
    for (const rows of [map.layout, map.heights]) { assert.equal(rows.length, map.layout.length); for (const r of rows) assert.equal(r.length, W); }
    for (const ch of new Set(map.layout.join(''))) assert.ok(ch === '0' || objects[map.legend[ch]], ch);
    assert.ok(npcs[map.npcs[0].id]); assert.equal(map.npcs[0].shopId, 'coach_road');
    for (const [c, r] of [...D.spots, D.chestSpot, [map.spawn.x, map.spawn.z], [map.npcs[0].x, map.npcs[0].z]]) assert.ok(foot(c, r), `${c},${r}`);
    const [a, b] = map.coach.logs.map((l) => l[1]), seen = new Set(), todo = [[map.spawn.x, map.spawn.z]];
    while (todo.length) { const [c, r] = todo.pop(), k = `${c},${r}`; if (seen.has(k) || !foot(c, r) || r === a || r === b) continue; seen.add(k); assert.ok(r > a && r < b && c > 0 && c < W - 1); todo.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]); }
    for (let r = a + 1; r < b; r++) for (let c = 0; c < W; c++) if (foot(c, r)) assert.ok(seen.has(`${c},${r}`), `届かない所: ${c},${r}`);
});
