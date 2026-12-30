// 鍛冶屋の強化（public/js/game/smith.js・combat.json の smith）のテスト。代金・素材・成功率は仮なので、値そのものより、関係を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import * as R from '../public/js/game/rules.js';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const equipment = D('equipment.json'), combat = D('combat.json'), shops = D('shops.json'), S = combat.smith;
const defs = { combat, table: D('damageTable.json').table, jobs: D('jobs.json').jobs, races: D('races.json').races };
const { GameEngine } = await import(path.join(copyGameModules('smith-'), 'game.js'));

function engine(over = {}) {
    const g = Object.create(GameEngine.prototype), wc = D('weaponClasses.json');
    Object.assign(g, { shops, sound: {}, items: buildItems(D('items.json'), equipment, D('magic.json'), D('materials.json')), weaponClasses: wc.classes ?? wc, updateEquipHud() {}, updateUI() {}, addPopup() {} });
    g.player = { hp: 1, mp: 1, stamina: 1, exp: 0, level: 1, status: {} };
    g.setRules(defs.combat, defs.table, defs.jobs, defs.races); g.setGearDefs(equipment); g.applyCharacterDef(D('player.json'));
    Object.assign(g.player, { gold: 5e6, plus: {}, owned: { long_sword: 12, mace: 12, chain_mail: 15, wand: 1, fists: 0 }, stock: ['long_sword', 'mace', null], selMelee: 0, selFocus: null, equip: { armor: 'chain_mail', helm: null, shield: null },
        inventory: { magic_stone_m: 9, iron_ore: 9, magic_stone_l: 9, mithril_ore_raw: 9, magic_stone_xl: 9, mithril_ore: 9 } }, over);
    return g;
}

test('成功: 「+」が 1 つ増え、代金と素材が減る。+3 で止まる', () => {
    const g = engine();
    for (let n = 1; n <= 3; n++) { const r = g.smithEquipment('long_sword', () => 0); assert.ok(r.success); assert.equal(g.weaponPlus('long_sword'), n); }
    assert.equal(g.player.gold, 5e6 - S.price.reduce((a, b) => a + b)); assert.equal(g.itemCount('iron_ore'), 6); assert.equal(g.itemCount('magic_stone_xl'), 8);
    const at = g.player.gold; assert.equal(g.smithEquipment('long_sword', () => 0).ok, false); assert.equal(g.player.gold, at);
    assert.equal(g.itemLabel(g.items.long_sword), 'ロングソード+3');
});

test('失敗: 装備・素材・代金がなくなり、装備中なら外れる。ほかの装備は残る', () => {
    const g = engine({ plus: { long_sword: 1, mace: 2 } }), r = g.smithEquipment('long_sword', () => 0.999);
    assert.ok(r.ok && !r.success); assert.equal(g.isOwned('long_sword'), false); assert.deepEqual(g.player.plus, { mace: 2 }); assert.deepEqual(g.player.stock, [null, 'mace', null]);
    assert.equal(g.player.selMelee, null); assert.equal(g.getMeleeItem().id, 'fists'); assert.equal(g.player.gold, 5e6 - S.price[1]); assert.equal(g.itemCount('magic_stone_l'), 8);
    g.smithEquipment('chain_mail', () => 0.999); assert.equal(g.player.equip.armor, null); assert.equal(g.gearParts().length, 0);
});

test('お金か素材が足りなければ、何も減らない', () => {
    const poor = engine({ gold: S.price[0] - 1 }); assert.equal(poor.smithEquipment('long_sword', () => 0).ok, false); assert.equal(poor.itemCount('iron_ore'), 9); assert.equal(poor.player.gold, S.price[0] - 1);
    const bare = engine({ inventory: { magic_stone_m: 1, iron_ore: 2 } }), r = bare.smithEquipment('long_sword', () => 0);
    assert.match(r.message, /鉄鉱石 あと 1 個/); assert.equal(bare.player.gold, 5e6); assert.equal(bare.itemCount('magic_stone_m'), 1); assert.ok(bare.isOwned('long_sword'));
});

test('きまり: 代金は、武器も防具も同じで、+1 から、いちばん高い依頼の報酬より高い。上へ行くほど、高く、失敗しやすい。素材は、定義にある', () => {
    const top = Math.max(...Object.values(D('quests.json').quests).map((q) => q.reward?.gold ?? 0)), mats = D('materials.json').materials;
    assert.ok(S.price[0] > top, `${S.price[0]} > ${top}`);
    assert.equal(S.price.length, combat.plusMax); assert.ok(S.price[0] < S.price[1] && S.price[1] < S.price[2]);
    const g = engine(); for (const id of ['long_sword', 'chain_mail']) assert.equal(g.smithPlan(id).price, S.price[0], id);
    assert.ok(S.rate[0] > S.rate[1] && S.rate[1] > S.rate[2]); assert.equal(S.materials.length, 3);
    for (const m of S.materials) for (const id of Object.keys(m)) assert.ok(mats[id], id);
});

test('防具の「+」は、その部位の防御を上げる。gearParts が渡す', () => {
    const part = (plus) => R.rollDefense(defs, [{ kind: 'armor', weight: 20, dice: { n: 2, m: 6, k: 2 }, plus }], null, () => 0.5).defense;
    assert.ok(part(0) > 0); assert.ok(Math.abs(part(3) / part(0) - (1 + 3 * combat.plusDefense)) < 1e-9);
    assert.equal(engine({ plus: { chain_mail: 2 } }).gearParts()[0].plus, 2);
});

test('メニュー: 杖と素手は出ない。選ぶと確かめる画面になり、カーソルは「やめる」から始まる', () => {
    const g = engine(), m = g.shopMenu = { shopId: 'smith', screen: 'enhance', index: 0, note: '' };
    const list = g.shopMenuChoices().map((c) => c.icon); assert.deepEqual(list, ['long_sword', 'mace', 'chain_mail', undefined]);
    g.shopMenuChoices()[0].act(); assert.equal(m.screen, 'smith'); assert.equal(g.shopMenuChoices()[m.index].label, 'やめる');
    assert.match(g.smithInfo(m), /90%/); assert.match(g.smithInfo(m), /なくなる/); assert.match(g.smithInfo(m), /100,000G/);
    g.shopMenuChoices()[m.index].act(); assert.equal(m.screen, 'enhance'); assert.equal(g.player.gold, 5e6);
});

test('「+」の付いた装備は、買い直しで上書きされない', () => {
    const g = engine({ plus: { long_sword: 1 } }); assert.equal(g.buyEquipment('long_sword', 14).ok, false); assert.equal(g.player.owned.long_sword, 12); assert.equal(g.player.gold, 5e6);
    assert.ok(g.buyEquipment('mace', 14).ok);
});

test('鍛冶屋 3 か所の主人は、強化の窓口を開ける。街を歩くドワーフは開けない', () => {
    for (const id of ['guild_smith', 'guild_smith_a', 'guild_smith_f']) assert.equal(D(`maps/${id}.json`).npcs.filter((n) => n.shopId === 'smith').length, 1, id);
    assert.ok(D('maps/town_f.json').npcs.every((n) => n.shopId !== 'smith'));
});

test('強化の直後に、成功でも失敗でも自動でセーブする。戻る所は変えず、セーブ中は次を頼めない', async () => {
    for (const [roll, plus] of [[0, 1], [0.999, undefined]]) {
        const g = engine(), m = g.shopMenu = { shopId: 'smith', screen: 'smith', smithId: 'long_sword', index: 0, note: '' }, saved = []; let done;
        g.guildLastId = 'guild_adv_f'; g.renderShopMenu = () => {};
        g.saveCharacter = () => { saved.push(g.buildSaveData()); return new Promise((r) => { done = r; }); };
        const run = g.smithAndSave(m, () => roll), at = g.player.gold;
        assert.equal(saved.length, 1); assert.equal(saved[0].plus.long_sword, plus); assert.equal('long_sword' in saved[0].owned, roll === 0); assert.equal(saved[0].guild.lastId, 'guild_adv_f');
        await g.smithAndSave({ smithId: 'mace' }, () => 0); assert.equal(g.player.gold, at, 'セーブ中は、頼めない');
        done({ ok: true }); await run; assert.match(m.note, /セーブしました/); assert.equal(g.smithSaving, false); assert.equal(m.screen, 'enhance');
    }
});

test('自動セーブ: 頼めなかったとき・お試しの冒険者は、セーブしない。セーブできなければ、知らせる', async () => {
    let n = 0; const mk = (over, extra) => Object.assign(engine(over), { renderShopMenu() {}, saveCharacter: async () => { n++; return { ok: false, message: 'つながらない' }; } }, extra);
    const go = async (g) => { const m = g.shopMenu = { screen: 'smith', smithId: 'long_sword', note: '' }; await g.smithAndSave(m, () => 0); return m; };
    assert.equal((await go(mk({ gold: 0 }))).screen, 'smith'); await go(mk({}, { trial: {} })); assert.equal(n, 0);
    assert.match((await go(mk({}))).note, /うまくいった[^]*セーブできませんでした。（つながらない）/); assert.equal(n, 1);
});
