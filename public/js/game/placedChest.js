// 置いてある宝箱（マップの宝箱）の出方・ランク・復活。GameEngine のメソッド（this は GameEngine。game.js が、GameEngine.prototype へ組み込む）。
//   固定の箱（ボスの近く・隠れた箱・戦わない場所の箱）: 位置もランクも決まっていて、開けてからゲーム内の日数で、同じ所に復活する。
//   ふつうの箱（roll のマップの、ほかの箱）: 位置・数・ランクを、そのたびに決める。その場所で最初に開けてから日数がたつと、次に入ったときに、まとめて引き直す（出入りでは変わらない）。
//   中身は、敵の宝箱と同じ、箱のランクの表（js/game/enemyChest.js）。場所ごとの決まりは public/data/placedChests.json。
//   記録 chestTaken はセーブに残る（world.chests。値はゲーム内の分）: 'マップ:列-行' と 'マップ:r番号' = 開けた箱が戻る時刻、'マップ:next' = 引き直す時刻、'マップ:cycle' = 今の出方を決めた番号。
//   表にないマップ（見本・最終ダンジョン）は、これまでどおり。仕様: docs/chest-spec.md 10 章。数値は草案・仮（ユーザー了承 2026-12-28）
import { MIN_PER_DAY } from '/js/game/clock.js';
import { tilesNature } from '/js/game/tilesNature.js';

export const PLACED_RANKS = ['wood', 'copper', 'iron', 'silver', 'gold'];   // 置いてある箱は金まで（漆黒・虹色は、レア度の高い敵のため）
const WALK = new Set(['chest', 'door', 'stairs', 'floor_tile', 'trap_tile', 'pop_spikes', 'barrier_floor', 'fire_jet', 'chomper', 'torch_stand']), WALK_IDS = new Set(['water_shallow', 'poison_swamp']);   // 歩いて通れるマスの種類と、通れる水・沼
const FIND_RANGE = 14;   // ミニマップに出る距離（3.5 マス。仮）
const START_GAP = 6, CHEST_GAP = 3;   // 入口から離すマス数・箱どうしを離すマス数（仮）

/** 文字列から決まる乱数（同じ文字列なら、同じ並び） */
export function seededRandom(text) {
    let h = 2166136261;
    for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
    return () => {
        h = (h + 0x6D2B79F5) | 0;
        let t = Math.imul(h ^ (h >>> 15), h | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const isFixed = (p, c, r) => [p.best, p.hidden].find((f) => f?.x === c && f?.z === r);

/** 入口から歩いた距離 { dist: Map('列,行' → 歩数), max }。壁・家具・水・溶岩は通れない */
export function walkDistance(map, objects) {
    const typeAt = (c, r) => { const ch = map.layout[r]?.[c]; return ch === undefined ? null : map.legend[ch] ? map.legend[ch] : ''; };
    const open = (c, r) => { const id = typeAt(c, r); return id === '' || (id !== null && (WALK.has(objects[id]?.type) || WALK_IDS.has(id))); };
    const dist = new Map([[`${map.spawn.x},${map.spawn.z}`, 0]]), q = [[map.spawn.x, map.spawn.z]];
    let max = 0;
    for (let i = 0; i < q.length; i++) {
        const [c, r] = q[i], d = dist.get(`${c},${r}`);
        max = d;
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!dist.has(`${c + a},${r + b}`) && open(c + a, r + b)) { dist.set(`${c + a},${r + b}`, d + 1); q.push([c + a, r + b]); }
    }
    return { dist, max };
}

/** ふつうの箱が出られる所 { slots: 元の箱の位置（この数が、出る数の上限）, spots: 出られる位置（壁ぎわの何もない床と、元の箱の位置。deep: 奥か） } */
export function chestSpots(map, objects, p, conf) {
    const { dist, max } = walkDistance(map, objects), slots = [], spots = [];
    const idAt = (c, r) => map.legend[map.layout[r]?.[c]], typeOf = (c, r) => objects[idAt(c, r)]?.type;
    const around = (c, r) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [c + a, r + b]);
    for (const [key, d] of dist) {
        const [c, r] = key.split(',').map(Number), deep = d >= max * conf.deepFrom;
        if (String(idAt(c, r) ?? '').startsWith('treasure_chest')) { if (!isFixed(p, c, r)) { slots.push({ c, r, deep }); spots.push({ c, r, deep }); } continue; }
        if (map.layout[r][c] !== '0' || d < START_GAP || (map.npcs ?? []).some((n) => Math.abs(n.x - c) <= 1 && Math.abs(n.z - r) <= 1)) continue;
        if (around(c, r).some(([a, b]) => ['door', 'stairs'].includes(typeOf(a, b)))) continue;   // 扉・階段の前には出さない
        if (around(c, r).slice(0, 4).some(([a, b]) => typeOf(a, b) === 'block')) spots.push({ c, r, deep });
    }
    slots.sort((a, b) => a.r - b.r || a.c - b.c);
    spots.sort((a, b) => a.r - b.r || a.c - b.c);
    return { slots, spots };
}

/** ふつうの箱の、位置・ランク・ミミックを決める [{ i, c, r, rank, isMimic, deep }]。位置を選び、そこが手前か奥かの割合で、ランクを決める。1 個は必ず出る */
export function rollChests({ slots, spots }, p, conf, rnd) {
    const taken = [p.best, p.hidden].filter(Boolean).map((f) => [f.x, f.z]), out = [];
    const present = slots.map(() => rnd() < conf.present);
    if (slots.length && !present.includes(true)) present[Math.floor(rnd() * slots.length)] = true;
    slots.forEach((s, i) => {
        if (!present[i]) return;
        const L = spots.filter((t) => taken.every(([c, r]) => Math.abs(c - t.c) + Math.abs(r - t.r) >= CHEST_GAP));
        const { c, r, deep } = L.length ? L[Math.floor(rnd() * L.length)] : s;
        taken.push([c, r]);
        let w = rnd() * 100, step = 0;
        for (const x of deep ? conf.deep : conf.near) { if (w < x) break; w -= x; step++; }
        const rank = PLACED_RANKS[Math.max(0, Math.min(PLACED_RANKS.length - 1, PLACED_RANKS.indexOf(p.rank) + Math.min(step, 3) - 1))];
        out.push({ i, c, r, rank, deep, isMimic: rnd() < conf.mimic });
    });
    return out;
}

export const placedChestMethods = {
    async loadPlacedChests() { return (this.placedChestDefs ??= await (await fetch('/data/placedChests.json')).json()); },

    // マス (c, r) の箱の決まり { key, rank, days }。ふつうの箱（マップを作り終えてから、決めた位置に置く）は { rolled: true }。表にないマップなら null
    placedChestRule(mapId, c, r) {
        const p = this.placedChestDefs?.maps[mapId];
        if (!p) return null;
        const fixed = isFixed(p, c, r);
        return { key: `${mapId}:${c}-${r}`, rank: fixed?.rank ?? p.rank, days: p.days, ...(p.roll && !fixed ? { rolled: true } : {}) };
    },

    // ふつうの箱を置く（マップの物を作り終えたとき）。引き直す時刻を過ぎていたら、新しい出方にする
    placeRolledChests(mapData, tileSize) {
        const id = mapData?.id, p = this.placedChestDefs?.maps[id];
        if (!p?.roll) return;
        const T = (this.chestTaken ??= {});
        if (T[`${id}:next`] <= this.gameMinutes()) {
            T[`${id}:cycle`] = T[`${id}:next`];
            for (const store of [T, this.chestKeep ?? {}]) for (const k of Object.keys(store)) if (k === `${id}:next` || k.startsWith(`${id}:r`)) delete store[k];
        }
        this.characterCreatedAt ??= new Date().toISOString();   // 冒険者ごとに、出方が違う
        const rnd = seededRandom(`${this.characterCreatedAt}|${id}|${T[`${id}:cycle`] ?? 0}`);
        for (const { i, c, r, rank, isMimic } of rollChests(chestSpots(mapData, this.objectDefinitions, p, this.placedChestDefs.roll), p, this.placedChestDefs.roll, rnd)) {
            const placed = { key: `${id}:r${i}`, rank, days: p.days, rolled: true, next: `${id}:next` };
            tilesNature.chestImage.call(this, { c, r, wx: (c + 0.5) * tileSize, wz: (r + 0.5) * tileSize, objDef: { ...this.objectDefinitions[`treasure_chest_${rank}`], isMimic }, placed });
        }
    },

    // 箱を作ったとき: 開けてから日数がたっていなければ、開いたままにする
    initPlacedChest(chest, rule) {
        Object.assign(chest, { placed: rule, rankLoot: true });
        const until = this.chestTaken?.[rule.key];
        if (until === undefined || (until <= this.gameMinutes() && !rule.rolled)) { Object.assign(chest, this.chestKeep?.[rule.key]); return; }   // 装置と、調べた結果は、出入りで決め直さない
        chest.isOpen = true;
        chest.targetLidAngle = chest.currentLidAngle = -Math.PI * 0.55;
        if (chest.isMimic) chest.group.visible = false;   // 正体を現したミミックの箱は、残らない
    },

    placedChestOpened(chest) {
        if (!chest.placed) return;
        const { key, days, next } = chest.placed, T = (this.chestTaken ??= {}), until = Math.floor(this.gameMinutes()) + days * MIN_PER_DAY;
        T[key] = next ? (T[next] ??= until) : until;   // ふつうの箱は、その場所で最初に開けた時から数える
        delete this.chestKeep?.[key];
    },

    // ミニマップに出す箱か: 近くまで行き、間に壁がなければ「見つけた」。一度見つけたら、出たまま。敵が落とした箱と、開けた箱は、いつも出す
    chestFound(chest) {
        if (chest.found || chest.enemyDrop || chest.isOpen) return true;
        const { x, z } = this.player, dx = chest.x - x, dz = chest.z - z, d = Math.hypot(dx, dz);
        if (d > FIND_RANGE) return false;
        const n = Math.ceil(d / 0.5);
        for (let i = 1; i < n; i++) {
            const px = x + dx * i / n, pz = z + dz * i / n;
            if (this.colliders.some((c) => !c.disabled && c !== chest.collider && px > c.minX && px < c.maxX && pz > c.minZ && pz < c.maxZ)) return false;
        }
        return (chest.found = true);
    },

    // マップを出るとき: 開けていない箱の装置・調べた結果・見つけたことを覚える（ゲームを閉じるまで）
    stashPlacedChests() {
        for (const { placed, isOpen, devices, inspected, inspectTried, found } of this.chests ?? []) if (placed && !isOpen && (devices || inspectTried || found)) (this.chestKeep ??= {})[placed.key] = { devices, inspected, inspectTried, found };
    },

    // 開いている箱が、閉じて中身が戻る時か（毎フレーム）。固定の箱はゲーム内の日数、ふつうの箱は次に入ったときに引き直すので戻さない、見本のマップの箱は秒数
    chestRefillDue(chest, dt) {
        if (chest.placed) return !chest.placed.rolled && this.gameMinutes() >= (this.chestTaken?.[chest.placed.key] ?? 0);
        chest.respawnTimer += dt;
        return chest.respawnTimer >= chest.respawnDuration;
    },

    // 保存データの記録を戻す。形の合わないものは捨てる
    restoreChestTaken(saved) {
        this.chestKeep = {};
        this.chestTaken = Object.fromEntries(Object.entries(saved && typeof saved === 'object' ? saved : {}).filter(([, t]) => Number.isInteger(t) && t >= 0));
    }
};
