// 与える攻撃の属性と、敵の弱点（enemies.json の magicRates: 属性 → 効きやすさ %。ない属性は 100）。GameEngine のメソッド（this は GameEngine）
//   仕様: docs/item-spec.md 8-2e・docs/enemy-spec.md 4 章。数値は仮
//   武器: 属性の付くアクセサリ（attackElement）を着けていると、ダメージの半分が、その属性になる。属性が 2 つ以上なら、いちばん効くものを使う
//   魔法: 全体に、効きやすさを掛ける
//   weaponImmunity 'normal'（ゴースト・ファントム）: ふつうの武器と、無属性の魔法は、効かない。効く武器: 「+1」以上・ボス専用・エンチャントの魔法か道具を使っている間（ユーザー決定 2027-01-02）
const SHARE = 0.5, WEAK_RATE = 1.5, RESIST_RATE = 0.5;
const NAMES = { fire: '炎', ice: '氷', thunder: '雷', holy: '聖', dark: '闇', poison: '毒' };

export const elementAttackMethods = {
    // その敵への、属性の効きやすさ（1 = ふつう）
    foeElementRate(m, el) {
        if (m.isImmuneTo?.(el)) return 0;
        return (this.enemyDefinitions?.[m.type]?.magicRates?.[el] ?? 100) / 100;
    },

    resistsMundane(m) { return this.enemyDefinitions?.[m.type]?.weaponImmunity === 'normal'; },

    // 魔法の力が宿った武器か（「+1」以上・ボス専用・エンチャントの魔法〔attackRate〕か道具〔enchant〕が効いている間）
    isMagicWeapon(weapon) {
        const b = this.player.buffs;
        return !!weapon?.boss || !!weapon?.cursed || b?.attackRate?.t > 0 || b?.enchant?.t > 0 || (!!weapon && this.weaponPlus(weapon.id) > 0);
    },

    // 魔法が、まったく効かないか（属性が効かない敵・無属性が効かないゴースト）
    spellUseless(m, element) { return m.isImmuneTo(element) || ((!element || element === 'none') && this.resistsMundane(m)); },

    // 武器のダメージ → 実際に与えるダメージ（効かなければ 0）
    weaponDealt(m, damage, weapon) {
        const els = this.accEffectsOf('attackElement').flatMap((e) => e.elements);
        const rate = els.length ? Math.max(...els.map((el) => this.foeElementRate(m, el))) : null;
        const body = this.resistsMundane(m) && !this.isMagicWeapon(weapon) ? 0 : 1;
        m.hitNote = this.elementNote(rate);
        if (rate === null) return damage * body;
        const r = (1 - SHARE) * body + SHARE * rate;
        return r > 0 ? Math.max(1, Math.round(damage * r)) : 0;
    },

    // 魔法のダメージ → 実際に与えるダメージ
    spellDealt(m, damage, element) {
        const plain = !element || element === 'none', el = plain ? 1 : this.foeElementRate(m, element);
        m.hitNote = this.elementNote(el);
        const rate = plain ? 1 : el * (this.enemyDefinitions?.[m.type]?.spellRate ?? 1);   // spellRate: 属性のある魔法だけが、全体に効きにくい敵（守衛）。属性を付けた武器には、掛けない
        return rate === 1 ? damage : Math.max(1, Math.round(damage * rate));
    },

    // ふつうの武器が効かなかったときの知らせ。効かせ方は、その敵で 1 度だけ、下の段に出す
    weaponUselessNotice(m) {
        this.addPopup('武器が効かない！', '#94a3b8', m.x, m.z);
        if (m.uselessHinted) return;
        m.uselessHinted = true;
        this.addPopup('エンチャントか「+1」なら効く', '#fde68a', null, null, 5, 2500);
    },

    // ダメージの文字に添える知らせ
    elementNote(rate) {
        if (rate === null) return '';
        return rate >= WEAK_RATE ? '（弱点！）' : rate <= RESIST_RATE ? '（効きにくい）' : '';
    },

    // セージの「敵の情報」カードに出す弱点（なければ ''）
    foeWeakText(m) {
        const els = Object.keys(NAMES).filter((el) => this.foeElementRate(m, el) >= WEAK_RATE);
        return els.length ? `弱点 ${els.map((el) => NAMES[el]).join('・')}` : '';
    }
};
