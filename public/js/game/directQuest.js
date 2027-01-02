// 断れる直接依頼（貴族・王・神官などからの、名指しの依頼）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/guild-economy-spec.md 3 章。定義: quests.json の direct（来るランク・間隔・色）と directQuests（依頼の中身）。文章・数値は草案・仮。
//   流れ: C ランク以上で、ほかの依頼を受けていないときに、冒険者ギルドの受付に話すと来る（強制依頼が先）→ 引き受ける・断る・あとで考える
//        → 依頼主（meet）に、城・屋敷・神殿の中で会って話を聞く（強制依頼と同じ仕組み。js/game/forcedQuest.js）→ 討伐・調達・使者 → 冒険者ギルドの受付に報告。
//   断っても、罰はない。キャンセル・期限切れは、通常の依頼と同じ（貢献度が下がるだけで、ランクの 2 段階下げはない）。
//   状態: this.quest.directNext（次の直接依頼が来る、ゲーム内の分）・directSkip（断った・キャンセルした依頼の一覧。古い順。まだ断っていない依頼を、先に出す）。

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const directQuestMethods = {
    isDirectQuest(id) { return !!this.questDefs?.directQuests?.[id]; },

    // 冒険者ギルドの受付に話したとき（interact.js の openShopMenu）の、メニューの始まり方。強制依頼が先で、なければ直接依頼。ほかの店では null
    guildVisit(shopId) {
        if (!this.shops?.[shopId]?.guild) return null;
        const note = this.offerForcedQuest?.() ?? '';
        if (note) return { note };
        const qid = this.nextDirectQuest();
        return qid ? { screen: 'direct', qid, index: 0 } : null;
    },

    // いま来る直接依頼の ID（なければ null）。今のランク以下のうち、ランクの高いものから。needEvent（先に要る印。制覇の印など）がある依頼は、それが付くまで来ない。まだ断っていないものが先で、全部断っていれば、いちばん前に断ったものから、また出す
    nextDirectQuest() {
        const st = this.questState(), d = this.rankDefs?.(), Q = this.questDefs, all = Q?.directQuests;
        if (!all || !d || st.current || Math.floor(this.gameMinutes?.() ?? 0) < (st.directNext ?? 0)) return null;
        const idx = (r) => d.ranks.findIndex((x) => x.id === r), mine = idx(this.advRankId());
        if (mine < idx(Q.direct.minRank)) return null;
        const list = Object.keys(all).filter((id) => !st.done.includes(id) && idx(all[id].rank) <= mine && (!all[id].needEvent || (st.events ?? []).includes(all[id].needEvent))).sort((a, b) => idx(all[b].rank) - idx(all[a].rank));   // 同じランクは、定義の順
        const skip = st.directSkip ?? [];
        return list.find((id) => !skip.includes(id)) ?? skip.find((id) => list.includes(id)) ?? null;
    },

    // 次の直接依頼までの間を空ける（達成・期限切れ・キャンセル・断ったとき）。skip: 断った・キャンセルした依頼（一覧の最後に入れる）
    directRest(skip) {
        const st = this.questState();
        st.directNext = Math.floor(this.gameMinutes?.() ?? 0) + (this.questDefs?.direct?.restDays ?? 0) * 1440;
        if (skip) st.directSkip = [...(st.directSkip ?? []).filter((id) => id !== skip), skip];
    },

    directChoices(m) {
        const top = (note) => { m.screen = 'top'; m.index = 0; m.note = note; };
        return [   // 先頭は「あとで考える」（E の連打で、うっかり引き受けないように）
            { label: 'あとで考える', act: () => top('') },
            { label: '引き受ける', act: () => { const def = this.questDef(m.qid), r = this.acceptQuest(m.qid); top(r.ok ? `${r.message}まず、${def.meet.label}` : r.message); } },
            { label: '断る', act: () => { this.directRest(m.qid); top('わかりました。先方には、丁重にお断りしておきます。（罰はありません）'); } }
        ];
    },

    directOfferTitle(m) { const d = this.questDef(m.qid); return d ? `【直接依頼】[${d.rank}] ${d.name}` : ''; },

    // 届いた依頼の中身（引き受けるかを選ぶ画面）。枠が小さいので、短くまとめる
    directOfferInfo(m) {
        const d = this.questDef(m.qid), r = d.reward ?? {}, days = this.rankDefs?.()?.questDays?.[d.rank];
        const got = [r.gold ? `${this.questGold?.(r.gold) ?? r.gold}G` : '', ...Object.entries(r.items ?? {}).map(([i, n]) => `${this.items?.[i]?.name ?? i} ${n} 個`), r.gear !== undefined ? this.rewardGearLabel(d) : '', this.bonusSpellLabel?.(d) ?? ''].filter(Boolean).join('・');
        return `<div style="margin:2px 0;flex:none;color:#94a3b8">${esc(d.client)}より: ${esc(d.detail.replace(/〔.*?〕/g, ''))}<br>報酬: ${esc(got)}${days ? `　期限: ${days} 日` : ''}</div>`;
    },

    // 受付のメニューの上に出す、受けている直接依頼の案内（なければ ''）
    directInfo() {
        const v = this.questView();
        if (!v?.direct) return '';
        return `<div style="margin:6px 0;color:${v.color};flex:none">【直接依頼】${esc(v.name)}　${esc(v.label)}（${esc(v.progress)}）<br>期限: ${esc(v.deadline)}</div>`;
    }
};
