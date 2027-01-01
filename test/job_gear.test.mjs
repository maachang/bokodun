// 職業ごとの装備の条件（public/js/game/jobGear.js・combat.json の jobGear・jobs.json の gearStyle）。docs/character-spec.md
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const combat = D('combat.json'), jobs = D('jobs.json').jobs, equipment = D('equipment.json'), player = D('player.json'), classes = D('weaponClasses.json');
const dir = copyGameModules('jobgear-'), { GameEngine } = await import(path.join(dir, 'game.js'));
const items = { ...D('items.json'), ...Object.fromEntries(equipment.weapons.map((w) => [w.id, { ...w, kind: 'weapon', weightRange: w.weight }])) };
function mk(job, str = 14) {
    const g = Object.assign(Object.create(GameEngine.prototype), { items, weaponClasses: classes, popups: [], addPopup(t) { this.popups.push(t); }, updateEquipHud() {}, updateUI() {} });
    g.player = { hp: 1, mp: 1, stamina: 1, buffs: {}, status: {}, stock: [...player.stock], selMelee: player.selMelee, selFocus: null, selMagic: null };
    g.setRules(combat, D('damageTable.json').table, jobs, D('races.json').races); g.setGearDefs(equipment);
    g.applyCharacterDef({ ...player, abilities: { ...player.abilities, str }, jobs: { primary: job, levels: { [job]: 1 } } });
    return g;
}
const rate = (job, id, w) => { const g = mk(job); g.player.equip = { armor: null, helm: null, shield: null }; const a = g.jobAttack(items[id], w ?? g.defaultBuyWeight(id)); return [a.rate, a.critBlunt]; };

test('攻撃の倍率: 決定の表のとおり。表にない職業は、そのまま', () => {
    for (const j of ['fighter', 'knight', 'spellsword', 'paladin']) assert.deepEqual(rate(j, 'claymore'), [1, false], j);
    for (const j of ['thief', 'assassin', 'ninja']) { assert.deepEqual(rate(j, 'dagger', 7), [1, false], j); assert.deepEqual(rate(j, 'dagger', 8), [0.5, true], j); }
    for (const j of ['sorcerer', 'wizard']) { assert.deepEqual(rate(j, 'magic_staff'), [1, false]); assert.deepEqual(rate(j, 'quarter_staff'), [1, false]); assert.deepEqual(rate(j, 'mace'), [0.25, true]); assert.deepEqual(rate(j, 'short_bow'), [0.25, true]); }
    for (const j of ['priest', 'bishop']) { assert.deepEqual(rate(j, 'mace'), [1, false]); assert.deepEqual(rate(j, 'long_sword'), [0.5, false]); }
    assert.deepEqual([rate('mystic', 'mace'), rate('mystic', 'magic_staff'), rate('mystic', 'dagger')], [[1, false], [1, false], [0.5, false]]);
});

test('シーフ系: 盾か金属の防具を着けると外れる。革・布なら外れない', () => {
    const g = mk('thief'); g.player.owned = { ...g.player.owned, dagger: 7 };
    const a = () => g.jobAttack(items.dagger).rate;
    assert.equal(a(), 1); g.player.equip.shield = 'buckler'; assert.equal(a(), 0.5); g.player.equip.shield = null; g.player.equip.helm = 'iron_helm'; assert.equal(a(), 0.5); g.player.equip.helm = 'leather_cap'; assert.equal(a(), 1);
});

test('ダメージとクリティカル率に効く。ミスは 0 のまま、当たれば 1 は通る', () => {
    const avg = (job) => { const g = mk(job); let n = 0, c = 0; for (let i = 0; i < 6000; i++) { const r = g.rollWeaponAttack(items.long_sword, { noMiss: true }); assert.ok(r.damage >= 1); n += r.damage; if (r.kind === 'crit') c++; } return [n / 6000, c / 6000]; };
    const [f, fc] = avg('fighter'), [p] = avg('priest'), [s, sc] = avg('sorcerer');
    assert.ok(p / f > 0.35 && p / f < 0.6, `${p / f}`); assert.ok(s / f < 0.35, `${s / f}`); assert.ok(fc > 0.06 && sc < 0.03, `${fc} ${sc}`);
});

test('ソーサラー系は、盾と、布でない鎧を着けられない。職業を変えると外れ、持ち物には残る', () => {
    const g = mk('sorcerer'); g.player.owned = { ...g.player.owned, buckler: 5, robe: 6 };
    assert.equal(g.equipGear('shield', 'buckler'), false); assert.match(g.popups.at(-1), /盾/); assert.equal(g.equipGear('armor', 'leather_armor'), false); assert.equal(g.equipGear('armor', 'robe'), true);
    const t = mk('fighter'); t.player.jobs.levels.sorcerer = 1; assert.equal(t.player.equip.armor, 'leather_armor');
    const r = t.setPrimaryJob('sorcerer'); assert.match(r.message, /レザーアーマーを外しました/); assert.equal(t.player.equip.armor, null); assert.equal(t.player.equip.helm, 'leather_cap'); assert.ok(t.isOwned('leather_armor'));
});

test('杖で殴る: 杖を選んだソーサラー系は杖。ミスティックは、鈍器を持っていれば鈍器。ほかの職業は、手の武器のまま', () => {
    const bump = (job, melee, focus = 'magic_staff') => { const g = mk(job); g.player.selMelee = g.player.stock.indexOf(melee); g.player.selFocus = focus && g.player.stock.indexOf(focus); return g.getBumpWeapon().id; };
    assert.equal(bump('sorcerer', 'long_sword'), 'magic_staff'); assert.equal(bump('sorcerer', 'long_sword', null), 'long_sword');
    assert.equal(bump('mystic', 'mace'), 'mace'); assert.equal(bump('mystic', 'dagger'), 'magic_staff'); assert.equal(bump('priest', 'long_sword'), 'long_sword'); assert.equal(bump('fighter', 'long_sword'), 'long_sword');
    for (const c of Object.values(classes).filter((x) => x.attack === 'cast')) assert.ok(c.bump.cooldown > 0 && c.bump.range > 0 && c.bump.effect);
});

test('作ったばかりの冒険者: どの職業・筋力でも、条件に合う装備で始まる', () => {
    for (const job of ['fighter', 'thief', 'sorcerer', 'priest']) for (const str of [3, 6, 10, 14, 20]) {
        const g = mk(job, str); g.fitStartGear(); const w = g.getBumpWeapon();
        if (str >= 6) assert.equal(g.jobAttack(w).rate, 1, `${job} 筋力${str} ${w.id}`);
        assert.ok(g.canCarry(w), `${job} 筋力${str} ${w.id} は持てる`); for (const k of ['armor', 'helm', 'shield']) assert.equal(g.jobGearBlock(k, g.gearDef(k, g.player.equip[k]) ?? { category: '布' }) && g.player.equip[k], k === 'shield' && job === 'sorcerer' ? null : '', `${job} ${k}`);
    }
});

test('もらう武器・武器屋で最初に出る重さ: シーフ系の武器だけ、得意な重さまで軽くする', () => {
    const w = (job, id, str) => mk(job, str).jobBuyWeight(id);
    assert.deepEqual([w('thief', 'dagger'), w('ninja', 'short_sword'), w('assassin', 'dagger', 20)], [7, 7, 8]);
    assert.equal(w('thief', 'claymore'), items.claymore.weight[0], '軽くしても重すぎれば、いちばん軽い重さ');
    for (const id of ['leather_armor', 'iron_helm']) assert.equal(w('thief', id), mk('thief').defaultBuyWeight(id), '防具は変えない');
    for (const job of ['fighter', 'sorcerer', 'priest', 'mystic']) for (const id of ['dagger', 'long_sword', 'mace']) assert.equal(w(job, id), mk(job).defaultBuyWeight(id), `${job} ${id}`);
    const g = mk('thief'); g.player.owned = {}; assert.match(g.takeGear('short_sword'), /重さ 7/); assert.equal(g.player.owned.short_sword, 7);
    assert.equal(g.jobAttack(items.short_sword).rate, 1);
    const gold = g.player.gold; g.takeGear('short_sword'); assert.equal(g.player.gold - gold, g.equipSellBase('short_sword', g.defaultBuyWeight('short_sword')), '持っているときの金額は、変えない');
});
