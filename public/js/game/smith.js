// 鍛冶屋での強化。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。店のメニュー（interact.js）の、shops.json の smith: true の店。
//   仕様（ユーザー決定 2026-12-30）: 武器・鎧・兜・盾の「+」を 1 つ増やす（最大 plusMax）。お金と素材がいる。失敗すると、装備・素材・お金は、すべてなくなる。代金は、武器も防具も同じで、+1 から、とても高い。
//   結果は、成功でも失敗でも、すぐに自動でセーブする（読み込み直して、失敗をなかったことにできないように。ユーザー決定 2026-12-30）。倒れたときに戻る所（guildLastId）は、変えない
//   代金・素材・成功率は combat.json の smith（すべて仮）。職業に関係なく頼める。職業「鍛冶」のレベルで、成功率が上がる。素材の品質は、まだない（docs/item-spec.md 6-2）
//   作成（素材で、新しい武器・防具を作る）は js/game/craft.js
//   「+」の効き目: 刃物・弓はクリティカル率、鈍器はダメージ表を引く重さ（rules.js の critRate・resolveAttack）、防具はその部位の防御（rules.js の rollDefense）
import { GEAR_KINDS } from '/js/game/gear.js';

const note = (t) => `<div style="margin:6px 0;color:#94a3b8">${t}</div>`;
const gold = (n) => `${n.toLocaleString('en-US')}G`;

export const smithMethods = {
    // 強化できる装備か（杖・ロッドは、「+」の効き目がないので、受けない）
    canSmith(id) {
        const e = this.equipDefOf(id);
        return !!e && id !== 'fists' && this.isOwned(id) && (e.kind !== 'weapon' || this.weaponClasses?.[e.def.weaponClass]?.attack !== 'cast');
    },

    // 次の強化の内容 { plus: 強化後の +値, price, materials: [{ id, name, need, have }], rate }。これ以上強化できないなら null
    smithPlan(id) {
        const d = this.rules.combat, S = d.smith, now = this.weaponPlus(id);
        if (!this.canSmith(id) || now >= (d.plusMax ?? 3)) return null;
        const materials = Object.entries(S.materials[now]).map(([mid, need]) => ({ id: mid, name: this.items[mid]?.name ?? mid, need, have: this.itemCount(mid) }));
        const rate = this.smithRate?.(S.rate[now]) ?? S.rate[now];   // 職業「鍛冶」の上乗せ（js/game/supportJobs.js）
        return { plus: now + 1, price: S.price[now], materials, rate, bonus: rate - S.rate[now] };
    },

    // 強化する。{ ok: 頼めたか, success: 成功したか, message }
    smithEquipment(id, rng = Math.random) {
        const p = this.player, plan = this.smithPlan(id);
        if (!plan) return { ok: false, message: 'これ以上は、強化できません' };
        if ((p.gold ?? 0) < plan.price) return { ok: false, message: `お金が足りません（${gold(plan.price)}・所持 ${gold(p.gold ?? 0)}）` };
        const lack = plan.materials.filter((m) => m.have < m.need);
        if (lack.length) return { ok: false, message: `素材が足りません（${lack.map((m) => `${m.name} あと ${m.need - m.have} 個`).join('・')}）` };
        const name = this.equipDefOf(id).def.name;
        p.gold -= plan.price;
        for (const m of plan.materials) this.removeItem(m.id, m.need);
        const success = rng() < plan.rate;
        if (success) this.givePlus(id, plan.plus);
        else this.loseEquipment(id);
        this.updateEquipHud?.();
        this.updateUI?.();
        if (success) this.sound?.playLevelClear?.(); else this.sound?.playUiCancel?.();
        return { ok: true, success, message: success ? `うまくいった！ ${name}+${plan.plus} になった。` : `……すまん、失敗だ。${name}は、砕けてしまった。` };
    },

    // 強化して、結果を自動でセーブする（メニューの「強化する」）。セーブが終わるまで、次の強化は頼めない。セーブできなければ、知らせる
    async smithAndSave(m, rng = Math.random) {
        if (this.smithSaving) { m.note = 'セーブしています。少し待ってください'; return; }
        const r = this.smithEquipment(m.smithId, rng);
        m.note = r.message;
        if (!r.ok) return;
        m.screen = 'enhance'; m.index = 0;
        if (this.trial) return;   // お試しの冒険者は、保存しない
        this.smithSaving = true;
        m.note = `${r.message}\nセーブしています…`;
        let s;
        try { s = await this.saveCharacter(); } finally { this.smithSaving = false; }
        const done = s.ok ? 'セーブしました。' : `セーブできませんでした。（${s.message}）`;
        if (this.shopMenu === m) { m.note = `${r.message}\n${done}`; this.renderShopMenu?.(); }
        else if (!s.ok) this.addPopup?.(done, '#f87171');   // 画面を閉じたあと
    },

    // 装備をなくす（装備中なら外し、武器の枠からも外す）
    loseEquipment(id) {
        const p = this.player;
        for (const k of ['selMelee', 'selFocus']) if (p[k] !== null && p.stock[p[k]] === id) p[k] = null;
        p.stock = p.stock.map((s) => (s === id ? null : s));
        for (const k of GEAR_KINDS) if (p.equip?.[k] === id) p.equip = { ...p.equip, [k]: null };
        delete p.owned[id];
        if (p.plus) delete p.plus[id];
    },

    // メニューの選択肢（top: 強化するか、作るか／enhance: 装備の一覧／smith: 確かめる画面。はじめのカーソルは「やめる」）
    smithChoices(m) {
        if (String(m.screen).startsWith('craft')) return this.craftChoices(m);   // 作成（js/game/craft.js）
        const go = (screen, index = 0) => () => { m.screen = screen; m.index = index; m.note = ''; };
        if (m.screen === 'top') return [{ label: '強化する（「+」を増やす）', act: go('enhance') }, { label: '作る（素材で、新しい装備を）', act: go('craft') }, { label: 'やめる', act: () => this.closeShopMenu() }];
        if (m.screen === 'smith') {
            const plan = this.smithPlan(m.smithId);
            return [...(plan ? [{ label: `強化する　${gold(plan.price)}`, act: () => this.smithAndSave(m) }] : []), { label: 'やめる', act: go('enhance') }];
        }
        const list = Object.keys(this.player.owned ?? {}).filter((id) => this.canSmith(id)).map((id) => {
            const e = this.equipDefOf(id), plan = this.smithPlan(id);
            const label = `${this.itemLabel(e.def)}（重さ ${this.player.owned[id]}${this.isGearInUse(id) ? '・装備中' : ''}）　${plan ? `+${plan.plus} へ ${gold(plan.price)}` : 'これ以上は強化できない'}`;
            return { icon: id, label, act: () => { if (!plan) { m.note = 'これ以上は、強化できません'; return; } m.screen = 'smith'; m.smithId = id; m.index = 1; m.note = ''; } };
        });
        return [...list, { label: 'もどる', act: go('top') }];
    },

    smithTitle(m) { return this.craftTitle(m) ?? { enhance: '強化する', smith: '強化の確認' }[m.screen] ?? null; },   // null: ふつうの店の見出し

    // 主人の言葉（結果の知らせがないとき。top は、店の見出しの言葉）
    smithSpeech(m) { return { enhance: 'どいつを鍛える？', smith: '失敗すれば、そいつは砕ける。それでも、やるか？', craft: '何を作る？ 素材は、そろっているか？', craftList: 'どれを作る？', craftMake: '重さは、どうする？' }[m.screen]; },

    // Esc で戻る画面
    smithBack(m) { return { smith: 'enhance', craftList: 'craft', craftMake: 'craftList' }[m.screen] ?? 'top'; },

    // 見出しの下の説明（enhance: きまり／smith: 上がる量・素材・成功率と、なくなることの注意）
    smithInfo(m) {
        if (m.screen === 'top') return note(`所持金 ${gold(this.player.gold ?? 0)}`);
        if (String(m.screen).startsWith('craft')) return this.craftInfo(m);
        const plan = m.screen === 'smith' && this.smithPlan(m.smithId);
        if (!plan) return note(`「+」を 1 つ増やす（最大 +${this.rules.combat.plusMax ?? 3}）。失敗すると、装備も、素材も、お金も、なくなる　所持金 ${gold(this.player.gold ?? 0)}`);
        const e = this.equipDefOf(m.smithId), mats = plan.materials.map((x) => `<span style="color:${x.have >= x.need ? '#86efac' : '#f87171'}">${x.name} ${x.need} 個（所持 ${x.have}）</span>`).join('　');
        return `<div style="margin:6px 0">${e.def.boss ? '<b style="color:#f87171">【ボス専用】</b>' : ''}${this.itemLabel(e.def)} → <b style="color:#fde68a">${e.def.name}+${plan.plus}</b>　${this.smithEffectText(e)}</div>`
            + `<div style="margin:6px 0">代金 <span style="color:${(this.player.gold ?? 0) >= plan.price ? '#86efac' : '#f87171'}">${gold(plan.price)}（所持 ${gold(this.player.gold ?? 0)}）</span>　${mats}</div>`
            + `<div style="margin:6px 0">成功率 <b style="color:#fde68a">${Math.round(plan.rate * 100)}%</b>${plan.bonus > 0 ? `（鍛冶 +${Math.round(plan.bonus * 100)}）` : ''}　<span style="color:#f87171">失敗すると、${e.def.name}も、素材も、お金も、なくなる</span>　<span style="color:#94a3b8">結果は、自動でセーブされる</span></div>`;
    },

    // 「+」1 つで上がるもの
    smithEffectText(e) {
        const c = this.rules.combat;
        if (e.kind !== 'weapon') return `この防具の防御 +${Math.round((c.plusDefense ?? 0) * 100)}%`;
        return e.def.blunt ? `重さ ${c.plusBluntWeight} ぶん、強い一撃になる（重さは変わらない）` : `クリティカル率 +${c.plusCritBonus} ポイント`;
    }
};
