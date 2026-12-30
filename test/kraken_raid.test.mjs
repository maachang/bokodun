// 船のイベント（クラーケン。public/js/game/krakenRaid.js・public/data/maps/ship_kraken.json・shops.json の ship_deck.deck.kraken）のテスト。数値は仮
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const shops = read('shops.json'), map = read('maps/ship_kraken.json'), foes = read('enemies.json'), drops = read('materials.json'), D = shops.ship_deck.deck, K = D.kraken;
const dir = copyGameModules('kraken-');
const { shipRaidMethods } = await import(path.join(dir, 'game/shipRaid.js'));
const { krakenRaidMethods } = await import(path.join(dir, 'game/krakenRaid.js'));
const route = shops.ferry_e.routes[0];

function mk(level = 50) {
    const log = [], drop = [], noop = new Proxy({}, { get: () => () => {} });
    const g = Object.assign(Object.create({ ...shipRaidMethods, ...krakenRaidMethods }), {
        shops, mapData: map, currentTileSize: 4, currentMapId: 'town_e', enemyDefinitions: { ...foes }, monsters: [], npcs: [{ shopId: 'ship_deck', lines: ['a'] }], sound: noop, particles: noop, quest: { done: [] }, nav: { stack: [{}] }, exp: 0,
        player: { x: 30, z: 54, radius: 0.6, hp: 100, level }, questState() { return this.quest; }, closeShopMenu() {}, addPopup: (t) => log.push(t), gainExp(n) { this.exp += n; }, playTravelEvent: (ev, go) => { log.push(ev.image); go(); },
        enterMap(id) { this.currentMapId = id; }, spawnEnemyChest: (rank) => log.push(`chest:${rank}`), spawnDropAt: (id, n, x, z) => drop.push([id, n, x, z]), makeKrakenLeg: (m) => ({ update: () => !m.active, dispose() {} }), dealSlam: (m, mult) => { g.player.hp -= 10 * mult; },
        placeEnemy(type, r, c) { const d = this.enemyDefinitions[type], m = { type, x: c * 4 + 2, z: r * 4 + 2, radius: d.radius, hp: d.stats.hp, maxHp: d.stats.hp, active: true, sprite: {} }; this.monsters.push(m); return m; } });
    Object.assign(g, { log, drop, alive: () => g.monsters.filter((m) => m.active) });
    g.run = (sec) => { for (let t = 0; t < sec; t += 0.05) g.updateShipRaid(0.05); };
    return g;
}
const start = () => { const g = mk(); g.startShipRaid(route, () => 0); return g; };

test('Lv40 以上で、襲撃の 4 回に 1 回だけ、海賊の代わりに出る。絵を見せてから始まる', () => {
    for (const [lv, r, to] of [[40, 0.24, 'ship_kraken'], [40, 0.25, 'ship_raid'], [39, 0, 'ship_raid']]) { const g = mk(lv); g.startShipRaid(route, () => r); assert.equal(g.currentMapId, to); }
    assert.ok(fs.existsSync(path.join(process.cwd(), 'public', K.event.image)));
});

test('足は同時に 3 本・全部で 6 本。全部倒すと退散して、経験値・足の素材・銀の宝箱が 1 回だけ出る。船頭に話すと港へ着く', () => {
    const g = start(); g.run(9); assert.equal(g.alive().length, K.up);
    for (const m of g.alive()) assert.equal(g.alive().filter((o) => Math.hypot(o.x - m.x, o.z - m.z) < 7).length, 1, '足どうしは、重ならない');
    assert.match(g.shipDeckTitle(), /クラーケン/); assert.equal(g.krakenBar()[0].hp, 600);
    let max = 0;
    for (let i = 0; i < 6; i++) { g.alive()[0].active = false; g.run(3); max = Math.max(max, g.alive().length); assert.equal(g.krakenBar()[0]?.hp ?? 0, 500 - i * 100); }
    assert.equal(max, 3); assert.equal(g.monsters.length, K.legs); g.run(5);
    assert.ok(g.shipRaid.cleared); assert.equal(g.exp, K.exp); assert.ok(g.log.some((t) => t.includes('こりゃ駄目だ')));
    assert.deepEqual(g.log.filter((t) => t.startsWith('chest')), ['chest:silver']); assert.ok(g.drop.length >= 2 && g.drop.length <= 3);
    for (const [id, n, x, z] of g.drop) { assert.equal(id, 'kraken_tentacle'); assert.equal(n, 1); assert.equal(map.layout[Math.floor(z / 4)][Math.floor(x / 4)], '0', '素材は、甲板の上'); }
    g.shipDeckChoices()[0].act(); g.run(0.1); assert.equal(g.currentMapId, 'town_k1'); assert.equal(g.shipRaid, null);
});

test('攻撃を始める足は、同時に 1 本だけ。墨は、残り 3 本から', () => {
    const g = start(); g.run(9); const [a, b] = g.alive(); a.bossAtk.state = 'wind'; a.bossAtk.atk = foes.kraken.attacks[0]; b.bossAtk.gap = 0;
    g.run(0.1); assert.ok(b.bossAtk.gap > 0); assert.ok(b.bossAtk.cools.ink > 0);
    a.bossAtk.state = 'idle'; for (let i = 0; i < 3; i++) { g.alive()[0].active = false; g.run(3); }
    assert.equal(g.alive()[0].bossAtk.cools.ink, 0);
});

test('巻きつき: 足のそばへ引き寄せて、毎秒ダメージ。3 秒たつか、30 ダメージを与えるか、足を倒すと外れる', () => {
    const grab = foes.kraken.attacks.find((a) => a.id === 'grab');
    const held = () => { const g = start(); g.run(9); const m = g.alive()[0]; g.player.x = m.x + 8; g.player.z = m.z; g.startGrab(m, grab); return [g, m]; };
    let [g, m] = held(); g.run(1.5); assert.ok(g.grab); assert.ok(Math.hypot(g.player.x - m.x, g.player.z - m.z) < 2); assert.ok(g.player.hp < 100); g.run(1.7); assert.equal(g.grab, null);
    [g, m] = held(); g.run(0.5); m.hp -= 29; g.run(0.1); assert.ok(g.grab); m.hp -= 1; g.run(0.1); assert.equal(g.grab, null);
    [g, m] = held(); m.active = false; g.run(0.1); assert.equal(g.grab, null);
    [g, m] = held(); g.player.dying = true; g.run(0.1); assert.equal(g.grab, null);
});

test('マップとデータ: 足の場所・宝箱・船頭は甲板の上。本体は海の上。足は動かない・素材を直接落とさない', () => {
    const at = (c, r) => map.layout[r][c], [w, e] = map.ship[0].cols;
    for (const r of K.rows) for (const c of [w, e]) assert.equal(at(c, r), '0', `${c},${r}`);
    for (const [c, r] of [K.chestSpot, [map.spawn.x, map.spawn.z], ...map.npcs.map((n) => [n.x, n.z])]) assert.equal(at(c, r), '0');
    assert.equal(map.legend[at(...K.body.map(Math.floor))], 'sea'); assert.equal(map.environment.weather, 'storm'); assert.ok(K.legs <= K.rows.length * 2);
    const leg = mk().krakenLegDef(); assert.ok(leg.turret); assert.equal(leg.stats.exp, 0); assert.equal(leg.stats.hp, K.hp); assert.equal(drops.drops?.kraken_leg, undefined);
    assert.equal(foes.kraken.name, 'クラーケン'); assert.deepEqual(foes.kraken.attacks.map((a) => a.id), ['slam', 'sweep', 'grab', 'ink']);
});
