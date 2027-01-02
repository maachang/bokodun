// 自動使用: 持っている回復・状態異常・蘇生の道具を、必要になったとき、自動で使う（アイテムごとに ON/OFF。既定は OFF）。
//   GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。仕様: docs/item-spec.md 4 章（ユーザー決定: 自動使用は、個別に ON/OFF。麻痺は死亡と同じ扱い・睡眠なし）。
//   発動条件（HP が何 % 以下など）と優先順位は、ユーザー未決のため、草案（仮）で入れた（2026-12-08）:
//     HP: 最大 HP の 30% 以下／MP: 最大 MP の 20% 以下／スタミナ: 力尽きたとき／毒・猛毒・麻痺: かかったとき（麻痺は、死亡と同じ扱いなので、すぐ）／蘇生: HP が 0 になったとき
//     優先順位: 回復は、足りない分を埋められる中で、いちばん弱い道具（なければ、いちばん強い道具）。1 回使ったら、1 秒は次を使わない。
import * as R from '/js/game/rules.js';

export const AUTO_HP_RATIO = 0.3;   // 草案・仮
export const AUTO_MP_RATIO = 0.2;   // 草案・仮
export const AUTO_COOLDOWN = 1.0;   // 草案・仮（秒）

export const autoUseMethods = {
    isAutoUse(id) { return !!this.player.autoUse?.[id]; },
    setAutoUse(id, on) { if (this.items[id]?.autoUsable) (this.player.autoUse ??= {})[id] = !!on; },

    // 回復の見込み量（ダイスは平均で数える）。道具の倍率（薬師・医術師）も含める
    expectedHeal(effect) {
        const d = effect.dice;
        if (!d) return 0;   // 状態異常を治す道具は、ダイスがない
        return Math.floor(R.tableValue(this.rules, effect.weight, d.n * (1 + Math.floor(d.m / 2)) + d.k) * this.healItemRate() * (effect.type === 'heal_hp' ? this.accRate?.('healHp') ?? 1 : 1));
    },

    // 自動使用の ON で、持っていて、効果の種類が type の道具のうち、不足分 need を埋められるいちばん弱いもの（なければ、いちばん強いもの）。なければ null
    pickAutoItem(type, need) {
        const list = Object.keys(this.player.inventory ?? {}).filter((id) => this.isAutoUse(id) && this.items[id]?.effect?.type === type && this.itemCount(id) > 0)
            .map((id) => ({ id, heal: this.expectedHeal(this.items[id].effect) })).sort((a, b) => a.heal - b.heal);
        return (list.find((x) => x.heal >= need) ?? list[list.length - 1])?.id ?? null;
    },

    // 毎フレーム: 必要になったら、自動で使う（使うのは useItem と同じ。効果がなければ減らない）
    updateAutoUse(dt) {
        const p = this.player;
        if (p.dying || p.hp <= 0) return;
        p.autoUseCd = Math.max(0, (p.autoUseCd ?? 0) - dt);
        if (p.autoUseCd > 0 || !p.autoUse || !Object.values(p.autoUse).some(Boolean)) return;
        const use = (id) => {
            if (!id) return false;
            const r = this.useItem(id);
            if (!r.ok) return false;
            p.autoUseCd = this.medicine?.('apothecary', 'autoQuick')?.cooldown ?? AUTO_COOLDOWN;   // 薬師 Lv30 で短い（js/game/supportJobs.js）
            this.addPopup?.(`自動使用: ${r.message}`, '#7dd3fc');
            return true;
        };
        const st = p.status ?? {}, any = this.medicine?.('physician', 'cureAll') ? ['cure_poison', 'cure_paralysis', 'cure_venom'] : [];   // 医術師 Lv30: 専用の道具がなければ、ほかの治す道具を使う
        const hpAt = this.autoHpChoices?.() && p.autoHp ? p.autoHp / 100 : AUTO_HP_RATIO;   // 医術師 Lv20: 目安を選べる
        if (st.paralysis?.t > 0 && use(this.pickAutoItem('cure_paralysis', 0))) return;   // 麻痺は、死亡と同じ扱い（動けない）。すぐ治す
        if (st.venom?.t > 0 && (use(this.pickAutoItem('cure_venom', 0)) || use(this.pickAutoItem('cure_poison', 0)))) return;   // 毒消しは、条件を満たさない人だと効かない（useItem が断る）
        if (st.poison?.t > 0 && use(this.pickAutoItem('cure_poison', 0))) return;
        if ((st.paralysis?.t > 0 || st.venom?.t > 0 || st.poison?.t > 0) && any.some((k) => use(this.pickAutoItem(k, 0)))) return;
        if (p.hp <= p.maxHp * hpAt && use(this.pickAutoItem('heal_hp', p.maxHp - p.hp))) return;
        if (p.mp <= p.maxMp * AUTO_MP_RATIO && use(this.pickAutoItem('heal_mp', p.maxMp - p.mp))) return;
        if (p.staminaExhausted && use(this.pickAutoItem('heal_stamina', p.maxStamina - p.stamina))) return;
    },

    // 死ぬ直前（HP が 0 になったとき）: 蘇生の薬の自動使用が ON で、持っていれば、使って、復帰する。復帰したら true（奈落の底は、対象外）
    tryAutoRevive(cause = '') {
        const p = this.player, id = this.pickAutoItem('revive', 0);
        if (!id || cause.includes('奈落')) return false;
        this.removeItem(id, 1);
        p.hp = Math.max(1, Math.min(p.maxHp, Math.floor((this.rollHealHp ?? this.rollHealAmount).call(this, this.items[id].effect) * (this.medicine?.('physician', 'revive')?.rate ?? 1))));   // 医術師 Lv50 で増える
        p.status = {}; p.isInvincible = true; p.invincibleTimer = 2;
        this.addPopup?.(`自動使用: ${this.items[id].name}で、復帰した（HP ${Math.round(p.hp)}）`, '#7dd3fc');
        this.updateUI?.();
        return true;
    }
};
