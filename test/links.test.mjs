import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const projectRoot = process.cwd();
// 世界のマップ（w_*）は、物体 ID の数値の形式（layoutFormat 'ids'）。ゲームが使う 1 マス 1 文字の形にそろえてから調べる（public/js/mapFormat.js。外のマップの扉の戻る先も、調べられるように）
const mapFormatTmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mapformat-links-')), 'mapFormat.mjs');
fs.copyFileSync(path.join(projectRoot, 'public/js/mapFormat.js'), mapFormatTmp);
const { normalizeMap } = await import(mapFormatTmp);
const readJson = (f) => normalizeMap(JSON.parse(fs.readFileSync(path.join(projectRoot, f), 'utf-8')));
const objects = readJson('public/data/objects.json');
const npcs = readJson('public/data/npcs.json');
const shops = readJson('public/data/shops.json');
const items = readJson('public/data/items.json');
const mapDir = path.join(projectRoot, 'public/data/maps');
const maps = Object.fromEntries(fs.readdirSync(mapDir).map(f => [f.replace('.json', ''), readJson(`public/data/maps/${f}`)]));

test('建物の出入り: links の座標は扉・門のマスで、行き先と店の種類と戻る先が正しい', () => {
    let count = 0;
    for (const [id, map] of Object.entries(maps)) {
        for (const [key, link] of Object.entries(map.links ?? {})) {
            count++;
            const [c, r] = key.split(',').map(Number);
            const def = objects[map.legend[map.layout[r][c]]];
            assert.ok(def && ['door', 'gateway', 'portal', 'stairs'].includes(def.type), `${id} ${key}: 扉・門・ポータルのマスではない`);
            if (link.nextMap.startsWith('deep_')) continue;   // 入るたびに作り直す階（JSON はない）。つながりは test/deep_fixed.test.mjs が確かめる
            assert.ok(link.nextMap === '$back' || maps[link.nextMap], `${id} ${key}: 行き先 ${link.nextMap} がない`);
            if (link.params?.shopId) assert.ok(shops[link.params.shopId], `${id} ${key}: 店の種類 ${link.params.shopId}`);
            if (def.type === 'stairs') continue;   // 階段は、下の専用テストで調べる（戻る先ではなく、行き先での出現位置 spawn を持つ）
            if (link.nextMap === '$back') continue;   // 建物の出口（入ってきた場所へ戻る）は、戻る先の指定は要らない
            if (link.spawn) {   // 街の区画をつなぐ門: 戻る先の記録は使わず、行き先での出現位置（spawn）を、双方の links で明示する
                const dest = maps[link.nextMap], sp = link.spawn;
                assert.ok(sp.x > 0 && sp.z > 0 && sp.x < dest.layout[0].length - 1 && sp.z < dest.layout.length - 1, `${id} ${key}: spawn がマップの外`);
                const sch = dest.layout[sp.z][sp.x], sdef = dest.legend?.[sch] && objects[dest.legend[sch]];
                assert.ok(sch === '0' || (sdef && !sdef.solid && !['door', 'gateway', 'portal', 'stairs'].includes(sdef.type)), `${id} ${key}: spawn が通れない、または移動のマス`);
                assert.ok(Object.values(dest.links ?? {}).some(l => l.nextMap === id), `${id} ${key}: ${link.nextMap} に、こちらへ戻る links がない`);
                if (link.requires) assert.ok(items[link.requires.itemId], `${id} ${key}: requires の itemId`);   // 入場の条件（将来用）。書くなら、存在するアイテム
                continue;
            }
            // 戻る先は、行き先のマップではなく、このマップの通れるマス
            const b = link.back;
            assert.ok(b, `${id} ${key}: 戻る先（back）がない`);
            assert.ok(b.x > 0 && b.z > 0 && b.x < map.layout[0].length - 1 && b.z < map.layout.length - 1, `${id} ${key}: 戻る先がマップの外`);
            const bd = objects[map.legend[map.layout[b.z][b.x]]];
            assert.ok(map.layout[b.z][b.x] === '0' || (bd && !bd.solid), `${id} ${key}: 戻る先が通れないマス`);
        }
    }
    assert.ok(count >= 4, `links の数: ${count}`);
});

test('建物の出入り: 建物の出口（building_exit）がある屋内マップには、入口の links が必ずある', () => {
    for (const [id, map] of Object.entries(maps)) {
        const hasExit = Object.values(map.legend).some(v => objects[v]?.nextMap === '$back') ||
            Object.values(map.links ?? {}).some(l => l.nextMap === '$back');
        if (!hasExit) continue;
        if (id === 'casino_small' || id === 'casino_big') continue;   // 賭場の複製の元（casino_rooms.py）。入口は、場所ごとの複製（casino_small_rs_NN）にある
        const entered = Object.values(maps).some(m => Object.values(m.links ?? {}).some(l => l.nextMap === id));
        assert.ok(entered, `${id}: 入口がない`);
    }
});

test('店の種類: 店主の NPC が定義されている。汎用の店マップに店主の置き場がある', () => {
    for (const [id, shop] of Object.entries(shops)) {
        if (id.startsWith('_')) continue;
        if (shop.spot) { assert.ok(shop.name && shop.title, id); continue; }   // 転送の魔法陣・泉（店主はいない）
        assert.ok(shop.name && npcs[shop.keeper], `${id}: 店名・店主`);
        // itemId を持つ品は、items.json の定義と名前・価格が同じ
        for (const g of shop.goods ?? []) {
            if (!g.itemId) continue;
            assert.ok(items[g.itemId], `${id}: 未定義の itemId ${g.itemId}`);
            assert.equal(g.name, items[g.itemId].name, `${id}/${g.itemId}: 名前`);
            assert.equal(g.price, items[g.itemId].price, `${id}/${g.itemId}: 価格`);
        }
    }
    assert.ok(maps.shop.npcs.some(n => n.id === '$shopkeeper'));
});

// マップの大きさの上限（docs/map-spec.md）。負荷が大きいときは、この値を下げて、マップを分ける
const MAP_MAX_SIZE = 100;

test('マップの大きさ: 全ての行が同じ長さで、縦横とも MAP_MAX_SIZE 以下', () => {
    for (const [id, map] of Object.entries(maps)) {
        const rows = map.layout.length, cols = map.layout[0].length;
        assert.ok(rows <= MAP_MAX_SIZE && cols <= MAP_MAX_SIZE, `${id}: ${cols}x${rows} が上限 ${MAP_MAX_SIZE}x${MAP_MAX_SIZE} を超えている`);
        map.layout.forEach((row, r) => assert.equal(row.length, cols, `${id}: ${r} 行目の長さが ${cols} と違う`));
    }
});

test('階段: 全ての階段のマスに links があり、行き先の spawn が通れるマス。行き先にも、こちらへ戻る階段がある', () => {
    let count = 0;
    for (const [id, map] of Object.entries(maps)) {
        for (let r = 0; r < map.layout.length; r++) for (let c = 0; c < map.layout[r].length; c++) {
            const def = objects[map.legend?.[map.layout[r][c]]];
            if (!def || def.type !== 'stairs') continue;
            count++;
            const link = map.links?.[`${c},${r}`];
            if (link?.nextMap.startsWith('deep_')) continue;   // 作り直す階との行き来は test/deep_fixed.test.mjs
            assert.ok(link && maps[link.nextMap], `${id} ${c},${r}: 階段の行き先（links の nextMap）がない`);
            assert.ok(link.spawn, `${id} ${c},${r}: 行き先での出現位置（spawn）がない`);
            const dest = maps[link.nextMap], s = link.spawn;
            assert.ok(s.x > 0 && s.z > 0 && s.x < dest.layout[0].length - 1 && s.z < dest.layout.length - 1, `${id} ${c},${r}: spawn がマップの外`);
            const ch = dest.layout[s.z][s.x], sd = dest.legend?.[ch] && objects[dest.legend[ch]];
            assert.ok(ch === '0' || (sd && !sd.solid && !['stairs', 'door', 'gateway', 'portal', 'furniture', 'block'].includes(sd.type)),
                `${id} ${c},${r}: spawn が通れないマス、または移動のマス（すぐ戻ってしまう）`);
            if (link.dir) assert.ok(['n', 'e', 's', 'w'].includes(link.dir), `${id} ${c},${r}: dir は n/e/s/w`);
            // 行き先のマップに、こちらへ戻る階段がある
            const back = Object.entries(dest.links ?? {}).some(([k, l]) => {
                const [bc, br] = k.split(',').map(Number);
                return l.nextMap === id && objects[dest.legend?.[dest.layout[br][bc]]]?.type === 'stairs';
            });
            assert.ok(back, `${id} ${c},${r}: ${link.nextMap} に、こちらへ戻る階段がない`);
        }
    }
    assert.ok(count >= 2, `階段の数: ${count}`);
});

test('階段: 上りと下りの定義（direction）と、段の見た目に使うテクスチャ', () => {
    for (const [id, def] of Object.entries(objects)) {
        if (def.type !== 'stairs') continue;
        assert.ok(['up', 'down'].includes(def.direction), `${id}: direction`);
        assert.ok(def.texture, `${id}: texture`);
    }
});

test('火山の洞窟（草案 2026-12-14）: 3-11 の岩壁の扉から入れ、中の敵は定義があり、出口がある。出発点は通れるマス', () => {
    const outer = maps.w_02_10, cave = maps.volcano_cave;
    const [key, link] = Object.entries(outer.links ?? {}).find(([, l]) => l.nextMap === 'volcano_cave') ?? [];
    assert.ok(key, '3-11 に、洞窟への入口の links がある');
    assert.equal(objects[outer.legend[outer.layout[Number(key.split(',')[1])][Number(key.split(',')[0])]]]?.type, 'door');
    const enemies = readJson('public/data/enemies.json');
    for (const [ch, id] of Object.entries(cave.enemies)) assert.ok((enemies.enemies ?? enemies)[id], `${ch}: 敵 ${id} の定義`);
    assert.ok(Object.values(cave.legend).some((n) => objects[n]?.nextMap === '$back'), '出口の扉がある');
    const sp = cave.spawn, sch = cave.layout[Math.floor(sp.z)][Math.floor(sp.x)];
    assert.ok(sch === '0', '出発点は、床のマス');
    assert.ok(link.back.z > 0, '戻る先がある');
});

test('火山の洞窟のボス（草案 2026-12-14）: レッドドラゴンがボス部屋にいて、出発点から歩いて行け、天井がドラゴンの背より高い', () => {
    const cave = maps.volcano_cave;
    const enemies = readJson('public/data/enemies.json'), defs = enemies.enemies ?? enemies;
    const bossCh = Object.entries(cave.enemies).find(([, id]) => defs[id]?.boss)?.[0];
    assert.ok(bossCh, 'ボスの敵（boss: true）が置ける');
    assert.equal(cave.enemies[bossCh], 'red_dragon');
    const L = cave.layout;
    let at = null;
    L.forEach((row, z) => { const x = row.indexOf(bossCh); if (x >= 0) at = [x, z]; });
    assert.ok(at, 'ボスがマップ上に 1 体いる');
    assert.equal(L.join('').split(bossCh).length - 1, 1);
    // 出発点から、通れるマス（0・敵・宝箱以外の物体を除く）をたどって、ボスのマスへ行ける
    const walk = (ch) => ch === '0' || cave.enemies[ch] !== undefined || /trap|fire_jet/.test(cave.legend[ch] ?? '');   // 罠のマスも歩ける（踏むとダメージ）
    const seen = new Set(), q = [[Math.floor(cave.spawn.x), Math.floor(cave.spawn.z)]];
    while (q.length) {
        const [x, z] = q.pop(), k = `${x},${z}`;
        if (seen.has(k) || !walk(L[z]?.[x])) continue;
        seen.add(k);
        q.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
    }
    assert.ok(seen.has(`${at[0]},${at[1]}`), '出発点からボスのマスへ歩いて行ける');
    assert.ok(cave.wallHeight >= defs.red_dragon.scale[1] + 2, '天井が、ドラゴンの背より高い（低いと体が天井に隠れる）');
});

test('火山の洞窟 地下 2 階（2026-12-31）: 1 階のボス部屋の奥の扉から行き来でき、ダークドラゴン・宝箱まで歩いて行ける。天井は、飛んだ竜の頭より高い', () => {
    const up = maps.volcano_cave, down = maps.volcano_cave_b2, defs = readJson('public/data/enemies.json'), L = down.layout;
    assert.equal(up.links['19,0'].nextMap, 'volcano_cave_b2'); assert.equal(down.links['20,33'].nextMap, 'volcano_cave');
    const find = (ch) => L.flatMap((row, z) => [...row].flatMap((c, x) => c === ch ? [[x, z]] : []));
    const walk = (ch) => ch === '0' || down.enemies[ch] || ['F', 'C'].includes(ch), seen = new Set(), q = [[down.spawn.x, down.spawn.z]];
    while (q.length) { const [x, z] = q.pop(), k = `${x},${z}`; if (seen.has(k) || !walk(L[z]?.[x])) continue; seen.add(k); q.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]); }
    assert.equal(find('K').length, 1); assert.equal(find('C').length, 4);
    for (const [x, z] of [...find('K'), ...find('C'), ...find('h'), ...find('g')]) assert.ok(seen.has(`${x},${z}`), `${x},${z}`);
    assert.ok(Object.values(down.enemies).every((id) => defs[id])); assert.ok(down.wallHeight >= defs.dark_dragon.scale[1] + 3.2 + 1);
});

// 外の岩壁の扉から入る洞窟（氷結の洞・精霊の泉洞・島の遺跡。world_caves.py）。[洞窟 ID, 外のマップ ID, ボスの数, 宝箱の最小数]
for (const [caveId, outerId, bossCount, minChests] of [['ice_cave', 'w_04_16', 2, 4], ['spirit_cave', 'w_07_03', 0, 2], ['island_ruin', 'w_13_02', 1, 4], ['sea_cave', 'w_12_12', 0, 2], ['first_cave', 'w_10_09', 0, 2], ['waterside_cave', 'w_11_07', 0, 2], ['old_well', 'w_10_07', 0, 3], ['bandit_hut', 'w_09_09', 0, 3], ['mine_cave', 'w_10_03', 1, 4], ['bandit_fort', 'w_09_05', 1, 4], ['graveyard', 'w_09_06', 0, 2], ['magic_ruin', 'w_08_07', 1, 4], ['academy_cellar', 'w_06_07', 0, 3], ['pirate_den', 'w_12_10', 0, 3], ['forest_ruin', 'w_06_04', 0, 3], ['spider_nest', 'w_08_04', 1, 3], ['desert_crypt', 'w_06_10', 1, 3], ['sand_temple', 'w_07_10', 1, 4], ['desert_bandit', 'w_08_10', 1, 3], ['scorpion_nest', 'w_08_11', 1, 3], ['holy_crypt', 'w_09_13', 1, 3], ['cathedral_crypt', 'w_08_14', 1, 4], ['lake_ruin', 'w_06_16', 1, 6], ['beast_den', 'w_08_16', 2, 6], ['wyvern_nest', 'w_09_16', 1, 6], ['dragon_valley', 'w_03_16', 3, 7], ['swamp_castle', 'w_06_14', 0, 4], ['hermit_tower', 'w_10_13', 0, 4], ['old_dragon_cave', 'w_02_14', 0, 4], ['phantom_market', 'w_07_09', 0, 2], ['witch_house', 'w_07_04', 0, 2], ['ghost_castle', 'w_05_15', 1, 6], ['snow_tower', 'w_02_12', 2, 6]]) test(`洞窟 ${caveId}（草案 2026-12-15）: ${outerId} の岩壁の扉から入れ、敵の定義があり、出口がある。出発点からボスと宝箱へ歩いて行け、天井が敵の背より高い`, () => {
    const outer = maps[outerId], cave = maps[caveId];
    const [key, link] = Object.entries(outer.links ?? {}).find(([, l]) => l.nextMap === caveId) ?? [];
    assert.ok(key, '洞窟への入口の links がある');
    assert.equal(objects[outer.legend[outer.layout[Number(key.split(',')[1])][Number(key.split(',')[0])]]]?.type, 'door');
    assert.ok(link.back.z > 0, '戻る先がある');
    const enemies = readJson('public/data/enemies.json'), defs = enemies.enemies ?? enemies;
    for (const [ch, id] of Object.entries(cave.enemies)) assert.ok(defs[id], `${ch}: 敵 ${id} の定義`);
    assert.ok(Object.values(cave.legend).some((n) => objects[n]?.nextMap === '$back'), '出口の扉がある');
    const L = cave.layout;
    assert.equal(L[Math.floor(cave.spawn.z)][Math.floor(cave.spawn.x)], '0', '出発点は、床のマス');
    const walk = (ch) => ch === '0' || cave.enemies[ch] !== undefined || ch === 'C' || ['water_shallow', 'cave_torch', 'spike_trap'].includes(cave.legend[ch]);
    const seen = new Set(), q = [[Math.floor(cave.spawn.x), Math.floor(cave.spawn.z)]];
    while (q.length) {
        const [x, z] = q.pop(), k = `${x},${z}`;
        if (seen.has(k) || !walk(L[z]?.[x])) continue;
        seen.add(k);
        q.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
    }
    let bosses = 0, chests = 0;
    L.forEach((row, z) => [...row].forEach((ch, x) => {
        if (ch === 'C') { chests++; assert.ok(seen.has(`${x},${z}`), `宝箱 (${x},${z}) へ歩いて行ける`); }
        if (defs[cave.enemies[ch]]?.boss) { bosses++; assert.ok(seen.has(`${x},${z}`), `ボス (${x},${z}) へ歩いて行ける`); }
    }));
    assert.equal(bosses, bossCount, 'ボスの数');
    assert.ok(chests >= minChests, '宝箱がある');
    const tallest = Math.max(...Object.values(cave.enemies).map((id) => defs[id].scale[1]));
    assert.ok(cave.wallHeight >= tallest + 2, '天井が、いちばん背の高い敵より高い');
});
