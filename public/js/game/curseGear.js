// 呪いの武器・防具（equipment.json の cursed: true）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）
//   仕様: docs/item-spec.md 8-5（案に「OK」2027-01-02。名前・数値は仮）。解呪の画面と代金は js/game/curse.js
//   防具の効果は、着けている間いつも働く。武器の良い効果（ダメージ・クリティカル・吸収など）は、その武器で攻撃したときだけ。武器の代償（ALWAYS）は、持っている間いつも働く
//   武器と杖は、別の枠。呪いの武器は、ほかの近接武器に替えられない。呪いの杖は、ほかの杖に替えられない（弓と魔法は使える）
const ALWAYS = new Set(['maxHpCut', 'maxMpCut', 'damageTaken', 'staminaUse', 'healHp', 'hpDrain', 'spellPower']);
const SLOT_NAMES = { accessory: 'アクセサリ', armor: '鎧', helm: '兜', shield: '盾', melee: '武器', focus: '杖' };
const CURSE_COLOR = '#c084fc', WOUND_COLOR = '#ef4444';

export const curseGearMethods = {
    // いま持っている、呪いの武器・杖 [{ slot: 'melee' | 'focus', def }]
    heldCurses() {
        if (!this.player?.stock || !this.items) return [];
        return [['melee', this.getSlotItem?.(this.player.selMelee)], ['focus', this.getSlotItem?.(this.player.selFocus)]].filter(([, d]) => d?.cursed).map(([slot, def]) => ({ slot, def }));
    },

    // いま着けている・持っている、呪いの装備の全部 [{ slot, def }]
    wornCurses() {
        const a = this.wornCurse?.(), eq = this.player.equip ?? {};
        const gear = ['armor', 'helm', 'shield'].map((slot) => ({ slot, def: this.gearDef?.(slot, eq[slot]) })).filter((x) => x.def?.cursed);
        return [...this.heldCurses(), ...gear, ...(a ? [{ slot: 'accessory', def: a }] : [])];
    },
    curseIn(slot) { return this.wornCurses().find((x) => x.slot === slot)?.def ?? null; },
    curseSlotName(slot) { return SLOT_NAMES[slot]; },

    // 呪いで替えられないなら、知らせて true
    curseLocked(slot, id) {
        const c = this.curseIn(slot);
        if (!c || c.id === id) return false;
        this.addPopup?.(`${c.name}に呪われていて、替えられません（神殿で解呪できます）`, CURSE_COLOR);
        return true;
    },

    // 持っている武器の代償（いつも働く分）。accessory.js の accEffectsOf が、防具・アクセサリの分と合わせる
    heldCurseEffects() { return this.heldCurses().flatMap(({ def }) => (def.effects ?? []).filter((e) => ALWAYS.has(e.type))); },

    // その武器で攻撃したときの、ダメージの倍率（武器の上乗せ・血に飢えた槍の連続）
    cursedWeaponRate(weapon) {
        const e = weapon?.cursed && this.weaponEffect(weapon, 'streak');
        return (weapon?.cursed ? this.weaponEffect(weapon, 'weaponPower')?.rate ?? 1 : 1) * (e ? 1 + Math.min(e.max, (this.player.streak ?? 0) * e.pct) / 100 : 1);
    },

    // 近接の攻撃が当たったあと: 連続の数・治らない傷。before は、当てる前の敵の HP
    cursedHit(weapon, m, before) {
        if (!weapon?.cursed) return;
        const p = this.player, w = this.weaponEffect(weapon, 'wound'), dealt = before - Math.max(0, m.hp);
        if (this.weaponEffect(weapon, 'streak')) { p.streak = (p.streak ?? 0) + 1; p.thirstT = 0; }
        if (w && dealt > 0 && m.hp > 0) m.wound = { left: (m.wound?.left ?? 0) + dealt * w.pct / 100, t: w.sec, tick: m.wound?.tick ?? 1 };
    },

    // 毎フレーム（interact.js の updateStamina から）
    updateCurseGear(dt) {
        const p = this.player;
        const D = this.accEffectsOf('hpDrain');   // 一定時間ごとに、HP が減る（複数あれば、合わせた分）
        p.drainT = D.length ? (p.drainT ?? 0) + dt : 0;
        if (D.length && p.drainT >= D[0].sec) { p.drainT -= D[0].sec; this.curseDrain(D.reduce((s, e) => s + e.pct, 0)); }
        this.updateThirst(dt);
        this.updateWounds(dt);
    },

    // 呪いで HP が減る。これで倒れることはない（1 は残る）
    curseDrain(pct) {
        const p = this.player;
        if (p.hp > 1) p.hp = Math.max(1, p.hp - Math.max(1, Math.floor(p.maxHp * pct / 100)));
    },

    // 血に飢えた槍: 敵に追われている間に、しばらく当てないと、連続が切れて、1 秒ごとに HP が減る
    updateThirst(dt) {
        const p = this.player, e = this.weaponEffect(this.curseIn('melee'), 'streak');
        if (!e) { p.streak = 0; p.thirstT = 0; return; }
        const before = p.thirstT ?? 0;
        p.thirstT = before + dt;
        if (p.thirstT < e.sec) return;
        p.streak = 0;
        if (!(this.monsters ?? []).some((m) => m.hp > 0 && m.state === 'chase')) { p.thirstT = e.sec - 1; return; }   // 戦いの外では減らない
        if (before < e.sec) this.addPopup?.('槍が血を求めている…', CURSE_COLOR);
        if (Math.floor(p.thirstT) > Math.floor(before)) this.curseDrain(e.drain);
    },

    // 治らない傷: 残りのダメージを、残りの秒数で割って、1 秒ごとに与える
    updateWounds(dt) {
        for (const m of [...(this.monsters ?? [])]) {
            const w = m.wound;
            if (!w) continue;
            if (!(m.hp > 0)) { m.wound = null; continue; }
            if ((w.tick -= dt) > 0) continue;
            const n = Math.max(1, Math.round(w.left / Math.max(1, w.t)));
            w.tick += 1; w.t -= 1; w.left -= n;
            if (w.t <= 0 || w.left <= 0) m.wound = null;
            if (m.untouchable) continue;
            const dead = m.takeDamage(n, null);
            this.addPopup?.(`傷 -${n}`, WOUND_COLOR, m.x, m.z);
            if (dead) this.onEnemyDefeated(m);
        }
    },

    // 宝箱の A ランクの抽選に混ぜる、呪いの武器・防具の ID
    cursedGearIds() { return [...Object.values(this.items), ...Object.values(this.gearDefs).flatMap((k) => Object.values(k))].filter((d) => d.cursed).map((d) => d.id); },

    // アイコンの代わり（絵ができるまで、近い種類の絵を使う）
    iconIdOf(id) { return (id && this.equipDefOf?.(id)?.def.iconOf) || id; }
};
