// 外のマップの端を越えたとき、近くの敵と、飛んでいる弾を、隣のマップへ引き継ぐ（ユーザー指示 2026-12-29「マップが切り替わっても戦える」）。GameEngine のメソッド（this は GameEngine）。
//   外のマップどうしは、つながった 1 枚の地面なので、同じ敵を、位置だけ、新しいマップの座標へずらす（HP・状態異常・追っている状態は、そのまま）。
//   端の外側（隣のマップの部分）にいる敵は、隣のマップの高さ・壁・水に従う。街・洞窟の出入りでは、引き継がない。決まり: docs/enemy-behavior-spec.md 5.5
import { endBossAttack } from '/js/monster/bossAttacks.js';
import { wildCell } from '/js/game/wildSpawn.js';

const DROP_INSET = 1;   // 端の外で倒した敵の落とし物を、端から内側へ寄せる距離（外側に落とすと、拾う前に、マップが切り替わる）〔仮〕

export const foeCarryMethods = {
    // 端を越える前: 引き継ぐ敵と弾を集めて、位置をずらす。端の移動でなければ null
    takeFoes(opts, tileSize) {
        if (!opts.edgeBlend || !opts.spawn || !this.wildDefs) return null;
        const ts = tileSize || 4, p = this.player, W = this.wild;
        const dx = opts.spawn.x * ts + ts / 2 - p.x, dz = opts.spawn.z * ts + ts / 2 - p.z;
        const near = (m) => Math.hypot(m.x - p.x, m.z - p.z) <= this.wildDefs.spawn.leave * ts;
        const mons = this.monsters.filter(near), kept = new Set(mons);
        const groups = (W?.groups ?? []).map((g) => ({ ...g, mons: g.mons.filter((m) => kept.has(m)), age: W.t - g.born })).filter((g) => g.mons.length);
        const cards = (this.activeEnemyCards ?? []).filter((c) => kept.has(c.monster));
        for (const m of mons) {
            endBossAttack(m);   // ボスの専用の攻撃は、途中でやめる（js/monster/bossAttacks.js）
            m.clearSlam?.();   // 地面の予兆の輪は、前のマップと一緒に消える
            m.x += dx; m.z += dz;
            if (m.homeX !== undefined) { m.homeX += dx; m.homeZ += dz; }
            m.idleTarget = null;
            m.sprite?.position.set(m.x, m.sprite.position.y, m.z);
        }
        for (const s of this.projectiles) {
            s.x += dx; s.z += dz; s.startX += dx; s.startZ += dz;
            s.mesh?.position.set(s.x, s.mesh.position.y, s.z);
        }
        return { mons, groups, cards, shots: this.projectiles };
    },

    // 山道に置いてある敵（mapData.foes の i 番目）を、いま連れて来ているか（戻ったときに、二重に置かない）
    foeCarried(mapId, i) { return !!this.foeCarry?.mons.some((m) => m.foeKey === `${mapId}:${i}`); },

    // 端を越えたあと: 引き継いだ敵と弾を、新しいマップへ置く
    putFoes() {
        const C = this.foeCarry;
        this.foeCarry = null;
        if (!C) return;
        for (const m of C.mons) { this.monsters.push(m); this.scene.add(m.sprite); this.freeFoe(m); }
        for (const s of C.shots) if (s.active) { this.projectiles.push(s); this.scene.add(s.mesh); }
        this.activeEnemyCards = C.cards;
        const W = this.wild ?? this.wildSetup(), grouped = new Set(C.groups.flatMap((g) => g.mons));
        for (const { age, ...g } of C.groups) W.groups.push({ ...g, born: W.t - age });
        // 山道に置いてある敵は、よそのマップでは、離れると消える（元のマップに戻れば、いつもどおり置いてある）
        for (const m of C.mons) if (m.foeKey && !grouped.has(m) && !m.foeKey.startsWith(`${this.currentMapId}:`)) W.groups.push({ mons: [m], type: m.type, born: W.t, placed: true });
        W.groups = W.groups.filter((g) => !g.placed || !g.mons[0].foeKey.startsWith(`${this.currentMapId}:`));
    },

    // 木・岩などの当たり判定に重なった敵を、近くの空きへ出す（重なったままだと、動けなくなる）
    freeFoe(m) {
        const hit = (x, z) => m.checkWallCollisionOnly?.(x, z, this.colliders);
        if (m.flying || this.outerCell(m.x, m.z) || !hit(m.x, m.z)) return;
        for (let d = 0.5; d <= 8; d += 0.5) for (let k = 0; k < 16; k++) {
            const x = m.x + Math.cos(k * Math.PI / 8) * d, z = m.z + Math.sin(k * Math.PI / 8) * d;
            if (!this.outerCell(x, z) && !hit(x, z)) { m.x = x; m.z = z; return; }
        }
    },

    // 端の外側の位置 (x, z) の、隣のマップのマス。{ key, open: 歩けるか, lv: 高さの段 }。今のマップの中・外のマップ以外なら null
    outerCell(x, z) {
        const md = this.mapData, ts = md?.tileSize || 4, W = (md?.layout?.[0]?.length ?? 0) * ts, D = (md?.layout?.length ?? 0) * ts;
        if (!W || (x >= 0 && z >= 0 && x < W && z < D)) return null;
        const at = wildCell(this.world, this.currentMapId);
        if (!at) return null;
        const di = Math.floor(x / W), dj = Math.floor(z / D), id = this.world.grid[at.row + dj]?.[at.col + di], nd = id && this.mapCache?.[id];
        if (!nd) return { key: null, open: false, lv: null };
        const c = Math.floor((x - di * W) / ts), r = Math.floor((z - dj * D) / ts);
        return { id, key: `${id}:${c},${r}`, open: this.wildOpen(nd)[r]?.[c] ?? false, lv: parseInt(nd.heights?.[r]?.[c] ?? '0', 36) || 0 };
    },

    // 敵が、(x, z) へ進めないか。端の外側が関わらなければ undefined（いつもの判定に任せる）
    outerBlocked(m, x, z) {
        const to = this.outerCell(x, z), from = this.outerCell(m.x, m.z);
        if (!to) return from ? false : undefined;   // 外から中へ入る: 段差は見ない（プレイヤーも、端は、段差に関係なく越えられる）
        if (from && from.key === to.key) return false;
        if (!to.open) return true;
        const up = from && from.id === to.id ? to.lv - from.lv : 0;
        return up > 1 || up < -2;
    },

    // 敵・弾の、足元の地面の高さ（端の外側は、隣のマップの高さ）
    groundUnder(x, z, ref) {
        const o = this.outerCell(x, z);
        return o && o.lv !== null ? o.lv * (this.heightStep || 1) : this.getFloorHeight(x, z, ref);
    },

    // 落とし物・宝箱の位置を、今のマップの中へ寄せる（外のマップだけ）
    insideMap(s) {
        if (!this.outerCell?.(s.x, s.z)) return s;
        const md = this.mapData, ts = md.tileSize || 4, W = md.layout[0].length * ts, D = md.layout.length * ts;
        return { x: Math.min(Math.max(s.x, DROP_INSET), W - DROP_INSET), z: Math.min(Math.max(s.z, DROP_INSET), D - DROP_INSET) };
    }
};
