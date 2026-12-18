// 話せる相手の、「話す・取引する・戦う」のメニュー（shops.json の parley）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   使う相手: 沼城のノーライフキング（台帳 5 章。ユーザー回答 2026-12-18「話せる NPC として作る」。魔女・隠者にも、同じ形で使える）。
//   NPC（npcs.json）に shopId を付けると、E キーでこのメニューが開く（js/game/interact.js の openShopMenu）。
//   話す: セリフ（parley.talk）を順に出す／取引する: 販売一覧（goods。戦わずに済むと買える特別な品。js/game/interact.js の 'buy' 画面）／
//   戦う: 確認のあと、NPC が敵（parley.fight.enemy）に変わって襲いかかる（js/game/combat.js の revealAmbusher）。
//   セリフ・品揃え・値段は草案（仮）。

export const parleyMethods = {
    // メニューの選択肢（m: this.shopMenu。画面は 'top' と 'fight'）
    parleyChoices(m, shop) {
        if (m.screen === 'fight') {
            return [
                { label: '戦う', act: () => this.parleyFight(m) },
                { label: 'やめておく', act: () => { m.screen = 'top'; m.index = 0; m.note = ''; } }
            ];
        }
        return [
            { label: '話す', act: () => { const t = shop.parley.talk ?? []; m.talkIdx = ((m.talkIdx ?? -1) + 1) % Math.max(1, t.length); m.note = t[m.talkIdx] ?? ''; } },
            { label: '取引する', act: () => { m.screen = 'buy'; m.page = 0; m.index = 0; m.note = ''; } },
            { label: '戦う', act: () => { m.screen = 'fight'; m.index = 0; m.note = ''; } },
            { label: 'やめる', act: () => this.closeShopMenu() }
        ];
    },

    // 画面の見出し（top・fight のとき。ほかの画面は、店と同じ見出し）
    parleyTitle(m, shop) {
        return { top: shop.parley.title, fight: shop.parley.fightTitle ?? '本当に、戦いますか？' }[m.screen];
    },

    // 戦う: メニューを閉じ、話していた住民を、敵に変える（襲撃者と同じ処理）
    parleyFight(m) {
        const shop = this.shops?.[m.shopId];
        const npc = (this.npcs ?? []).find(n => n.shopId === m.shopId);
        this.closeShopMenu();
        if (!npc || !shop?.parley?.fight) return false;
        npc.ambush = shop.parley.fight;
        this.revealAmbusher(npc);
        return true;
    },
};
