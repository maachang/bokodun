// 鍛冶屋での作成。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。鍛冶屋のメニュー（js/game/smith.js）の「作る」。
//   仕様（ユーザー決定 2026-12-30）: どの店でも売っていない武器・防具を、素材とお金で作る。重さは、武器屋と同じで、作るときに選ぶ。失敗はしない。職業に関係なく頼める。
//   レシピは data/recipes.json（素材・個数・代金の割合は草案・仮）。this.recipes = { fee, tiers: [{ name, recipes: { 装備 ID: { 素材 ID: 個数 } } }] }
//   画面: craft（段階を選ぶ）→ craftList（作るものを選ぶ）→ craftMake（重さを選んで作る。m.good.equipId・m.weight は、武器屋の重さの画面と同じ）
const gold = (n) => `${n.toLocaleString('en-US')}G`;

export const craftMethods = {
    // 作るのにいる素材 [{ id, name, need, have }]（レシピがなければ null）
    craftMaterials(id) {
        const r = (this.recipes?.tiers ?? []).map((t) => t.recipes[id]).find(Boolean);
        return r ? Object.entries(r).map(([mid, need]) => ({ id: mid, name: this.items[mid]?.name ?? mid, need, have: this.itemCount(mid) })) : null;
    },

    craftPrice(id, weight) { return Math.floor(this.equipPrice(id, weight) * this.recipes.fee * (100 - (this.highPerk?.('mastersmith', 'craft') ?? 0)) / 100); },

    // 作る（重さを選ぶ）。{ ok, message }。同じ装備を持っていれば、入れ替わる（武器屋の買い直しと同じ）
    craftEquipment(id, weight) {
        const p = this.player, e = this.equipDefOf(id), mats = this.craftMaterials(id);
        if (!e || !mats) return { ok: false, message: '作れません' };
        const block = this.equipReplaceBlock(id, weight);
        if (block) return { ok: false, message: block };
        const lack = mats.filter((m) => m.have < m.need);
        if (lack.length) return { ok: false, message: `素材が足りません（${lack.map((m) => `${m.name} あと ${m.need - m.have} 個`).join('・')}）` };
        const price = this.craftPrice(id, weight);
        if ((p.gold ?? 0) < price) return { ok: false, message: `お金が足りません（${gold(price)}・所持 ${gold(p.gold ?? 0)}）` };
        p.gold -= price;
        for (const m of mats) this.removeItem(m.id, m.need);
        const replaced = this.setOwnedEquipment(id, weight);
        this.sound?.playItemGet?.();
        return { ok: true, message: `できたぞ。${e.def.name}（重さ ${weight}）だ。${replaced ? '（前のものと、入れ替えました）' : ''}` };
    },

    // 作成の画面の選択肢
    craftChoices(m) {
        const go = (screen, index = 0) => () => { m.screen = screen; m.index = index; m.note = ''; };
        const tiers = this.recipes?.tiers ?? [];
        if (m.screen === 'craft') {
            const n = (t) => Object.keys(t.recipes).filter((id) => this.craftMaterials(id).every((x) => x.have >= x.need)).length;
            return [...tiers.map((t, i) => ({ label: `${t.name}（${Object.keys(t.recipes).length} 種・素材がそろっているもの ${n(t)}）`, act: () => { m.tier = i; go('craftList')(); } })), { label: 'もどる', act: go('top', 1) }];
        }
        if (m.screen === 'craftList') {
            return [...Object.keys(tiers[m.tier].recipes).map((id) => {
                const mats = this.craftMaterials(id), ok = mats.every((x) => x.have >= x.need);
                return { icon: id, label: `${ok ? '◎ ' : ''}${this.equipDefOf(id).def.name}${this.isOwned(id) ? '（持っている）' : ''}　${mats.map((x) => `${x.name} ${x.have}/${x.need}`).join('・')}`,
                    act: () => { m.good = { equipId: id }; m.weight = this.jobBuyWeight?.(id) ?? this.defaultBuyWeight(id); go('craftMake')(); } };
            }), { label: 'もどる', act: go('craft', m.tier) }];
        }
        const id = m.good.equipId, e = this.equipDefOf(id), [lo, hi] = e.range;
        const move = (d) => () => { m.weight = Math.max(lo, Math.min(hi, m.weight + d)); m.note = ''; };
        const carry = this.effAbilities().str * (e.def.blunt ? 1.5 : 1) >= m.weight;
        return [
            { label: `作る　重さ ${m.weight}　${gold(this.craftPrice(id, m.weight))}${carry ? '' : '　（筋力が足りず、装備はできません）'}`, act: () => { m.note = this.craftEquipment(id, m.weight).message; } },
            { label: '重さを 1 増やす（→）', act: move(1) }, { label: '重さを 1 減らす（←）', act: move(-1) },
            { label: '重さを 5 増やす', act: move(5) }, { label: '重さを 5 減らす', act: move(-5) },
            { label: 'もどる', act: () => go('craftList', Object.keys(tiers[m.tier].recipes).indexOf(id))() }
        ];
    },

    craftTitle(m) { return { craft: '作る', craftList: `作る：${this.recipes?.tiers[m.tier]?.name ?? ''}`, craftMake: '重さを選ぶ' }[m.screen]; },

    // 見出しの下の説明（足りない素材は赤）
    craftInfo(m) {
        const have = `所持金 ${gold(this.player.gold ?? 0)}`;
        if (m.screen !== 'craftMake') return `<div style="margin:6px 0;color:#94a3b8">${m.screen === 'craft' ? '店では売っていない装備を、素材で作る。失敗はしない' : '素材は「持っている数/いる数」。◎ は、素材がそろっている'}　${have}</div>`;
        const mats = this.craftMaterials(m.good.equipId).map((x) => `<span style="color:${x.have >= x.need ? '#86efac' : '#f87171'}">${x.name} ${x.need} 個（所持 ${x.have}）</span>`).join('　');
        return `${this.equipShopInfo(m)}<div style="margin:6px 0">素材 ${mats}　<span style="color:#94a3b8">${have}</span></div>`;
    }
};
