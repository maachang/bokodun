// ボス専用の装備（equipment.json の boss: true）の、特別な効果。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様（ユーザー決定 2026-12-30。docs/item-spec.md 6-2「ボス専用の装備」）: そのボスの素材で、鍛冶屋で作る。宝箱・敵の落とす装備・店には、出ない。数値は草案・仮。
//   効果は、装備の定義の effects（[{ type, … }]）。アクセサリと同じ type（search・immuneStatus など）も使える（accessory.js の accEffectsOf が、着けている防具の分も合わせて返す）
//   武器の効果は、その武器で攻撃したときだけ働く
const PIERCED = '#fbbf24';

export const bossGearMethods = {
    isBossGear(id) { return !!this.equipDefOf(id)?.def.boss; },

    // 着けている防具の効果の一覧（gearParts は、重さの計算で能力値を見るので、ここでは使わない）
    wornGearEffects() {
        const worn = Object.entries(this.player.equip ?? {}).flatMap(([kind, id]) => (kind === 'accessory' ? [] : this.gearDef(kind, id)?.effects ?? []));
        return [...worn, ...(this.heldCurseEffects?.() ?? [])];   // 持っている呪いの武器の代償（js/game/curseGear.js）
    },

    weaponEffect(weapon, type) { return weapon?.effects?.find((e) => e.type === type) ?? null; },

    // スタミナの消費の倍率（kind: 'attack' は手に持った近接武器の、'dash' は防具の効果）
    gearStaminaRate(kind) {
        if (kind === 'attack') return this.weaponEffect(this.getMeleeItem?.(), 'attackStamina')?.rate ?? 1;
        return this.wornGearEffects().filter((e) => e.type === 'dashStamina').reduce((r, e) => r * e.rate, 1);
    },

    // 吹き飛ばされる強さ。ふつうの体当たり（1.0 以下）は変えず、大きく飛ばす攻撃だけを弱める（1.0 より弱くはしない）
    gearKnockScale(scale) {
        const rate = this.wornGearEffects().filter((e) => e.type === 'knockResist').reduce((r, e) => r * e.rate, 1);
        return scale > 1 ? Math.max(1, scale * rate) : scale;
    },

    // 体勢を崩した敵（受けるダメージが増えている間）への上乗せ
    breakBonus(weapon, m, damage) {
        const e = this.weaponEffect(weapon, 'breakBonus');
        return e && (m.damageTakenScale ?? 1) > 1 ? Math.floor(damage * e.rate) : damage;
    },

    // 近接の攻撃が当たったあと: しばらく速く歩ける
    meleeHitEffects(weapon) {
        const e = this.weaponEffect(weapon, 'hitSpeed');
        if (e) this.player.buffs = { ...this.player.buffs, hitSpeed: { t: e.sec, rate: 1 + e.pct / 100 } };
    },

    // いまの歩く速さの倍率（氷狼の剣: 当てたあと、しばらく速い）
    hitSpeedRate() {
        const b = this.player.buffs?.hitSpeed;
        return b?.t > 0 ? b.rate : 1;
    },

    // 矢が当たるごとに数えて、every 本目のダメージを増やす（外れた矢は、数えない）
    arrowHitDamage(p, damage) {
        const e = this.weaponEffect(p.weapon, 'nthArrow');
        if (!e) return damage;
        this.player.arrowHits = ((this.player.arrowHits ?? 0) + 1) % e.every;
        if (this.player.arrowHits) return damage;
        p.label = `${e.every} 本目`;
        return Math.floor(damage * e.rate);
    },

    // 三色の杖: 直前に当てた攻撃魔法と、違う属性の魔法を当てると、ダメージが増える。無属性の魔法は、数えない（増えず、直前の属性も変わらない）
    //   cast: 1 回の魔法で共有する印。拡散弾の 2 発目・範囲魔法の 2 体目も、同じ扱いにする。cast.shift: 増えたか（表示用）
    spellHitDamage(cast, element, damage) {
        const e = cast && this.weaponEffect(this.getFocusItem?.(), 'elementShift'), p = this.player;
        if (!e || !element || element === 'none') return damage;
        if (cast.shift === undefined) { cast.shift = !!p.lastElement && p.lastElement !== element; p.lastElement = element; }
        return cast.shift ? Math.floor(damage * e.rate) : damage;
    },

    // 守りを打ち抜いたときの表示（通った量）。打ち抜いていなければ false
    pierceFeedback(m) {
        if (!m.lastPierced || m.lastWarded) return false;
        this.addPopup(`守りを打ち抜いた! -${Math.max(1, Math.floor(m.lastPierced))}`, PIERCED, m.x, m.z);
        return true;
    }
};
