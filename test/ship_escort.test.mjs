// 護衛（船旅）の依頼（public/js/game/shipEscort.js・shops.json の ship_deck.deck.escort・quests.json の forced_ship_escort）のテスト。数値は仮
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const shops = read('shops.json'), map = read('maps/ship_raid.json'), foes = read('enemies.json'), npcs = read('npcs.json'), quests = read('quests.json');
const D = shops.ship_deck.deck, E = D.escort, ID = 'forced_ship_escort', Q = quests.forcedQuests[ID];
const dir = copyGameModules('escort-');
const load = async (f, n) => (await import(path.join(dir, 'game', f)))[n];
const methods = { ...await load('travel.js', 'travelMethods'), ...await load('shipRaid.js', 'shipRaidMethods'), ...await load('shipEscort.js', 'shipEscortMethods'), ...await load('quest.js', 'questMethods'), ...await load('forcedQuest.js', 'forcedQuestMethods') };
const route = { ...shops.ferry_e.routes[0], event: null };

function mk(cur = { id: ID, progress: 0, met: true }) {
    const log = [], noop = new Proxy({}, { get: () => () => {} });
    const g = Object.assign(Object.create(methods), {
        shops, mapData: map, currentTileSize: 4, currentMapId: 'town_e', enemyDefinitions: foes, questDefs: quests, colliders: [], monsters: [], npcs: [{ shopId: 'ship_deck', lines: ['a'] }], sound: noop, particles: noop, nav: { stack: [{}] },
        quest: { current: cur, done: [], events: ['ship_rest_2'] }, shown: new Set(), player: { x: 30, z: 30, level: 60, gold: 100 }, closeShopMenu() {}, addPopup: (t) => log.push(t),
        enterMap(id) { this.currentMapId = id; log.push(`map:${id}`); }, playTravelEvent(ev, go) { log.push(ev.caption); go(); }, spawnEnemyChest: (rank) => log.push(`chest:${rank}`),
        addNpc(n, ts) { const o = { type: n.id, x: (n.x + 0.5) * ts, z: (n.z + 0.5) * ts, lines: [] }; this.npcs.push(o); return o; },
        placeEnemy(type, r, c) { const m = { type, x: c * 4 + 2, z: r * 4 + 2, hp: 38, speed: 1.5, active: true, stunTimer: 0, checkWallCollision: () => false }; this.monsters.push(m); return m; } });
    g.scene = { add: (s) => g.shown.add(s), remove: (s) => g.shown.delete(s) };
    g.log = log;
    g.run = (sec) => { for (let t = 0; t < sec; t += 0.05) { for (const m of g.monsters) m.stunTimer -= 0.05; g.updateShipRaid(0.05); } };
    return g;
}

test('定義: 商人は甲板の上・名前は全部定義にある・貴族や国の代表ではない・1 段階の人数ぶんの場所がある', () => {
    assert.equal(map.layout[E.spot[1]][E.spot[0]], '0'); assert.ok(npcs[E.npc]); assert.match(npcs[E.npc].name, /商人/);
    for (const w of E.waves) { assert.ok(w.length <= D.spots.length && E.raiders < w.length); for (const t of w) { assert.ok(foes[t], t); assert.ok(!foes[t].boss, '船長は出ない'); } }
    for (const [c, r] of D.spots) assert.equal(map.layout[r][c], '0', `${c},${r}`);
    assert.equal(Q.objective.shop, 'ferry_e'); assert.equal(shops[E.backShop].routes[0].nextMap, 'town_e');
});

test('「護衛の船に乗る」は、議長の話を聞いたあと、ガリレオ連盟の渡し場にだけ出る。送り届けたあとは出ない', () => {
    const n = (cur, shop = 'ferry_e') => mk(cur).escortChoices(shop, shops[shop].routes).length;
    assert.equal(n({ id: ID, progress: 0, met: true }), 1);
    assert.equal(n({ id: ID, progress: 0 }), 0, '話を聞く前'); assert.equal(n({ id: ID, progress: 1, met: true }), 0, '送り届けたあと');
    assert.equal(n(null), 0); assert.equal(n({ id: 'forced_bandit_fort', progress: 0, met: true }), 0); assert.equal(n({ id: ID, progress: 0, met: true }, 'ferry_k1'), 0);
});

test('守りきる: 3 段階を倒す → 木の宝箱 → 船頭に話すと港に着いて達成。ふつうの襲撃の回数の記録は変えない', () => {
    const g = mk(); g.boardEscort(shops.ferry_e.routes[0]); assert.equal(g.currentMapId, 'ship_raid');
    assert.deepEqual(g.log.slice(0, 3), [shops.ferry_e.routes[0].event.caption, D.event.caption, 'map:ship_raid'], '乗船の絵 → 海賊船の絵 → 船の上');
    for (const w of E.waves) { g.run(3); const up = g.monsters.filter((m) => m.active); assert.deepEqual(up.map((m) => m.type), w); assert.equal(up.filter((m) => m.raid).length, E.raiders); for (const m of up) m.active = false; }
    g.run(3); assert.ok(g.shipRaid.cleared); assert.ok(g.log.includes('chest:wood')); assert.equal(g.quest.current.progress, 0);
    assert.deepEqual(g.npcs.at(-1).lines, E.afterLines);
    g.shipDeckChoices()[0].act(); assert.equal(g.currentMapId, 'town_k1'); assert.equal(g.quest.current.progress, 1); assert.equal(g.questProgress(Q, g.quest.current).have, 1);
    g.run(0.1); assert.equal(g.shipRaid, null); assert.equal(g.shown.size, 0, '体力バー・印は片付く'); assert.deepEqual(g.quest.events, ['ship_rest_2']);
});

test('放っておくと、商人が斬られて、港へ引き返す。依頼は続き、もう一度乗れる', () => {
    const g = mk(); g.boardEscort(route); g.run(8); assert.ok(g.monsters.filter((m) => m.raid).length === E.raiders);
    g.run(20); assert.ok(g.log.includes('商人が襲われている！')); assert.ok(g.log.includes(E.failText)); assert.equal(g.log.filter((t) => t === E.failText).length, 1);
    assert.equal(g.currentMapId, 'town_e'); assert.equal(g.shipRaid, null); assert.equal(g.shown.size, 0);
    assert.equal(g.quest.current.id, ID); assert.equal(g.quest.current.progress, 0); assert.equal(g.escortChoices('ferry_e', [route]).length, 1);
});

test('攻撃を受けた海賊は、商人をやめて、プレイヤーを追う。ひるんでいる間は斬れない。煙玉の間も、商人は狙われる', () => {
    const g = mk(); g.boardEscort(route); g.run(2); const r = g.monsters.filter((m) => m.raid);
    r[0].hp -= 1; g.run(0.1); assert.equal(r[0].raid, null); assert.ok(r[1].raid); assert.equal([...g.shown].length, 2 + E.raiders - 1);
    const hp = g.shipRaid.escort.hp; g.player.buffs = { smoke: { t: 99 } }; g.run(12); assert.ok(g.shipRaid === null || g.shipRaid.escort.hp < hp);
    const k = mk(); k.boardEscort(route); k.run(2); const V = k.shipRaid.escort, m = k.monsters.find((x) => x.raid); m.x = V.npc.x; m.z = V.npc.z + 1;
    for (let i = 0; i < 100; i++) { m.stunTimer = 1; assert.equal(k.strikeVip(m, V.npc, 0.05), true); } assert.equal(V.hp, E.hp);
});

test('ふつうの襲撃には、商人も、商人を狙う海賊もいない', () => {
    const g = mk(null); g.startShipRaid(route, () => 0.99); g.run(3); assert.equal(g.shipRaid.escort, undefined); assert.ok(!g.monsters.some((m) => m.raid)); assert.equal(g.shown.size, 0); assert.equal(g.npcs.length, 1);
});
