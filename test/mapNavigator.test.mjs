import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const projectRoot = process.cwd();
async function loadNavigator() {
    // ブラウザ用の ES モジュール（.js）を、.mjs にコピーして読み込む
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nav-')), 'mapNavigator.mjs');
    fs.copyFileSync(path.join(projectRoot, 'public/js/mapNavigator.js'), tmp);
    return (await import(tmp)).MapNavigator;
}
async function loadStairsFacing() {
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nav-')), 'mapNavigator.mjs');
    fs.copyFileSync(path.join(projectRoot, 'public/js/mapNavigator.js'), tmp);
    return (await import(tmp)).stairsFacing;
}

const back = { x: 8, z: 1, angle: 3.14159 };

test('マップ移動: 建物に入ると戻る先を記録し、出口で、その場所へ戻る', async () => {
    const nav = new (await loadNavigator())();
    const enter = nav.plan('city', 'castle', { back, params: { shopId: 'x' } });
    assert.deepEqual(enter, { mapId: 'castle', opts: { keepStack: true, params: { shopId: 'x' } } });
    const exit = nav.plan('castle', '$back', {}, 'city');
    assert.deepEqual(exit, { mapId: 'city', opts: { keepStack: true, spawn: back } });
    assert.equal(nav.stack.length, 0);
});

test('マップ移動: 読み込み中（初めて開くマップ）に、毎フレーム呼ばれても、戻る先の記録は増えない（出口で別の場所へ飛ぶ不具合）', async () => {
    const nav = new (await loadNavigator())();
    assert.ok(nav.plan('city', 'castle', { back }));
    nav.busy = true;   // loadMap が読み込み中
    // 読み込み中、扉のマスの中にいるので、毎フレーム呼ばれる。このとき、currentMapId はすでに移動先
    for (let i = 0; i < 30; i++) assert.equal(nav.plan('castle', 'castle', { back }), null);
    nav.busy = false;
    assert.equal(nav.stack.length, 1, '記録は 1 件だけ');
    // 出口で、街の城門の前へ戻る（城の玉座の間へ戻らない）
    const exit = nav.plan('castle', '$back', {}, 'city');
    assert.equal(exit.mapId, 'city');
    assert.deepEqual(exit.opts.spawn, back);
});

test('マップ移動: 戻る先の記録がなければ、出口は fallback のマップへ。記録は消せる', async () => {
    const nav = new (await loadNavigator())();
    assert.deepEqual(nav.plan('castle', '$back', {}, 'city'), { mapId: 'city', opts: { keepStack: true, params: undefined, toDoor: true } });
    nav.plan('city', 'shop', { back });
    nav.clear();
    assert.equal(nav.stack.length, 0);
});

test('マップ移動: 階段（link.spawn）は、行き先での出現位置を指定し、戻る先の記録は増やさない', async () => {
    const nav = new (await loadNavigator())();
    const spawn = { x: 10, z: 2, angle: 3.14159 };
    const up = nav.plan('house', 'house_2f', { spawn });
    assert.deepEqual(up, { mapId: 'house_2f', opts: { keepStack: true, params: undefined, spawn } });
    assert.equal(nav.stack.length, 0);
});

test('階段の向き: dir の指定が優先。通れる隣が1つだけなら、その反対側。それ以外は北', async () => {
    const stairsFacing = await loadStairsFacing();
    const wall = (open) => (c, r) => !open.some(([oc, or]) => oc === c && or === r);   // open の座標だけ通れる
    // (5,5) の南（5,6）だけ通れる行き止まり → 北向き
    assert.equal(stairsFacing(wall([[5, 6]]), 5, 5), 'n');
    assert.equal(stairsFacing(wall([[5, 4]]), 5, 5), 's');
    assert.equal(stairsFacing(wall([[4, 5]]), 5, 5), 'e');
    assert.equal(stairsFacing(wall([[6, 5]]), 5, 5), 'w');
    assert.equal(stairsFacing(wall([[5, 6], [6, 5]]), 5, 5), 'n', '通れる隣が2つ以上なら北');
    assert.equal(stairsFacing(wall([[5, 6]]), 5, 5, 'e'), 'e', 'dir の指定が優先');
});

// GameEngine に組み込まれた動き: 読み込みの遅い（初めて開く）マップへの移動で、扉の中から毎フレーム enterMap が呼ばれても、1 回しか移動しない
async function loadEngine() {
    const dir = copyGameModules('navgame-');
    const { GameEngine } = await import(path.join(dir, 'game.js'));
    const { MapNavigator } = await import(path.join(dir, 'mapNavigator.js'));
    return { GameEngine, MapNavigator };
}

test('GameEngine: 初めて開くマップの読み込み中に enterMap が繰り返し呼ばれても、移動は 1 回で、出口は入った場所へ戻る', async () => {
    const { GameEngine, MapNavigator } = await loadEngine();
    const g = Object.create(GameEngine.prototype);
    g.nav = new MapNavigator();
    g.currentMapId = 'city';
    g.currentMapData = { nextMap: 'village' };
    const loads = [];
    let finishLoad = null;   // 読み込みの完了は、テスト側で明示的に行う（時間待ちにすると、負荷で結果が変わって不安定になる）
    g.loadMapBody = async (mapId, opts) => {   // 読み込みに時間がかかるマップ（loadMap は、読み込みの前に currentMapId を移動先へ変える）
        loads.push({ mapId, opts });
        g.currentMapId = mapId;
        await new Promise(r => { finishLoad = r; });
        g.currentMapData = { nextMap: 'city' };
    };
    for (let frame = 0; frame < 20; frame++) {
        g.enterMap('castle', { back });
        await new Promise(r => setTimeout(r, 1));
    }
    finishLoad();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(loads.length, 1, '移動は 1 回だけ');
    assert.equal(g.nav.stack.length, 1, '戻る先の記録は 1 件だけ');

    g.enterMap('$back', {});
    finishLoad();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(loads.length, 2);
    assert.equal(loads[1].mapId, 'city', '出口は、入った街へ戻る（城の玉座の間ではない）');
    assert.deepEqual(loads[1].opts.spawn, back);
    assert.equal(g.nav.busy, false, '読み込みが終わったら、次の移動を受け付ける');
});

test('GameEngine: 階段で1階と2階を行き来しても、戻る先の記録は増えず、建物の出口は、入った村へ戻る', async () => {
    const { GameEngine, MapNavigator } = await loadEngine();
    const readMap = (id) => JSON.parse(fs.readFileSync(path.join(projectRoot, `public/data/maps/${id}.json`), 'utf-8'));
    const house = readMap('village_chief_house'), house2f = readMap('village_chief_house_2f');
    const g = Object.create(GameEngine.prototype);
    g.nav = new MapNavigator();
    g.currentMapId = 'village';
    g.currentMapData = { nextMap: 'grassland' };
    const loads = [];
    g.loadMapBody = async (mapId, opts) => { loads.push({ mapId, opts }); g.currentMapId = mapId; g.currentMapData = mapId === 'village_chief_house' ? house : house2f; };
    const villageBack = { x: 11, z: 9, angle: 3.14159 };
    const go = async (nextMap, link) => { g.enterMap(nextMap, link); await new Promise(r => setTimeout(r, 5)); };
    await go('village_chief_house', { back: villageBack });                 // 村から村長の家へ
    const up = Object.values(house.links).find(l => l.nextMap === 'village_chief_house_2f'), down = Object.values(house2f.links).find(l => l.nextMap === 'village_chief_house');
    await go(up.nextMap, up);                                              // 階段で2階へ
    await go(down.nextMap, down);                                          // 階段で1階へ
    assert.equal(g.nav.stack.length, 1, '階段では、戻る先の記録は増えない');
    assert.deepEqual(loads[1].opts.spawn, up.spawn);
    assert.equal(loads[1].mapId, 'village_chief_house_2f');
    assert.deepEqual(loads[2].opts.spawn, down.spawn);
    assert.equal(loads[2].mapId, 'village_chief_house');
    await go('$back', {});                                                 // 出口で、村へ
    assert.equal(loads[3].mapId, 'village');
    assert.deepEqual(loads[3].opts.spawn, villageBack);
});

test('マップ移動: 入った記録がないギルド（ログイン後・復活後）から出ると、街の、そのギルドの扉の前に出る', async () => {
    const dir = copyGameModules('navdoor-');
    const { doorSpawn } = await import(path.join(dir, 'mapNavigator.js'));
    const { GameEngine } = await import(path.join(dir, 'game.js'));
    const read = (id) => JSON.parse(fs.readFileSync(path.join(projectRoot, `public/data/maps/${id}.json`), 'utf-8'));
    for (const c of 'abcdefghijk') {   // 国ごとのギルドすべてに、街の扉がある
        const town = read(read(`guild_adv_${c}`).nextMap), [key] = Object.entries(town.links).find(([, l]) => l.nextMap === `guild_adv_${c}`);
        const s = doorSpawn(town.links, `guild_adv_${c}`), [x, z] = key.split(',').map(Number);
        assert.equal(Math.abs(s.x - x) + Math.abs(s.z - z), 1, `guild_adv_${c}: 扉の隣のマス`);
    }
    assert.equal(doorSpawn({}, 'guild_adv_d'), null); assert.equal(doorSpawn(undefined, 'guild_adv_d'), null);
    const town = read('town_d'), place = (opts, from) => {
        const g = Object.create(GameEngine.prototype);
        g.player = { knockback: { set() {} } }; g.heightLevelAt = () => 0;
        try { g.placePlayer(opts, from, 'town_d', town, 4); } catch { /* 位置を決めたあとの、画面の処理は、ここでは見ない */ }
        return [(g.player.x - 2) / 4, (g.player.z - 2) / 4];
    };
    assert.deepEqual(place({ toDoor: true }, 'guild_adv_d'), [13, 13], '扉の前');
    assert.deepEqual(place({}, 'guild_adv_d'), [town.spawn.x, town.spawn.z], '出口以外の移動は、これまでどおり');
    assert.deepEqual(place({ toDoor: true }, 'no_such'), [town.spawn.x, town.spawn.z], '扉がなければ、街の開始位置');
    assert.deepEqual(place({ toDoor: true, spawn: { x: 3, z: 4 } }, 'guild_adv_d'), [3, 4], '記録があれば、そちらが優先');
});
