// 店で売る（買い取り）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
// 店のメニューの「売る」→ 持ち物の一覧 → 選ぶ（道具は個数を聞く・武器と防具は 1 つ）→ 売る。
// 仕様（ユーザー決定 2026-11-29）: 売値は、買値の半額（端数切り捨て。仮の数値）／売れる範囲は、店の種類ごと
//   道具を売る店（goods に itemId がある: 道具屋・神殿）は、道具を買い取る。武器屋（goods に equipId がある）は、その店が扱う種類（武器・鎧・兜・盾）の武器・防具を買い取る。
//   冒険者ギルド・商人ギルドは、素材だけを買い取る（ユーザー決定 2026-12-21）。ランクの上乗せは、得意な素材だけ（冒険者: 魔物の素材・冒険者ランク／商人: 鉱石・薬草・加工素材・商人ランク）。道具屋は、素材に上乗せしない。
//   魔法ギルド・宿・渡し場・訓練所は、買い取らない。装備している防具・選んでいる武器は、売れない（外せば売れる）。
// 「+」付き武器の上乗せ: 売値 = 買値の半額 ×（1 + 「+」の数字）（草案・仮 2026-12-21）。素材の売値が未決の分は、docs/pending/items-chest.md。
import { GATHER_RULES } from '/js/game/gather.js';
import { QUALITY_PRICE } from '/js/game/qualityId.js';

const SELL_RATE = 0.5;   // 売値 ÷ 買値（仮）
// 商人ギルドが得意な素材: 採取で取れるもの（鉱石・薬草・加工素材）と、敵も落とす鉱物・木材（分け方は草案・仮）。ほかの素材は、冒険者ギルドが得意
const MERCHANT_MATERIALS = new Set([...GATHER_RULES.flatMap((r) => r.mats.map(([id]) => id)), 'iron_lump', 'mithril_ore', 'mithril_ore_rare', 'diamond_shard', 'diamond_shard_rare', 'wood_chip']);
export const materialGuild = (id) => (MERCHANT_MATERIALS.has(id) ? 'merchant' : 'adv');

export const sellMethods = {
    // この店が買い取る種類 { item: 道具か, equip: 武器・防具の種類（weapon・armor・helm・shield）の集合 }
    sellKinds(shop) {
        if (shop?.guild || shop?.merchantGuild) return { item: true, materialsOnly: true, equip: new Set() };
        const goods = shop?.goods ?? [];
        return { item: goods.some((g) => g.itemId), equip: new Set(goods.filter((g) => g.equipId).map((g) => g.kind)) };
    },

    // 道具 1 個の売値（買値がない道具は null＝売れない）
    itemSellPrice(id, shop = null) {
        const it = this.items[id], price = it?.price;
        const base = it?.kind === 'material' ? price : Math.floor(price * SELL_RATE);   // 素材の price は「売値」そのもの（docs/guild-economy-spec.md。半額にしない。2026-12-22）
        if (!(price > 0)) return null;
        if (it.quality) return this.itemSellPrice(it.base, shop) * QUALITY_PRICE[it.quality];   // 品質つきの素材: 元の素材の売値の 2・4・8 倍（端数で、合成がもうからないように、元の売値に掛ける）
        if (it.kind === 'material') return this.materialSellPrice(id, base, shop);
        // 商人ギルドのランクの上乗せ（js/game/guildRank.js）。自分が買える値段は超えない（買ってすぐ売って、もうけるのを防ぐ）
        return Math.min(this.sellBonus?.(base) ?? base, this.cheapestPrice?.(id, price) ?? this.shopPrice?.(price) ?? price);
    },

    // 素材の売値: そのギルドが得意な素材だけ、そのギルドのランクの割合を上乗せ
    materialSellPrice(id, base, shop) {
        const here = shop?.merchantGuild ? 'merchant' : shop?.guild ? 'adv' : null;
        const perk = here === materialGuild(id) ? this.guildPerk?.(here) ?? 0 : 0;
        return Math.floor(base * (100 + perk + (this.merchantPerk?.('sell') ?? 0)) / 100);   // 職業「商人」の上乗せは、どこで売っても付く
    },

    // 武器・防具 1 つの売値（買値の半額 × (1 + 「+」の数字)。商人ギルドの上乗せ前。草案・仮 2026-12-21）
    equipSellBase(id, weight, plus = this.player.plus?.[id] ?? 0) {
        return Math.floor(this.equipPrice(id, weight) * SELL_RATE * (1 + plus));
    },

    // 持っている武器・防具が、いま装備中（選んでいる武器・着けている防具）か
    isGearInUse(id) {
        const p = this.player;
        if (['selMelee', 'selFocus'].some((k) => p[k] !== null && p.stock[p[k]] === id)) return true;
        return Object.values(p.equip ?? {}).includes(id);
    },

    // 売れる持ち物の一覧（この店が買い取るものだけ）。道具は { type:'item', id, name, count, unit }・装備は { type:'equip', id, name, weight, unit }
    sellList(shop) {
        const kinds = this.sellKinds(shop), out = [];
        if (kinds.item) {
            for (const [id, count] of Object.entries(this.player.inventory)) {
                if (kinds.materialsOnly && this.items[id]?.kind !== 'material') continue;
                const unit = this.itemSellPrice(id, shop);
                if (unit !== null && count > 0) out.push({ type: 'item', id, name: this.items[id].name, count, unit });
            }
        }
        if (kinds.equip.size) {
            for (const [id, weight] of Object.entries(this.player.owned ?? {})) {
                const e = this.equipDefOf(id);
                if (e && kinds.equip.has(e.kind) && !this.isGearInUse(id)) out.push({ type: 'equip', id, name: this.itemLabel?.(e.def) ?? e.def.name, weight, unit: this.gearSellPrice?.(id, weight) ?? this.equipSellBase(id, weight) });
            }
        }
        return out;
    },

    // 道具を n 個売る。{ ok, message }
    sellItem(id, n, shop = null) {
        const unit = this.itemSellPrice(id, shop), have = this.itemCount(id);
        if (unit === null || have <= 0) return { ok: false, message: '売れません' };
        n = Math.max(1, Math.min(n, have));
        this.removeItem(id, n);
        this.player.gold = (this.player.gold ?? 0) + unit * n;
        this.updateUI?.();
        this.sound?.playSell?.();
        return { ok: true, message: `${this.items[id].name}を ${n} 個売りました（${unit * n}G・所持金 ${this.player.gold}G）` };
    },

    // 武器・防具を売る（持っているのは 1 つ）。{ ok, message }
    sellEquipment(id) {
        const p = this.player, e = this.equipDefOf(id);
        if (!e || p.owned?.[id] === undefined) return { ok: false, message: '売れません' };
        if (this.isGearInUse(id)) return { ok: false, message: `${e.def.name}は、装備しているので売れません` };
        const price = this.gearSellPrice?.(id, p.owned[id]) ?? this.equipSellBase(id, p.owned[id]);
        delete p.owned[id];
        if (p.plus) delete p.plus[id];
        p.stock = p.stock.map((s) => (s === id ? null : s));   // 武器の枠からも外す
        p.gold = (p.gold ?? 0) + price;
        this.updateEquipHud?.();
        this.updateUI?.();
        this.sound?.playSell?.();
        return { ok: true, message: `${e.def.name}を売りました（${price}G・所持金 ${p.gold}G）` };
    },

    // 店のメニューの「売る」の画面（一覧 sell・個数 sellQty）の選択肢
    sellChoices(m, shop) {
        const back = (screen, index = 0) => () => { m.screen = screen; m.index = index; m.note = ''; };
        if (m.screen === 'sellQty') {   // 道具の個数を選ぶ（←→ で増減。決定で売る）
            const have = this.itemCount(m.sellId), unit = this.itemSellPrice(m.sellId, shop);
            if (have <= 0) { m.screen = 'sell'; m.index = 0; return this.sellChoices(m, shop); }
            m.qty = Math.max(1, Math.min(m.qty ?? 1, have));
            return [{ label: `${m.qty} 個売る　${unit * m.qty}G`, act: () => { const msg = this.sellItem(m.sellId, m.qty, shop).message; m.qty = 1; if (this.itemCount(m.sellId) <= 0) back('sell')(); m.note = msg; } },   // 売り切ったら一覧に戻る（メッセージは残す）
                { label: 'やめる', act: back('sell') }];
        }
        const kinds = this.sellKinds(shop);
        if (!kinds.item && !kinds.equip.size) return [{ label: 'もどる', act: back('top', 1) }];
        const list = this.sellList(shop).map((s) => s.type === 'item'
            ? { icon: s.id, label: `${s.name}　1 個 ${s.unit}G（所持 ${s.count}）`, act: () => { m.screen = 'sellQty'; m.sellId = s.id; m.qty = 1; m.index = 0; m.note = ''; } }
            : { icon: s.id, label: `${s.name}（重さ ${s.weight}）　${s.unit}G`, act: () => { m.note = this.sellEquipment(s.id).message; m.index = 0; } });
        return [...list, { label: 'もどる', act: back('top', 1) }];
    },

    // 売る画面の見出しの下の説明
    sellInfo(m, shop) {
        const kinds = this.sellKinds(shop);
        const note = (t) => `<div style="margin:6px 0;color:#94a3b8">${t}</div>`;
        if (!kinds.item && !kinds.equip.size) return note('この店は、買い取りをしていません');
        if (m.screen === 'sellQty') return note(`${this.items[m.sellId]?.name ?? ''}を、いくつ売りますか？（←→ で個数）　所持金 ${this.player.gold ?? 0}G`);
        return this.sellList(shop).length ? note(`${kinds.materialsOnly ? '素材の買い取り（得意な素材は、ランクの分だけ高い）' : '買い取り（買値の半額）'}　所持金 ${this.player.gold ?? 0}G`) : note('売れる持ち物が、ありません');
    }
};
