// 話せる相手の、「話す・取引する・戦う」のメニュー（shops.json の parley）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   使う相手: 沼城のノーライフキング（台帳 5 章。ユーザー回答 2026-12-18「話せる NPC として作る」）・隠者の塔の賢者（2026-12-19）。魔女にも、同じ形で使える。
//   NPC（npcs.json）に shopId を付けると、E キーでこのメニューが開く（js/game/interact.js の openShopMenu）。
//   話す: セリフ（parley.talk）を順に出す／取引する: 販売一覧（goods。戦わずに済むと買える特別な品。js/game/interact.js の 'buy' 画面）／
//   戦う: 確認のあと、NPC が敵（parley.fight.enemy）に変わって襲いかかる（js/game/combat.js の revealAmbusher）。parley.fight が無い相手（隠者の賢者）は、戦えない（『戦う』が出ない）。取引の呼び名は parley.tradeLabel。
//   セリフ・品揃え・値段は草案（仮）。
//   正体を明かすイベント（parley.reveal。森の魔女。ユーザー決定 2026-12-21「依頼 3 件で自分から明かす」）:
//     needs の依頼を全部達成してから話しかけると、'reveal' の画面で lines を順に出し、最後に、戦うか選ぶ。戦わなければ reward をもらえる。
//     見たことは this.quest.events（保存する）に残る。見たあとは、題・話・最初のセリフが after に変わり、『戦う』が出る（fight.afterEvent）。

export const parleyMethods = {
    // メニューの選択肢（m: this.shopMenu。画面は 'top' と 'fight'）
    parleyChoices(m, shop) {
        if (m.screen === 'reveal') return this.revealChoices(m, shop);
        if (m.screen === 'fight') {
            return [
                { label: '戦う', act: () => this.parleyFight(m) },
                { label: 'やめておく', act: () => { m.screen = 'top'; m.index = 0; m.note = ''; } }
            ];
        }
        const seen = this.revealSeen(shop), after = seen ? shop.parley.reveal.after : null;
        const fight = shop.parley.fight?.afterEvent && !seen ? null : shop.parley.fight;   // 戦えない相手（隠者の賢者）は、fight を持たない。魔女は、正体を明かしたあとだけ戦える
        return [
            { label: '話す', act: () => { const t = after?.talk ?? shop.parley.talk ?? []; m.talkIdx = ((m.talkIdx ?? -1) + 1) % Math.max(1, t.length); m.note = t[m.talkIdx] ?? ''; } },
            { label: shop.parley.tradeLabel ?? '取引する', act: () => { m.screen = 'buy'; m.page = 0; m.index = 0; m.note = ''; } },   // 呼び名は、相手ごと（隠者は『魔法を教わる』）
            ...(fight ? [{ label: '戦う', act: () => { m.screen = 'fight'; m.index = 0; m.note = ''; } }] : []),
            { label: 'やめる', act: () => this.closeShopMenu() }
        ];
    },

    // 画面の見出し（top・fight のとき。ほかの画面は、店と同じ見出し）
    parleyTitle(m, shop) {
        return { top: (this.revealSeen(shop) && shop.parley.reveal.after.title) || shop.parley.title, reveal: shop.parley.reveal?.title, fight: shop.parley.fightTitle ?? '本当に、戦いますか？' }[m.screen];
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

    // ---- 正体を明かすイベント（parley.reveal）----
    revealSeen(shop) { const r = shop?.parley?.reveal; return !!r && (this.questState().events ?? []).includes(r.id); },
    revealReady(shop) { const r = shop?.parley?.reveal; return !!r && !this.revealSeen(shop) && r.needs.every((id) => this.questState().done.includes(id)); },

    // メニューを開いたときの最初の画面（interact.js の openShopMenu から）。Esc で抜けたら、次に話しかけたときに、また最初から
    parleyStart(shopId) {
        const shop = this.shops?.[shopId];
        return this.revealReady(shop) ? { screen: 'reveal', step: 0, note: shop.parley.reveal.lines[0] } : null;
    },

    revealChoices(m, shop) {
        const r = shop.parley.reveal;
        if (m.step < r.lines.length - 1) return [{ label: '…', act: () => {
            m.step++; m.note = r.lines[m.step];
            if (m.step === r.shock) { this.sound?.playRumble?.(1.8); this.flashDamageScreen?.(); }   // 正体を明かす一言: 地鳴りと、画面の赤い光
        } }];
        const see = () => { const st = this.questState(); st.events = [...new Set([...(st.events ?? []), r.id])]; };
        return [
            { label: r.peace.label, act: () => {
                see();
                const got = Object.entries(r.reward ?? {}).map(([id, n]) => { const k = this.addItem(id, n); return `${this.items?.[id]?.name ?? id} ${k} 個`; });
                this.sound?.playItemGet?.();
                m.screen = 'top'; m.index = 0; m.note = `${r.peace.line}（${got.join('・')}をもらった）`;
            } },
            { label: '戦う', act: () => { see(); this.parleyFight(m); } }
        ];
    },

    // 住民の、いつもと違う最初のセリフ（なければ null）: 会いに行く依頼の相手（objective.talk）・イベントを待つ魔女・正体を明かしたあとの魔女
    storyBrief(npc) {
        const cur = this.questState().current, o = cur && this.questDef(cur.id)?.objective;
        if (o?.type === 'visit' && o.talk && !this.questNeedsMeet?.(this.questDef(cur.id), cur) && o.npc === npc.type && o.map === this.currentMapId) return o.talk;
        const shop = npc.shopId && this.shops?.[npc.shopId];
        if (!shop?.parley?.reveal) return null;
        return this.revealSeen(shop) ? shop.parley.reveal.after.greet : this.revealReady(shop) ? shop.parley.reveal.greet : null;
    },
};
