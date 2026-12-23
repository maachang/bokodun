// 敵のドロップ（素材・お金）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   定義: public/data/materials.json（scripts/gen_materials.py が出力。数値・名前は草案・仮。2026-12-06）。
//   通常の敵: 敵のランクごとの確率で素材 1 個。ボス: 必ず素材 2〜3 個＋極上素材 1 個。人間系の敵: 素材の代わりにお金。
//   宝箱（良い素材・武器など）は js/game/enemyChest.js。
//   人間系の敵は、お金のほかに、確率で武器・防具を 1 つ落とす（combat.json の humanGear。敵のランクごとの価格の幅で、品を選ぶ。草案・仮 2026-12-23）。
// 落ちたドロップの、目印・寿命（ユーザー決定 2026-12-07。数値は草案・仮。docs/drop-list.md 7 章）
export const DROP_LIFE = 180;   // 落ちてから消えるまでの秒数（3 分）
export const DROP_BLINK = 10;   // 消える前に点滅する秒数
// 目印の色と、光の柱の有無。極上の素材（〜_rare）は金色＋光の柱。通常の素材は白っぽい黄色（宝箱は、ランクごとの色にする予定。未実装）
//   イベントアイテム（依頼で必要な素材。ev）は、水色＋光の柱（ユーザー決定 2026-12-08「通常の素材と色を変える」）。消えない
export function dropMark(id, ev = false) { if (ev) return { color: 0x67e8f9, beam: true }; const rare = id.endsWith('_rare'); return { color: rare ? 0xfbbf24 : 0xfff3b0, beam: rare }; }
// 落ちてから age 秒たったときの見え方: null＝消えた／true＝見える／false＝点滅の消えている間
export function dropVisible(age, ev = false) {
    if (ev) return true;   // イベントアイテムは、消えない（点滅もしない）
    const left = DROP_LIFE - age;
    if (left <= 0) return null;
    return left > DROP_BLINK ? true : Math.floor(left * 4) % 2 === 0;
}

export const dropMethods = {
    // 受けている依頼の eventDrops（{ enemy, item, rate }）に、倒した敵 m が当てはまれば、確率で、そのアイテムを「イベントアイテム」として落とす
    //   （ユーザー決定 2026-12-08: 依頼中だけ、指定の敵が落とす。消えない。依頼が終われば、落とさない。数値は草案・仮）
    rollEventDrop(m, rnd = Math.random) {
        const cur = this.quest?.current, def = cur && this.questDef?.(cur.id);
        for (const e of def?.eventDrops ?? []) {
            if (e.enemy === m.type && rnd() < (e.rate ?? 1)) this.spawnDrop(e.item, e.count ?? 1, m, true);
        }
    },

    // 倒した敵 m（m.type: 敵 ID）のドロップを決めて、持ち物・所持金に入れる。入れたものを { materials: {id: 個数}, gold } で返す（なければ null）
    rollEnemyDrop(m, rnd = Math.random) {
        const D = this.materialDefs, d = D?.drops?.[m.type];
        if (!d) return null;
        const got = { materials: {}, gold: 0 }, pick = ([lo, hi]) => lo + Math.floor(rnd() * (hi - lo + 1));
        if (d.gold) got.gold = Math.round(pick(d.gold) * (m.goldScale ?? 1));   // レア個体はお金が増える（js/game/enemyVariant.js）
        else if (d.count) {
            got.materials[d.material] = pick(d.count);
            if (d.rare) got.materials[d.rare] = 1;
        } else {
            const rank = this.enemyDefinitions?.[m.type]?.rank ?? 1;
            if (rnd() < (D.rate?.[rank - 1] ?? 0.5)) got.materials[d.material] = 1;
        }
        for (const x of d.extra ?? []) if (rnd() < x.p) got.materials[x.id] = (got.materials[x.id] ?? 0) + 1;   // 魔石・肉（素材とは別に判定。scripts/gen_materials.py の割り当て。草案・仮）
        for (const [id, n] of Object.entries(got.materials)) this.spawnDrop(id, n, m);
        this.rollEventDrop(m, rnd);   // 受けている依頼が必要な素材（消えない。下）   // 素材は、倒した場所に画像で落ちる（触れると取れる。js/game/dropItems.js）
        if (got.gold) this.player.gold = (this.player.gold ?? 0) + got.gold;   // お金は画像がないので、すぐ入る
        const gear = d.gold ? this.rollHumanGear(m, rnd) : null;
        if (gear) got.gear = gear.id;
        const key = d.gold && !m.noChest && rnd() < (this.rules?.combat?.humanKey?.chance ?? 0) && this.addItem?.('key', 1);   // 人間系は、まれに鍵を落とす（宝箱の鍵。js/game/chestLock.js）
        if (key) got.key = 1;
        const text = [got.gold && `${got.gold}G`, gear?.text, key && '鍵'].filter(Boolean).join('・');
        if (text) this.addPopup?.(`入手: ${text}`, '#fde68a');   // 文字は同じ位置に出るので、1 行にまとめる
        if (!got.gold && !got.gear && !Object.keys(got.materials).length) return null;
        return got;
    },

    // 敵のランクの価格の幅に入る武器・防具（素手は除く。価格は、重さの範囲の真ん中で比べる）
    humanGearPool(rank) {
        const band = this.rules?.combat?.humanGear?.price?.[rank];
        if (!band) return [];
        const ids = [...Object.values(this.items).filter((i) => i.kind === 'weapon' && i.id !== 'fists').map((i) => i.id), ...Object.values(this.gearDefs ?? {}).flatMap((k) => Object.keys(k))];
        return ids.filter((id) => {
            const [lo, hi] = this.equipDefOf(id).range, price = this.equipPrice(id, Math.round((lo + hi) / 2));
            return price >= band[0] && price <= band[1];
        });
    },

    // 人間系の敵が、確率で装備を 1 つ落とす。持っていなければ持ち物に入り、持っていれば売値のお金になる。{ id, text（画面に出す文字） } を返す（落とさなければ null）
    rollHumanGear(m, rnd = Math.random) {
        const table = this.rules?.combat?.humanGear;
        if (!table || m.noChest || !(rnd() < table.chance)) return null;
        const pool = this.humanGearPool(this.enemyDefinitions?.[m.type]?.rank);
        const id = pool[Math.floor(rnd() * pool.length)];
        if (!id) return null;
        const name = this.equipDefOf(id).def.name, weight = this.defaultBuyWeight(id);
        let text = `${name}（重さ ${weight}）`;
        if (this.isOwned(id)) {
            const gold = this.equipSellBase(id, weight);
            this.player.gold = (this.player.gold ?? 0) + gold;
            text = `${name}は持っているので ${gold}G`;
        } else this.player.owned[id] = weight;
        this.updateUI?.();
        return { id, text };
    }
};
