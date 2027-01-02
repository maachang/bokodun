// 外のマップ（w_行_列）の敵: 歩いているプレイヤーの周りの、見えない所から湧き、離れると消える。GameEngine のメソッド（this は GameEngine）。
//   決まり: docs/enemy-behavior-spec.md 1・3・5.2・5.3 章、docs/difficulty-spec.md。数値と敵の一覧: public/data/wilds.json（草案・仮 2026-12-28）。
//   同時に出る数は「グループ」で数える（群れは 1 グループ）。敵が置いてあるマップ（最終ダンジョンへの山道）と、街・洞窟の中では、湧かない。
import { SENSE_DRAW_SCALE, STEALTH_DRAW_MULT } from '/js/monster/constants.js';

const ROADS = new Set(['paved_road', 'stone_bridge', 'dirt_road']);

/** 世界の grid での位置。{ row, col }。外のマップでなければ null */
export function wildCell(world, id) {
    for (let row = 0; row < (world?.grid?.length ?? 0); row++) { const col = world.grid[row].indexOf(id); if (col >= 0) return { row, col }; }
    return null;
}

/** 強さの帯。D の門からの距離で決め、森・砂漠・雪・山は 1 つ上げる（奥地の帯までは上げない）。{ ranks, deep } */
export function wildBand(D, cell, habitat) {
    const d = Math.hypot(cell.row + 0.5 - D.origin.row, cell.col + 0.5 - D.origin.col);
    let i = D.bands.findIndex((b) => d <= b.within);
    if (D.harder.includes(habitat) && !D.bands[i].deep && !D.bands[i + 1]?.deep) i++;
    return D.bands[i];
}

/** マップの名前（例: 草原 (11-9)）から、地域の種類 */
export const wildHabitat = (D, name) => D.habitats[String(name ?? '').replace(/ \(.*$/, '')] ?? 'plains';

/** 湧く敵の候補。ranks の中で、弱い敵ほど出やすい。lowest: いちばん弱いランクだけ。half: 下半分だけ */
export function wildPool(D, enemies, key, [lo, hi], { lowest = false, half = false } = {}) {
    const at = (l, h) => (key === 'night' ? D.night.pool : D.pools[key]).filter((t) => enemies[t] && !enemies[t].boss && enemies[t].rank >= l && enemies[t].rank <= h);
    let top = half ? Math.floor((lo + hi) / 2) : hi, list = at(lo, top);
    while (!list.length && lo > 1) list = at(--lo, top);   // その強さの敵がいない地域は、いちばん近い弱い敵にする
    if (lowest && list.length) { const min = Math.min(...list.map((t) => enemies[t].rank)); list = list.filter((t) => enemies[t].rank === min); }
    return list.map((type) => ({ type, w: (type === 'wyvern' ? D.spawn.wyvern : key === 'night' && enemies[type].weaponImmunity ? D.night.immune : 1) / (1 + enemies[type].rank - lo) }));
}

const pick = (pool, rnd) => { let r = rnd() * pool.reduce((s, x) => s + x.w, 0); for (const x of pool) if ((r -= x.w) < 0) return x.type; return pool.at(-1)?.type ?? null; };

export const wildMethods = {
    async loadWilds() { return (this.wildDefs ??= await (await fetch('/data/wilds.json')).json()); },

    // マップの読み込みの始め: 前のマップの敵は、monsters と一緒に消える（端を越えたときは、近くの敵を引き継ぐ。js/game/foeCarry.js）
    wildReset() { this.wild = null; },

    // 地上の敵が歩けるマス（壁・木・深い水でない）。[行][列]。マップごとに 1 回だけ作る
    wildOpen(md) {
        const cache = (this.wildOpens ??= new WeakMap());
        if (!cache.has(md)) cache.set(md, md.layout.map((row) => Array.from(row, (ch) => {
            const id = md.legend[ch], d = this.objectDefinitions?.[id];
            return !d || (!d.solid && (d.type !== 'liquid_tile' || id.startsWith('water_shallow')));
        })));
        return cache.get(md);
    },

    // このマップの準備。湧かないマップなら off
    wildSetup() {
        const D = this.wildDefs, md = this.currentMapData, cell = D && md?.id === this.currentMapId && wildCell(this.world, md.id);
        if (!cell || md.foes?.length || Object.keys(md.enemies ?? {}).length) return (this.wild = { off: true, groups: [], t: 0 });
        const N = md.layout.length, defs = md.legend, open = this.wildOpen(md);
        const roads = [];
        md.layout.forEach((row, r) => Array.from(row).forEach((ch, c) => { if (ROADS.has(defs[ch])) roads.push([c, r]); }));
        const gates = [];
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {   // 隣のマップの門も数える（端の近くの門）
            const id = this.world.grid[cell.row + dj]?.[cell.col + di], m = dj || di ? this.mapCache?.[id] : md;
            for (const [k, l] of Object.entries(m?.links ?? {})) {
                const [x, z] = k.split(',').map(Number), home = /^(town|rs)_/.test(l.nextMap ?? '');
                gates.push({ x: x + di * N, z: z + dj * N, home, r: /^town_/.test(l.nextMap ?? '') ? D.gate.town : home ? D.gate.village : D.gate.other });
            }
        }
        const habitat = wildHabitat(D, md.name);
        return (this.wild = { N, open, roads, gates, habitat, band: wildBand(D, cell, habitat), groups: [], t: 0, next: D.spawn.first });
    },

    // その場所の種類: road（街道の上）・side（街道の脇）・地域の種類（奥地は deep）。calm: 門の近く
    wildPlace(x, z) {
        const D = this.wildDefs, W = this.wild;
        const road = W.roads.reduce((m, [c, r]) => Math.min(m, Math.max(Math.abs(c - x), Math.abs(r - z))), 99);
        const forest = this.currentMapData.floorLegend?.[this.currentMapData.floorLayer?.[z]?.[x]] === 'forest';   // 草原の中の森
        const pool = W.habitat === 'plains' && forest ? 'forest' : W.habitat;
        return { kind: road <= D.road.on ? 'road' : road <= D.road.side ? 'side' : W.band.deep ? 'deep' : pool, pool, calm: W.gates.some((g) => g.home && Math.hypot(g.x - x, g.z - z) <= D.gate.calm) };
    },

    // プレイヤーまで歩いて来られるマス（崖・水・壁・木を越えない）。Map: 「列,行」→ [列, 行]
    wildReach(c0, r0, far) {
        const { open, N } = this.wild, seen = new Map([[`${c0},${r0}`, [c0, r0]]]), queue = [[c0, r0]];
        for (let i = 0; i < queue.length; i++) {
            const [c, r] = queue[i], h = this.heightLevelAtTile(r, c);
            for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const x = c + dc, z = r + dr, k = `${x},${z}`;
                if (x < 0 || z < 0 || x >= N || z >= N || seen.has(k) || !open[z][x] || Math.hypot(x - c0, z - r0) > far + 3) continue;
                const up = h - this.heightLevelAtTile(z, x);   // 敵が、そのマスからこちらへ来るときの段差
                if (up > 1 || up < -2) continue;
                seen.set(k, [x, z]); queue.push([x, z]);
            }
        }
        return seen;
    },

    // 1 グループを湧かせる。場所がなければ null
    spawnWildGroup(rnd = Math.random) {
        const D = this.wildDefs, S = D.spawn, W = this.wild, ts = this.currentTileSize || 4, p = this.player;
        const c0 = Math.floor(p.x / ts), r0 = Math.floor(p.z / ts), reach = this.wildReach(c0, r0, S.far);
        const spots = [...reach.values()].filter(([c, r]) => {
            const d = Math.hypot(c - c0, r - r0);
            return d >= S.near && d <= S.far && !W.gates.some((g) => Math.hypot(g.x - c, g.z - r) <= g.r);
        });
        if (!spots.length) return null;
        const hd = W.heading, ahead = hd && rnd() < S.ahead ? spots.filter(([c, r]) => ((c - c0) * hd.x + (r - r0) * hd.z) / Math.hypot(c - c0, r - r0) > 0.4) : [];   // 歩いている先に出やすい
        const from = ahead.length ? ahead : spots, [c, r] = from[Math.floor(rnd() * from.length)];
        const at = this.wildPlace(c, r), key = at.kind === 'road' ? 'road' : at.pool;
        const night = this.wildIsNight(), half = at.kind === 'side';
        const dark = night && !at.calm && at.kind !== 'road' && rnd() < D.night.share ? wildPool(D, this.enemyDefinitions, 'night', W.band.ranks, { half }) : [];   // 夜の顔ぶれ。合うランクがいなければ、昼と同じ
        const type = pick(dark.length ? dark : wildPool(D, this.enemyDefinitions, key, W.band.ranks, { lowest: at.calm || at.kind === 'road', half }), rnd);
        const def = this.enemyDefinitions[type];
        if (!def || Math.hypot(c - c0, r - r0) * ts < this.wildSeenRange(def)) return null;   // 目に見える距離には湧かない（狼は遠くから見える）
        const n = def.abilities?.includes('pack') && at.kind !== 'road' && !at.calm ? 2 + Math.floor(rnd() * (def.rank > 1 ? 2 : 1)) : 1;   // いちばん弱いランクの群れは 2 体まで
       
        const cells = [[c, r], ...[[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]].map(([a, b]) => [c + a, r + b]).filter(([a, b]) => reach.has(`${a},${b}`))].slice(0, n);
        const mons = cells.map(([x, z]) => {
            const m = this.applyWildPower(this.placeEnemy(type, z, x, ts));
            if (night) this.applyWildNight(m, this.wildNightHard(at.kind));
            const pr = m.profile ?? {};
            if (!pr.territory && !pr.ambushHide && !pr.burrow && m.aiType !== 'stationary') m.wander = { radius: S.wander * ts, mode: m.flying ? 'patrol' : 'roam' };   // うろつく（js/monster/monsterStages.js）
            return m;
        });
        const g = { mons, type, born: W.t };
        W.groups.push(g);
        return g;
    },

    // ---- 外の敵の強さ: プレイヤーのレベルに合う敵とは戦え、格上には歯が立たない（docs/enemy-behavior-spec.md 5.6）----
    // 湧いた敵に、HP と攻撃の倍率と、レベル（wildLevel。ダンジョンの敵・ボスには付かない）を付ける
    applyWildPower(m) {
        const def = this.enemyDefinitions[m.type], k = this.wildDefs.power.hp[def.rank] ?? 1;
        m.wildLevel = def.stats?.level ?? 1;
        if (k !== 1) { m.maxHp = Math.max(1, Math.round(m.maxHp * k)); m.hp = m.maxHp; }
        const a = this.wildDefs.power.atk?.[def.rank] ?? 1;
        if (a !== 1) m.atkScale = (m.atkScale ?? 1) * a;   // 強い個体の倍率に重ねる（js/game/gear.js の monsterAttackValue）
        return m;
    },

    // ---- 夜（22〜4 時）: 敵の顔ぶれ・強さ・数・もらえるものが変わる（docs/enemy-behavior-spec.md 5.8。数値は wilds.json の night）----
    wildIsNight() { return !!this.wildDefs?.night && this.clockPhase?.() === 'night'; },

    // 夜に、強く・多くする場所か。始まりの帯（いちばん弱い地域）と、街道の上は、しない
    wildNightHard(kind) { return kind !== 'road' && this.wild.band !== this.wildDefs.bands[0]; },

    applyWildNight(m, hard) {
        const N = this.wildDefs.night;
        if (hard) m.atkScale = (m.atkScale ?? 1) * N.atk;
        m.exp = Math.round((m.exp ?? 0) * N.exp);
        m.dropScale = N.drop;   // 素材の落ちる率（js/game/drops.js）
    },

    // 夜になった・明けたの知らせ。外のマップを歩いている間だけ、1 回ずつ
    wildNightNotice() {
        const night = this.wildIsNight();
        if (night === (this.wildNight ?? false)) return;
        this.wildNight = night;
        this.addPopup?.(night ? '夜になった。魔物が活発になる' : '夜が明けた', night ? '#a5b4fc' : '#fde68a', null, null, 5, 3000);
    },

    // 敵のほうが、何レベル上か（同じか下なら 0）。プレイヤーは、いちばん育てた戦闘職のレベルで比べる（転職した直後に、急に弱くならないように）
    wildGap(m) {
        if (!m?.wildLevel) return 0;
        const p = this.player, jobs = this.rules?.jobs ?? {};
        const lv = Math.max(p.level ?? 1, ...Object.entries(p.jobs?.levels ?? {}).filter(([id]) => jobs[id]?.type === 'combat').map(([, n]) => n));
        return Math.max(0, m.wildLevel - lv);
    },

    // 敵 m に与えるダメージ（格上なら減る。0 は 0 のまま、当たれば最低 1）
    wildDealt(m, damage) {
        const gap = this.wildGap(m);
        if (!gap || !(damage > 0)) return damage;
        const D = this.wildDefs.power, k = Math.max(D.dealt.min, 1 - D.dealt.perLevel * gap);
        if (k <= D.warn && !m.wildWarned) { m.wildWarned = true; this.addPopup?.('格上の敵だ！ 攻撃が通りにくい', '#f87171', null, null, 5, 2500); }
        return Math.max(1, Math.round(damage * k));
    },

    // 敵 m の攻撃の倍率（格上なら増える）
    wildThreat(m) {
        const gap = this.wildGap(m), T = gap && this.wildDefs.power.taken;
        return gap ? Math.min(T.max, 1 + T.perLevel * gap) : 1;
    },

    wildSeenRange(def) {
        const wolf = /wolf|fenrir/.test(def.id) ? 2 : 1;
        return (def.senseRange ?? 10) * wolf * SENSE_DRAW_SCALE * (this.visibility ?? 1) * (STEALTH_DRAW_MULT[def.stealth] ?? 1);
    },

    // 湧くまでの時間の倍率（外のマップごと）。すぐ倒し続けると伸び、時間がたつと 1 に戻る
    wildDelay(id) {
        const R = this.wildDefs.respawn, rec = this.wildRest?.[id];
        return rec ? 1 + (rec.mul - 1) * 0.5 ** (Math.max(0, this.wildNow() - rec.at) / R.halfLife) : 1;
    },
    wildNow() { return (this.gameMinutes?.() ?? 0) + (this.wildFrozen ?? 0); },

    wildGroupKilled(g) {
        const R = this.wildDefs.respawn, W = this.wild, id = this.currentMapId, now = this.wildDelay(id);
        const mul = W.t - g.born < R.fast ? Math.min(R.max, now * R.up) : now;
        (this.wildRest ??= {})[id] = { mul, at: this.wildNow() };
        W.next = Math.max(W.next, W.t + R.base * mul);
    },

    updateWild(dt) {
        if (!this.wildDefs || !this.world) return;
        if (!this.wild) this.wildSetup();
        const W = this.wild, D = this.wildDefs, p = this.player, ts = this.currentTileSize || 4;
        if (p.dying) return;
        if (this.clockFrozen) this.wildFrozen = (this.wildFrozen ?? 0) + dt;   // 時計を止めたテストモードでも、倍率は戻る
        W.t += dt;
        if (W.t < (W.check ?? 0)) return;
        W.check = W.t + 0.5;
        this.wildNightNotice();
        const dx = p.x - (W.px ?? p.x), dz = p.z - (W.pz ?? p.z), d = Math.hypot(dx, dz);
        if (d > 0.5) W.heading = { x: dx / d, z: dz / d };
        W.px = p.x; W.pz = p.z;
        W.groups = W.groups.filter((g) => {
            const alive = g.mons.filter((m) => m.active);
            if (!alive.length) { if (!W.off && !g.placed) this.wildGroupKilled(g); return false; }
            if (alive.some((m) => Math.hypot(m.x - p.x, m.z - p.z) <= D.spawn.leave * ts)) return true;
            for (const m of alive) this.removeWildFoe(m);   // 離れたので、消える（倒した扱いにしない）
            return false;
        });
        if (W.off || W.t < W.next) return;   // 敵が置いてあるマップでは、湧かない（引き継いだ敵が消えるのを見るだけ）
        const { kind } = this.wildPlace(Math.floor(p.x / ts), Math.floor(p.z / ts));
        const cap = D.caps[kind] + (this.wildIsNight() && this.wildNightHard(kind) ? D.night.groups : 0);
        if (W.groups.length >= cap) return;
        W.next = W.t + D.spawn.every;
        this.spawnWildGroup();
    },

    removeWildFoe(m) {
        m.clearSlam?.();
        this.scene.remove(m.sprite);
        const i = this.monsters.indexOf(m);
        if (i >= 0) this.monsters.splice(i, 1);
    }
};
