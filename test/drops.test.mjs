// 敵のドロップ（素材・お金。materials.json は草案・仮）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const J = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const mat = J('materials.json'), enemies = J('enemies.json');

test('全部の敵に、ドロップの定義がある。素材は、素材の定義と、売値がある', () => {
    for (const id of Object.keys(enemies)) if (!enemies[id].noDrop) assert.ok(mat.drops[id], `${id}: ドロップ`);
    for (const d of Object.values(mat.drops)) for (const k of [d.material, d.rare].filter(Boolean)) assert.ok(mat.materials[k]?.price > 0, k);
    assert.equal(mat.rate.length, 10);
});

async function engine(items = {}) {
    const { dropMethods } = await import(path.join(copyGameModules('drop-'), 'game', 'drops.js'));
    const stock = {};
    return { ...dropMethods, materialDefs: mat, enemyDefinitions: enemies, player: { gold: 0 }, items: buildItems(items, { weapons: [] }, { spells: {} }, mat), stock, addItem(id, n) { stock[id] = (stock[id] ?? 0) + n; }, spawnDrop(id, n) { stock[id] = (stock[id] ?? 0) + n; } };
}

test('通常の敵: 確率で素材 1 個。ボス: 必ず 2〜3 個＋極上 1 個。人間系: お金', async () => {
    const g = await engine();
    assert.deepEqual(g.rollEnemyDrop({ type: 'slime' }, () => 0.99), null, '外れ');
    assert.deepEqual(g.rollEnemyDrop({ type: 'slime' }, () => 0).materials, { slime_jelly: 1 });
    const b = g.rollEnemyDrop({ type: 'lich' }, () => 0.99);
    assert.deepEqual(b.materials, { lich_crystal: 3, lich_crystal_rare: 1, magic_stone_l: 1 }, 'ボスは魔石（大）も必ず 1 個');
    const h = g.rollEnemyDrop({ type: 'thief' }, () => 0);
    assert.ok(h.gold > 0 && g.stock.gold_small === h.gold, 'お金も、地面に落ちる');
    assert.equal(g.items.lich_crystal_rare.price, 1500 * 3, '極上素材は、ランクの売値の 3 倍（リッチは r8 = 1500G）');
    assert.equal(g.items.slime_jelly.kind, 'material');
});

test('魔石・肉の割り当て: 魔石はアンデッド・妖精・悪魔・竜（飛竜除く）・ゴーレム、肉は獣・爬虫類・竜。人間・スライム・虫にはない', async () => {
    for (const d of Object.values(mat.drops)) for (const x of d.extra ?? []) assert.ok(mat.materials[x.id]?.price > 0 && x.p > 0 && x.p <= 1, x.id);
    const ids = (k) => (mat.drops[k].extra ?? []).map((x) => x.id);
    assert.deepEqual(ids('skeleton'), ['magic_stone_s']);
    assert.deepEqual(ids('stone_golem'), ['magic_stone_m']);
    assert.deepEqual(ids('wyvern'), [], '飛竜は魔石なし');
    assert.deepEqual(ids('red_dragon'), ['magic_stone_xl', 'meat_dragon']);
    assert.deepEqual(ids('giant_rat'), ['meat_small']);
    assert.deepEqual(ids('great_wolf'), ['meat_beast']);
    assert.deepEqual(ids('griffon'), ['meat_fine']);
    for (const k of ['slime', 'ant_pawn', 'thief', 'goblin', 'mimic']) assert.deepEqual(ids(k), [], k);
    const g = await engine();
    assert.deepEqual(g.rollEnemyDrop({ type: 'giant_rat' }, () => 0).materials, { rat_tail: 1, meat_small: 1 }, '素材と肉の両方');
    assert.deepEqual(g.rollEnemyDrop({ type: 'giant_rat' }, () => 0.4).materials, { rat_tail: 1 }, '肉は素材の確率の半分（0.25）');
});

test('落ちたドロップの目印と寿命: 極上は金色＋光の柱。3 分で消え、最後の 10 秒は点滅', async () => {
    const { dropMark, dropVisible, DROP_LIFE, DROP_BLINK } = await import(path.join(copyGameModules('drop-'), 'game', 'drops.js'));
    assert.equal(dropMark('lich_crystal').beam, false);
    assert.deepEqual(dropMark('lich_crystal_rare'), { color: 0xfbbf24, beam: true });
    assert.equal(DROP_LIFE, 180);
    assert.equal(dropVisible(0), true);
    assert.equal(dropVisible(DROP_LIFE - DROP_BLINK - 1), true);
    const flick = [0, 0.25, 0.5, 0.75].map((t) => dropVisible(DROP_LIFE - DROP_BLINK + 5 + t));
    assert.ok(flick.includes(true) && flick.includes(false), '点滅する');
    assert.equal(dropVisible(DROP_LIFE), null);
});

test('ドロップ画像: 素材（極上を含む）の画像が、すべて public/images/drop/ にある', () => {
    for (const id of Object.keys(mat.materials)) assert.ok(fs.existsSync(path.join(process.cwd(), 'public/images/drop', `${id}.png`)), id);
});

test('マップを替えても、落ちているドロップは消えない（そのマップに戻れば残っている）。経過時間も引き継ぐ', async () => {
    const { dropItemMethods } = await import(path.join(copyGameModules('drop-'), 'game', 'dropItems.js')).catch(() => ({}));
    assert.ok(dropItemMethods, 'dropItems.js を読み込めない');
    const removed = [];
    const g = { ...dropItemMethods, dropItems: [{ id: 'a', n: 2, x: 1, z: 2, age: 30 }], removeDrop(i) { removed.push(i); this.dropItems.splice(i, 1); }, spawnDropAt(id, n, x, z, age) { this.dropItems.push({ id, n, x, z, age }); } };
    g.stashDrops('m1');
    assert.equal(g.dropItems.length, 0);
    g.restoreDrops('m2'); assert.equal(g.dropItems.length, 0, '別のマップには出ない');
    g.restoreDrops('m1');
    assert.equal(g.dropItems.length, 1); assert.ok(g.dropItems[0].age >= 30 && g.dropItems[0].age < 31, '経過時間を引き継ぐ');
    g.stashDrops('m1');
    g.dropStore.m1[0].at -= 200 * 1000;   // 200 秒、離れていた
    g.restoreDrops('m1');
    assert.equal(g.dropItems.length, 0, '離れている間も進み、3 分たっていたら、消えている');
});

test('採取ポイント: 外の世界のマップだけ。1 メッシュに 3〜6 か所・間隔 8 マス以上・毎回同じ。素材は、定義のあるもの', async () => {
    const { pickGatherPoints, GATHER_RULES, GATHER_SPACING, GATHER_PER_MESH_BY_MAP } = await import(path.join(copyGameModules('drop-'), 'game', 'gather.js'));
    for (const r of GATHER_RULES) for (const [id] of r.mats) assert.ok(mat.materials[id]?.price > 0, `${id}: 素材の定義`);
    const dir = path.join(process.cwd(), 'public/data/maps');
    let n = 0;
    for (const f of fs.readdirSync(dir).filter((x) => /^w_\d+_\d+\.json$/.test(x)).filter((x, i) => i % 6 === 0 || x.replace('.json', '') in GATHER_PER_MESH_BY_MAP)) {
        const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')), p = pickGatherPoints(d);
        const [lo, hi] = GATHER_PER_MESH_BY_MAP[f.replace('.json', '')] ?? [3, 6];   // 火山地帯だけ、多め
        assert.ok(p.length >= lo && p.length <= hi, `${f}: ${p.length} か所`);
        assert.deepEqual(pickGatherPoints(d), p, `${f}: 毎回同じ`);
        for (const a of p) for (const b of p) if (a !== b) assert.ok(Math.hypot(a.r - b.r, a.c - b.c) >= GATHER_SPACING, `${f}: 間隔`);
        n++;
    }
    assert.ok(n > 20);
    assert.deepEqual(pickGatherPoints({ id: 'town', layout: [[1]], legend: { 1: 'fern' }, floorLayer: ['f'] }), [], '世界のマップ以外には、出ない');
});

test('採取ポイント: マカヒキ島（K）は、和の薬草・古い苔が取れる。島の外では、出ない', async () => {
    const { pickGatherPoints, K_ISLAND_MAPS } = await import(path.join(copyGameModules('dropk-'), 'game', 'gather.js'));
    const dir = path.join(process.cwd(), 'public/data/maps'), mats = new Set(), outside = new Set();
    for (const f of fs.readdirSync(dir).filter((x) => /^w_\d+_\d+\.json$/.test(x))) {
        const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8'));
        for (const p of pickGatherPoints(d)) (K_ISLAND_MAPS.includes(d.id) ? mats : outside).add(p.mat);
    }
    assert.ok(mats.has('wa_herb') && mats.has('old_moss'), `K 島の素材: ${[...mats]}`);
    assert.ok(!outside.has('wa_herb') && !outside.has('old_moss'), '島の外には、出ない');
});

test('採取ポイント: 火山地帯（3-11・3-12）は、火山岩・硫黄・火炎石が取れる', async () => {
    const { pickGatherPoints } = await import(path.join(copyGameModules('dropv-'), 'game', 'gather.js'));
    const dir = path.join(process.cwd(), 'public/data/maps'), mats = new Set();
    for (const f of ['w_02_10', 'w_02_11']) for (const p of pickGatherPoints(JSON.parse(fs.readFileSync(path.join(dir, f + '.json'), 'utf-8')))) mats.add(p.mat);
    assert.ok([...mats].some((m) => ['lava_rock', 'sulfur', 'flame_stone'].includes(m)), `火山の素材が出る: ${[...mats]}`);
});

test('採取ポイント: 火山地帯は、ほかのマップより多く（8〜12 か所）、依頼の分（硫黄 5・火山岩 6）が余裕で取れる〔草案・仮〕', async () => {
    const { pickGatherPoints, GATHER_PER_MESH } = await import(path.join(copyGameModules('dropv2-'), 'game', 'gather.js'));
    const dir = path.join(process.cwd(), 'public/data/maps'), cnt = {};
    for (const f of ['w_02_10', 'w_02_11']) {
        const pts = pickGatherPoints(JSON.parse(fs.readFileSync(path.join(dir, f + '.json'), 'utf-8')));
        assert.ok(pts.length > GATHER_PER_MESH[1], `${f}: 通常の上限（${GATHER_PER_MESH[1]}）より多い: ${pts.length}`);
        for (const p of pts) cnt[p.mat] = (cnt[p.mat] ?? 0) + 1;
    }
    console.log('火山の採取点', JSON.stringify(cnt));
    assert.ok((cnt.sulfur ?? 0) >= 3 && (cnt.lava_rock ?? 0) >= 3, `硫黄・火山岩の点が、3 か所以上: ${JSON.stringify(cnt)}`);
});

test('採取ポイント: 浜辺の貝殻・珊瑚、K 島の竹が取れる。物体の画像と、半分埋める沈み量がある', async () => {
    const { pickGatherPoints } = await import(path.join(copyGameModules('dropb-'), 'game', 'gather.js'));
    const dir = path.join(process.cwd(), 'public/data/maps'), mats = new Set();
    for (const f of fs.readdirSync(dir).filter((n) => /^w_\d+_\d+\.json$/.test(n))) for (const p of pickGatherPoints(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')))) mats.add(p.mat);
    for (const m of ['seashell', 'coral_piece', 'bamboo', 'pearl_shell']) assert.ok(mats.has(m), `${m} が、どこかで取れる`);
    const objs = J('objects.json');
    for (const k of ['seashell_drift', 'clam_drift', 'coral_drift']) {
        assert.ok(objs[k].sink >= 0.3 && objs[k].sink <= 0.6, `${k}: 半分ほど埋める`);
        assert.ok(fs.existsSync(path.join(process.cwd(), 'public/images/objects', objs[k].imageFile)), `${k}: 画像がある`);
    }
    assert.ok(fs.existsSync(path.join(process.cwd(), 'public/images/objects', objs.bamboo.imageFile)));
});

test('イベントアイテム: 依頼中だけ、指定の敵が落とす。水色の目印で、消えない', async () => {
    const { dropMark, dropVisible } = await import(path.join(copyGameModules('drop-'), 'game', 'drops.js'));
    assert.deepEqual(dropMark('goblin_fang', true), { color: 0x67e8f9, beam: true });
    assert.equal(dropVisible(99999, true), true, '消えない・点滅しない');
    assert.equal(dropVisible(99999), null);
    const quests = J('quests.json'), spawned = [];
    const g = await engine();
    Object.assign(g, { questDef: (id) => quests.quests[id], spawnDrop: (id, n, m, ev) => spawned.push([id, n, ev]), quest: { current: null, done: [] } });
    g.rollEventDrop({ type: 'goblin' }, () => 0);
    assert.equal(spawned.length, 0, '依頼を受けていないときは、落とさない');
    g.quest.current = { id: 'goblin_fang_hunt' };
    g.rollEventDrop({ type: 'goblin' }, () => 0);
    assert.deepEqual(spawned, [['goblin_fang', 1, true]]);
    g.rollEventDrop({ type: 'goblin' }, () => 0.99); g.rollEventDrop({ type: 'slime' }, () => 0);
    assert.equal(spawned.length, 1, '確率に外れたとき・別の敵は、落とさない');
});

test('落とす場所: ほかの落とし物と重ならない。まわりが全部壁なら、敵の足元に落ちる', async () => {
    const { dropItemMethods } = await import(path.join(copyGameModules('dropspot-'), 'game', 'dropItems.js'));
    let bad = 0;
    for (let k = 0; k < 300; k++) {
        const g = { ...dropItemMethods, dropItems: [], isInsideWall: () => false, spawnDropAt(id, n, x, z) { this.dropItems.push({ id, x, z }); } }, m = { x: 5, z: 5 };
        for (const id of ['gold_small', 'dagger', 'key']) g.spawnDrop(id, 1, m);
        for (const [i, a] of g.dropItems.entries()) { assert.ok(Math.hypot(a.x - 5, a.z - 5) <= 1.7, '遠すぎない'); for (const b of g.dropItems.slice(i + 1)) if (Math.hypot(a.x - b.x, a.z - b.z) < 0.8) bad++; }
        g.isInsideWall = () => true; const s = g.dropSpot(m); assert.ok(Math.hypot(s.x - 5, s.z - 5) <= 0.5);
    }
    assert.ok(bad <= 9, `重なり ${bad} / 900`);
});
