// 冒険者ギルドの預かり。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。ギルドの受付のメニュー（js/game/guild.js）の「預ける」「引き出す」。
//   仕様（ユーザー決定 2026-11-30）: 手数料は、取り出すとき（1 個につき GUILD_FEE G。仮）／上限は、持ち物と同じ（種類 99・各 99）／対象は、道具・素材と、武器・防具（アクセサリは、まだ）。
//   武器・防具は、買ったときに決めた重さと +値（武器）を、そのまま預かる（1 つずつ）。装備中（選んでいる武器・着けている防具）は、預けられない。同じ装備を、持ち物と預かりの両方には置けない。
//   預かりは、全国のギルドで共通（どこで預けても、どこでも引き出せる。仮）。状態は this._guildBox（guildBox() で取る）= { items: { 道具 ID: 個数 }, gear: { 装備 ID: { weight, plus } } }（保存データの guild.storage・guild.gear）。
import { MAX_KINDS, MAX_COUNT } from '/js/game/inventory.js';

export const GUILD_FEE = 1;   // 取り出すとき、1 個（1 つ）につきの手数料（仮）

export const guildStorageMethods = {
    guildBox() { return (this._guildBox ??= { items: {}, gear: {} }); },
    guildBoxKinds() { const b = this.guildBox(); return Object.keys(b.items).length + Object.keys(b.gear).length; },

    // 預けられる持ち物: 道具・素材は { type:'item', id, name, count }・武器・防具は { type:'gear', id, name, weight, plus }（装備中のものは出さない）
    guildDepositList() {
        const p = this.player, out = [];
        for (const [id, count] of Object.entries(p.inventory)) if (count > 0 && this.items[id]) out.push({ type: 'item', id, name: this.items[id].name, count });
        for (const [id, weight] of Object.entries(p.owned ?? {})) {
            const e = this.equipDefOf(id);
            if (e && !this.isGearInUse(id)) out.push({ type: 'gear', id, name: e.def.name, weight, plus: p.plus?.[id] ?? 0 });
        }
        return out;
    },

    // 預かっているもの: guildDepositList と同じ形（道具は count・装備は weight と plus）
    guildTakeList() {
        const b = this.guildBox(), out = [];
        for (const [id, count] of Object.entries(b.items)) out.push({ type: 'item', id, name: this.items[id]?.name ?? id, count });
        for (const [id, g] of Object.entries(b.gear)) out.push({ type: 'gear', id, name: this.equipDefOf(id)?.def.name ?? id, weight: g.weight, plus: g.plus ?? 0 });
        return out;
    },

    // 道具を n 個預ける（種類・個数の上限まで）。{ ok, message }
    depositItem(id, n) {
        const b = this.guildBox(), have = this.itemCount(id);
        if (have <= 0) return { ok: false, message: '預けられません' };
        if (!(id in b.items) && this.guildBoxKinds() >= MAX_KINDS) return { ok: false, message: `預かりの種類が、いっぱいです（${MAX_KINDS} 種類まで）` };
        n = Math.max(0, Math.min(n, have, MAX_COUNT - (b.items[id] ?? 0)));
        if (n <= 0) return { ok: false, message: `${this.items[id].name}は、これ以上預けられません（各 ${MAX_COUNT} 個まで）` };
        this.removeItem(id, n);
        b.items[id] = (b.items[id] ?? 0) + n;
        return { ok: true, message: `${this.items[id].name}を ${n} 個預けました。` };
    },

    // 武器・防具を預ける（重さと +値を、そのまま）。{ ok, message }
    depositGear(id) {
        const p = this.player, b = this.guildBox(), e = this.equipDefOf(id);
        if (!e || p.owned?.[id] === undefined) return { ok: false, message: '預けられません' };
        if (this.isGearInUse(id)) return { ok: false, message: `${e.def.name}は、装備しているので預けられません` };
        if (id in b.gear) return { ok: false, message: `${e.def.name}は、すでに預けています` };
        if (this.guildBoxKinds() >= MAX_KINDS) return { ok: false, message: `預かりの種類が、いっぱいです（${MAX_KINDS} 種類まで）` };
        b.gear[id] = { weight: p.owned[id], plus: p.plus?.[id] ?? 0 };
        delete p.owned[id];
        if (p.plus) delete p.plus[id];
        p.stock = p.stock.map((s) => (s === id ? null : s));   // 武器の枠からも外す（売るときと同じ）
        this.updateEquipHud?.();
        return { ok: true, message: `${e.def.name}を預けました。` };
    },

    // 取り出せる最大の個数（預かっている数・持ち物に入る数・所持金で払える数の、小さいほう）
    guildTakeMax(id) {
        const have = this.guildBox().items[id] ?? 0, room = MAX_COUNT - this.itemCount(id), kindsOk = (id in this.player.inventory) || Object.keys(this.player.inventory).length < MAX_KINDS;
        return kindsOk ? Math.max(0, Math.min(have, room, Math.floor((this.player.gold ?? 0) / GUILD_FEE))) : 0;
    },

    // 道具を n 個取り出す（1 個につき手数料）。{ ok, message }
    withdrawItem(id, n) {
        const b = this.guildBox(), max = this.guildTakeMax(id), name = this.items[id]?.name ?? id;
        if (!(b.items[id] > 0)) return { ok: false, message: '取り出せません' };
        if (max <= 0) return { ok: false, message: (this.player.gold ?? 0) < GUILD_FEE ? `手数料が足りません（1 個 ${GUILD_FEE}G）` : '持ち物に入りません' };
        n = Math.max(1, Math.min(n, max));
        const added = this.addItem(id, n);
        if (added <= 0) return { ok: false, message: '持ち物に入りません' };
        b.items[id] -= added; if (b.items[id] <= 0) delete b.items[id];
        this.player.gold -= added * GUILD_FEE;
        this.updateUI?.();
        return { ok: true, message: `${name}を ${added} 個取り出しました（手数料 ${added * GUILD_FEE}G・所持金 ${this.player.gold}G）` };
    },

    // 武器・防具を取り出す（手数料 GUILD_FEE G）。同じ装備を、もう持っているときは、取り出せない
    withdrawGear(id) {
        const p = this.player, b = this.guildBox(), g = b.gear[id], name = this.equipDefOf(id)?.def.name ?? id;
        if (!g) return { ok: false, message: '取り出せません' };
        if (p.owned?.[id] !== undefined) return { ok: false, message: `${name}は、すでに持っています` };
        if ((p.gold ?? 0) < GUILD_FEE) return { ok: false, message: `手数料が足りません（${GUILD_FEE}G）` };
        p.owned ??= {}; p.owned[id] = g.weight;
        if (g.plus > 0) { p.plus ??= {}; p.plus[id] = g.plus; }
        delete b.gear[id];
        p.gold -= GUILD_FEE;
        this.updateEquipHud?.(); this.updateUI?.();
        return { ok: true, message: `${name}を取り出しました（手数料 ${GUILD_FEE}G・所持金 ${p.gold}G）` };
    },

    // 個数の画面で、個数を変える（← →。1 〜 最大）
    guildQtyMax(m) { return m.screen === 'storeQty' ? this.itemCount(m.qid) : Math.max(1, this.guildTakeMax(m.qid)); },
    guildQtyStep(m, d) { m.qty = Math.max(1, Math.min(this.guildQtyMax(m), (m.qty ?? 1) + d)); m.note = ''; },

    guildTitle(m) {
        return { top: this.heroGreet?.('guild') ?? '冒険者ギルド　いらっしゃいませ', store: '預ける（持ち物）', storeQty: '預ける（個数）', take: '引き出す（預かり）', takeQty: '引き出す（個数）', sell: '素材を売る', sellQty: '素材を売る（個数）' }[m.screen] ?? this.directOfferTitle(m);   // screen: 'direct'（js/game/directQuest.js）
    },

    guildInfo(m) {
        const note = (t) => `<div style="margin:6px 0;color:#94a3b8">${t}</div>`;
        if (m.screen === 'store') return note(`預かり ${this.guildBoxKinds()} / ${MAX_KINDS} 種類（各 ${MAX_COUNT} 個まで）`);
        if (m.screen === 'storeQty') return note(`${this.items[m.qid]?.name ?? ''}を、いくつ預けますか？（←→ で個数）`);
        if (m.screen === 'take') return note(`取り出すとき、1 個（1 つ）につき ${GUILD_FEE}G　所持金 ${this.player.gold ?? 0}G`);
        if (m.screen === 'takeQty') return note(`${this.items[m.qid]?.name ?? ''}を、いくつ取り出しますか？（←→ で個数）　手数料 1 個 ${GUILD_FEE}G　所持金 ${this.player.gold ?? 0}G`);
        if (m.screen === 'sell' || m.screen === 'sellQty') return this.sellInfo(m, this.shops?.[m.shopId]);
        if (m.screen === 'direct') return this.directOfferInfo(m);
        return this.forcedInfo?.() || this.directInfo?.() || '';   // 受けている強制依頼・直接依頼の案内（js/game/forcedQuest.js・directQuest.js）
    },

    // 「預ける」「引き出す」の画面（一覧 store・take／個数 storeQty・takeQty）の選択肢
    guildStorageChoices(m) {
        const go = (screen, index = 0) => () => { m.screen = screen; m.index = index; m.note = ''; };
        const gearLabel = (s) => `${s.name}（重さ ${s.weight}${s.plus > 0 ? `・+${s.plus}` : ''}）`;
        if (m.screen === 'storeQty' || m.screen === 'takeQty') {
            const store = m.screen === 'storeQty', back = go(store ? 'store' : 'take');
            if (store ? this.itemCount(m.qid) <= 0 : !(this.guildBox().items[m.qid] > 0)) { back(); return this.guildStorageChoices(m); }
            m.qty = Math.max(1, Math.min(m.qty ?? 1, this.guildQtyMax(m)));
            return [{ label: store ? `${m.qty} 個預ける` : `${m.qty} 個取り出す　手数料 ${m.qty * GUILD_FEE}G`, act: () => {
                const r = store ? this.depositItem(m.qid, m.qty) : this.withdrawItem(m.qid, m.qty);
                m.qty = 1;
                if (store ? this.itemCount(m.qid) <= 0 : !(this.guildBox().items[m.qid] > 0)) go(store ? 'store' : 'take')();   // なくなったら、一覧へ戻る
                m.note = r.message;
            } }, { label: 'やめる', act: back }];
        }
        const store = m.screen === 'store';
        const list = (store ? this.guildDepositList() : this.guildTakeList()).map((s) => s.type === 'item'
            ? { icon: s.id, label: `${s.name}（${store ? '所持' : '預かり'} ${s.count}）`, act: () => { m.screen = store ? 'storeQty' : 'takeQty'; m.qid = s.id; m.qty = 1; m.index = 0; m.note = ''; } }
            : { icon: s.id, label: gearLabel(s), act: () => { m.note = (store ? this.depositGear(s.id) : this.withdrawGear(s.id)).message; m.index = 0; } });
        return [...list, { label: list.length ? 'もどる' : (store ? '預けられるものが、ありません（もどる）' : '預かっているものが、ありません（もどる）'), act: go('top') }];
    }
};
