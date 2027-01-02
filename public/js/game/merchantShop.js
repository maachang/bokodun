// 道具屋で、商人のレベルで増える品（品揃え・特別品）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/character-spec.md「非戦闘職」。品と値段は combat.json の merchantShop（仮）。対象は、shops.json の merchantGoods: true の店。大商人・ブローカーのレベルも、商人と同じに数える
//   more: ふつうの販売一覧の後ろに足す／special: 「特別品を見る」の別の一覧（m.special）。買値の割引は、ほかの品と同じ
export const merchantShopMethods = {
    // 段（more / special）の品。レベルが足りない・対象の店でないなら []
    merchantGoods(shop, kind) {
        const D = this.rules?.combat?.merchantShop?.[kind];
        if (!shop?.merchantGoods || !D || this.supportLevel('merchant') < D.level) return [];
        return D.goods.map((g) => ({ ...g, name: g.accessoryId ? this.accessoryDef(g.accessoryId).name : this.items[g.itemId].name }));
    },

    // いま開いている販売一覧
    shopGoods(m, shop) { return m.special ? this.merchantGoods(shop, 'special') : [...(shop?.goods ?? []), ...this.merchantGoods(shop, 'more')]; },

    // 店の最初の画面に足す選択肢
    specialChoices(m, shop) {
        return this.merchantGoods(shop, 'special').length ? [{ label: '特別品を見る', act: () => { m.screen = 'buy'; m.special = true; m.page = 0; m.index = 0; m.note = ''; } }] : [];
    },

    // アクセサリを買う（持てるのは、1 種類に 1 つ）。{ ok, message }
    buyAccessory(good) {
        const p = this.player, price = this.shopPrice?.(good.price) ?? good.price;
        if (p.accessories?.includes(good.accessoryId)) return { ok: false, message: `${good.name}は、もう持っています` };
        if ((p.gold ?? 0) < price) return { ok: false, message: `お金が足りません（${price}G・所持 ${p.gold ?? 0}G）` };
        p.gold -= price;
        (p.accessories ??= []).push(good.accessoryId);
        this.updateUI?.();
        this.sound?.playCoin?.();
        return { ok: true, message: `${good.name}を買いました（${price}G）` };
    },

    accessoryGood(m, g) { return { icon: g.accessoryId, label: `${g.name}　${this.shopPrice?.(g.price) ?? g.price}G　${this.accessoryInfo?.(this.accessoryDef(g.accessoryId)) ?? ''}${this.player.accessories?.includes(g.accessoryId) ? '（持っている）' : ''}`, act: () => { m.note = this.buyAccessory(g).message; } }; },

    // レベルが上がって、増えた品の知らせ（訓練所の文）
    merchantShopNews(lv) {
        const D = this.rules?.combat?.merchantShop;
        return [lv === D?.more.level && '道具屋の品が増えた', lv === D?.special.level && '道具屋で、特別品を買えるようになった'];
    }
};
