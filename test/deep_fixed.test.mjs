// 最終ダンジョンの固定の階（入口の間・10・20・30 階）・転送の魔法陣・封印の扉・宝箱の回数・深い階の敵の強さ（public/js/game/deepDungeon.js・scripts/world/final_dungeon.py）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const dir = copyGameModules('deepfixed-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const F = await import(path.join(dir, 'game', 'floorGen.js'));
const { deepFloorSpec, isDeepMap, deepKeyOf } = await import(path.join(dir, 'game', 'deepDungeon.js'));
const defs = D('deepDungeons.json'), objects = D('objects.json'), enemies = D('enemies.json');
const fixed = Object.fromEntries(['00', '10', '20', '30'].map((n) => [n, D(`maps/final_${n}.json`)]));
const find = (m, ch) => m.layout.flatMap((row, z) => [...row].flatMap((c, x) => (c === ch ? [{ x, z }] : [])));

test('階のつながり: 入口の間から 30 階まで、下りも上りも切れ目なくつながる。ない階は作れない', () => {
    const mapOf = (id) => (isDeepMap(id) ? F.generateFloor(9, deepFloorSpec(defs, id)) : fixed[id.slice(-2)]);
    const to = (m, ch) => { const [c] = find(m, ch); return c && m.links[`${c.x},${c.z}`].nextMap; };
    const seen = [];
    for (let id = 'final_00'; id;) {
        const m = mapOf(id), next = to(m, '>');
        seen.push(id);
        if (next) { assert.equal(to(mapOf(next), '<'), id, `${next} の上り階段`); assert.ok(m.spawnFrom[next], `${id}: 下から戻ったときの位置`); }
        id = next;
    }
    assert.equal(seen.length, 31);
    assert.deepEqual([seen[10], seen[20], seen[30]], ['final_10', 'final_20', 'final_30']);
    for (const id of ['deep_final_00', 'deep_final_10', 'deep_final_30', 'deep_final_31', 'deep_nothing_01', 'cave']) assert.equal(deepFloorSpec(defs, id), null, id);
    assert.ok(isDeepMap('deep_final_01') && !isDeepMap('final_10') && !isDeepMap(undefined));
    assert.deepEqual(['deep_final_03', 'final_10', 'cave'].map((id) => deepKeyOf(defs, id)), ['final', 'final', null]);
});

for (const [id, rank] of [['deep_final_15', 9], ['deep_final_25', 10]]) for (const kind of Object.keys(F.KINDS)) test(`深い階の表でも、必ず通れる。敵は定義にある: ${id} ${kind}`, () => {
    for (let i = 0; i < 15; i++) {
        const m = F.generateFloor(i * 31 + 7, { ...deepFloorSpec(defs, id), kind });
        assert.deepEqual(F.checkFloor(m), []);
        for (const e of Object.values(m.enemies)) assert.ok(enemies[e] && !enemies[e].boss, e);
        assert.equal(m.enemyRank, rank);
    }
});

test('区切りの階: ボスは仕様どおり。封印の扉を通らないと奥へ行けず、通れば全部の場所へ行ける。魔法陣の位置は表と同じ', () => {
    const boss = (n) => Object.values(fixed[n].enemies).filter((e) => enemies[e].boss);
    assert.equal(enemies[boss('10')[0]].family, 'dragon'); assert.equal(enemies[boss('20')[0]].family, 'demon');
    assert.deepEqual(boss('30').sort(), ['demon_lord', 'diamond_golem', 'mithril_golem']);
    for (const n of ['00', '10', '20', '30']) {
        const m = fixed[n], [mc] = find(m, 'M'), f = defs.final.fixed[Number(n)], shut = F.walkFrom(m.layout, m.spawn.x, m.spawn.z, new Set(['D'])), open = F.walkFrom(m.layout, m.spawn.x, m.spawn.z, new Set());
        const has = (d, c) => d.has(`${c.x},${c.z}`);
        assert.equal(f.map, m.id);
        assert.ok(has(open, mc) && has(open, f.spawn), '魔法陣へ行ける');
        const warp = m.spots.find((s) => s.shopId === 'deep_warp');
        assert.deepEqual([warp.x, warp.z, warp.floor], [mc.x, mc.z, Number(n)]);
        assert.ok(Math.hypot(f.spawn.x - warp.x, f.spawn.z - warp.z) <= 1.1);
        for (const t of Object.values(m.legend)) assert.ok(objects[t], t);
        if (n === '00') continue;
        assert.ok(!has(shut, mc), 'ボスを倒さずに、奥へ行けない');
        for (const ch of Object.keys(m.enemies)) for (const c of find(m, ch)) assert.ok(has(shut, c), 'ボスは、扉の手前にいる');
        for (const c of [...find(m, 'G'), ...find(m, 'B'), ...m.npcs, ...m.spots]) assert.ok(has(open, c) && !has(shut, c));
        assert.equal(m.npcs.some((p) => p.shopId === 'deep_shop'), n !== '30');
    }
    const shops = D('shops.json'), items = D('items.json');
    assert.ok(shops.deep_shop.goods.some((g) => g.itemId === 'torch'), 'たいまつの店');
    for (const g of shops.deep_shop.goods) assert.equal(g.price, items[g.itemId].price);
});

test('封印の扉: ボスが全員倒れるまで閉まったまま', () => {
    const g = Object.create(GameEngine.prototype), d = { x: 0, z: 0, link: { bossGate: true } };
    Object.assign(g, { player: { x: 0, z: 2 }, doors: [d], monsters: [{ isBoss: true, hp: 5 }, { isBoss: true, hp: 0 }, { isBoss: false, hp: 9 }] });
    assert.ok(g.gateBarred(d) && g.gateNotice()); assert.ok(!g.gateBarred({ link: {} }));
    g.monsters[0].hp = 0;
    assert.ok(!g.gateBarred(d)); assert.equal(g.gateNotice(), null);
});

test('転送: 着いた階だけに飛べる。魔法陣に近づくと覚える', () => {
    const g = Object.create(GameEngine.prototype), went = [];
    Object.assign(g, { deepDefs: defs, currentMapId: 'final_00', quest: { current: null, done: [], events: ['witch'] }, currentTileSize: 4, enterMap: (id, l) => went.push([id, l.spawn]), closeShopMenu() {}, addPopup() {} });
    const m = {}, labels = () => g.warpChoices(m).map((c) => c.label);
    assert.deepEqual(labels(), ['やめる']); assert.ok(m.note);
    Object.assign(g, { currentMapId: 'final_10', currentMapData: fixed['10'], player: { x: 4 * 10 + 2, z: 4 * 7 + 2 } });
    assert.ok(g.spotNotice()); g.spotNotice();
    assert.deepEqual(g.quest.events, ['witch', 'final_10'], '1 回だけ覚える');
    assert.deepEqual(labels(), ['入口の間へ', 'やめる']);
    g.player.z = 4 * 12; assert.equal(g.spotNotice(), null);
    g.currentMapId = 'final_00';
    assert.deepEqual(labels(), ['地下 10 階へ', 'やめる']);
    g.warpChoices(m)[0].act();
    assert.deepEqual(went, [['final_10', defs.final.fixed[10].spawn]]);
});

test('宝箱は、ダンジョンを出るまで、同じ階で 1 回だけ。作り直した階も、固定の階も', async () => {
    const g = Object.create(GameEngine.prototype), chests = (m) => m.layout.join('').split('').filter((c) => String(m.legend[c]).startsWith('treasure_chest')).length;
    Object.assign(g, { objectDefinitions: {}, world: {}, mapCache: { final_10: fixed['10'], cave: { layout: ['1'], legend: {} } }, deepDefs: defs, currentTileSize: 4 });
    const enter = async (id) => { g.currentMapId = id; return (await g.loadMapData({ params: { kind: 'maze' } }, id)).mapData; };
    const n = chests(await enter('deep_final_02'));
    for (let i = 0; i < n; i++) {
        g.deepChestOpened({ x: 6 + i, z: 6 }); g.deepChestOpened({ x: 1, z: 1, enemyDrop: true });
        await enter('deep_final_03');
        const m = await enter('deep_final_02');
        assert.ok(chests(m) <= n - i - 1, `${chests(m)} ≤ ${n - i - 1}`); assert.deepEqual(F.checkFloor(m), []);
    }
    const [c] = find(await enter('final_10'), 'G');
    g.deepChestOpened({ x: c.x * 4 + 2, z: c.z * 4 + 2 });
    await enter('deep_final_11');
    assert.equal(chests(await enter('final_10')), 0); assert.equal(chests(fixed['10']), 1, '元のマップは変えない');
    await enter('cave');
    assert.equal(chests(await enter('final_10')), 1, '外へ出たら、戻る'); assert.ok(chests(await enter('deep_final_02')) >= 1);
});

test('深い階の敵は、階のランクの強さになる。ボスと、浅い階の敵は、変わらない。表は enemyRanks.json と同じ', () => {
    const ranks = D('enemyRanks.json').ranks;
    for (const [r, p] of Object.entries(defs.final.power)) for (const k of ['level', 'hp', 'exp']) assert.equal(p[k], ranks[r][k], `${r} ${k}`);
    const g = Object.create(GameEngine.prototype), mk = (type, o = {}) => ({ type, name: enemies[type].name, hp: enemies[type].stats.hp, maxHp: enemies[type].stats.hp, exp: enemies[type].stats.exp, stats: enemies[type].stats, ...o });
    Object.assign(g, { deepDefs: defs, currentMapId: 'deep_final_25', enemyDefinitions: enemies, mapData: { enemyRank: 10 } });
    const a = mk('arch_demon'); assert.ok(g.applyDeepRank(a));
    assert.deepEqual([a.stats.level, a.maxHp, a.exp, a.name], [99, 156, 5000, '最深部のアークデーモン']); assert.equal(enemies.arch_demon.stats.level, 60, '定義は変えない');
    assert.equal(g.applyDeepRank(mk('arch_devil', { isBoss: true })), false);
    g.mapData = {}; assert.equal(g.applyDeepRank(mk('arch_demon')), false);
});
