// 非戦闘職の上位職だけの効果（大賢者・盗賊の頭領・探検家・大商人・名匠・ブローカー）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/character-spec.md「非戦闘職」。数値は combat.json の highJobs（仮）。その職業のレベルだけで決まる。基本職と共通の効果は js/game/supportJobs.js
const DARK_SHOP = 'dark_shop';   // 闇の店（shops.json）
const NEWS = {
    loot: () => '敵の経験値と、落とす素材が分かるようになった', exp: (v) => `もらう経験値が ${v}% 増えた`,
    chestGold: (v) => `宝箱のお金が ${v}% 増えた`, chestRate: (v) => `敵が宝箱を落とす確率が ${1 + v / 100} 倍になった`,
    chests: () => 'いつもの探知で、宝箱も分かるようになった', gather: (v) => `採取で取れる数が ${v} 個増えた`,
    questGold: (v) => `依頼の報酬のお金が ${v}% 増えた`, craft: (v) => `鍛冶屋の「作る」の代金が ${v}% 安くなった`, dark: (v) => `闇の店の買値が ${v}% 安くなった`
};

export const highJobMethods = {
    // 効果の値。[レベル, 値] の一覧のうち、届いているいちばん上（なければ 0）
    highPerk(job, key) {
        const lv = this.player?.jobs?.levels?.[job] ?? 0, table = this.rules?.combat?.highJobs?.[job]?.[key] ?? [];
        return table.reduce((v, [need, x]) => (lv >= need ? x : v), 0);
    },
    highUp(n, job, key) { return Math.round(n * (100 + this.highPerk(job, key)) / 100); },   // 上乗せした値

    expGain(n) { return Math.round(this.highUp(n, 'archsage', 'exp') * (this.accRate?.('expRate') ?? 1)); },   // もらう経験値: 大賢者の上乗せと、呪いのアクセサリ（js/game/curse.js）
    chestGold(n) { return this.highUp(n, 'scoutmaster', 'chestGold'); },   // 盗賊の頭領: 宝箱のお金
    questGold(n) { return this.highUp(n ?? 0, 'tycoon', 'questGold'); },   // 大商人: 依頼の報酬のお金

    // 大賢者: 敵のカードに出す、経験値と落とす素材（人間の敵は、お金）。分からなければ ''
    foeLootText(m) {
        const d = this.materialDefs?.drops?.[m.type];
        if (!this.highPerk('archsage', 'loot')) return '';
        const loot = d?.gold ? 'お金' : this.items?.[d?.material]?.name;
        return [`経験値 ${this.expGain(m.exp ?? 0)}`, loot].filter(Boolean).join('　');
    },

    // ブローカー: 闇の店の割引（%）。ほかの店では 0
    darkDiscount(shopId = this.shopMenu?.shopId) { return shopId === DARK_SHOP ? this.highPerk('broker', 'dark') : 0; },
    gearBuyPrice(id, weight) { return Math.round(this.equipPrice(id, weight) * (100 - this.darkDiscount()) / 100); },   // 武器・防具の買値（いま開いている店）

    // その道具を、自分がいちばん安く買える値段（売値の上限。js/game/sell.js）
    cheapestPrice(id, price) {
        const dark = this.shops?.[DARK_SHOP]?.goods?.some((g) => g.itemId === id) ? DARK_SHOP : null;
        return this.shopPrice(price, this.darkDiscount(dark));
    },

    // 武器・防具の売値。作れる装備は「作る代金 ＋ 素材の売値」を超えない（作って売って、もうけるのを防ぐ）。「+」付きは、強化に大金がかかるので、上限なし
    gearSellPrice(id, weight) {
        const base = this.equipSellBase(id, weight), price = this.sellBonus?.(base) ?? base;
        const mats = this.weaponPlus?.(id) ? null : this.craftMaterials?.(id);
        return mats ? Math.min(price, this.craftPrice(id, weight) + mats.reduce((s, m) => s + (this.itemSellPrice(m.id) ?? 0) * m.need, 0)) : price;
    },

    // レベルが上がって、付いた効果の文（訓練所）
    highNews(job, lv) {
        return Object.entries(this.rules?.combat?.highJobs?.[job] ?? {}).flatMap(([key, t]) => t.filter(([need]) => need === lv).map(([, v]) => NEWS[key](v))).join('。');
    }
};
