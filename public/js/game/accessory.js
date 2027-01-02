// アクセサリ（装備 1 枠）。GameEngine のメソッド（this は GameEngine）。
//   仕様: docs/item-spec.md 8 章。定義は equipment.json の accessories（石の名前だけ・ランク・effects）。
//   player.equip.accessory = ID または null。player.accessories = 持っているアクセサリの ID の配列（重さはない）。
//   入手（店・宝箱）は未決。いまは giveAllAccessories（デバッグ用）で持つ。
//   効果（effects）の働きは、段階的に実装する。属性の守り・無効は elementGuard.js。攻撃の属性（attackElement）は elementAttack.js。

const STAT_NAMES = { dex: '器用度', agi: '敏捷度', str: '筋力', vit: '生命力', intel: '知力', mnd: '精神力', end: '持久力' };
const ELEM_NAMES = { fire: '炎', ice: '氷', thunder: '雷', holy: '聖', dark: '闇', poison: '毒' };
const STATUS_NAMES = { poison: '毒', paralysis: '麻痺', burn: '火傷', slow: '鈍足' };

// 効果 1 つの説明文（装備の選択画面用）
export function effectText(e) {
    const el = () => (e.elements.length >= Object.keys(ELEM_NAMES).length ? '全部' : e.elements.map((x) => ELEM_NAMES[x]).join('・')) + '属性';
    switch (e.type) {
        case 'stat': return Object.entries(e.stats).map(([k, v]) => `${STAT_NAMES[k]} +${v}`).join('、');
        case 'immuneStatus': return `${STATUS_NAMES[e.status]}を無効`;
        case 'regen': return `${e.intervalSec}秒ごとに最大HP ${e.hpPct}%${e.mpPct ? `・最大MP ${e.mpPct}%` : ''}回復`;
        case 'speed': return `歩く速さ ${e.pct > 0 ? '+' : ''}${e.pct}%`;
        case 'attackElement': return `武器のダメージの半分が${el()}になる${e.elements.length > 1 ? '（いちばん効くもの）' : ''}`;
        case 'guardElement': return `${el()}のダメージ -${e.reducePct}%`;
        case 'nullElement': return `${el()}のダメージを無効${{ fire: '・火傷を防ぐ', poison: '・毒を防ぐ' }[e.elements[0]] ?? ''}（物理の分は受ける）`;
        case 'maxMp': return `最大MP +${e.pct}%`;
        case 'spellCost': return `呪文の消費MP ×${e.rate}`;
        case 'spellPower': return `呪文の威力 ×${e.rate}`;
        case 'float': return '絶えず浮遊（地面のダメージを受けない）';
        case 'chargeBonusRoll': return `突進攻撃のとき、通常攻撃をもう ${e.rolls} 回判定して足す（クリティカルなし）`;
        // 呪いのアクセサリ（js/game/curse.js）
        case 'weaponPower': return `武器のダメージ ×${e.rate}`;
        case 'maxHpCut': return `最大HP -${e.pct}%`;
        case 'staminaUse': return `スタミナの消費 ×${e.rate}`;
        case 'leech': return `武器で与えたダメージの ${e.pct}% だけ HP が回復`;
        case 'healHp': return e.rate === 0.5 ? '道具と魔法での HP の回復が半分' : `道具と魔法での HP の回復 ×${e.rate}`;
        case 'goldDrop': return `敵が落とすお金 ×${e.rate}`;
        case 'materialDrop': return `敵が素材を落とす率 ×${e.rate}`;
        case 'expRate': return `もらう経験値 ×${e.rate}`;
        case 'damageTaken': return `受けるダメージ ×${e.rate}`;
        case 'search': return `周り ${e.radius} マスの敵の位置が、ミニマップに出る`;
        // 呪いの武器・防具（js/game/curseGear.js）
        case 'critBonus': return `クリティカル率 +${e.pct}%`;
        case 'maxMpCut': return `最大MP -${e.pct}%`;
        case 'chestDrop': return `敵が宝箱を落とす率 ×${e.rate}`;
        case 'hpDrain': return `${e.sec}秒ごとに HP が ${e.pct}% 減る`;
        case 'wound': return `当てた敵に、${e.sec}秒かけて、与えたダメージの ${e.pct}% の傷を残す`;
        case 'streak': return `続けて当てるごとにダメージ +${e.pct}%（最大 +${e.max}%）、戦いの中で ${e.sec}秒当てないと HP が減っていく`;
        // ボス専用の装備（js/game/bossGear.js）
        case 'breakBonus': return `体勢を崩した敵へのダメージ +${Math.round((e.rate - 1) * 100)}%`;
        case 'pierceGuard': return `硬い敵・盾で防ぐ敵にも、ダメージの ${Math.round(e.rate * 100)}% は通る`;
        case 'attackStamina': return `攻撃のスタミナ消費 -${Math.round((1 - e.rate) * 100)}%`;
        case 'dashStamina': return `ダッシュのスタミナ消費 -${Math.round((1 - e.rate) * 100)}%`;
        case 'nthArrow': return `${e.every} 本当てるごとに、${e.every} 本目のダメージ ×${e.rate}`;
        case 'elementShift': return `直前に当てた攻撃魔法と違う属性の魔法のダメージ +${Math.round((e.rate - 1) * 100)}%（無属性は除く）`;
        case 'hitSpeed': return `当てたあと ${e.sec} 秒、歩く速さ +${e.pct}%`;
        case 'knockResist': return `大きく吹き飛ばされる距離 -${Math.round((1 - e.rate) * 100)}%`;
        case 'guardStamina': return 'スタミナを奪われない';
        default: return e.type;
    }
}

export const accessoryMethods = {
    // 定義（equipment.json の accessories）を、ID の表にする
    setAccessoryDefs(equipment) {
        this.accDefs = Object.fromEntries((equipment.accessories ?? []).map((a) => [a.id, a]));
    },

    accessoryList() {
        return Object.values(this.accDefs ?? {});
    },

    accessoryDef(id) {
        return (id && this.accDefs?.[id]) || null;
    },

    hasAccessory(id) {
        return !!this.player.accessories?.includes(id);
    },

    // 着けているアクセサリの効果の一覧（なければ空）
    accessoryEffects() {
        return this.accessoryDef(this.player.equip?.accessory)?.effects ?? [];
    },

    // 着けているアクセサリと防具の、type ごとの効果（例: 'stat'）。防具の効果は、ボス専用の装備だけ（js/game/bossGear.js）
    accEffectsOf(type) {
        return [...this.accessoryEffects(), ...(this.wornGearEffects?.() ?? [])].filter((e) => e.type === type);
    },

    // 能力値（装備の補正込み）。計算には、これを使う。保存・訓練・表示の基本値は player.abilities（アクセサリの補正は含まない）。上限は 50
    effAbilities() {
        const base = this.player.abilities;
        const out = { ...base };
        for (const e of this.accEffectsOf('stat')) for (const [k, v] of Object.entries(e.stats)) if (k in out) out[k] = Math.min(50, out[k] + v);
        return out;
    },

    // 最大MP・歩く速さの倍率（recomputeStats が使う）
    accMaxMp(maxMp) {
        const up = this.accEffectsOf('maxMp').reduce((m, e) => m + Math.max(e.min ?? 0, Math.floor(maxMp * e.pct / 100)), maxMp);
        return this.accEffectsOf('maxMpCut').reduce((m, e) => Math.max(1, Math.floor(m * (1 - e.pct / 100))), up);
    },
    accMaxHp(maxHp) {   // 呪いのアクセサリ: 最大HPが下がる（最低 1）
        return this.accEffectsOf('maxHpCut').reduce((m, e) => Math.max(1, Math.floor(m * (1 - e.pct / 100))), maxHp);
    },
    accSpeedRate() {
        return this.accEffectsOf('speed').reduce((r, e) => r + e.pct / 100, 1);
    },

    // 呪文の消費MP・威力への倍率（最低 1）
    accSpellCost(cost) {
        return this.accEffectsOf('spellCost').reduce((c, e) => Math.max(1, c * e.rate), cost);
    },
    accSpellPower(power) {
        return this.accEffectsOf('spellPower').reduce((v, e) => Math.max(1, Math.floor(v * e.rate)), power);
    },

    // 浮遊しているか（ブルートパーズ）。床の仕掛け・落とし穴・床ダメージ・高所からの落下・地面を打つ範囲攻撃を受けず、2 段の崖は登る動作なしで進める
    isFloating() {
        return this.accEffectsOf('float').length > 0 || this.player.buffs?.fly?.t > 0;   // 魔法のフライ（補助魔法の効果の残り時間）も浮遊
    },

    // 状態異常を無効にするか（毒・麻痺など。猛毒は、毒として呼ばれる）。炎・毒の属性の無効も、火傷・毒を防ぐ（js/game/elementGuard.js）
    isStatusImmune(type) {
        return this.accEffectsOf('immuneStatus').some((e) => e.status === type) || !!this.nullsStatus?.(type);
    },

    // 一定時間ごとの回復（珊瑚・アレキサンドライト）。updateStamina から、毎フレーム呼ぶ
    updateAccessoryRegen(dt) {
        const p = this.player;
        for (const e of this.accEffectsOf('regen')) {
            p.accRegenT = (p.accRegenT ?? 0) + dt;
            if (p.accRegenT < e.intervalSec) continue;
            p.accRegenT -= e.intervalSec;
            if (p.hp > 0) p.hp = Math.min(p.maxHp, p.hp + Math.max(e.min ?? 1, Math.floor(p.maxHp * e.hpPct / 100)));
            if (e.mpPct) p.mp = Math.min(p.maxMp, p.mp + Math.max(e.min ?? 1, Math.floor(p.maxMp * e.mpPct / 100)));
        }
        if (!this.accEffectsOf('regen').length) p.accRegenT = 0;
    },

    // 説明文（ランク・効果。暫定の数値には「暫定」を添える）
    accessoryInfo(def) {
        return `${def.rank}　${def.cursed ? '【呪い】' : ''}${def.effects.map(effectText).join('、')}${def.provisional ? '（暫定）' : ''}`;
    },

    // 着ける・外す（id が null なら外す）。持っていなければ false
    equipAccessory(id) {
        if (id !== null) {
            if (!this.accessoryDef(id)) { console.warn(`未定義のアクセサリです: ${id}`); return false; }
            if (!this.hasAccessory(id)) { this.addPopup('まだ持っていません', '#f87171'); return false; }
        }
        if (this.wornCurse?.() && id !== this.player.equip.accessory) { this.addPopup('呪われていて外せません（神殿で解呪できます）', '#c084fc'); return false; }   // js/game/curse.js
        this.player.equip = { ...this.player.equip, accessory: id };
        this.recomputeStats?.();   // 能力値・最大MP・速さに効くものがあるため
        this.updateEquipHud();
        return true;
    },

    // デバッグ・テスト用: 定義済みのアクセサリを、全部持っている状態にする（入手の仕組みは未決）
    giveAllAccessories() {
        this.player.accessories = this.accessoryList().map((a) => a.id);
    }
};
