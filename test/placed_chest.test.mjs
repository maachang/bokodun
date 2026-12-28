import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (p) => JSON.parse(fs.readFileSync(new URL(`../public/data/${p}`, import.meta.url), 'utf8'));
const T = read('placedChests.json').maps, objects = read('objects.json'), enemies = read('enemies.json');
const dir = copyGameModules('placed-');
const { placedChestMethods, rollChests, chestSpots, walkDistance, seededRandom } = await import(path.join(dir, 'game', 'placedChest.js'));
const { interactMethods } = await import(path.join(dir, 'game', 'interact.js'));
const { tilesNature } = await import(path.join(dir, 'game', 'tilesNature.js'));
const RANKS = ['wood', 'copper', 'iron', 'silver', 'gold'];
const cells = (m, ok) => m.layout.flatMap((row, z) => [...row].map((t, x) => ({ x, z, id: m.legend[t], t })).filter(ok));
const isChest = (o) => /chest/.test(o.id ?? '');

test('置いてある宝箱の表: 箱のある全マップが載る（見本・最終ダンジョンを除く）。ランクは金まで', () => {
    const skip = new Set(['dungeon', 'pyramid', 'cave_terrace', 'field_grass', 'field_peak', 'field_volcano']);   // 見本のマップ
    let n = 0;
    for (const f of fs.readdirSync(new URL('../public/data/maps/', import.meta.url))) {
        const m = read(`maps/${f}`), L = m.layout ? cells(m, isChest) : [];
        if (!L.length || m.chestLoot === 'rank' || skip.has(m.id)) { assert.ok(!T[m.id], m.id); continue; }
        const p = T[m.id];
        assert.ok(p, `${m.id} が表にない`);
        assert.ok(RANKS.includes(p.rank) && [3, 7, 14].includes(p.days), m.id);
        n += L.length;
        const boss = cells(m, (o) => { const e = m.enemies?.[o.t]; return enemies[typeof e === 'string' ? e : e?.type]?.boss; }).length;
        if (boss) assert.ok(p.best, `${m.id}: ボスの近くの箱`);
        if (p.best) {
            assert.ok(L.some((o) => o.x === p.best.x && o.z === p.best.z), `${m.id}: best の位置に箱がない`);
            assert.equal(RANKS.indexOf(p.best.rank), Math.min(4, RANKS.indexOf(p.rank) + 1), m.id);
        }
    }
    assert.equal(n, 189);
    for (const r of RANKS) assert.ok(objects[`treasure_chest_${r}`]?.dropImage);
});

const game = (now = 100, id = 'mine_cave') => {
    const g = { ...placedChestMethods, ...interactMethods, placedChestDefs: read('placedChests.json'), objectDefinitions: objects, characterCreatedAt: 'A', now, gameMinutes() { return this.now; }, chests: [], player: { gold: 0 }, opened: [], openEnemyChest(c) { this.opened.push(c.rank); } };
    const make = ({ c, r, objDef, placed }) => { const ch = { c, r, rank: objDef.rank, isMimic: !!objDef.isMimic, fixedMimic: !!objDef.isMimic, isOpen: false, group: { visible: true } }; g.initPlacedChest(ch, placed); g.chests.push(ch); };
    tilesNature.chestImage = function (t) { make(t); };
    g.fixed = (x = 14, z = 3) => { g.stashPlacedChests(); g.chests = []; const rule = g.placedChestRule('mine_cave', x, z); make({ c: x, r: z, objDef: { rank: rule.rank }, placed: rule }); return g.chests[0]; };
    g.enter = () => { g.stashPlacedChests(); g.chests = []; g.placeRolledChests(read(`maps/${id}.json`), 4); return g.chests; };
    g.look = () => g.enter().map((c) => [c.c, c.r, c.rank, c.isMimic, c.isOpen].join()).join(' ');
    return g;
};

test('固定の箱: 位置もランクも同じ。開けると、出入りしても開いたまま。3 日（4320 分）で戻る', () => {
    const g = game(), c = g.fixed();
    assert.equal(c.rank, 'copper', 'ボスの近くは 1 つ上');
    assert.equal(g.placedChestRule('mine_cave', 1, 1).rolled, true); assert.equal(g.placedChestRule('witch_house', 1, 1).rolled, undefined);
    assert.equal(g.placedChestRule('dungeon', 1, 1), null);
    c.devices = [{ type: 'lock' }]; c.inspectTried = true;
    assert.deepEqual([g.fixed().devices, g.chests[0].inspectTried], [[{ type: 'lock' }], true], '装置は決め直さない');
    g.openChest(g.chests[0]);
    assert.deepEqual(g.opened, ['copper']); assert.equal(g.chestTaken['mine_cave:14-3'], 100 + 4320);
    g.now = 4419; assert.equal(g.fixed().isOpen, true); assert.equal(g.chestRefillDue(g.chests[0], 999), false);
    g.now = 4420; assert.equal(g.chestRefillDue(g.chests[0], 0), true); assert.equal(g.fixed().isOpen, false); assert.equal(g.chests[0].devices, undefined);
});

test('ふつうの箱: 出入り・時間だけでは変わらない。最初に開けてから日数がたつと、次に入ったときにまとめて引き直す', () => {
    const g = game(100, 'lake_ruin'), a = g.look();
    g.now = 99999; assert.equal(g.look(), a, '開けていなければ、変わらない');
    const n = g.enter().length;
    g.openChest(Object.assign(g.chests[0], { isMimic: false }));
    assert.equal(g.enter()[0].isOpen, true); assert.equal(g.chests.filter((c) => c.isOpen).length, 1); assert.equal(g.chests.length, n);
    const t = g.chestTaken['lake_ruin:next']; assert.equal(t, 99999 + 7 * 1440);
    g.now = t - 1; const last = g.enter().at(-1); if (n > 1) { g.openChest(Object.assign(last, { isMimic: false })); assert.equal(g.chestTaken['lake_ruin:next'], t, '後から開けても、延びない'); }
    assert.equal(g.chestRefillDue(g.enter()[0], 0), false);
    g.now = t; const b = g.look();
    assert.notEqual(b, a); assert.ok(!b.includes('true,true') && g.chests.every((c) => !c.isOpen));
    assert.equal(g.look(), b); assert.deepEqual(Object.keys(g.chestTaken), ['lake_ruin:cycle']);
    const other = game(100, 'lake_ruin'); other.characterCreatedAt = 'B'; assert.notEqual(other.look(), a, '冒険者ごとに違う');
});

test('ふつうの箱の抽選: 全 31 マップで、出る数・ランクの割合・位置が、決まりどおり', () => {
    const conf = read('placedChests.json').roll, R = ['wood', 'copper', 'iron', 'silver', 'gold'];
    let maps = 0, slots = 0, hidden = 0;
    const cnt = { near: {}, deep: {} }; let shown = 0, tries = 0, mimic = 0;
    for (const [id, p] of Object.entries(T)) {
        if (!p.roll) continue;
        maps++; if (p.hidden) hidden++;
        const m = read(`maps/${id}.json`), { dist, max } = walkDistance(m, objects);
        for (const f of [p.best, p.hidden]) if (f) assert.ok(cells(m, isChest).some((o) => o.x === f.x && o.z === f.z) && dist.has(`${f.x},${f.z}`), `${id}: 固定の箱`);
        const n = cells(m, (o) => String(o.id).startsWith('treasure_chest')).length - !!p.best - !!p.hidden, places = new Set(), layout = chestSpots(m, objects, p, conf);
        slots += n;
        for (let k = 0; k < 200; k++) {
            const L = rollChests(layout, p, conf, seededRandom(`${id}${k}`));
            assert.ok(n === 0 || L.length >= 1, `${id}: 最低 1 個`); assert.ok(L.length <= n);
            if (n > 2) { shown += L.length; tries += n; }
            for (const o of L) {
                places.add(`${o.c},${o.r}`); mimic += o.isMimic / 1;
                const ch = m.layout[o.r][o.c]; assert.ok(ch === '0' || String(m.legend[ch]).startsWith('treasure_chest'), `${id} ${o.c},${o.r}: 床の上`);
                assert.equal(dist.get(`${o.c},${o.r}`) >= max * conf.deepFrom, o.deep, '手前・奥');
                assert.ok(![p.best, p.hidden].some((f) => f?.x === o.c && f?.z === o.r), '固定の箱と重ならない');
                if (p.rank === 'copper' || p.rank === 'iron') { const s = R.indexOf(o.rank) - R.indexOf(p.rank), z = cnt[o.deep ? 'deep' : 'near']; z[s] = (z[s] ?? 0) + 1; z.n = (z.n ?? 0) + 1; }
            }
            assert.equal(new Set(L.map((o) => `${o.c},${o.r}`)).size, L.length);
        }
        if (n) assert.ok(places.size >= 15, `${id}: 位置 ${places.size} 通り`);
    }
    assert.deepEqual([maps, hidden], [31, 21]);
    console.log('ふつうの箱', slots, JSON.stringify(cnt), shown / tries);
    assert.ok(Math.abs(shown / tries - 0.7) < 0.03);
    assert.ok(cnt.near.n / (cnt.near.n + cnt.deep.n) > 0.2, '手前にも出る');
    for (const [z, w] of [['near', conf.near], ['deep', conf.deep]]) w.forEach((x, i) => assert.ok(Math.abs((cnt[z][i - 1] ?? 0) / cnt[z].n * 100 - x) < 3, `${z} ${i}`));
});

test('開けた宝箱の記録: サーバーの検証を通る形で、壊れた値は捨てる', () => {
    const g = game();
    g.openChest(g.fixed()); g.openChest(Object.assign(g.enter()[0], { isMimic: false }));
    const src = fs.readFileSync(new URL('../validates/character.js', import.meta.url), 'utf8');
    const KEY = new RegExp(src.match(/KEY_PATTERN = \/(.+)\/;/)[1]);
    for (const [id, p] of Object.entries(T)) assert.match(`${id}:${p.best?.x ?? 99}-${p.best?.z ?? 99}`, KEY);
    for (const k of Object.keys(g.chestTaken)) assert.match(k, KEY);
    const saved = JSON.parse(JSON.stringify(g.chestTaken));
    g.restoreChestTaken({ ...saved, bad: 'x', neg: -1 }); assert.deepEqual(g.chestTaken, saved);
    g.restoreChestTaken(undefined); assert.deepEqual(g.chestTaken, {});
});

test('ミニマップ: 近くまで行って、間に壁のない箱だけ出る。見つけた箱は、離れても、入り直しても出たまま', () => {
    const g = game(), c = Object.assign(g.fixed(), { x: 20, z: 0 });
    g.colliders = []; g.player = { x: 0, z: 0 };
    assert.equal(g.chestFound(c), false, '遠い');
    g.player.x = 8; g.colliders = [{ minX: 12, maxX: 16, minZ: -2, maxZ: 2 }];
    assert.equal(g.chestFound(c), false, '壁の向こう');
    g.colliders = []; assert.equal(g.chestFound(c), true);
    g.player.x = -99; assert.equal(g.chestFound(c), true); assert.equal(g.chestFound(g.fixed()), true, '入り直し');
    assert.equal(g.chestFound({ x: 0, z: 0, enemyDrop: true }), true);
});
