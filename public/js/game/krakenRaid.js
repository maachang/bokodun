// 船のイベント（クラーケン）。GameEngine のメソッド（this は GameEngine）。乗船・到着の流れは js/game/shipRaid.js
//   本体は倒せない。手すりの外から伸びる足（全部で D.legs 本・同時に D.up 本まで）を全部倒すと、「こりゃ駄目だ」と退散する。
//   足は、動かない見えない敵（kraken_leg）＋曲がって動く立体（js/game/krakenVisual.js）。攻撃は enemies.json の kraken の attacks（叩きつけ・なぎ払い・巻きつき・墨）
//   数値は shops.json の ship_deck.deck.kraken（すべて仮）。仕様は docs/map-spec.md「船のイベント」
import * as THREE from '/js/three.module.js';
import { KrakenLeg, makeKrakenBody } from '/js/game/krakenVisual.js';

const EMERGE = 0.9, INSIDE = 1.2, BODY_Y = -6, OTHERS_WAIT = 0.6;   // 足が出てくる秒・足の当たり判定の、手すりからの距離・本体の足元の高さ・ほかの足が攻撃を始めたあと、次の足が待つ秒

export const krakenRaidMethods = {
    krakenDef() { const D = this.shipRaidDef(); return this.shipRaid?.escort ? { ...D.kraken, ...D.krakenEscort.kraken } : D?.kraken; },   // 護衛の依頼では、足の数・体力が増える

    // 足の敵の定義（クラーケンの定義から作る。素材・経験値・宝箱は、退散したときにまとめて出すので、足からは出ない）
    krakenLegDef() {
        const D = this.krakenDef(), k = this.enemyDefinitions.kraken;
        return { ...k, id: 'kraken_leg', name: 'クラーケンの足', boss: true, chestRank: null, radius: 1.3, turret: true, shoot: false, abilities: [], stats: { ...k.stats, hp: D.hp, exp: 0 } };
    },

    updateKraken(dt) {
        const R = this.shipRaid, D = this.krakenDef(), p = this.player;
        if (R.cleared && !R.kraken) return;
        if (!R.kraken) { R.wait -= dt; if (R.wait > 0) return; this.startKraken(); }
        const K = R.kraken;
        K.legs = K.legs.filter((L) => { const vip = this.vipHeldBy?.(L.m); if (!L.view.update(dt, !!vip || this.grab?.m === L.m, vip ?? p)) return true; L.view.dispose(); return false; });
        this.moveKrakenBody(K, dt);
        if (p.dying) { this.grab = null; return; }
        const alive = K.legs.filter((L) => L.m.active);
        const left = D.legs - K.out + alive.length;
        if (left === 0 && !K.leave) { K.leave = 0.001; this.grab = null; this.addPopup('クラーケン「こりゃ駄目だ……」', '#93c5fd', undefined, undefined, undefined, 3000); }
        this.updateKrakenVip?.(alive, !!K.leave, dt);   // 護衛の依頼: 商人を狙う足（js/game/krakenEscort.js）
        if (R.failed) return;
        if (K.leave) { if (!R.cleared && (K.leave += dt) > 3) this.winKraken(); return; }
        K.next -= dt; K.ink -= dt;
        if (alive.length < D.up && K.out < D.legs && K.next <= 0) { this.spawnKrakenLeg(K); K.next = D.nextLeg; }
        this.paceKrakenLegs(K, alive, left, dt);
        this.updateGrab(dt);
    },

    startKraken() {
        const R = this.shipRaid, [x, z] = this.krakenDef().body, ts = this.currentTileSize || 4;
        this.enemyDefinitions.kraken_leg = this.krakenLegDef();
        R.kraken = { legs: [], out: 0, next: 0, ink: 0, leave: 0, body: null, at: [x * ts, z * ts], t: 0, told: 0 };
        this.addPopup('クラーケンだ！ 足を狙え！', '#f87171', undefined, undefined, undefined, 2500);
    },

    // 次の足: プレイヤーに近い場所のうち、近すぎない・空いている所から選ぶ
    spawnKrakenLeg(K, rnd = Math.random) {
        const D = this.krakenDef(), ts = this.currentTileSize || 4, p = this.player, f = this.krakenFocus?.(K) ?? p, [w, e] = this.mapData.ship[0].cols;
        const all = D.rows.flatMap((r) => [{ x: w * ts + INSIDE, z: (r + 0.5) * ts, i: 1, c: w, r }, { x: (e + 1) * ts - INSIDE, z: (r + 0.5) * ts, i: -1, c: e, r }]);
        const d = (s) => Math.hypot(s.x - p.x, s.z - p.z), free = all.filter((s) => !K.legs.some((L) => Math.hypot(L.m.x - s.x, L.m.z - s.z) < 7));
        const far = free.filter((s) => d(s) > 6), near = (far.length ? far : free).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z)).slice(0, 3), s = near[Math.floor(rnd() * near.length)];
        const m = this.placeEnemy('kraken_leg', s.r, s.c, ts);
        K.out++;
        Object.assign(m, { x: s.x, z: s.z, homeX: s.x, homeZ: s.z, exp: 0, noChest: true, alwaysAware: true, state: 'chase', untouchable: true, emerge: EMERGE });
        m.sprite.layers?.set(5);   // 絵は、カメラに写さない（立体を代わりに見せる）
        m.bossAtk = { state: 'idle', timer: 0, gap: 1.2, cools: {}, used: {}, atk: null, pos: null, dir: null };
        K.legs.push({ m, view: this.makeKrakenLeg(m, s.i) });
        this.particles.spawnBurst(s.x - s.i * 2.5, 1.5, s.z, 0x9bd5e8, 30, 5);
        this.sound.playBigExplosion?.();
    },

    makeKrakenLeg(m, side) { return new KrakenLeg(this.scene, m, new THREE.Vector3(side, 0, 0), m.floorY ?? 0); },

    // 攻撃を始める足は、同時に 1 本だけ。巻きつかれている間は、ほかの足は手を出さない。墨は、残り D.inkFrom 本から
    paceKrakenLegs(K, alive, left, dt) {
        const busy = this.grab?.m ?? alive.find((L) => L.m.bossAtk.state === 'wind')?.m;
        for (const { m } of alive) {
            const st = m.bossAtk;
            if (m.emerge > 0 && (m.emerge -= dt) <= 0) m.untouchable = false;
            if (m.emerge > 0 || (busy && busy !== m)) st.gap = Math.max(st.gap, OTHERS_WAIT);
            if (st.state === 'wind' && st.atk.id === 'ink' && K.ink <= 0) { K.ink = st.atk.cool; this.addPopup('墨を吐くぞ！', '#c4b5fd', undefined, undefined, 1, 1200); }
            st.cools.ink = left <= this.krakenDef().inkFrom && K.ink <= 0 ? 0 : 1;
        }
    },

    // ---- 巻きつき ----
    startGrab(m, a) {
        const p = this.player;
        if (p.hp <= 0 || p.isFalling || p.dying) return;
        this.grab = { m, a, t: a.hold.t, tick: a.hold.tick, hp: m.hp };
        this.addPopup('巻きつかれた！ 足を攻撃しろ！', '#f87171', undefined, undefined, 1, 1800);
    },

    // 足のそばへ引き寄せて、動けなくする（攻撃はできる）。hold.break のダメージを与えるか、時間がたつと、外れる
    updateGrab(dt) {
        const g = this.grab, p = this.player;
        if (!g) return;
        const { m, a } = g, H = a.hold, free = g.hp - m.hp >= H.break;
        g.t -= dt; g.tick -= dt;
        if (!m.active || free || g.t <= 0) { this.grab = null; if (free || !m.active) this.addPopup('振りほどいた！', '#fde68a'); return; }
        m.bossAtk.state = 'rest'; m.bossAtk.timer = Math.max(m.bossAtk.timer, 0.3);
        const dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz) || 1, near = (m.radius + p.radius) * 0.92, k = Math.min(1, dt * 9);
        p.x += (m.x + dx / d * near - p.x) * k; p.z += (m.z + dz / d * near - p.z) * k;
        if (g.tick <= 0) { g.tick += H.tick; this.dealSlam(m, a.mult, new THREE.Vector3(dx / d, 0, dz / d), { label: a.name, knock: 0, pierce: true }); }
    },

    // ---- 本体 ----
    moveKrakenBody(K, dt) {
        const tex = this.textures?.kraken_leg;
        if (!K.body && tex) K.body = makeKrakenBody(this.scene, tex, ...K.at);
        if (!K.body) return;
        K.t += dt;
        const b = K.body.position, goal = K.leave ? -20 : BODY_Y + Math.sin(K.t * 0.9) * 0.6;
        b.y += (goal - b.y) * Math.min(1, dt * (K.leave ? 1.1 : 1.6));
        b.z += (this.player.z - b.z) * Math.min(1, dt * 0.3);
        K.told -= dt;
        for (const q of this.projectiles ?? []) {
            if (!q.isPlayer || !q.active || Math.abs(q.x - b.x) > 1.5 || Math.abs(q.z - b.z) > 6) continue;
            q.active = false;
            this.particles.spawnBurst(q.x, q.y, q.z, 0x94a3b8, 10, 3);
            if (K.told <= 0) { K.told = 3; this.addPopup('本体には効かない！ 足を狙え！', '#94a3b8'); }
        }
    },

    // 退散した: 経験値・素材・宝箱を、まとめて甲板に出す
    winKraken(rnd = Math.random) {
        const D = this.krakenDef(), ts = this.currentTileSize || 4, [c, r] = D.chestSpot, n = D.drop.n[0] + Math.floor(rnd() * (D.drop.n[1] - D.drop.n[0] + 1));
        this.gainExp(D.exp);
        for (let i = 0; i < n; i++) this.spawnDropAt(D.drop.id, 1, (c + 0.5 + (i - (n - 1) / 2) * 0.7) * ts, (r + 1.6) * ts, 0);
        this.clearShipRaid(D.chest, D.chestSpot, `クラーケンが逃げていった！ 経験値 +${D.exp}`);
    },

    // ボスの HP バー: 足をまとめて 1 本で出す（クラーケンがいなければ null）
    krakenBar() {
        const R = this.shipRaid, K = R?.kraken;
        if (!K) return null;
        const D = this.krakenDef(), alive = K.legs.filter((L) => L.m.active), left = D.legs - K.out + alive.length;
        if (!left) return [];
        return [{ name: 'クラーケン', hp: Math.ceil((D.legs - K.out) * D.hp + alive.reduce((s, L) => s + Math.max(0, L.m.hp), 0)), maxHp: D.legs * D.hp, note: `足 あと ${left} 本` }];
    },
};
