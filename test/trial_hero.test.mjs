// お試しの冒険者（public/js/game/trialHero.js。開発用）: セーブに残らない・元の冒険者が完全に戻る
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const dir = copyGameModules('trial-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const { maxAbility } = await import(path.join(dir, 'game/rules.js'));
const T = D('trialHero.json'), jobs = D('jobs.json').jobs, playerDef = D('player.json');

function engine() {
    const g = Object.create(GameEngine.prototype);
    Object.assign(g, { player: { x: 22, z: 10, angle: 1, hp: 1, mp: 1, stamina: 1, status: {}, gold: 0, stock: [...playerDef.stock], selMelee: 0, selFocus: null, selMagic: 5 }, trialDefs: T, deepDefs: D('deepDungeons.json'), currentTileSize: 4, currentMapId: 'town', mapParams: { shop: 'x' },
        nav: { busy: false, stack: [{ mapId: 'w_02_13', spawn: { x: 1, z: 2 } }] }, questDefs: D('quests.json'), items: buildItems(D('items.json'), D('equipment.json'), D('magic.json')), weaponClasses: D('weaponClasses.json'), posts: 0, loads: [],
        addPopup() {}, updateEquipHud() {}, updateUI() {}, loadDeepDefs: async () => {}, async loadMap(...a) { this.loads.push(a); }, async postAuthed() { this.posts++; return { rev: 2 }; } });
    g.setRules(D('combat.json'), D('damageTable.json').table, jobs, D('races.json').races, 99); g.setGearDefs(D('equipment.json')); g.applyCharacterDef(playerDef); g.recomputeStats(true);
    return g;
}

test('データ: 上位の戦闘職が全部あり、能力値は人間の範囲で、合計は初期の冒険者と同じ', () => {
    assert.deepEqual(Object.keys(T.jobs).sort(), Object.keys(jobs).filter((k) => jobs[k].type === 'combat' && jobs[k].tier === 'high').sort());
    const g = engine(), sum = (a) => Object.values(a).reduce((x, y) => x + y, 0);
    for (const [id, J] of Object.entries(T.jobs)) {
        assert.equal(sum(J.abilities), sum(playerDef.abilities), id);
        for (const [k, v] of Object.entries(J.abilities)) assert.ok(v <= maxAbility(g.rules, 'human', k), `${id} ${k}`);
    }
});

test('どの職業も、データのとおりの装備・武器・魔法・薬がそろい、重さの限界を超えない', async () => {
    for (const [id, J] of Object.entries(T.jobs)) {
        const g = engine(), r = await g.startTrial(id), p = g.player;
        assert.equal(r.ok, true); assert.equal(p.job, id); assert.equal(p.level, T.level); assert.equal(p.hp, p.maxHp); assert.equal(p.mp, p.maxMp);
        assert.deepEqual(p.equip, { armor: null, helm: null, shield: null, accessory: null, ...J.equip }, id);
        assert.deepEqual(p.stock.filter(Boolean), J.stock, id); assert.equal(g.getMeleeItem().id, J.melee);
        assert.equal(g.getFocusItem()?.id, J.focus); assert.equal(g.getMagicItem()?.id, J.magic, id);
        assert.deepEqual(p.inventory, { ...T.inventory, ...J.inventory }); assert.ok(g.loadRatio() <= 1, `${id} ${g.loadRatio()}`);
        assert.equal(g.conquestView().left.length, 0, '封印は解けている');
    }
});

test('お試し中はセーブできず、戻すと、元の冒険者・場所・落とし物・宝箱の記録が、完全に戻る', async () => {
    const g = engine(), p = g.player;
    Object.assign(p, { gold: 321, hp: 20, mp: 9, inventory: { herb: 3 }, magics: [...p.magics, 'heal'] });
    g.characterName = 'テスト'; g.quest = { current: null, done: [], events: ['clear_cave'] }; g.guildLastId = 'guild_adv_k'; g.gameTime = 5000; g.dropStore = { town: [{ id: 'herb' }] }; g.deepTrip = { key: 'k', floors: {} };
    const before = structuredClone(g.buildSaveData()), store = g.dropStore;
    await g.startTrial('knight'); await g.startTrial('wizard');   // 替えても、控えは最初のまま
    assert.equal((await g.saveCharacter()).ok, false); assert.equal((await g.saveAtGuild()).ok, false); assert.equal(g.posts, 0);
    p.gold = 9; g.quest.events.push('clear_final_30', 'ending'); g.guildBox().items.key = 5; g.dropStore.w_00_00 = [{ id: 'key' }]; g.deepTrip = null; g.currentMapId = 'final_30'; g.nav.stack = []; g.gameTime = 9999; p.status = { poison: { t: 5 } };
    g.chests = [{ enemyDrop: true }, { rank: 'x' }];
    assert.equal((await g.endTrial()).ok, true);
    assert.deepEqual(g.buildSaveData(), before);
    assert.equal(g.dropStore, store); assert.deepEqual(g.deepTrip, { key: 'k', floors: {} }); assert.deepEqual(p.status, {}); assert.equal(g.chests.length, 1);
    assert.deepEqual(g.loads, [['town', { keepStack: true, params: { shop: 'x' }, spawn: { x: 5, z: 2, angle: 1 } }]]); assert.equal(g.nav.stack.length, 1);
    assert.equal((await g.saveCharacter()).ok, true); assert.equal(g.posts, 1, '戻したあとは、セーブできる');
});

test('倒れている間・マップの読み込み中は、入れ替えも、戻すのも断る', async () => {
    const g = engine(); g.player.dying = true;
    assert.equal((await g.startTrial('knight')).ok, false); assert.equal(g.trial, undefined);
    g.player.dying = false; await g.startTrial('knight'); g.nav.busy = true;
    assert.equal((await g.endTrial()).ok, false); assert.ok(g.trial); assert.equal((await g.startTrial('ninja')).ok, false);
});
