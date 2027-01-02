// 呪いのアクセサリ（equipment.json の accessories の cursed: true）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）
//   仕様: docs/item-spec.md 8-4（案に「OK」2027-01-02。数値は combat.json の curse・仮）
//   強い効果と、悪い効果がある。着けると、外すことも、替えることもできない（死んでも、そのまま）。神殿の「解呪」（shops.json の liftCurse: true）か、ビショップの力で外す。石は手元に残る
//   敵から受ける状態異常の「呪い」（player.status.curse）とは、別のもの
const gold = (n) => `${n.toLocaleString('en-US')}G`;

export const curseMethods = {
    curseDef() { return this.rules?.combat?.curse ?? null; },

    // いま着けている、呪いのアクセサリの定義（なければ null）
    wornCurse() {
        const a = this.accessoryDef(this.player.equip?.accessory);
        return a?.cursed ? a : null;
    },

    // 効果の倍率（weaponPower・healHp・goldDrop・materialDrop・expRate・damageTaken・staminaUse）。なければ 1
    accRate(type) { return this.accEffectsOf(type).reduce((r, e) => r * e.rate, 1); },

    // 武器で与えたダメージ（実際に減った敵の HP）の一部を、HP にする。端数は、次へ持ち越す
    leechHp(m, before) {
        const e = this.accEffectsOf('leech')[0], p = this.player, dealt = before - Math.max(0, m.hp);
        if (!e || dealt <= 0 || p.hp <= 0 || p.hp >= p.maxHp) return;
        const sum = (this.leechRest ?? 0) + dealt * e.pct / 100, n = Math.floor(sum);
        this.leechRest = sum - n;
        p.hp = Math.min(p.maxHp, p.hp + n);
    },

    // ---- 解呪 ----
    canLiftCurse() { const s = this.curseDef()?.self; return !!s && (this.player.jobs?.levels?.[s.job] ?? 0) >= s.level; },
    liftFee() { const a = this.wornCurse(); return !a || this.canLiftCurse() ? 0 : this.curseDef().fee[a.rank]; },

    // 外す。temple: 神殿で頼む。{ ok, message }
    liftCurse(temple = false) {
        const a = this.wornCurse(), p = this.player, fee = this.liftFee();
        if (!a) return { ok: false, message: '呪いのアクセサリは、着けていません' };
        if (fee && !temple) return { ok: false, message: '呪われていて、外せません（神殿で、解呪できます）' };
        if ((p.gold ?? 0) < fee) return { ok: false, message: `お金が足りません（${gold(fee)}・所持 ${gold(p.gold ?? 0)}）` };
        p.gold = (p.gold ?? 0) - fee;
        p.equip = { ...p.equip, accessory: null };
        this.recomputeStats?.(); this.updateEquipHud?.(); this.updateUI?.(); this.sound?.playLevelClear?.();
        return { ok: true, message: `${a.name}の呪いが解けて、外れました（石は、手元に残ります）` };
    },

    // 神殿の top 画面に足す選択肢
    curseChoices(m, shop) {
        if (!shop.liftCurse) return [];
        const a = this.wornCurse(), fee = this.liftFee();
        return [{ label: a ? `解呪する　${a.name}　${fee ? gold(fee) : '無料（ビショップの力）'}` : '解呪する（呪いのアクセサリは、着けていない）', act: () => { m.note = this.liftCurse(true).message; } }];
    },

    // 装備の画面（js/playUi.js）: 着ける前の確認の文
    curseWarning(a) { return `${a.name}には、呪いがかかっています。着けると、外すことも、ほかのアクセサリに替えることもできません。外すには、神殿の解呪（${gold(this.curseDef().fee[a.rank])}）が要ります。`; }
};
