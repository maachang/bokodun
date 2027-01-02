// ギルドのランクと貢献度（冒険者ギルド・商人ギルド）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/guild-economy-spec.md 2 章（ユーザー決定 2026-12-02: G〜S の 8 段階。数値は草案・仮。2026-12-05 ユーザー「暫定値で作っておいて、後で変更する」）。定義は quests.json の guildRank。
//   ランクの条件 = ジョブのレベル以上 かつ 貢献度 以上。冒険者ギルド: 戦闘職でいちばん高いレベル（メインを替えても下がらない）／商人ギルド: 商人系（merchantJobs）でいちばん高いレベル。
//   昇格は、ギルドの受付で手続き（自動では上がらない）。貢献度が減って、今のランクの条件を下回ったら、ランクも下がる。
//   ランクの特典（perk。%）: 冒険者ランク → 宿代の割引／商人ランク → 道具屋の割引・売値の上乗せ（guildPerk）。
//   状態: 冒険者 this.advContribution・this.advRank／商人 this.merchContribution・this.merchRank。保存データの guild.contribution・rank・merchantContribution・merchantRank（saveLoad.js）。
//   依頼（quest.js）は、冒険者ギルド・商人ギルドで共通の枠 1 件だけ。依頼の貢献度・期限は、依頼のランクから決まる（quests.json の guildRank）。

// 種類ごとの状態の名前（kind: 'adv' 冒険者／'merchant' 商人）
const KEYS = { adv: { pts: 'advContribution', rank: 'advRank' }, merchant: { pts: 'merchContribution', rank: 'merchRank' } };

export const guildRankMethods = {
    rankDefs() { return this.questDefs?.guildRank ?? null; },

    guildRankId(kind = 'adv') {
        const d = this.rankDefs();
        return d?.ranks.some((r) => r.id === this[KEYS[kind].rank]) ? this[KEYS[kind].rank] : (d?.ranks[0].id ?? 'G');
    },
    advRankId() { return this.guildRankId('adv'); },

    // 依頼のランクに、今の冒険者ランクが届いているか（ユーザー決定 2026-12-13: 上のランクの依頼は、受けられない。全種類の依頼に、冒険者ランクで判定。草案）。{ ok, need（依頼のランクの名前）}
    questRankCheck(def) {
        const d = this.rankDefs(); if (!d) return { ok: true, need: '' };
        const want = d.ranks.findIndex((r) => r.id === (def.rank ?? d.ranks[0].id));
        const have = d.ranks.findIndex((r) => r.id === this.advRankId());
        return { ok: want < 0 || have >= want, need: d.ranks[want]?.name ?? '' };
    },

    // そのギルドの見るジョブのうち、いちばん高いレベル（冒険者: 戦闘職。商人: 商人系）
    guildHighestLevel(kind = 'adv') {
        const L = this.player?.jobs?.levels ?? {}, mj = this.rankDefs()?.merchantJobs ?? [];
        const ok = kind === 'merchant' ? (id) => mj.includes(id) : (id) => this.rules?.jobs?.[id]?.type === 'combat';
        return Math.max(1, ...Object.entries(L).filter(([id]) => ok(id)).map(([, lv]) => lv));
    },
    advHighestLevel() { return this.guildHighestLevel('adv'); },

    // 依頼 1 件の貢献度（依頼の contribution があればそれ。なければ、依頼のランクの値。省略は G）に、今のランクの倍率を掛けたもの
    questContributionOf(def) {
        const d = this.rankDefs();
        const base = def?.contribution ?? d?.questContribution?.[def?.rank ?? d.ranks[0].id] ?? 0;
        // 今の冒険者ランクに応じた倍率（高ランクほど依頼が少ないので、1 件あたりを増やす。quests.json の rankMultiplier）
        return Math.round(base * (d?.rankMultiplier?.[this.guildRankId?.('adv')] ?? 1));
    },

    // 貢献度を増減する（0 未満にはしない）。今のランクの貢献度の条件を下回ったら、ランクも下げる。下がった先のランクの名前を返す（下がらなければ null）
    addGuildContribution(kind, delta) {
        const d = this.rankDefs(), k = KEYS[kind]; if (!d) return null;
        this[k.pts] = Math.max(0, Math.round((this[k.pts] ?? 0) + delta));
        let i = d.ranks.findIndex((r) => r.id === this.guildRankId(kind)), dropped = null;
        while (i > 0 && d.ranks[i].contribution > this[k.pts]) { i--; dropped = d.ranks[i].name; }
        this[k.rank] = d.ranks[i].id;
        return dropped;
    },
    addAdvContribution(delta) { return this.addGuildContribution('adv', delta); },

    // 次のランクと、足りているか。{ cur, next, level, contribution, ok }（最上位の next は null）
    guildRankView(kind = 'adv') {
        const d = this.rankDefs(); if (!d) return null;
        const i = d.ranks.findIndex((r) => r.id === this.guildRankId(kind)), cur = d.ranks[i], next = d.ranks[i + 1] ?? null;
        const level = this.guildHighestLevel(kind), contribution = this[KEYS[kind].pts] ?? 0;
        return { cur, next, level, contribution, ok: !!next && level >= next.level && contribution >= next.contribution };
    },
    advRankView() { return this.guildRankView('adv'); },

    // ランクの特典（%。そのギルドの今のランクの perk）
    guildPerk(kind = 'adv') { return this.guildRankView(kind)?.cur.perk ?? 0; },

    // 道具屋で買う値段（商人ランクの割引。%）／宿代（冒険者ランクの割引）／売値（商人ランクの上乗せ）。買値と売値には、職業「商人」の分も足す（js/game/supportJobs.js）
    shopPrice(price, dark = this.darkDiscount?.() ?? 0) { return price > 0 ? Math.max(1, Math.round(price * (1 - (this.guildPerk('merchant') + (this.merchantPerk?.('buy') ?? 0) + dark) / 100))) : price; },
    innDiscount(price) { return price > 0 ? Math.max(1, Math.round(price * (1 - this.guildPerk('adv') / 100))) : price; },
    sellBonus(price) { return Math.floor(price * (100 + this.guildPerk('merchant') + (this.merchantPerk?.('sell') ?? 0)) / 100); },

    // ギルドの受付のメニューの 1 行（昇格できるときは「〜に昇格する」。それ以外は、今のランクと貢献度）
    rankMenuLabel(kind = 'adv') {
        const v = this.guildRankView(kind);
        if (!v) return 'ランク';
        return v.ok ? `${v.next.name}に昇格する` : `${kind === 'merchant' ? '商人' : '冒険者'}ランク　${v.cur.name}（貢献度 ${v.contribution}）`;
    },

    // 昇格できないときの説明（次のランクの条件）
    rankNote(kind = 'adv') {
        const v = this.guildRankView(kind);
        if (!v) return '';
        return v.next ? `次の ${v.next.name} は、${kind === 'merchant' ? '商人系' : '戦闘職'}のレベル ${v.next.level} 以上（いま ${v.level}）と、貢献度 ${v.next.contribution} 以上（いま ${v.contribution}）で上がれます。` : `最上位（${v.cur.name}）です。`;
    },

    // ギルドの受付で、昇格の手続きをする。{ ok, message }
    promoteGuild(kind = 'adv') {
        const v = this.guildRankView(kind);
        if (!v) return { ok: false, message: 'ランクの定義がありません。' };
        if (!v.next) return { ok: false, message: `すでに最上位（${v.cur.name}）です。` };
        if (!v.ok) return { ok: false, message: `${v.next.name}に上がるには、${kind === 'merchant' ? '商人系' : '戦闘職'}のレベル ${v.next.level} 以上（いま ${v.level}）と、貢献度 ${v.next.contribution} 以上（いま ${v.contribution}）が必要です。` };
        this[KEYS[kind].rank] = v.next.id;
        return { ok: true, message: `${kind === 'merchant' ? '商人' : '冒険者'}ギルドのランクが ${v.next.name} に上がりました。` };
    },
    promoteAdv() { return this.promoteGuild('adv'); }
};
