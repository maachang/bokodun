// 弾の魔法と、近接の武器の、毎秒ダメージのつり合い（docs/character-spec.md 8.2c「弾の魔法の間隔」。数値は仮）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const J = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f + '.json'), 'utf-8'));
const R = await import(path.join(process.cwd(), 'public/js/game/rules.js'));
const items = J('items'), spells = J('magic').spells, weapons = J('equipment').weapons, cls = J('weaponClasses'), hero = J('trialHero').jobs;
const table = J('damageTable'), defs = { combat: J('combat'), table: table.table, jobs: J('jobs').jobs };
const LV = 80, W = (id) => weapons.find((w) => w.id === id), roll = (w) => (w.dice.n * (w.dice.m + 1)) / 2;

// ミス・クリティカルは入れない、おおよその値（両方とも、期待値で比べる）
const melee = (id) => { const w = W(id), wt = Math.min(w.weight[1], R.equipWeightLimit(defs, hero.knight.abilities.str, w.blunt)); return R.diceExpected(w.dice, (v) => R.tableValue(defs, wt, v + R.levelBonus(defs, LV, defs.jobs.knight))) / cls[w.weaponClass].cooldown; };
const magic = (id, rod) => { const s = spells[id], r = W(rod); return R.diceExpected(s.dice, (v) => R.tableValue(defs, s.weight, Math.round(v + R.magicBonus(defs, LV, defs.jobs.wizard) + roll(r)))) / (items[id].cooldown * cls[r.weaponClass].cooldownScale); };

test('弾の魔法は、Lv80 で、ナイトの剣より大きくは強くならない（スタッフ 1.5 倍・ワンド 2 倍まで）', () => {
    const base = melee('long_sword');
    for (const [id, s] of Object.entries(spells)) {
        if (s.kind !== 'attack' || s.usable === false || items[id]?.type !== 'fireball') continue;
        const a = magic(id, 'magic_staff') / base, b = magic(id, 'wand') / base;
        assert.ok(a > 0.5 && a <= 1.5, `${id} スタッフ: ${a.toFixed(2)} 倍`);
        assert.ok(b > 0.5 && b <= 2, `${id} ワンド: ${b.toFixed(2)} 倍`);
    }
});

test('MP の自然回復は、レベルで上がり、弾の魔法の連射には追いつかない（連射すると、MP が切れる）', () => {
    const races = J('races'), D = { ...defs, races: races.races ?? races }, ab = hero.wizard.abilities;
    for (const [lv, job] of [[1, 'sorcerer'], [20, 'sorcerer'], [50, 'wizard'], [80, 'wizard'], [99, 'wizard']]) {
        const rg = R.mpRegen(D, lv), jd = D.jobs[job], mp = R.maxHpMp(D, 'human', ab, lv, jd).mp;
        assert.ok(rg > (lv > 1 ? R.mpRegen(D, lv - 1) : 0), `Lv${lv}: レベルで上がる`);
        assert.ok(mp / rg >= 40 && mp / rg <= 120, `Lv${lv}: 空から満タンまで ${(mp / rg).toFixed(0)} 秒`);
        for (const id of ['magic_bolt', 'fire', 'thunder_bolt', 'air_cutter', 'ice_javelin']) assert.ok(R.magicCost(D, spells[id], ab.intel, lv, jd) / items[id].cooldown > rg, `Lv${lv} ${id}: 連射すると減る`);
    }
});
