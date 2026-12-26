import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => JSON.parse(fs.readFileSync(`public/data/${f}.json`, 'utf-8'));
const E = read('enemies'), M = read('materials'), D = read('deepDungeons'), R = read('enemyRanks');
const NEW = { ancient_guardian: 9, hellhound: 9, wraith: 9, behemoth: 10, demon_general: 10, grim_reaper: 10 };
const mod = async (f) => import(path.join(copyGameModules('top-'), f));

test('SS・SSS の専用の敵 6 体: 絵・ランク・HP・落とす素材（落下画像つき）がそろっている', () => {
    for (const [id, rank] of Object.entries(NEW)) {
        const e = E[id];
        assert.equal(e.rank, rank, id); assert.equal(e.boss, false, id); assert.equal(e.chestRank, 'gold', id);
        assert.ok(e.abilities.length <= 2, `${id}: 通常の敵の能力は 2 つまで`);
        assert.equal(e.stats.hp, Math.round(R.ranks[rank].hp * R.families[e.family].hp), id);
        const b = fs.readFileSync(`public/images/enemies/${e.imageFile}`);
        const ratio = b.readUInt32BE(16) / b.readUInt32BE(20);
        assert.ok(Math.abs(e.scale[0] / e.scale[1] - ratio) < 0.01, `${id}: 絵の縦横比と、表示の縦横比が同じ`);
        const d = M.drops[id];
        for (const m of [d.material, ...d.extra.map(x => x.id)]) assert.ok(M.materials[m] && fs.existsSync(`public/images/drop/${m}.png`), `${id}: ${m}`);
    }
});

test('SS・SSS の専用の敵 6 体: 草案どおりの動きになる', async () => {
    const { deriveProfile } = await mod('enemyBehavior.js');
    const p = Object.fromEntries(Object.keys(NEW).map(id => [id, deriveProfile(E[id])]));
    assert.ok(p.ancient_guardian.guard && p.ancient_guardian.knockback && !p.ancient_guardian.charge);
    assert.equal(p.hellhound.aiType, 'pack_chase'); assert.ok(p.hellhound.pack && p.hellhound.inflict.some(i => i.type === 'burn'));
    assert.ok(p.wraith.blink && p.wraith.inflict.some(i => i.type === 'silence'));
    assert.equal(p.behemoth.aiType, 'charge_dash'); assert.ok(p.behemoth.charge.vulnerable > 1, 'よけると、隙ができる'); assert.ok(p.behemoth.knockback);
    assert.ok(p.demon_general.slam && p.demon_general.enrage && !p.demon_general.summon);
    assert.ok(p.grim_reaper.blink && p.grim_reaper.lifesteal > 0);
});

test('最終ダンジョン: 11〜19 階は SS、21〜29 階は SSS の専用の敵が、型ごとに出る。引き上げの対象にならず、名前に「深層の」が付かない', async () => {
    const F = await mod('game/floorGen.js');
    const { deepFloorSpec, deepDungeonMethods } = await mod('game/deepDungeon.js');
    const want = { final_15: { hall: 'ancient_guardian', maze: 'hellhound', dark: 'wraith' }, final_25: { hall: 'behemoth', maze: 'demon_general', dark: 'grim_reaper' } };
    for (const [floor, kinds] of Object.entries(want)) for (const [kind, id] of Object.entries(kinds)) {
        const key = `deep_${floor}`;
        let n = 0;
        for (let seed = 1; seed <= 6; seed++) n += JSON.stringify(F.generateFloor(seed * 7919, { ...deepFloorSpec(D, key), kind })).split(`"${id}"`).length - 1;
        assert.ok(n > 0, `${floor} ${kind}: ${id}`);
    }
    for (const [id, rank] of Object.entries(NEW)) {
        const m = { type: id, isBoss: false, maxHp: 100, hp: 100, exp: 10, name: E[id].name, stats: { level: 1 } };
        const g = { ...deepDungeonMethods, deepDefs: D, enemyDefinitions: E, currentMapId: rank === 9 ? 'deep_final_15' : 'deep_final_25', mapData: { enemyRank: rank } };
        assert.equal(g.applyDeepRank(m), false, id); assert.equal(m.name, E[id].name);
    }
});
