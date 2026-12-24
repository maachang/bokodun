// 最終ダンジョンへの山道と入口（scripts/world/world_pass.py。docs/places-ledger-spec.md 7 章・10 章）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const M = 64, COLS = [8, 14], ROWS = [1, 3], W = (COLS[1] - COLS[0] + 1) * M, H = (ROWS[1] - ROWS[0] + 1) * M;
const objects = D('objects.json'), enemies = D('enemies.json'), maps = {};
const level = new Int8Array(W * H), solid = new Uint8Array(W * H), floor = [];
for (let r = ROWS[0]; r <= ROWS[1]; r++) for (let c = COLS[0]; c <= COLS[1]; c++) {
    const id = `w_${String(r).padStart(2, '0')}_${String(c).padStart(2, '0')}`, m = maps[id] = D(`maps/${id}.json`);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
        const k = at((c - COLS[0]) * M + x, (r - ROWS[0]) * M + y), d = objects[m.legend[m.layout[y][x]]];
        level[k] = parseInt(m.heights[y][x], 36); floor[k] = m.floorLayer[y][x];
        solid[k] = d && (d.solid || d.type === 'sea_tile' || d.type === 'tree') ? 1 : 0;
    }
}
function at(x, y) { return y * W + x; }
const cell = (id, x, z) => { const [, r, c] = id.split('_').map(Number); return at((c - COLS[0]) * M + x, (r - ROWS[0]) * M + z); };
/** 歩いて行けるマス。up: 上れる段（1＝歩き・2＝よじ登り）、down: 下りられる段、shut: ふさぐマス */
function walk(from, up, down, shut = new Set()) {
    const seen = new Uint8Array(W * H), q = [from]; seen[from] = 1;
    for (let i = 0; i < q.length; i++) {
        const k = q[i], x = k % W;
        for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) {
            if (n < 0 || n >= W * H || seen[n] || solid[n] || shut.has(n)) continue;
            const d = level[n] - level[k];
            if (d <= up && -d <= down) { seen[n] = 1; q.push(n); }
        }
    }
    return seen;
}
const GATE = (() => { const [x, z] = Object.entries(maps.w_02_13.links).find(([, l]) => l.nextMap === 'town_a')[0].split(',').map(Number); return cell('w_02_13', x, z + 2); })();
const [DOOR, DOOR_LINK] = Object.entries(maps.w_02_09.links).find(([, l]) => l.nextMap === 'final_00');
const FRONT = cell('w_02_09', DOOR_LINK.back.x, DOOR_LINK.back.z);
const foes = Object.entries(maps).flatMap(([id, m]) => (m.foes ?? []).map((f) => ({ ...f, id, k: cell(id, f.x, f.z) })));

test('山道: A の国の門から最終ダンジョンの扉まで、段差 1 の道で行けて、同じ道で帰れる', () => {
    assert.ok(walk(GATE, 1, 1)[FRONT]); assert.ok(walk(FRONT, 1, 1)[GATE]);
    const [x, z] = DOOR.split(',').map(Number);
    assert.equal(maps.w_02_09.legend[maps.w_02_09.layout[z][x]], 'final_dungeon_door');
    assert.equal(DOOR_LINK.back.x, x); assert.ok(DOOR_LINK.back.z > z, '戻る先は、扉の前（南）');
});

test('山道は 1 本道: 口をふさぐと、よじ登り（2 段）・飛び降りを使っても、途中にも入口にも入れない', () => {
    const shut = new Set([0, 1, 2, 3].map((d) => cell('w_02_11', 25, 21 + d)));   // 口から 3 マス入った所（幅 2 マス＋両脇）
    const seen = walk(GATE, 2, 99, shut);
    assert.equal(seen[FRONT], 0);
    assert.deepEqual(foes.filter((f) => seen[f.k]), [], '敵のいる所（道の途中）へ、口を通らずに入れる');
});

test('山道の長さは、口から入口まで 2〜3 メッシュ分', () => {
    const dist = new Map([[cell('w_02_11', 28, 22), 0]]), q = [...dist.keys()];
    for (let i = 0; i < q.length; i++) for (const n of [q[i] - 1, q[i] + 1, q[i] - W, q[i] + W]) if (!dist.has(n) && !solid[n] && Math.abs(level[n] - level[q[i]]) <= 1) { dist.set(n, dist.get(q[i]) + 1); q.push(n); }
    const d = dist.get(FRONT); assert.ok(d >= 2 * M && d <= 3 * M, `${d}`);
});

test('山道の敵: 待ち伏せ 8・徘徊 3。S〜SSS（ランク 8〜10）で、奥ほど強い。道の上に立ち、継ぎ目・広場から離れている', () => {
    assert.equal(foes.filter((f) => f.ambush).length, 8); assert.equal(foes.filter((f) => !f.ambush).length, 3);
    const byX = [...foes].filter((f) => f.ambush).sort((a, b) => (b.k % W) - (a.k % W));
    assert.deepEqual(byX.map((f) => f.rank), [8, 8, 8, 9, 9, 9, 10, 10]);
    const torches = Object.entries(maps).filter(([id]) => ['w_02_09', 'w_02_10', 'w_02_11'].includes(id)).flatMap(([id, m]) => m.layout.flatMap((row, z) => row.map((v, x) => (m.legend[v] === 'cave_torch' ? cell(id, x, z) : -1)))).filter((k) => k >= 0);
    assert.ok(torches.length >= 10, `広場 2 か所の四隅と、扉の両脇の松明: ${torches.length}`);
    for (const f of foes) {
        assert.ok(enemies[f.type], f.type); assert.equal(enemies[f.type].boss ?? false, false, `${f.type}: ボスではない`);
        assert.equal(solid[f.k], 0); assert.equal(floor[f.k], 'm', `${f.id} ${f.x},${f.z}: 道の上`);
        assert.ok(Math.min(f.x, f.z, 63 - f.x, 63 - f.z) >= 3, `${f.id} ${f.x},${f.z}: 継ぎ目に近い`);
    }
    for (const [id, m] of Object.entries(maps)) if (m.foes) assert.ok(['w_02_09', 'w_02_10', 'w_02_11'].includes(id), `${id}: 山道の外に敵はいない`);
});

test('敵を置く: ランクへ引き上げ、待ち伏せは姿を隠す。ふつうの置き方では隠れない', async () => {
    const { GameEngine } = await import(path.join(copyGameModules('deeppass-'), 'game.js'));
    const g = Object.create(GameEngine.prototype);
    Object.assign(g, { enemyDefinitions: enemies, textures: new Proxy({}, { get: () => ({}) }), monsters: [], scene: { add() {} }, heightStep: 0.5, heightLevelAtTile: () => 20, attachMonsterHooks() {}, applyEnemyVariant() {}, deepDefs: D('deepDungeons.json'), currentMapId: 'w_02_09', mapData: {} });
    g.placeEnemy('arch_demon', 3, 5, 4, { rank: 10, ambush: true }); g.placeEnemy('arch_demon', 3, 5, 4);
    const [a, b] = g.monsters;
    assert.deepEqual([a.x, a.z, a.floorY], [22, 14, 10]);
    assert.ok(a.ambushHidden && a.cloaked); assert.ok(!b.ambushHidden);
    assert.equal(a.stats.level, 99); assert.ok(a.maxHp > b.maxHp); assert.equal(a.name, b.name);
});
