import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

async function load() {
    const dir = copyGameModules('batch-');
    return { ...(await import(path.join(dir, 'game.js'))), ...(await import(path.join(dir, 'game', 'spriteBatch.js'))), THREE: await import(path.join(dir, 'three.module.js')) };
}

test('草木のまとめ描き: 続いている板は 1 命令。間に別の半透明の物が入る所と、画像の組が変わる所で分ける', async () => {
    const { splitRuns } = await load();
    const it = (z, set = 0) => ({ z, set });
    assert.deepEqual(splitRuns([], [0.5]), []);
    assert.deepEqual(splitRuns([it(0.9), it(0.8), it(0.7)], []), [[0, 3]]);
    assert.deepEqual(splitRuns([it(0.9), it(0.8), it(0.7)], [0.95, 0.85, 0.82, 0.1]), [[0, 1], [1, 3]], '手前・奥の物では分けない。同じ間に 2 つあっても 1 回だけ');
    assert.deepEqual(splitRuns([it(0.9), it(0.8, 1), it(0.7, 1), it(0.6)], []), [[0, 1], [1, 3], [3, 4]]);
});

test('草木のまとめ描き: 描く順は、three.js の奥から手前の順と同じ。人は、奥の草と手前の草の間に入る。隠した板・視界の外の板は描かない', async () => {
    const { GameEngine, THREE } = await load();
    const g = Object.create(GameEngine.prototype);
    const grass = new THREE.SpriteMaterial({ map: new THREE.Texture() }), leaf = new THREE.Texture();
    const far = new THREE.SpriteMaterial({ map: leaf, transparent: false, alphaTest: 0.4 }), near = new THREE.SpriteMaterial({ map: leaf, alphaTest: 0.05 });
    const put = (m, z, x = 0) => { const s = new THREE.Sprite(m); s.center.set(0.5, 0); s.position.set(x, 0, z); s.updateMatrix(); s.matrixAutoUpdate = false; return s; };
    Object.assign(g, { scene: new THREE.Scene(), player: { x: 0, z: 0 } });
    g.cullSprites = [put(grass, -5), put(grass, -20), put(grass, -10), put(grass, 30), put(grass, -12)];
    g.treeSprites = [{ sprite: put(near, -15), near, far, vis: true }, { sprite: put(far, -45), near, far, vis: true }];
    g.scene.add(...g.cullSprites, ...g.treeSprites.map(t => t.sprite));
    g.buildCullChunks();
    g.cullSprites[4].visible = false;
    const npc = new THREE.Sprite(new THREE.SpriteMaterial()); npc.position.set(0, 0, -8); g.scene.add(npc);
    const cam = new THREE.PerspectiveCamera(65, 4 / 3, 0.1, 100);
    const draw = () => { g.scene.updateMatrixWorld(); cam.updateMatrixWorld(); g.scene.onBeforeRender(null, g.scene, cam); return g.spriteBatch.meshes.filter(m => m.visible); };
    // 描く範囲の番号から、板の位置（z）を読む
    const zs = (m) => { const { start, count } = m.geometry.drawRange, a = m.geometry.index.array, p = m.geometry.attributes.position, out = []; for (let i = start; i < start + count; i += 6) out.push(p.getZ(a[i])); return out; };
    const m = draw();
    assert.ok(![...g.cullSprites, ...g.treeSprites.map(t => t.sprite)].some(s => s.parent), '1 枚ずつの板は、シーンに残らない');
    assert.deepEqual(m.map(zs), [[-45], [-20, -15, -10], [-5]]);
    assert.equal(m[0].material.transparent, false, '遠い木は、切り抜き');
    assert.ok(m[1].material.transparent && m[2].material.transparent);
    assert.equal(m[1].geometry.boundingSphere.center.z, -20, '並べ替えの基準は、その組のいちばん奥の板');
    npc.visible = false;
    assert.deepEqual(draw().map(zs), [[-45], [-20, -15, -10, -5]], '人がいなければ、1 命令');
    // マップを替えると、前のマップの板は残らない
    const old = g.spriteBatch.meshes.slice();
    g.cullSprites = []; g.treeSprites = [];
    g.buildCullChunks();
    assert.ok(old.length && old.every(o => !o.parent));
    assert.deepEqual(draw(), []);
});
