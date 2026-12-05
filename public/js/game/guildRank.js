// 冒険者ギルドのランクと貢献度。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/guild-economy-spec.md 2 章（ユーザー決定 2026-12-02: G〜S の 8 段階。数値は草案・仮。2026-12-05 ユーザー「暫定値で作っておいて、後で変更する」）。定義は quests.json の guildRank。
//   ランクの条件 = 戦闘職でいちばん高いレベル（メインを替えても下がらない）以上 かつ 貢献度 以上。昇格は、ギルドの受付で手続き（自動では上がらない）。
//   貢献度が減って、今のランクの条件を下回ったら、ランクも下がる。依頼を達成すると増える（quest.js の reportQuest）。
//   状態: this.advContribution（貢献度）・this.advRank（今のランク ID。G から）。保存データの guild.contribution・guild.rank（saveLoad.js）。

export const guildRankMethods = {
    rankDefs() { return this.questDefs?.guildRank ?? null; },

    advRankId() {
        const d = this.rankDefs();
        return d?.ranks.some((r) => r.id === this.advRank) ? this.advRank : (d?.ranks[0].id ?? 'G');
    },

    // 戦闘職のうち、いちばん高いレベル
    advHighestLevel() {
        const L = this.player?.jobs?.levels ?? {};
        return Math.max(1, ...Object.entries(L).filter(([id]) => this.rules?.jobs?.[id]?.type === 'combat').map(([, lv]) => lv));
    },

    // 依頼 1 件の貢献度（依頼の contribution があればそれ。なければ、依頼のランクの値。省略は G）
    questContributionOf(def) {
        const d = this.rankDefs();
        return def?.contribution ?? d?.questContribution?.[def?.rank ?? d.ranks[0].id] ?? 0;
    },

    // 貢献度を増減する（0 未満にはしない）。今のランクの貢献度の条件を下回ったら、ランクも下げる。下がったランクの名前を返す（下がらなければ null）
    addAdvContribution(delta) {
        const d = this.rankDefs(); if (!d) return null;
        this.advContribution = Math.max(0, Math.round((this.advContribution ?? 0) + delta));
        let i = d.ranks.findIndex((r) => r.id === this.advRankId()), dropped = null;
        while (i > 0 && d.ranks[i].contribution > this.advContribution) { i--; dropped = d.ranks[i].name; }
        this.advRank = d.ranks[i].id;
        return dropped;
    },

    // 次のランクと、足りているか。{ cur, next, needLevel, needContribution, level, contribution, ok }（最上位の next は null）
    advRankView() {
        const d = this.rankDefs(); if (!d) return null;
        const i = d.ranks.findIndex((r) => r.id === this.advRankId()), cur = d.ranks[i], next = d.ranks[i + 1] ?? null;
        const level = this.advHighestLevel(), contribution = this.advContribution ?? 0;
        return { cur, next, level, contribution, ok: !!next && level >= next.level && contribution >= next.contribution };
    },

    // ギルドの受付のメニューの 1 行（昇格できるときは「〜に昇格する」。それ以外は、今のランクと貢献度）
    rankMenuLabel() {
        const v = this.advRankView();
        if (!v) return 'ランク';
        return v.ok ? `${v.next.name}に昇格する` : `冒険者ランク　${v.cur.name}（貢献度 ${v.contribution}）`;
    },

    // 昇格できないときの説明（次のランクの条件）
    rankNote() {
        const v = this.advRankView();
        if (!v) return '';
        return v.next ? `次の ${v.next.name} は、戦闘職のレベル ${v.next.level} 以上（いま ${v.level}）と、貢献度 ${v.next.contribution} 以上（いま ${v.contribution}）で上がれます。` : `最上位（${v.cur.name}）です。`;
    },

    // ギルドの受付で、昇格の手続きをする。{ ok, message }
    promoteAdv() {
        const v = this.advRankView();
        if (!v) return { ok: false, message: 'ランクの定義がありません。' };
        if (!v.next) return { ok: false, message: `すでに最上位（${v.cur.name}）です。` };
        if (!v.ok) return { ok: false, message: `${v.next.name}に上がるには、戦闘職のレベル ${v.next.level} 以上（いま ${v.level}）と、貢献度 ${v.next.contribution} 以上（いま ${v.contribution}）が必要です。` };
        this.advRank = v.next.id;
        return { ok: true, message: `冒険者ギルドのランクが ${v.next.name} に上がりました。` };
    }
};
