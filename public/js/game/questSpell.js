// 魔法職の、依頼の報酬（魔法 1 つ）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/guild-economy-spec.md 3 章。定義: quests.json の spellReward（職業ごとの魔法）。割り当ては草案・仮。
//   A・S の一部の直接依頼（reward.bonusSpell。メテオストライク）は、ほかの報酬に足して渡す（giveBonusSpell。もらえる職業は spellReward.bonusJobs）
//   C・B ランクの強制依頼・直接依頼（reward.gear が空）で、装備の代わりに渡す。魔法 → 持っていない B のアクセサリ → どちらもなければ、ほかの職業と同じ（装備）

const pickOne = (L, rnd) => L[Math.min(L.length - 1, Math.floor(rnd() * L.length))] ?? null;

export const questSpellMethods = {
    // この依頼で、今の職業がもらえる、まだ覚えていない魔法の ID の一覧。対象でない依頼・職業は null
    questSpellPool(def) {
        const S = this.questDefs?.spellReward, T = S?.jobs?.[this.player?.job];
        if (!T || def?.reward?.gear !== '') return null;
        return S.ranks.slice(0, S.ranks.indexOf(def.rank) + 1).flatMap((r) => T[r] ?? []).filter((id) => !this.isSpellLearned(id));
    },

    // まだ持っていない B のアクセサリの ID の一覧
    spareAccessories() { return this.accessoryList().filter((a) => a.rank === 'B' && !this.player.accessories?.includes(a.id)).map((a) => a.id); },

    // 魔法職の報酬を渡す。画面に出す文字を返す（渡すものがない・対象でないときは ''）
    giveQuestSpell(def, rnd = Math.random) {
        const pool = this.questSpellPool(def);
        if (!pool) return '';
        const id = pickOne(pool, rnd);
        if (id && this.learnSpell(id).ok) return `魔法「${this.items[id].name}」を覚えた`;
        const acc = pickOne(this.spareAccessories(), rnd);
        return acc ? this.takeGear(acc) : '';
    },

    // この依頼で、ほかの報酬に足してもらえる魔法の ID（職業が違う・もう覚えているなら null）
    bonusSpell(def) {
        const id = def?.reward?.bonusSpell;
        return id && this.questDefs?.spellReward?.bonusJobs.includes(this.player?.job) && !this.isSpellLearned(id) ? id : null;
    },
    bonusSpellLabel(def) { const id = this.bonusSpell(def); return id ? `魔法「${this.items[id].name}」` : ''; },   // 依頼の画面に出す文字
    giveBonusSpell(def) {   // 渡す。画面に出す文字を返す（渡さないときは ''）
        const text = this.bonusSpellLabel(def);
        return text && this.learnSpell(this.bonusSpell(def)).ok ? `${text}を覚えた` : '';
    },

    // 依頼の画面に出す、報酬の装備の書き方
    rewardGearLabel(def) {
        const pool = this.questSpellPool(def);
        return pool && (pool.length || this.spareAccessories().length) ? '魔法かアクセサリ 1 つ' : '装備かアクセサリ 1 つ';
    }
};
