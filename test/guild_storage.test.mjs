// 冒険者ギルドの預かり（public/js/game/guildStorage.js）。ユーザー決定 2026-11-30:
//   手数料は取り出すとき（1 個につき 1G。仮）・上限は持ち物と同じ（種類 99・各 99）・道具・素材と、武器・防具（重さと +値のまま）
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

async function engine() {
    const dir = copyGameModules('gstore-');
    const { guildStorageMethods, GUILD_FEE } = await import(path.join(dir, 'game', 'guildStorage.js'));
    const { inventoryMethods } = await import(path.join(dir, 'game', 'inventory.js'));
    const g = { ...inventoryMethods, ...guildStorageMethods, GUILD_FEE,
        items: { herb: { name: '薬草', kind: 'consumable' }, potion: { name: 'ポーション', kind: 'consumable' }, sword: { name: '剣', kind: 'weapon' } },
        player: { gold: 10, inventory: { herb: 7 }, owned: { sword: 5, chain: 8 }, plus: { sword: 2 }, stock: ['sword', null, 'chain'], equip: { armor: 'chain' }, selMelee: null, selFocus: null },
        equipDefOf: (id) => ({ sword: { kind: 'weapon', def: { name: '剣' }, range: [1, 9] }, chain: { kind: 'armor', def: { name: 'くさりかたびら' }, range: [1, 9] } }[id] ?? null),
        isGearInUse(id) { return Object.values(this.player.equip).includes(id); }, updateEquipHud() {}, updateUI() {} };
    return g;
}

test('預ける（道具）: 持ち物から預かりへ。各 99・種類 99 の上限', async () => {
    const g = await engine();
    assert.equal(g.depositItem('herb', 3).ok, true);
    assert.deepEqual([g.itemCount('herb'), g.guildBox().items.herb], [4, 3]);
    assert.equal(g.depositItem('herb', 99).ok, true); assert.deepEqual([g.itemCount('herb'), g.guildBox().items.herb], [0, 7], '持っている数まで');
    assert.equal(g.depositItem('herb', 1).ok, false, '持っていないものは、預けられない');
    g.guildBox().items.herb = 98; g.player.inventory.herb = 5;
    assert.equal(g.depositItem('herb', 5).ok, true); assert.equal(g.guildBox().items.herb, 99, '各 99 個まで'); assert.equal(g.itemCount('herb'), 4);
    assert.match(g.depositItem('herb', 1).message, /これ以上預けられません/);
    for (let i = 0; i < 98; i++) g.guildBox().items[`x${i}`] = 1;   // 種類 99（herb 含む）
    g.player.inventory.potion = 1;
    assert.match(g.depositItem('potion', 1).message, /種類が、いっぱい/);
});

test('預ける（武器・防具）: 重さと +値のまま預かる。装備中は預けられない・同じ装備は両方に置けない', async () => {
    const g = await engine();
    assert.match(g.depositGear('chain').message, /装備しているので預けられません/);
    assert.equal(g.depositGear('sword').ok, true);
    assert.deepEqual(g.guildBox().gear.sword, { weight: 5, plus: 2 });
    assert.deepEqual([g.player.owned.sword, g.player.plus.sword, g.player.stock], [undefined, undefined, [null, null, 'chain']], '持ち物・+値・武器の枠から外れる');
    assert.equal(g.depositGear('sword').ok, false, '持っていないものは、預けられない');
    g.player.owned.sword = 3;
    assert.match(g.depositGear('sword').message, /すでに預けています/);
    assert.equal(g.guildDepositList().some((s) => s.id === 'chain'), false, '一覧に、装備中のものは出ない');
});

test('引き出す: 取り出すときに、1 個ごとの手数料。所持金・持ち物に入る数が上限', async () => {
    const g = await engine();
    g.guildBox().items.herb = 20; g.guildBox().items.potion = 3;
    assert.equal(g.guildTakeMax('herb'), 10, '所持金 10G ＝ 10 個まで（持ち物は 7 個持っているが、99 まで入る）');
    const r = g.withdrawItem('herb', 50);
    assert.equal(r.ok, true); assert.match(r.message, /10 個取り出しました（手数料 10G・所持金 0G）/);
    assert.deepEqual([g.itemCount('herb'), g.guildBox().items.herb, g.player.gold], [17, 10, 0]);
    assert.match(g.withdrawItem('potion', 1).message, /手数料が足りません/); assert.equal(g.guildBox().items.potion, 3, '払えないときは、取り出さない');
    g.player.gold = 100; g.player.inventory.potion = 98;
    assert.equal(g.withdrawItem('potion', 3).message.includes('1 個取り出しました'), true, '持ち物に入る数（各 99）まで'); assert.equal(g.guildBox().items.potion, 2);
    assert.equal(g.player.gold, 99, '取り出せた数だけ、払う');
    g.guildBox().items.herb = 1; g.withdrawItem('herb', 1); assert.equal('herb' in g.guildBox().items, false, '0 になったら、預かりから消す');
});

test('引き出す（武器・防具）: 重さと +値が戻る。手数料 1G・同じ装備を持っていたら取り出せない', async () => {
    const g = await engine();
    g.depositGear('sword');
    g.player.gold = 0; assert.match(g.withdrawGear('sword').message, /手数料が足りません/);
    g.player.gold = 5; g.player.owned.sword = 9;
    assert.match(g.withdrawGear('sword').message, /すでに持っています/);
    delete g.player.owned.sword;
    assert.equal(g.withdrawGear('sword').ok, true);
    assert.deepEqual([g.player.owned.sword, g.player.plus.sword, g.player.gold, 'sword' in g.guildBox().gear], [5, 2, 4, false]);
    assert.equal(g.withdrawGear('sword').ok, false, '預かっていないものは、取り出せない');
});

test('メニュー: 預ける・引き出す の一覧と個数の画面。個数は ←→ で 1 〜 最大', async () => {
    const g = await engine();
    const m = { screen: 'store', index: 0, note: '' };
    let ch = g.guildStorageChoices(m);
    assert.deepEqual(ch.map((c) => c.label), ['薬草（所持 7）', '剣（重さ 5・+2）', 'もどる']);
    ch[0].act(); assert.equal(m.screen, 'storeQty'); assert.equal(g.guildQtyMax(m), 7);
    g.guildQtyStep(m, 1); g.guildQtyStep(m, 1); assert.equal(m.qty, 3); g.guildQtyStep(m, -9); assert.equal(m.qty, 1); g.guildQtyStep(m, 99); assert.equal(m.qty, 7);
    g.guildStorageChoices(m)[0].act(); assert.equal(g.itemCount('herb'), 0); assert.equal(m.screen, 'store', 'なくなったら、一覧へ戻る'); assert.match(m.note, /7 個預けました/);
    assert.match(g.guildInfo(m), /預かり 1 \/ 99 種類/);
    m.screen = 'take'; ch = g.guildStorageChoices(m);
    assert.deepEqual(ch.map((c) => c.label), ['薬草（預かり 7）', 'もどる']);
    assert.match(g.guildInfo(m), /1 個（1 つ）につき 1G/);
    ch[0].act(); assert.deepEqual([m.screen, g.guildQtyMax(m)], ['takeQty', 7], '所持金 10G で 7 個まで');
    const b = g.guildStorageChoices(m); assert.match(b[0].label, /1 個取り出す　手数料 1G/);
    ch[1].act(); assert.equal(m.screen, 'top');
    assert.equal(g.guildTitle({ screen: 'storeQty' }), '預ける（個数）');
});
