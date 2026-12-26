import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

async function load() {
    const dir = copyGameModules('tint-');
    return { ...(await import(path.join(dir, 'game.js'))), ...(await import(path.join(dir, 'game', 'groundTint.js'))), THREE: await import(path.join(dir, 'three.module.js')) };
}

test('地面の明るさ: 高さごとに明るさが違う地面は、画像ごとに 1 つにまとまり、明るさは頂点の色に残る（1.0 を超える明るさも）', async () => {
    const { GameEngine, THREE, markGroundTint } = await load();
    const g = Object.create(GameEngine.prototype);
    g.scene = new THREE.Scene();
    const snow = new THREE.Texture(), ice = new THREE.Texture();
    const tile = (map, k, x) => {
        const m = markGroundTint(new THREE.MeshLambertMaterial({ map })).clone();   // clone しても、目印は残る
        m.color.setScalar(k);
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), m);
        mesh.position.set(x, 0, 0); g.addStatic(mesh);
    };
    [0.6, 0.8, 1.0, 1.2].forEach((k, i) => tile(snow, k, i * 4));
    tile(ice, 0.7, 50);
    g.mergeStaticMeshes();
    const meshes = g.scene.children.filter(o => o.isMesh);
    assert.equal(meshes.length, 2, '雪 1 つ・氷 1 つ');
    const m = meshes.find(o => o.material.map === snow);
    assert.equal(m.material.vertexColors, true);
    assert.deepEqual(m.material.color.toArray(), [1, 1, 1], '材質の色は白（明るさが二重に掛からない）');
    const { position, color } = m.geometry.attributes;
    assert.equal(color.count, position.count);
    const got = [...new Set([...color.array].map(v => +v.toFixed(3)))].sort();
    assert.deepEqual(got, [0.6, 0.8, 1, 1.2]);
    for (let i = 0; i < 4; i++) assert.ok(Math.abs(color.getX(i * 6) - [0.6, 0.8, 1.0, 1.2][i]) < 1e-6, `板 ${i} の明るさ`);
});

test('地面の明るさ: 隣のマップの地面も、画像ごとに 1 つ。頂点の番号がずれず、目印のない材質（水・橋など）はそのまま', async () => {
    const { GameEngine, THREE, markGroundTint } = await load();
    const g = Object.create(GameEngine.prototype);
    const map = new THREE.Texture();
    Object.assign(g, { scene: new THREE.Scene(), textures: {}, waterMeshes: [], heightStep: 1, heightMap: [[0, 4]], world: { grid: [['w']] } });
    const base = markGroundTint(new THREE.MeshLambertMaterial({ map }));
    const n = g.neighborContext('w', 2, 1, 4, { heightTint: [0.5, 0.9] }, () => base);
    n.flat(n.matFor(n.topMats, 0, 1, 'snow'), 0, 0, 0);
    n.flat(n.waterMats.deep, 40, 0, 0);
    n.flat(n.matFor(n.topMats, 4, 1, 'snow'), 20, 4, 0);
    g.flushNeighborGroups(n);
    const meshes = g.scene.children;
    assert.equal(meshes.length, 2, '地面 1 つ・水 1 つ');
    const water = meshes.find(m => m.material === n.waterMats.deep), land = meshes.find(m => m !== water);
    assert.ok(water && !water.geometry.attributes.color, '水は、材質もそのまま');
    assert.deepEqual(g.waterMeshes, [water]);
    assert.equal(land.material.vertexColors, true);
    assert.deepEqual([...land.geometry.index.array], [0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5]);
    assert.equal(land.geometry.attributes.position.getX(4), 18, '2 枚目の番号は、2 枚目の頂点を指す');
    assert.deepEqual([0, 3, 4, 7].map(i => +land.geometry.attributes.color.getX(i).toFixed(3)), [0.5, 0.5, 0.9, 0.9]);
});
