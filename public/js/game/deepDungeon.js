// 入るたびに作り直す、深いダンジョン（最終ダンジョンなど）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   マップ ID は deep_<名前>_<階 2 桁>（例: deep_final_03）。JSON のファイルはなく、入るたびに、形・罠・敵・宝箱を作る（js/game/floorGen.js）。中身の表は public/data/deepDungeons.json
//   固定の階（入口の間・10・20・30 階）は、ふつうのマップ（final_00 など。scripts/world/final_dungeon.py）。封印の扉・転送の魔法陣・癒やしの泉も、ここで扱う
//   決まったこと（docs/places-ledger-spec.md 8 章・10 章の末尾）: 30 階。固定は 10・20・30 階だけ。宝箱は、一度ダンジョンを出るまで、同じ階で 1 回だけ。数値は、すべて草案・仮
import { generateFloor } from '/js/game/floorGen.js';

const DEEP_ID = /^deep_([a-z]+)_(\d{2})$/;
const SPOT_RANGE = 1.1;   // 魔法陣・泉を使える距離（マス。中心から）
export const deepId = (key, floor) => `deep_${key}_${String(floor).padStart(2, '0')}`;
export const isDeepMap = (mapId) => DEEP_ID.test(mapId ?? '');

/** マップが属する深いダンジョンの名前（固定の階も含む）。関係ないマップなら null */
export function deepKeyOf(defs, mapId) {
    const key = DEEP_ID.exec(mapId ?? '')?.[1];
    if (key) return key;
    return Object.keys(defs ?? {}).find((k) => Object.values(defs[k].fixed ?? {}).some((f) => f.map === mapId)) ?? null;
}

/** 階を作るための指定（つながる階・敵の表など）。ない階・固定の階なら null */
export function deepFloorSpec(defs, mapId) {
    const m = DEEP_ID.exec(mapId ?? ''), D = m && defs?.[m[1]], floor = Number(m?.[2]);
    if (!D || floor < 1 || floor >= D.floors || D.fixed[floor]) return null;
    const idOf = (n) => D.fixed[n]?.map ?? deepId(m[1], n);
    return { id: mapId, name: `${D.name}　地下 ${floor} 階`, kinds: D.kinds, band: D.bands.find((b) => floor <= b.to), up: idOf(floor - 1), down: idOf(floor + 1) };
}

/** 宝箱（drop が true を返すもの）を取り除いたマップ。元のマップ（覚えてある固定の階）は変えない */
function withoutChests(map, drop) {
    const isChest = (ch) => String(map.legend[ch] ?? '').startsWith('treasure_chest');
    return { ...map, layout: map.layout.map((row, y) => [...row].map((ch, x) => (isChest(ch) && drop(x, y) ? '0' : ch)).join('')) };
}

export const deepDungeonMethods = {
    async loadDeepDefs() { return (this.deepDefs ??= await (await fetch('/data/deepDungeons.json')).json()); },

    // 階を、新しく作る（覚えない。上り下りのたびに、別の形になる）。params.kind があれば、その型で作る（テスト用のメニュー）
    async makeDeepFloor(mapId, params = {}) {
        const spec = deepFloorSpec(await this.loadDeepDefs(), mapId);
        if (!spec) throw new Error(`ない階: ${mapId}`);
        return generateFloor(params?.seed ?? Math.floor(Math.random() * 2 ** 32), { ...spec, kind: params?.kind });
    },

    // ---- 宝箱は、一度ダンジョンを出るまで、同じ階で 1 回だけ（ユーザー決定 2026-12-24）----
    // this.deepTrip: { key, floors: { マップ ID: { total: 最初に来たときの宝箱の数, opened: ["列,行", …] } } }。外のマップへ出ると、消える
    deepTripMap(mapId, map) {
        const key = deepKeyOf(this.deepDefs, mapId);
        if (!key) { this.deepTrip = null; return map; }
        if (this.deepTrip?.key !== key) this.deepTrip = { key, floors: {} };
        const F = this.deepTrip.floors;
        let total = 0;
        withoutChests(map, () => { total++; return false; });
        const rec = (F[mapId] ??= { total, opened: [] });
        if (!rec.opened.length) return map;
        if (!isDeepMap(mapId)) return withoutChests(map, (x, y) => rec.opened.includes(`${x},${y}`));   // 固定の階: 開けた箱だけ、なくす
        let left = Math.max(0, rec.total - rec.opened.length);   // 作り直した階: 場所が変わるので、残りの数だけ置く
        return withoutChests(map, () => left-- <= 0);
    },

    // 宝箱を開けた（interact.js の openChest から。敵が落とした箱は数えない）
    deepChestOpened(chest) {
        const rec = this.deepTrip?.floors[this.currentMapId], ts = this.currentTileSize || 4;
        if (rec && !chest.enemyDrop) rec.opened.push(`${Math.floor(chest.x / ts)},${Math.floor(chest.z / ts)}`);
    },

    // ---- 深い階の敵は、階のランクの強さまで引き上げる（マップの enemyRank。ボスは、そのまま）----
    applyDeepRank(m, foeRank) {
        const rank = foeRank ?? this.mapData?.enemyRank, P = this.deepDefs?.[foeRank ? 'final' : deepKeyOf(this.deepDefs, this.currentMapId)]?.power;   // foeRank: 最終ダンジョンへの山道の敵
        const to = P?.[rank], own = this.enemyDefinitions?.[m.type]?.rank, from = P?.[Math.max(own, Math.min(...Object.keys(P ?? {}).map(Number)))];
        if (!to || !from || m.isBoss || own >= rank || !m.stats) return false;
        m.maxHp = Math.round(m.maxHp * to.hp / from.hp); m.hp = m.maxHp;
        m.exp = Math.round(m.exp * to.exp / from.exp);
        m.stats = { ...m.stats, level: to.level };   // 攻撃の強さは、レベルで上がる（rules.js の levelBonus）
        if (!foeRank) m.name = `${to.tag}${m.name}`;
        return true;
    },

    // ---- 封印の扉（deep_boss_gate）: 階のボスを全部倒すまで、開かない ----
    gateBarred(door) { return !!this.sealBarred?.(door) || !!door.link?.bossGate && (this.monsters ?? []).some((m) => m.isBoss && m.active !== false && m.hp > 0); },
    gateNotice() {
        const near = (this.doors ?? []).find((d) => Math.hypot(this.player.x - d.x, this.player.z - d.z) <= 3.4 && this.gateBarred(d));
        return near?.link?.seal ? this.sealText() : near ? '扉は、封印されている。この階の主を倒すまで、開かない' : null;
    },

    // ---- 転送の魔法陣・癒やしの泉（マップの spots: { x, z, shopId, notice, floor }）----
    nearSpot() {
        const ts = this.currentTileSize || 4, p = this.player;
        return (this.currentMapData?.spots ?? []).find((s) => Math.hypot(p.x / ts - 0.5 - s.x, p.z / ts - 0.5 - s.z) <= SPOT_RANGE) ?? null;
    },
    // 画面下の案内。魔法陣に初めて近づいたら、その階を「着いた階」として覚える（セーブに残る。quest.events の「final_10」など）
    spotNotice() {
        const s = this.nearSpot();
        if (!s) return null;
        if (s.floor > 0 && !this.warpReached(this.currentMapId)) {
            const st = this.questState();
            st.events = [...(st.events ?? []), this.currentMapId];
            this.sound?.playItemGet?.();
            this.addPopup?.('転送の魔法陣が、使えるようになった', '#a78bfa');
        }
        return s.notice;
    },
    warpReached(mapId) { return (this.questState().events ?? []).includes(mapId); },

    // 魔法陣のメニュー（shops.json の deep_warp）: 一度着いた固定の階と、入口の間へ飛べる
    warpChoices(m) {
        const D = this.deepDefs?.[deepKeyOf(this.deepDefs, this.currentMapId)];
        const list = Object.entries(D?.fixed ?? {}).filter(([n, f]) => f.map !== this.currentMapId && (n === '0' || this.warpReached(f.map)));
        if (!list.length) m.note = 'まだ、飛べる階がない（10・20・30 階の魔法陣に着くと、飛べるようになる）';
        return [...list.map(([, f]) => ({ label: `${f.label}へ`, act: () => {
            this.closeShopMenu();
            this.sound?.playLevelClear?.();
            this.addPopup?.(`${f.label}へ転送`, '#a78bfa');
            this.enterMap(f.map, { spawn: f.spawn });
        } })), { label: 'やめる', act: () => this.closeShopMenu() }];
    }
};
