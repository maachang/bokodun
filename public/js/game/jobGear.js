// 職業（第一職業）ごとの装備の条件。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/character-spec.md「メインのときの装備条件」（ユーザー決定 2026-12-01。実装 2027-01-01）。数値は combat.json の jobGear、職業の区分は jobs.json の gearStyle（ない職業は、制限なし）。
//   シーフ系: 武器が筋力の半分以下の重さ・盾なし・金属の防具なし／ソーサラー系: 杖（盾と、布でない鎧は着けられない）／プリースト系: 鈍器／ミスティック: 杖か鈍器。
//   条件を外れると、武器の攻撃が rate 倍になる（critBlunt なら、クリティカル率も鈍器と同じ）。魔法の威力は変わらない。
//   上位職の上乗せ（jobs.json の attackRate・defenseRate・critBonus・spellRate・healRate・spellCostRate）は、rules.js と character.js で効く。ここは説明の文だけ
//   杖で殴る: gearStyle の職業が杖を認めていれば、選んでいる杖が突進の武器になる（手の武器が条件を満たすときは、手の武器のまま）
import { GEAR_NAMES } from '/js/game/gear.js';
import * as R from '/js/game/rules.js';

const isStaff = (item, classes) => classes?.[item?.weaponClass]?.attack === 'cast';

export const jobGearMethods = {
    jobStyle(job = this.player?.job) {
        const s = this.rules?.jobs?.[job]?.gearStyle;
        return (s && this.rules.combat.jobGear?.[s]) || null;
    },

    // この武器を、この重さで使うときの { rate: 攻撃の倍率, critBlunt: クリティカル率を鈍器と同じにするか, why: 外れた理由 }。条件を満たせば rate 1
    jobAttack(item, weight = this.weaponWeight(item)) {
        const S = this.jobStyle();
        if (!S || !item) return { rate: 1, critBlunt: false, why: '' };
        let why = '';
        if (S.weapons) {   // 使える武器の種類が決まっている（staff: 杖・blunt: 鈍器）
            if (!S.weapons.some((w) => (w === 'staff' ? isStaff(item, this.weaponClasses) : !!item.blunt))) why = S.weaponNote;
        } else if (weight > this.effAbilities().str * this.rules.combat.lightWeaponMaxRatio) why = '武器が重い';
        else if (this.player.equip?.shield) why = '盾を持っている';
        else if (this.gearParts().some((g) => g.heavy)) why = '金属の防具を着けている';
        return why ? { rate: S.rate, critBlunt: !!S.critBlunt, why } : { rate: 1, critBlunt: false, why: '' };
    },

    // この職業では着けられない防具なら、その理由（着けられるなら ''）
    jobGearBlock(kind, def) {
        const S = this.jobStyle();
        if (S?.noShield && kind === 'shield') return `${this.jobName(this.player.job)}は、盾を装備できない`;
        if (S?.armorCategories && kind === 'armor' && !S.armorCategories.includes(def.category)) return `${this.jobName(this.player.job)}は、布の服しか着られない`;
        return '';
    },

    // 突進で使う武器。杖で殴れる職業は、手の武器が条件を外れていれば、選んでいる杖を使う
    getBumpWeapon() {
        const melee = this.getMeleeItem(), S = this.jobStyle(), staff = S?.weapons?.includes('staff') ? this.getFocusItem() : null;
        return staff && !melee?.cursed && (!melee || this.jobAttack(melee).rate < 1) ? staff : melee;
    },

    // 武器の説明に足す文（条件を外れるとき・杖で殴れるとき。なければ ''）
    jobWeaponNote(item, weight) {
        if (!this.rules || !item?.dice || !this.player.abilities) return '';
        const staff = isStaff(item, this.weaponClasses), S = this.jobStyle();
        if (staff) return S?.weapons?.includes('staff') ? '選ぶと、この杖で敵を殴れる' : '';
        const a = this.jobAttack(item, weight);
        return a.rate < 1 ? `この職業では攻撃 ${Math.round(a.rate * 100)}%（${a.why}）` : '';
    },

    // 上位職の上乗せ（jobs.json。ユーザー決定 2026-12-01。クリティカル率の値は仮）の説明。なければ ''
    jobBonusText(job = this.player?.job) {
        const J = this.rules?.jobs?.[job] ?? {}, x = (v) => `${v} 倍`;
        return [J.attackRate && `武器の攻撃 ${x(J.attackRate)}`, J.defenseRate && `防御 ${x(J.defenseRate)}`, J.critBonus && `クリティカル率 +${J.critBonus}（軽い武器）`,
            J.spellRate && `攻撃魔法 ${x(J.spellRate)}`, J.healRate && `回復魔法 ${x(J.healRate)}`, J.spellCostRate && `消費MP ${x(J.spellCostRate)}`].filter(Boolean).join('・');
    },

    // メイン以外の戦闘職の底上げ（rules.js の sideBoost）の説明。例「HP +12（ファイター）・MP +4（ファイター）」。なければ ''
    sideBoostText() {
        const p = this.player, side = this.rules ? R.sideBoost(this.rules, p.jobs?.levels, p.job) : {};
        return [['HP', side.hp], ['MP', side.mp], ['スタミナ', side.stamina]].filter(([, s]) => s?.job).map(([n, s]) => `${n} +${s.add}（${this.jobName(s.job)}）`).join('・');
    },

    // もらう武器・防具の重さと、武器屋・鍛冶屋の「作る」で最初に出る重さ: 持てる最大（gear.js の defaultBuyWeight）。シーフ系の武器だけは、得意な重さ（筋力の半分以下）まで軽くする（いちばん軽くしても重すぎれば、いちばん軽い重さ）
    jobBuyWeight(id) {
        const w = this.defaultBuyWeight(id), e = this.equipDefOf(id), S = this.jobStyle();
        if (e.kind !== 'weapon' || !S || S.weapons) return w;
        return Math.max(e.range[0], Math.min(w, Math.floor(this.effAbilities().str * this.rules.combat.lightWeaponMaxRatio)));
    },

    // 職業が変わって、着けられなくなった防具を外す（持ち物には残る）。外したものの名前
    dropJobGear() {
        const p = this.player, out = [];
        for (const kind of Object.keys(GEAR_NAMES)) {
            const def = this.gearDef(kind, p.equip?.[kind]);
            if (def && !def.cursed && this.jobGearBlock(kind, def)) { p.equip = { ...p.equip, [kind]: null }; out.push(def.name); }
        }
        return out;
    },

    // 作ったばかりの冒険者: 職業に合う武器・防具で始める（player.json の startGear）。選んだ防具・武器だけを替える
    applyStartGear() {
        const p = this.player, S = this.startGearDefs?.[p.job];
        if (!S) return;
        p.owned = { ...p.owned, ...S.owned };
        p.equip = { ...p.equip, ...S.equip };
        const at = (id) => { const i = p.stock.indexOf(id); return i < 0 ? null : i; };
        if (S.melee) p.selMelee = at(S.melee);
        if (S.focus && this.canCarry({ ...this.items[S.focus], id: '' })) p.selFocus = at(S.focus);   // いちばん軽くしても持てない筋力なら、選ばない（重さは、このあと fitStartWeapons が合わせる）
        if (S.light) p.owned[S.melee] = Math.min(p.owned[S.melee], this.jobBuyWeight(S.melee));   // シーフ: 得意になる重さまで軽くする
    }
};
