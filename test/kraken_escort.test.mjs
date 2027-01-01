// クラーケンから商人を守る護衛（public/js/game/krakenEscort.js・shops.json の ship_deck.deck.krakenEscort・quests.json の direct_kraken_escort）のテスト。数値は仮
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const shops = read('shops.json'), map = read('maps/ship_kraken.json'), foes = read('enemies.json'), npcs = read('npcs.json'), quests = read('quests.json');
const D = shops.ship_deck.deck, E = D.krakenEscort, ID = 'direct_kraken_escort', Q = quests.directQuests[ID], route = shops.ferry_k1.routes[0];
const dir = copyGameModules('kescort-');
const load = async (f, n) => (await import(path.join(dir, 'game', f)))[n];
const methods = { ...await load('travel.js', 'travelMethods'), ...await load('shipRaid.js', 'shipRaidMethods'), ...await load('shipEscort.js', 'shipEscortMethods'), ...await load('krakenEscort.js', 'krakenEscortMethods'), ...await load('krakenRaid.js', 'krakenRaidMethods'), ...await load('quest.js', 'questMethods'), ...await load('forcedQuest.js', 'forcedQuestMethods'), ...await load('directQuest.js', 'directQuestMethods') };

function mk(cur = { id: ID, progress: 0, met: true }) {
    const log = [], noop = new Proxy({}, { get: () => () => {} });
    const g = Object.assign(Object.create(methods), {
        shops, mapData: map, currentTileSize: 4, currentMapId: 'town_k1', enemyDefinitions: { ...foes }, questDefs: quests, colliders: [], monsters: [], npcs: [{ shopId: 'ship_deck', lines: ['a'] }], sound: noop, particles: noop, nav: { stack: [{}] },
        quest: { current: cur, done: [], events: ['ship_rest_2'] }, shown: new Set(), player: { x: 30, z: 30, radius: 0.6, hp: 100, level: 80, gold: 100 }, closeShopMenu() {}, addPopup: (t) => log.push(t), gainExp() {}, spawnDropAt() {}, dealSlam() {},
        enterMap(id) { this.currentMapId = id; log.push(`map:${id}`); }, playTravelEvent(ev, go) { log.push(ev.caption); go(); }, spawnEnemyChest: (rank) => log.push(`chest:${rank}`), makeKrakenLeg: (m) => ({ update: () => !m.active, dispose() {} }),
        addNpc(n, ts) { const o = { type: n.id, x: (n.x + 0.5) * ts, z: (n.z + 0.5) * ts, lines: [] }; this.npcs.push(o); return o; },
        placeEnemy(type, r, c) { const d = this.enemyDefinitions[type], m = { type, x: c * 4 + 2, z: r * 4 + 2, radius: 1.3, hp: d.stats.hp, maxHp: d.stats.hp, active: true, sprite: {}, profile: { attacks: d.attacks } }; this.monsters.push(m); return m; } });
    g.scene = { add: (s) => g.shown.add(s), remove: (s) => g.shown.delete(s) };
    g.log = log; g.run = (sec) => { for (let t = 0; t < sec; t += 0.05) g.updateShipRaid(0.05); };
    g.until = (f, max = 60) => { for (let t = 0; t < max && !f(); t += 0.05) g.updateShipRaid(0.05); assert.ok(f(), '時間内に起きない'); };
    return g;
}
const sail = () => { const g = mk(); g.boardKrakenEscort(route); return g; }, V = (g) => g.shipRaid.escort;

test('定義: 商人は甲板の上にいて、近くに出る足が届く。強化は、ふつうのクラーケンを変えない', () => {
    assert.equal(map.layout[E.spot[1]][E.spot[0]], '0'); assert.match(npcs[E.npc].name, /商人/); assert.equal(shops[E.backShop].routes[0].nextMap, 'town_k1'); assert.equal(Q.objective.shop, 'ferry_k1');
    const g = mk(); assert.equal(g.krakenDef().legs, D.kraken.legs); g.boardKrakenEscort(route); assert.equal(g.krakenDef().legs, E.kraken.legs); assert.equal(g.krakenLegDef().stats.hp, E.kraken.hp);
});

test('「護衛の船に乗る」は、殿様の話を聞いたあと、コマチ港町の渡し場にだけ出て、クラーケンの船に乗る', () => {
    const n = (cur, shop = 'ferry_k1') => mk(cur).escortChoices(shop, shops[shop].routes);
    assert.equal(n({ id: ID, progress: 0 }).length, 0); assert.equal(n({ id: ID, progress: 0, met: true }, 'ferry_e').length, 0); assert.equal(n(null).length, 0);
    const g = mk(); g.escortChoices('ferry_k1', shops.ferry_k1.routes)[0].act(); assert.equal(g.currentMapId, 'ship_kraken'); assert.deepEqual(g.log.slice(0, 3), [route.event.caption, D.kraken.event.caption, 'map:ship_kraken']);
});

test('印の付いた足に、時間内に攻撃を当てると引っこむ。当てないと巻きつき、80 ダメージで外れる', () => {
    const g = sail(); g.until(() => V(g).grip); const a = V(g).grip; assert.ok(g.reachesVip(a.m, V(g).npc)); assert.ok(a.m.vipReach); g.run(1); a.m.hp -= 1; g.run(0.1);
    assert.equal(V(g).grip, null); assert.equal(a.m.vipReach, false); assert.equal(V(g).hp, E.hp); assert.ok(!g.shown.has(a.mark));
    g.until(() => V(g).grip?.held); const b = V(g).grip; assert.equal(g.vipHeldBy(b.m), V(g).npc); g.run(2); const hp = V(g).hp; assert.ok(Math.abs(E.hp - hp - E.drain * 2) < 1.5, `${hp}`);
    b.m.hp -= E.break - 1; g.run(0.1); assert.ok(V(g).grip); b.m.hp -= 1; g.run(0.1); assert.equal(V(g).grip, null); assert.ok(g.log.includes('商人を助けた！'));
    g.until(() => V(g).grip?.held); V(g).grip.m.active = false; g.run(0.1); assert.equal(V(g).grip, null, '足を倒しても、外れる');
});

test('プレイヤーが巻きつかれている間は、商人の体力は減らない', () => {
    const g = sail(); g.until(() => V(g).grip?.held); const hp = V(g).hp; g.grab = { m: { active: true } }; g.updateGrab = () => {}; g.run(2); assert.equal(V(g).hp, hp);
});

test('放っておくと、船はコマチ港町へ引き返す。依頼は続き、もう一度乗れる', () => {
    const g = sail(); g.until(() => g.log.includes(E.failText)); assert.equal(g.currentMapId, 'town_k1'); g.run(0.1); assert.equal(g.shipRaid, null); assert.equal(g.shown.size, 0);
    assert.equal(g.quest.current.progress, 0); assert.equal(g.escortChoices('ferry_k1', shops.ferry_k1.routes).length, 1); assert.deepEqual(g.quest.events, ['ship_rest_2']);
});

test('守りきる: 足を 8 本倒す → 退散 → 銀の宝箱 → 船頭に話すと、ガリレオ連盟に着いて達成', () => {
    const g = sail(); let n = 0;
    for (let t = 0; t < 200 && !g.shipRaid.cleared; t += 0.5) { g.run(0.5); for (const m of g.monsters) if (m.active && !(m.emerge > 0)) { m.active = false; n++; } }
    assert.equal(n, E.kraken.legs); assert.ok(g.log.includes('chest:silver')); assert.equal(V(g).grip, null); g.run(0.1); assert.deepEqual(g.npcs.at(-1).lines, E.afterLines);
    g.shipDeckChoices()[0].act(); assert.equal(g.currentMapId, 'town_e'); assert.equal(g.questProgress(Q, g.quest.current).have, 1); g.run(0.1); assert.equal(g.shown.size, 0);
});
