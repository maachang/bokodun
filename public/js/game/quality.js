// 素材の品質（+1〜+3）と、錬金術師の合成。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/item-spec.md 6 章・6-2-1。確率と数値は combat.json の combine・smith.qualityBonus（仮）。宝箱から出る確率は js/game/enemyChest.js の CHEST_LOOT（決定済み）
//   品質つきの素材は、別の種類の道具（ID は「素材 ID + _q1〜_q3」）。js/game/itemDefs.js が定義を作る。作成の素材・集める依頼には、品質の付かないものだけを使う
//   合成: 鍛冶屋で、同じ素材・同じ品質の 2 個から、1 つ上を 1 個作る。失敗すると 2 個ともなくなる（Lv30 からは 1 個残る）。結果は、強化と同じく自動でセーブする
import { MAX_KINDS, MAX_COUNT } from '/js/game/inventory.js';
import { MAX_QUALITY, baseItemId, qualityId, qualityOf } from '/js/game/qualityId.js';

const PAIR = 2;   // 1 回の合成に使う個数
const ALCHEMIST = 'alchemist';
const note = (t) => `<div style="margin:6px 0;color:#94a3b8">${t}</div>`;
const pct = (r) => `${Math.round(r * 100)}%`;

export const qualityMethods = {
    // いまの錬金術師のレベルで使える、合成の段（combat.json の combine.levels の 1 件。錬金術師でなければ null）
    combineStep() {
        const lv = this.player?.jobs?.levels?.[ALCHEMIST] ?? 0;
        return (this.rules?.combat?.combine?.levels ?? []).filter((s) => lv >= s.level).at(-1) ?? null;
    },

    // 合成の内容 { to: できる素材, rate, keep: 失敗で残る個数, have }。できないなら null
    combinePlan(id) {
        const q = qualityOf(id), to = qualityId(baseItemId(id), q + 1), step = this.combineStep();
        if (!step || q >= MAX_QUALITY || this.items[id]?.kind !== 'material' || !this.items[to]) return null;
        const rate = step.rate[q];
        return rate ? { to, rate, keep: step.keep ?? 0, have: this.itemCount(id) } : null;
    },

    // 合成する。{ ok: できたか, success: 成功したか, message }
    combineMaterial(id, rng = Math.random) {
        const plan = this.combinePlan(id), inv = this.player.inventory;
        if (!plan) return { ok: false, message: 'いまは、合成できません' };
        if (plan.have < PAIR) return { ok: false, message: `素材が足りません（同じ品質のものが ${PAIR} 個いります）` };
        if (this.itemCount(plan.to) >= MAX_COUNT) return { ok: false, message: `${this.items[plan.to].name}は、これ以上持てません（${MAX_COUNT} 個まで）` };
        if (!(plan.to in inv) && plan.have > PAIR && Object.keys(inv).length >= MAX_KINDS) return { ok: false, message: `持てる種類が、いっぱいです（${MAX_KINDS} 種類まで）` };
        const success = rng() < plan.rate, name = this.items[id].name;
        this.removeItem(id, success ? PAIR : PAIR - plan.keep);
        if (success) this.addItem(plan.to, 1);
        this.updateUI?.();
        if (success) this.sound?.playLevelClear?.(); else this.sound?.playUiCancel?.();
        return { ok: true, success, message: success ? `うまくいった！ ${this.items[plan.to].name}が、1 個できた。` : plan.keep ? `失敗……。${name}が 1 個なくなり、1 個は残った。` : `失敗……。${name}が、2 個ともなくなった。` };
    },

    // 鍛冶屋のメニューの選択肢（combine: 素材の一覧／combineOk: 確かめる画面。はじめのカーソルは「やめる」）
    combineChoices(m) {
        const go = (screen, index = 0) => () => { m.screen = screen; m.index = index; m.note = ''; };
        if (m.screen === 'combineOk') {
            const plan = this.combinePlan(m.combineId);
            return [...(plan?.have >= PAIR ? [{ label: `合成する　成功率 ${pct(plan.rate)}`, act: () => this.combineAndSave(m) }] : []), { label: 'やめる', act: go('combine') }];
        }
        const list = Object.keys(this.player.inventory).filter((id) => this.itemCount(id) >= PAIR).map((id) => [id, this.combinePlan(id)]).filter(([, plan]) => plan)
            .map(([id, plan]) => ({ icon: id, label: `${this.items[id].name}（所持 ${plan.have}）　→ ${this.items[plan.to].name}　成功率 ${pct(plan.rate)}`, act: () => { m.combineId = id; go('combineOk', 1)(); } }));
        return [...list, { label: 'もどる', act: go('top', 2) }];
    },

    // 合成して、結果を自動でセーブする（js/game/smith.js の saveSmithResult）
    async combineAndSave(m, rng = Math.random) {
        if (this.smithSaving) { m.note = 'セーブしています。少し待ってください'; return; }
        const r = this.combineMaterial(m.combineId, rng);
        m.note = r.message;
        if (!r.ok) return;
        m.screen = 'combine'; m.index = 0;
        await this.saveSmithResult(m, r.message);
    },

    combineInfo(m) {
        const plan = m.screen === 'combineOk' && this.combinePlan(m.combineId);
        if (!plan) return note(`同じ素材・同じ品質の ${PAIR} 個から、1 つ上の品質を 1 個作る。結果は、自動でセーブされる${this.combineChoices({ screen: 'combine' }).length > 1 ? '' : '。いまは、合成できる素材がない'}`);
        const name = this.items[m.combineId].name, price = (id) => `売値の基準 ${this.items[id].price}G`;
        return `<div style="margin:6px 0">${name} ${PAIR} 個（所持 ${plan.have}・${price(m.combineId)}） → <b style="color:#fde68a">${this.items[plan.to].name}</b> 1 個（${price(plan.to)}）</div>`
            + `<div style="margin:6px 0">成功率 <b style="color:#fde68a">${pct(plan.rate)}</b>　<span style="color:#f87171">失敗すると、${plan.keep ? '1 個なくなる（1 個は残る）' : '2 個ともなくなる'}</span>　<span style="color:#94a3b8">結果は、自動でセーブされる</span></div>`;
    },

    // 錬金術師のレベルが上がって、できるようになったこと（訓練所の文。なければ ''）
    combineNews(job, lv) {
        const L = this.rules?.combat?.combine?.levels ?? [], i = job === ALCHEMIST ? L.findIndex((s) => s.level === lv) : -1;
        if (i < 0) return '';
        const s = L[i], old = L[i - 1];
        return [s.rate.length > (old?.rate.length ?? 0) ? `合成で、素材を +${s.rate.length} まで上げられるようになった` : '合成の成功率が上がった', s.keep && !old?.keep && '合成に失敗しても、1 個残るようになった'].filter(Boolean).join('。');
    }
};
