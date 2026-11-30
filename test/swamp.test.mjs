// カナロア大湖の北西の、大きな湿地帯（scripts/world/world_swamp.py。ユーザー指示 2026-11-30）。世界のマス（x, y）で、範囲・街からの距離・中身を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const readMap = (id) => JSON.parse(fs.readFileSync(`public/data/maps/${id}.json`, 'utf8'));
// 世界のマスごとの、物体の名前（x, y → 名前）
function tilesOf(ids) {
    const out = [];
    for (const id of ids) {
        const m = readMap(id), [r0, c0] = [Number(id.slice(2, 4)), Number(id.slice(5, 7))];
        m.layout.forEach((row, r) => row.forEach((v, c) => out.push({ x: c0 * 64 + c, y: r0 * 64 + r, name: m.legend[String(v)] })));
    }
    return out;
}

test('湿地帯: 7-14・7-15 のメッシュ（w_06_13・w_06_14）が、「湿地帯」。環境は瘴気の大湿原（暗い霧）', () => {
    for (const id of ['w_06_13', 'w_06_14']) {
        const m = readMap(id);
        assert.match(m.name, /^湿地帯 \(/, id); assert.ok(m.environment.fogFar <= 45, `${id}: 薄暗い霧`);
    }
});

test('湿地帯の範囲と中身: 湖の上と西の肩・ソレミア町とロックソング町に近づかない・街道（x 853）の東・毒沼と浅い沼・湿地の木と草', () => {
    const tiles = tilesOf(['w_06_13', 'w_06_14']);
    const poison = tiles.filter((t) => t.name === 'poison_swamp'), dead = tiles.filter((t) => t.name === 'swamp_tree_dead'), trees = tiles.filter((t) => t.name === 'swamp_tree_a');
    assert.ok(poison.length >= 150, `毒沼 ${poison.length} マス`);
    assert.ok(dead.length >= 3 && trees.length >= 5, '湿地の木・枯れた根の木');
    assert.ok(tiles.filter((t) => t.name === 'marsh_grass').length >= 20 && tiles.filter((t) => t.name === 'cattail_cluster').length >= 50, '湿地の草・ガマ');
    for (const p of poison) { assert.ok(p.x >= 864 && p.x <= 962 + 6 && p.y >= 378 - 6 && p.y <= 440 + 6, `毒沼は、範囲の中（${p.x}, ${p.y}）`); }
    // 町の外壁（ソレミア町: y 354〜367・x 842〜851／ロックソング町: y 350〜363・x 920〜929）から、8 マス以上
    const near = (t, [y0, y1, x0, x1]) => t.x >= x0 - 8 && t.x <= x1 + 8 && t.y >= y0 - 8 && t.y <= y1 + 8;
    const swampy = tiles.filter((t) => ['poison_swamp', 'swamp_tree_a', 'swamp_tree_dead', 'marsh_grass'].includes(t.name));
    assert.equal(swampy.filter((t) => near(t, [354, 367, 842, 851]) || near(t, [350, 363, 920, 929])).length, 0, '町に隣接しない');
});

test('湿地帯の毒沼: 歩けるが毒（poison_swamp の定義）。通れない物体で、塞がない', () => {
    const o = JSON.parse(fs.readFileSync('public/data/objects.json', 'utf8'));
    assert.equal(o.poison_swamp.solid, false); assert.ok(o.poison_swamp.damagePerSec > 0, '毒の継続ダメージ');
    assert.equal(o.swamp_tree_dead.type, 'tree');
    const tiles = tilesOf(['w_06_13', 'w_06_14']);
    const solid = tiles.filter((t) => ['swamp_tree_a', 'swamp_tree_dead'].includes(t.name)).length, region = tiles.filter((t) => t.x >= 864 && t.x <= 962 && t.y >= 378 && t.y <= 408).length;
    assert.ok(solid / region < 0.05, `木は、まばら（${(solid / region * 100).toFixed(1)}%）`);
});
