// 強制依頼（断れない依頼）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/guild-economy-spec.md 3 章。定義: quests.json の forced（間隔・罰の数値、色）と forcedQuests（依頼の中身）。文章・数値は草案・仮。
//   流れ: C ランク以上で、ほかの依頼を受けていないときに、冒険者ギルドの受付に話すと来る → 依頼主（meet）に、城・屋敷・神殿の中で会って話を聞く
//        → 討伐・調達（話を聞く前に倒した数・集めた物は、数えない）→ 冒険者ギルドの受付に報告。
//   自分ではキャンセルできない。キャンセル期限を超えると失敗: ランクが 2 つ下がり、貢献度も、そのランクに必要な数まで下がる。
//   状態: this.quest.current.met（依頼主の話を聞いたか）・this.quest.forcedNext（次の強制依頼が来る、ゲーム内の分）。

export const forcedQuestMethods = {
    isForcedQuest(id) { return !!this.questDefs?.forcedQuests?.[id]; },

    // 依頼主に、まだ会っていないか（強制依頼と、断れる直接依頼だけ。会うまでは、目標が進まない）
    questNeedsMeet(def, cur) { return !!def?.meet && !cur?.met; },

    // いま来る強制依頼の ID（なければ null）。今のランク以下のうち、ランクの高いものから
    nextForcedQuest() {
        const st = this.questState(), d = this.rankDefs?.(), all = this.questDefs?.forcedQuests;
        if (!all || !d || st.current || Math.floor(this.gameMinutes?.() ?? 0) < (st.forcedNext ?? 0)) return null;
        const idx = (r) => d.ranks.findIndex((x) => x.id === r), mine = idx(this.advRankId());
        const list = Object.keys(all).filter((id) => !st.done.includes(id) && idx(all[id].rank) <= mine);
        return list.sort((a, b) => idx(all[b].rank) - idx(all[a].rank))[0] ?? null;   // 同じランクは、定義の順
    },

    // 冒険者ギルドの受付に話したとき（interact.js の openShopMenu）。来たら、受けた状態にして、知らせる文章を返す（来なければ ''）
    offerForcedQuest() {
        this.questCheckExpire();
        const id = this.nextForcedQuest();
        if (!id) return '';
        const def = this.questDef(id);
        if (!this.acceptQuest(id).ok) return '';
        return `【強制依頼】${def.client}から、名指しの依頼です。断ることはできません。「${def.name}」— まず、${def.meet.label}`;
    },

    // 依頼主のセリフ（受けている強制依頼の依頼主なら、依頼の話をする。それ以外は null）
    forcedBrief(npc) {
        const cur = this.questState().current, m = cur && this.questDef(cur.id)?.meet;
        return m && m.npc === npc.type && m.map === this.currentMapId ? m.talk : null;
    },

    // 依頼主の話しかけられる距離に入った（quest.js の questOnMeet から）
    forcedOnMeet(npc) {
        const cur = this.questState().current;
        if (!cur || cur.met || !this.forcedBrief(npc)) return;
        cur.met = true;
        this.addPopup?.('依頼主の話を聞いた', (this.isForcedQuest(cur.id) ? this.questDefs.forced : this.questDefs.direct).color);
        this.questChanged();
    },

    // 次の強制依頼までの間を空ける（達成・失敗のとき）
    forcedRest() { this.questState().forcedNext = Math.floor(this.gameMinutes?.() ?? 0) + (this.questDefs?.forced?.intervalDays ?? 0) * 1440; },

    // 失敗（キャンセル期限を超えた）。下がった先のランクの名前を返す
    failForcedQuest() {
        const d = this.rankDefs(), i = d.ranks.findIndex((r) => r.id === this.advRankId());
        const to = d.ranks[Math.max(0, i - (this.questDefs.forced.failRankDown ?? 2))];
        this.advRank = to.id;
        this.advContribution = Math.min(this.advContribution ?? 0, to.contribution);
        this.forcedRest();
        return to.name;
    },

    // 報酬の装備・アクセサリ 1 つ（宝箱と同じ配り方。js/game/enemyChest.js。持っていれば、お金になる）。安い武器・防具は除く（quests.json の forced・direct の gearMinSell）
    forcedRewardGear(def) {
        if (def.reward?.gear === undefined) return '';
        const spell = this.giveQuestSpell?.(def);   // 魔法職は、装備の代わりに魔法（js/game/questSpell.js）
        if (spell) return spell;
        const direct = Object.values(this.questDefs?.directQuests ?? {}).includes(def);
        return this.giveChestGear(def.reward.gear, Math.random, this.questDefs[direct ? 'direct' : 'forced']?.gearMinSell);
    },

    // 受付のメニューの上に出す、強制依頼の案内（通常の依頼と区別できる色）
    forcedInfo() {
        const v = this.questView();
        if (!v?.forced) return '';
        const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        return `<div style="margin:6px 0;color:${v.color};flex:none">【強制依頼】${esc(v.name)}　${esc(v.label)}（${esc(v.progress)}）<br>期限: ${esc(v.deadline)}　※キャンセルできません。失敗すると、ランクが 2 つ下がります。</div>`;
    }
};
