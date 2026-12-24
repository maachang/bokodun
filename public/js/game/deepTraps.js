// 深いダンジョンの罠 7 種（落とし穴・毒ガス・麻痺トゲ・警報・転送・吹き飛ばし・落石）。GameEngine のメソッドと、タイルの描画（this は GameEngine）。
//   決まったこと（docs/places-ledger-spec.md 10 章。ユーザー決定 2026-12-20「この草案で記録」）: 種類・型ごとの割り当て・下の数値（草案・仮）。
//   見つけ方: 踏む罠（落とし穴〜転送）は、床の色がわずかに違うだけ。スカウト系は、近づくと自動で光って見える（レベルが高いほど遠く。暗い所では、明かりの届く範囲まで）。
//   objects.json の type: 'deep_trap'・trap: 種類。置き方は js/game/floorGen.js（踏む罠は、必ずよけて通れる所だけ）
import * as THREE from '/js/three.module.js';
import { scoutLevel } from '/js/game/mimic.js';

export const TRAPS = {
    pit:    { name: '落とし穴', color: 0xf97316, damage: 35 },              // 必ず 1 階下へ落ちる。ダメージは、崩れる床の落下と同じ
    gas:    { name: '毒ガス', color: 0xa3e635, t: 10, dps: 3, once: true },   // 毒 10 秒・1 回だけ（半径 2 マスの煙。踏んだ人は、必ず中にいる）
    needle: { name: '麻痺トゲ', color: 0xfde047, t: 3, rearm: 6 },          // 麻痺 3 秒。少したつと、また作動する
    alarm:  { name: '警報', color: 0xef4444, range: 48, once: true },       // 半径 12 マス・1 回だけ
    warp:   { name: '転送の罠', color: 0xa78bfa, rearm: 3 },                // 同じ階の別の場所へ
    blow:   { name: '吹き飛ばし', cycle: 5, warn: 0.7, active: 0.35, distance: 16, speed: 32 },   // 周期 5 秒・4 マス飛ばす・1d6
    rock:   { name: '落石', trigger: 5, block: 8 }                          // 近づくと落ちて、通路を 8 秒ふさぐ。1 回だけ
};
const STEP = 0.3;   // マスの端から、これだけ内側に入ったら、踏んだとみなす

/** スカウト系が罠を見破る距離（マス）。スカウト系でない（レベル 0）なら 0 */
export const spotTiles = (lv) => (lv > 0 ? 3 + Math.floor(lv / 10) : 0);

export const tilesDeepTraps = {
    deep_trap(t) {
        const { objDef, tileSize, wallH, wx, wz } = t, kind = objDef.trap, half = tileSize / 2;
        const trap = { kind, x: wx, z: wz, half, timer: kind === 'blow' ? (t.r * 7 + t.c * 3) % TRAPS.blow.cycle : 0, state: 'ready', found: false };
        const flat = (size, mat, y) => {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
            m.rotation.x = -Math.PI / 2; m.position.set(wx, y, wz); this.scene.add(m);
            return m;
        };
        if (kind === 'rock') {
            const g = new THREE.Mesh(new THREE.BoxGeometry(tileSize, wallH * 0.8, tileSize), new THREE.MeshLambertMaterial({ map: this.textures.rock }));
            g.position.set(wx, wallH * 1.5, wz); g.visible = false; this.scene.add(g);
            trap.mesh = g; trap.restY = wallH * 0.4; trap.topY = wallH * 1.5;
            trap.collider = { minX: wx - half, maxX: wx + half, minZ: wz - half, maxZ: wz + half, blocksProjectiles: true, disabled: true };
            this.colliders.push(trap.collider);
        } else if (kind === 'blow') {
            flat(tileSize, new THREE.MeshLambertMaterial({ map: this.textures.fireVent, color: 0x8fd3ff }), 0.015);
        } else {
            trap.plate = flat(tileSize * 0.8, new THREE.MeshLambertMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }), 0.012);   // わずかに暗い床
            trap.mark = flat(tileSize * 0.9, new THREE.MeshBasicMaterial({ color: TRAPS[kind].color, transparent: true, opacity: 0.45, depthWrite: false }), 0.02);
            trap.mark.visible = false;
        }
        this.deepTraps.push(trap);
    }
};

export const deepTrapMethods = {
    updateDeepTraps(dt) {
        this.updateBlown(dt);
        if (!this.deepTraps?.length) return;
        const p = this.player, sight = spotTiles(scoutLevel(this)) * 4, see = Math.min(sight, this.scene?.fog?.far ?? sight);
        for (const t of this.deepTraps) {
            if (t.kind === 'blow') { this.updateBlowTrap(t, dt); continue; }
            if (t.kind === 'rock') { this.updateRockTrap(t, dt); continue; }
            if (t.state === 'spent') continue;
            if (!t.found && Math.hypot(p.x - t.x, p.z - t.z) <= see) this.revealTrap(t);
            if (t.timer > 0) { t.timer -= dt; continue; }
            const on = Math.abs(p.x - t.x) < t.half - STEP && Math.abs(p.z - t.z) < t.half - STEP;
            if (on && !p.isFalling && !p.dying && !this.isFloating()) {
                this.springTrap(t);
                if (this.nav?.busy) return;
            }
        }
    },

    revealTrap(t) {
        t.found = true;
        if (t.mark) t.mark.visible = true;
    },

    // 踏む罠が作動する
    springTrap(t) {
        const D = TRAPS[t.kind], p = this.player;
        this.revealTrap(t);
        this.sound?.playPlateClick?.();
        if (D.once) { t.state = 'spent'; if (t.mark) t.mark.visible = false; } else t.timer = D.rearm ?? 0;
        if (t.kind === 'pit') {
            t.nextMap = this.mapData?.pitTo;   // 1 つ下の階（floorGen.js）
            t.damage = D.damage;
            this.sound?.playFloorCollapse?.();
            this.triggerPlayerFall(t);
        } else if (t.kind === 'gas') {
            this.particles.spawnBurst(t.x, 1.0, t.z, 0xa3e635, 60, 6.0);
            this.addPopup('毒ガスが噴き出した！', '#a3e635');
            this.applyPlayerStatus('poison', { t: D.t, dps: D.dps });
        } else if (t.kind === 'needle') {
            this.particles.spawnBurst(p.x, 0.4, p.z, 0xfde047, 14, 3.0);
            this.addPopup('麻痺のトゲが刺さった！', '#fde047');
            this.applyPlayerStatus('paralysis', { t: D.t });
        } else if (t.kind === 'alarm') {
            this.addPopup(this.chestAlarm(t, D.range) ? '警報が鳴った！ 敵が来る！' : '警報が鳴った！', '#ef4444');
        } else if (t.kind === 'warp') this.warpByTrap(t);
    },

    // 転送の罠: 同じ階の、離れた場所（マップの warpSpots。今いる所から遠いものから選ぶ）へ
    warpByTrap(t, rnd = Math.random) {
        const p = this.player, ts = this.currentTileSize || 4;
        const far = (this.mapData?.warpSpots ?? []).map((s) => ({ x: s.x * ts + ts / 2, z: s.z * ts + ts / 2 })).filter((s) => Math.hypot(s.x - t.x, s.z - t.z) > ts * 6);
        if (!far.length) return false;
        const s = far[Math.floor(rnd() * far.length)];
        this.particles.spawnBurst(p.x, 1.0, p.z, 0xa78bfa, 30, 5.0);
        p.x = s.x; p.z = s.z; p.lastSafePos = { x: s.x, z: s.z }; p.knockback.set(0, 0, 0); this.blown = null;
        this.flashScreen?.('rgba(167, 139, 250, 0.8)');
        this.sound?.playLevelClear?.();
        this.addPopup('別の場所へ飛ばされた！', '#a78bfa');
        return true;
    },

    // 吹き飛ばし: 床から突風が出る。直前に、風が漏れる（warn 秒）
    updateBlowTrap(t, dt) {
        const D = TRAPS.blow, p = this.player;
        t.timer = (t.timer + dt) % D.cycle;
        const left = D.cycle - D.active - t.timer;   // 0 以下: 噴き出している
        const near = Math.hypot(p.x - t.x, p.z - t.z) < 40;
        if (left > 0) { t.hit = false; if (left < D.warn && near && Math.random() < 0.4) this.particles.spawnBurst(t.x, 0.2, t.z, 0xbae6fd, 2, 1.5); return; }
        if (near && Math.random() < 0.6) this.particles.spawnBurst(t.x, 0.6, t.z, 0xe0f2fe, 6, 7.0);
        if (t.hit || p.isFalling || Math.abs(p.x - t.x) > t.half || Math.abs(p.z - t.z) > t.half) return;
        t.hit = true;
        const d = Math.hypot(p.x - t.x, p.z - t.z), a = d > 0.2 ? Math.atan2(p.z - t.z, p.x - t.x) : Math.random() * Math.PI * 2;   // 罠の中心から、外へ
        this.blown = { dx: Math.cos(a), dz: Math.sin(a), left: D.distance };
        const dmg = 1 + Math.floor(Math.random() * 6);
        this.addPopup(`突風に吹き飛ばされた！ -${dmg}`, '#7dd3fc');
        this.playerTakeDamage(dmg, new THREE.Vector3(0, 0, 0));
    },

    // 吹き飛ばされている間の移動（壁で止まる。細かく刻んで、壁を抜けないようにする）
    updateBlown(dt) {
        const b = this.blown;
        if (!b) return;
        if (this.player.isFalling || this.player.dying) { this.blown = null; return; }
        let go = Math.min(b.left, TRAPS.blow.speed * dt);
        b.left -= go;
        for (; go > 0; go -= 0.5) { const s = Math.min(0.5, go); this.movePlayer(b.dx * s, b.dz * s); }
        if (b.left <= 0) this.blown = null;
    },

    // 落石: 通路に近づくと、目の前に岩が落ちてふさぐ。8 秒たつと崩れる。当たってのダメージはない（下にいる間は、落ちない）
    updateRockTrap(t, dt) {
        const D = TRAPS.rock, clear = (o, r) => Math.abs(o.x - t.x) > t.half + r || Math.abs(o.z - t.z) > t.half + r;
        if (t.state === 'ready') {
            const d = Math.hypot(this.player.x - t.x, this.player.z - t.z);
            if (d > D.trigger || !clear(this.player, (this.player.radius ?? 0.6) + 0.2) || (this.monsters ?? []).some((m) => m.active !== false && m.hp > 0 && !clear(m, m.radius ?? 0.6))) return;
            t.state = 'block'; t.timer = D.block; t.collider.disabled = false; t.mesh.visible = true;
            this.sound?.playFloorCollapse?.(); this.shakeCamera?.();
            this.addPopup('落石だ！ 通路がふさがれた', '#d6d3d1');
        } else if (t.state === 'block') {
            t.mesh.position.y = Math.max(t.restY, t.mesh.position.y - 30 * dt);
            t.timer -= dt;
            if (t.timer > 0) return;
            t.state = 'spent'; t.collider.disabled = true; t.mesh.visible = false;
            this.particles.spawnBurst(t.x, 1.0, t.z, 0x78716c, 40, 4.0);
            this.sound?.playCrumbleRumble?.();
        }
    }
};
