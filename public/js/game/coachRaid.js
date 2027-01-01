// 街道の馬車が、山賊に襲われる（馬車の 2 段階目）。GameEngine のメソッド（this は GameEngine）
//   馬車（js/game/coach.js）に乗ると、確率で、森の道のマップ（coach_raid）での戦いになる。山賊は、道の前と後ろから来る。
//   全部倒すと、宝箱が出て、御者に話すと、目的の町へ着く。負けたとき・帰還の石は、ふつうのマップと同じ。作りは、海賊の襲撃（js/game/shipRaid.js）と同じ
//   数値は public/data/shops.json の coach_road.raid（すべて仮）。仕様は docs/map-spec.md「街道の馬車」
const MAP = 'coach_raid', REST = 'coach_rest_', NEAR = 15;   // NEAR: これより遠いと、走って近づく（ふつうの敵は、18 より遠い相手を追わない）。REST: 次に襲われるまでの残りの乗車回数（quest.events に「coach_rest_3」の形で保存する）
const TREE = 1.0, GAP = 0.25, CORNER = 0.35;                 // TREE: 木の当たり判定の半分。GAP: 物と敵の間の余裕。CORNER: 曲がり角を、さらに外へ取る幅

// 線分 a→b が、箱 B（minX…）を通るか
export function crossesBox(a, b, B) {
    let t0 = 0, t1 = 1;
    for (const [s, d, lo, hi] of [[a.x, b.x - a.x, B.minX, B.maxX], [a.z, b.z - a.z, B.minZ, B.maxZ]]) {
        if (Math.abs(d) < 1e-9) { if (s <= lo || s >= hi) return false; continue; }
        const u = (lo - s) / d, v = (hi - s) / d;
        t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
        if (t0 >= t1) return false;
    }
    return true;
}

// a から b へ、箱 B（radius だけ広げる）をよけて行くとき、次に向かう角（まっすぐ行けるなら null）。遠回りの短いほうの角を選ぶ
export function cornerAround(a, b, B, radius) {
    const e = radius + GAP, W = { minX: B.minX - e, maxX: B.maxX + e, minZ: B.minZ - e, maxZ: B.maxZ + e };
    if (!crossesBox(a, b, W)) return null;
    const k = CORNER, C = [[W.minX - k, W.minZ - k], [W.maxX + k, W.minZ - k], [W.maxX + k, W.maxZ + k], [W.minX - k, W.maxZ + k]].map(([x, z]) => ({ x, z }));
    const d = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
    const rest = (i) => (!crossesBox(C[i], b, W) ? d(C[i], b) : Math.min(...[1, 3].map((s) => (i + s) % 4).map((j) => d(C[i], C[j]) + d(C[j], b))));   // 角 i から先の道のり
    const near = C.map((c, i) => ({ c, cost: d(a, c) + rest(i), seen: !crossesBox(a, c, W) })), seen = near.filter((n) => n.seen);
    return (seen.length ? seen : near.map((n) => ({ ...n, cost: d(a, n.c) }))).reduce((p, q) => (q.cost < p.cost ? q : p)).c;   // 箱に張り付いているとき（どの角も見えない）は、いちばん近い角へ
}

export const coachRaidMethods = {
    coachRaidDef() { return this.shops?.coach_road?.raid; },

    // 乗ったとき、襲われるか。襲われたら、そのあと rest 回の乗車では、出ない
    rollCoachRaid(rnd = Math.random) {
        const D = this.coachRaidDef();
        if (!D) return false;
        const st = this.questState(), ev = st.events ?? [], mark = ev.find((e) => e.startsWith(REST));
        const left = mark ? Number(mark.slice(REST.length)) : 0, hit = left <= 0 && rnd() < D.chance, next = hit ? D.rest : Math.max(0, left - 1);
        if (mark || next) st.events = [...ev.filter((e) => e !== mark), ...(next ? [REST + next] : [])];
        return hit;
    },

    // 襲われた: 絵を見せてから、森の道へ。人数は、レベルで決まる
    startCoachRaid(route) {
        const D = this.coachRaidDef(), lv = this.player.level ?? 1, waves = D.levels.find((l) => l.below === undefined || lv < l.below).waves;
        this.playTravelEvent(D.event, () => {
            this.coachRaid = { route, waves, next: 0, wait: D.firstWait, cleared: false };
            this.enterMap(MAP, { message: '山賊だ！' });
        });
    },

    // 毎フレーム: 次の山賊を出す・馬車と木をよけて追わせる・勝ったかを見る
    updateCoachRaid(dt) {
        if (this.currentMapId !== MAP) { if (this.coachRaid) this.endCoachRaid(); return; }
        const R = this.coachRaid ??= { route: null, waves: [], next: 0, wait: 0, cleared: true };   // 襲撃なしで、直接このマップを開いたとき（確認用）
        const D = this.coachRaidDef();
        this.coachSpeech(R.cleared ? D.afterLines : D.lines);
        this.guideBandits(dt);
        if (R.cleared || this.player.dying || this.monsters.some((m) => m.active)) return;
        R.wait -= dt;
        if (R.wait > 0) return;
        if (R.next < R.waves.length) { this.spawnBandits(R.waves[R.next]); R.next++; R.wait = D.wait; } else this.winCoachRaid();
    },

    spawnBandits(count) {
        const D = this.coachRaidDef();
        for (let i = 0; i < count; i++) {
            const [c, r] = D.spots[i % D.spots.length], m = this.placeEnemy(D.enemy, r, c, this.currentTileSize || 4);
            if (!m) continue;
            m.state = 'chase'; m.lostTimer = 0; m.provokedTimer = 9999;   // はじめから、プレイヤーを追う
            m.fleeing = false; m.profile.steal = false;                   // レアの個体も逃げない・お金を盗んで逃げない（全員倒さないと、先へ進めないため）
        }
        this.addPopup(this.coachRaid.next === 0 ? '山賊だ！ 道の前と後ろから来るぞ！' : '山賊が、また来るぞ！', '#f87171', undefined, undefined, undefined, 2500);
    },

    winCoachRaid() {
        const D = this.coachRaidDef(), ts = this.currentTileSize || 4, [c, r] = D.chestSpot;
        this.coachRaid.cleared = true;
        this.spawnEnemyChest(D.chest, (c + 0.5) * ts, (r + 0.5) * ts, -1e6);   // 年齢を大きく戻して、消えないようにする
        this.sound?.playLevelClear?.();
        this.addPopup('山賊を追い払った！ 馬車のうしろに宝箱がある', '#fde68a', undefined, undefined, undefined, 3500);
    },

    // 御者のセリフを替える（変わったときだけ）
    coachSpeech(lines) { for (const n of this.npcs ?? []) if (n.shopId === 'coach_road' && n.lines !== lines) { n.lines = lines; n.currentLine = null; } },

    // 森の道を離れた: 記録を消す（残した物は、次の襲撃には残らない）
    endCoachRaid() { this.coachRaid = null; delete this.dropStore?.[MAP]; delete this.chestStore?.[MAP]; },

    // ---- 山賊の動き ----
    // 馬車・木の箱の一覧（マップごとに 1 回だけ作る）
    coachObstacles() {
        if (this._coachObs?.map === this.mapData) return this._coachObs.list;
        const ts = this.currentTileSize || 4, M = this.mapData, list = [this.coachBox(M.coach.at, ts)];
        M.layout.forEach((row, r) => [...row].forEach((ch, c) => { if (M.legend[ch] === 'forest_tree_a' && M.heights[r][c] === '0') { const x = (c + 0.5) * ts, z = (r + 0.5) * ts; list.push({ minX: x - TREE, maxX: x + TREE, minZ: z - TREE, maxZ: z + TREE }); } }));
        this._coachObs = { map: M, list };
        return list;
    },

    // プレイヤーとの間に馬車か木があれば、角を回る。遠ければ、走って近づく。近くでまっすぐ行けるときと、攻撃の途中は、ふつうの敵の動きに任せる
    guideBandits(dt) {
        const p = this.player;
        if (p.buffs?.smoke?.t > 0) return;   // 煙玉: 見失う
        for (const m of this.monsters) {
            if (!m.active) continue;
            if (m.state !== 'chase') { m.state = 'chase'; m.lostTimer = 0; }   // 見失わない
            const d = (o) => Math.hypot(o.x - m.x, o.z - m.z), far = d(p) > NEAR;
            const turns = this.coachObstacles().map((B) => cornerAround(m, p, B, m.radius ?? 0.5)).filter(Boolean);
            const to = turns.length ? turns.reduce((a, b) => (d(b) < d(a) ? b : a)) : far ? p : null;
            if (to) this.walkBoarder(m, to, dt, far ? Math.max(m.speed, this.coachRaidDef().runSpeed) : m.speed);   // js/game/shipRaid.js
        }
    },

    // ---- 御者との会話 ----
    coachRoadTitle() { const R = this.coachRaid; return !R?.cleared ? 'まだ山賊がいる！ 追い払ってくれ！' : R.route ? `助かった！ ${R.route.name}へ向かうかい？` : '助かった！'; },

    coachRoadChoices() {
        const R = this.coachRaid, close = { label: 'やめる', act: () => this.closeShopMenu() };
        if (!R?.cleared || !R.route) return [close];
        return [{ label: `${R.route.name}へ向かう`, act: () => { this.closeShopMenu(); this.sound?.playCarriage?.(); this.enterMap(R.route.nextMap, { spawn: R.route.spawn }); } }, { ...close, label: 'まだここに残る' }];
    }
};
