// 非戦闘職の効果: セージ・商人・レンジャー（public/js/game/supportJobs.js・combat.json の supportJobs。docs/character-spec.md「非戦闘職」）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const combat = D('combat.json'), jobs = D('jobs.json').jobs, player = D('player.json'), quests = D('quests.json'), shops = D('shops.json');
const dir = copyGameModules('support-'), { GameEngine } = await import(path.join(dir, 'game.js')), { monsterSenses, ...rest } = await import(path.join(dir, 'monster/monsterSenses.js'));
const senses = monsterSenses ?? Object.values(rest).find((x) => x?.updateAwareness);
const items = { ...D('items.json'), ore: { id: 'ore', name: '石', kind: 'material', price: 100 } };
function mk(levels, rank = 'G') {
    const g = Object.assign(Object.create(GameEngine.prototype), { items, weaponClasses: D('weaponClasses.json'), addPopup() {}, updateEquipHud() {}, updateUI() {}, rankDefs: () => quests.guildRank });
    g.player = { hp: 1, mp: 1, stamina: 1, buffs: {}, status: {}, stock: Array(9).fill(null), selMelee: null, selFocus: null, selMagic: null };
    g.setRules(combat, D('damageTable.json').table, jobs, D('races.json').races); g.setGearDefs(D('equipment.json')); g.merchRank = rank;
    g.applyCharacterDef({ ...player, jobs: { primary: 'fighter', levels: { fighter: 1, ...levels }, expStock: 1e9 } }); g.recomputeStats(true);
    return g;
}
const foe = (o = {}) => ({ name: '【強】ゴブリン', hp: 12, maxHp: 20, attackPower: 7.6, profile: {}, ...o });
const card = (g, m) => { const t = g.foeCardText({ monster: m, name: m.name, hp: m.hp, maxHp: m.maxHp }); return [t.name, t.hp, t.attack, t.guard]; };

test('セージ: Lv5 で名前、Lv10 で HP の数字と攻撃力、Lv50 で特殊な守り。上位職（大賢者）のレベルでもよい', () => {
    const m = foe({ reflectRate: 0.2, hardLimit: 5, profile: { immune: new Set(['elemental']) } });
    assert.deepEqual(card(mk({}), m), ['？？？', '', '', '']); assert.deepEqual(card(mk({ sage: 4 }), m), ['？？？', '', '', '']);
    assert.deepEqual(card(mk({ sage: 5 }), m), ['【強】ゴブリン', '', '', '']); assert.deepEqual(card(mk({ sage: 10 }), m), ['【強】ゴブリン', '12/20', '攻撃 8', '']);
    assert.equal(card(mk({ sage: 50 }), m)[3], '弱い攻撃が通らない・魔法を跳ね返す・属性の魔法が効かない'); assert.equal(card(mk({ sage: 50 }), foe())[3], '');
    assert.equal(card(mk({ sage: 20, archsage: 50 }), m)[3].length > 0, true);
    assert.equal(card(mk({ sage: 10 }), foe({ atkScale: 1.2, rally: { rate: 1.5 } }))[2], '攻撃 14', '強い個体・鼓舞の倍率も入る（実際の攻撃と同じ）');
    assert.equal(mk({}).foeName(foe({ isBoss: true, name: 'リッチ' })), 'リッチ', 'ボスの名前は、だれでも分かる');
});

test('レンジャー: Lv5 で 8 マス、Lv30 で 14 マスの敵が、位置だけ出る。広い魔法・アクセサリがあれば、そちら', () => {
    for (const [lv, r] of [[0, null], [4, null], [5, 8], [29, 8], [30, 14], [99, 14]]) assert.equal(mk(lv ? { ranger: lv } : {}).activeSearch()?.radius ?? null, r, `Lv${lv}`);
    const g = mk({ ranger: 5 }); g.currentTileSize = 4; g.player.x = g.player.z = 0; g.monsters = [{ x: 30, z: 0, active: true, hp: 5 }, { x: 34, z: 0, active: true, hp: 5 }];
    const s = g.activeSearch(); assert.equal(s.full, false); assert.equal(g.searchTargets(s).foes.length, 1); assert.deepEqual(g.searchTargets(s).traps, []);
    g.player.buffs.search = { t: 10, radius: 10 }; assert.equal(g.activeSearch().full, true);
});

test('レンジャー Lv50: ふつうの敵に気づかれる距離が 2 割短い。見失う距離と、ボスは変わらない', () => {
    const rate = (lv) => mk({ ranger: lv }).player.noticeRate; assert.deepEqual([rate(49), rate(50)], [1, 0.8]);
    const see = (dist, o, state = 'unaware') => { const m = { senseRange: 10, state, lostTimer: 0, facing: 0, senseAngle: 180, profile: {}, hasLineOfSight: () => true, turnToward() {}, ...o }; senses.updateAwareness.call(m, 0.1, 0, dist, dist, { x: 0, z: dist, buffs: {}, noticeRate: 0.8 }, [], 1); return m.state; };
    assert.equal(see(7.9), 'chase'); assert.equal(see(9), 'unaware'); assert.equal(see(9, { isBoss: true }), 'chase'); assert.equal(see(9, {}, 'chase'), 'chase');
    assert.equal(see(10.3, { flying: true }), 'chase'); assert.equal(see(12, { flying: true }), 'unaware');
});

test('商人: 売値 +5%（Lv5）・+15%（Lv30）、道具屋の買値 −5%（Lv10）・−15%（Lv30）。ギルドのランクに足す。大商人・ブローカーでもよい', () => {
    const v = (levels, rank) => { const g = mk(levels, rank); return [g.sellBonus(1000), g.shopPrice(1000)]; };
    assert.deepEqual(v({}), [1000, 1000]); assert.deepEqual(v({ merchant: 5 }), [1050, 1000]); assert.deepEqual(v({ merchant: 10 }), [1050, 950]); assert.deepEqual(v({ merchant: 30 }), [1150, 850]); assert.deepEqual(v({ merchant: 20, tycoon: 30 }), [1150, 850]);
    assert.deepEqual(v({ merchant: 99 }, 'S'), [1500, 500]);
    assert.equal(mk({ merchant: 30 }).itemSellPrice('ore', {}), 115, '素材の売値にも付く');
});

test('買ってすぐ売っても、もうからない: どのランク・商人のレベルでも、道具の売値は、自分が買える値段まで', () => {
    const goods = new Set(Object.values(shops).flatMap((s) => s?.goods ?? []).filter((x) => x.itemId).map((x) => x.itemId)); assert.ok(goods.size > 10);
    for (const r of quests.guildRank.ranks) for (const lv of [1, 5, 10, 30, 99]) { const g = mk({ merchant: lv }, r.id); for (const id of goods) assert.ok(g.itemSellPrice(id) <= g.shopPrice(items[id].price), `${r.id} 商人${lv} ${id}`); }
    assert.equal(mk({}).itemSellPrice('potion'), Math.floor(items.potion.price / 2), 'ふつうの売値は、変わらない');
});

test('訓練所: 新しい効果が付いたレベルで、その内容を知らせる。ほかのレベルでは、何も足さない', () => {
    const up = (id, lv) => mk({ [id]: lv - 1 }).levelUpJob(id).message;
    assert.match(up('sage', 5), /敵の名前が分かる/); assert.match(up('ranger', 30), /14 マス以内/); assert.match(up('merchant', 30), /売値が 15% .*買値が 15%/); assert.match(up('sage', 6), /になりました$/); assert.match(up('scout', 5), /になりました$/);
    const g = mk({ ranger: 49 }); g.levelUpJob('ranger'); assert.equal(g.player.noticeRate, 0.8, 'その場で効く');
});
