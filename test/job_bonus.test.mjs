// 上位職の上乗せ（jobs.json の attackRate など。docs/character-spec.md「上位職の上乗せ」）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const combat = D('combat.json'), jobs = D('jobs.json').jobs, equipment = D('equipment.json'), player = D('player.json'), magic = D('magic.json').spells;
const dir = copyGameModules('jobbonus-'), { GameEngine } = await import(path.join(dir, 'game.js')), R = await import(path.join(dir, 'game/rules.js'));
const items = { ...D('items.json'), ...Object.fromEntries(equipment.weapons.map((w) => [w.id, { ...w, kind: 'weapon', weightRange: w.weight }])) };
const KEYS = ['attackRate', 'defenseRate', 'critBonus', 'spellRate', 'healRate', 'spellCostRate'];
const spell = (id) => ({ ...magic[id], id, magicKind: magic[id].kind });
// bare: 上乗せだけを抜いた、同じ職業（比べる相手）
function mk(job, bare = false) {
    const J = bare ? { ...jobs, [job]: Object.fromEntries(Object.entries(jobs[job]).filter(([k]) => !KEYS.includes(k))) } : jobs;
    const g = Object.assign(Object.create(GameEngine.prototype), { items, weaponClasses: D('weaponClasses.json'), addPopup() {}, updateEquipHud() {}, updateUI() {} });
    g.player = { hp: 1, mp: 1, stamina: 1, buffs: {}, status: {}, stock: [...player.stock], selMelee: player.selMelee, selFocus: null, selMagic: null };
    g.setRules(combat, D('damageTable.json').table, J, D('races.json').races); g.setGearDefs(equipment);
    g.applyCharacterDef({ ...player, jobs: { primary: job, levels: { [job]: 50 } } });
    return g;
}
const mean = (f, n = 8000) => { let s = 0; for (let i = 0; i < n; i++) s += f(); return s / n; };
const near = (a, b, m, e = 0.06) => assert.ok(Math.abs(a - b) < e, `${m}: ${a.toFixed(3)}（期待 ${b}）`);

test('データ: 決定の表のとおり。基本職と、ほかの職業には付かない', () => {
    const want = { knight: [1.2, 1.2], assassin: [, , 5], wizard: [, , , 1.2, , 0.8], bishop: [, , , , 1.2, 0.8], spellsword: [1.2, 1.2], paladin: [1.2, 1.2], ninja: [1.2, , 10], mystic: [, , , 1.2, 1.2, 0.8] };
    for (const [id, j] of Object.entries(jobs)) KEYS.forEach((k, i) => assert.equal(j[k], want[id]?.[i], `${id} ${k}`));
});

test('武器の攻撃: ナイト・魔法戦士・パラディン・ニンジャは 1.2 倍。ウィザードは変わらない。ミスは 0 のまま', () => {
    for (const [job, w, r] of [['knight', 'long_sword', 1.2], ['spellsword', 'long_sword', 1.2], ['paladin', 'mace', 1.2], ['wizard', 'magic_staff', 1]]) {
        const a = mk(job), b = mk(job, true), m = (g) => mean(() => g.rollWeaponAttack(items[w], { noMiss: true, noCrit: true }).damage);
        near(m(a) / m(b), r, job, 0.04);
    }
    const g = mk('ninja'); g.player.owned = { ...g.player.owned, dagger: 7 }; for (let i = 0; i < 3000; i++) { const x = g.rollWeaponAttack(items.dagger); if (x.kind === 'miss') assert.equal(x.damage, 0); }
});

test('クリティカル率: 軽い武器のときだけ、アサシン +5・ニンジャ +10。重い武器・鈍器は変わらない', () => {
    const rate = (job, bare, w, kg) => { const g = mk(job, bare); return R.critRate(g.rules, g.rules.jobs[job], items[w], kg, 14, 0.5, 50); };
    for (const [job, n] of [['assassin', 5], ['ninja', 10], ['thief', 0]]) { assert.equal(Math.round(rate(job, false, 'dagger', 7) - rate(job, true, 'dagger', 7)), n); assert.equal(rate(job, false, 'dagger', 8), rate(job, true, 'dagger', 8)); assert.equal(rate(job, false, 'mace', 7), rate(job, true, 'mace', 7)); }
});

test('魔法: ウィザードは攻撃魔法だけ、ビショップは回復魔法だけ、ミスティックは両方が 1.2 倍。消費 MP は全部の魔法が 0.8 倍で、最低 1', () => {
    for (const [job, atk, heal, cost] of [['wizard', 1.2, 1, 0.8], ['bishop', 1, 1.2, 0.8], ['mystic', 1.2, 1.2, 0.8], ['spellsword', 1, 1, 1], ['sorcerer', 1, 1, 1]]) {
        const a = mk(job), b = mk(job, true), m = (g, s) => mean(() => g.rollSpellPower(s));
        near(m(a, spell('fire')) / m(b, spell('fire')), atk, `${job} 攻撃`, 0.03); near(m(a, spell('high_heal')) / m(b, spell('high_heal')), heal, `${job} 回復`, 0.03);
        for (const id of Object.keys(magic)) { const s = spell(id), c = b.spellCost(s); assert.equal(a.spellCost(s), cost === 1 ? c : Math.max(1, Math.round(c * cost)), `${job} ${id}`); }
    }
});

test('防御と説明: 防御は 1.2 倍（パラディンは 1.1 倍から置き換え）。基本職の説明は空', () => {
    const parts = [{ kind: 'armor', weight: 14, dice: { n: 1, m: 6, k: 2 } }], m = (j) => mean(() => R.rollDefense(mk0.rules, parts, j).defense), mk0 = mk('fighter');
    for (const j of ['knight', 'spellsword', 'paladin']) near(m(jobs[j]) / m(null), 1.2, j, 0.05);
    assert.equal(mk0.jobBonusText(), ''); assert.equal(mk('knight').jobBonusText(), '武器の攻撃 1.2 倍・防御 1.2 倍'); assert.match(mk('ninja').jobBonusText(), /クリティカル率 \+10/); assert.equal(mk('mystic').jobBonusText(), '攻撃魔法 1.2 倍・回復魔法 1.2 倍・消費MP 0.8 倍');
});
