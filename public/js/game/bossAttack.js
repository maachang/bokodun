// ボスの専用の攻撃を、プレイヤーに当てる（動きと予告は js/monster/bossAttacks.js）。GameEngine のメソッド（this は GameEngine）
import * as THREE from '/js/three.module.js';
import { Projectile } from '/js/projectile.js';
import { BREATH_COLORS } from '/js/monster/bossAttacks.js';

// (dx, dz): 帯の根元から見た、プレイヤーの位置。帯（向き dir・長さ length・幅 width）の中か
export function inBand(dx, dz, dir, { length, width }) {
    const along = dx * dir.x + dz * dir.z, side = Math.abs(dx * dir.z - dz * dir.x);
    return along >= -0.5 && along <= length && side <= width / 2;
}

// 扇（向き dir・半径 radius・開き arc 度）の中か。背後は、すぐ近くでも外
export function inFan(dx, dz, dir, { radius, arc }) {
    const d = Math.hypot(dx, dz);
    return d <= radius && dx * dir.x + dz * dir.z >= d * Math.cos(arc * Math.PI / 360);
}

// a から b まで、弾を止める壁・柱にさえぎられているか（炎・冷気は、壁の向こうへ届かない）
export function wallBetween(a, b, colliders) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.4);
    for (let i = 1; i < n; i++) {
        const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n;
        if (colliders.some((c) => !c.disabled && c.blocksProjectiles !== false && x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ)) return true;
    }
    return false;
}

export const bossAttackMethods = {
    // pos: 輪の中心、dir・dist: 攻撃の瞬間の、ボスからプレイヤーへの向きと距離
    bossAttackLand(owner, a, pos, dir, dist) {
        if (a.kind === 'rock') { this.throwBossRock(owner, a, dir, dist); return; }
        const opt = { label: a.name, knock: a.knock, staminaLoss: a.staminaLoss, regenDelay: a.regenDelay, inflict: a.inflict, pierce: true }, p = this.player;
        const v = (x, z) => new THREE.Vector3(x, 0, z);
        if (a.kind === 'charge') {
            this.shakeCamera(0.14, 0.3);
            this.sound.playBigExplosion?.();
            if (!p.isFalling) this.dealSlam(owner, a.mult, v(dir.x, dir.z), opt);
            return;
        }
        if (a.kind === 'summon') {
            this.sound.playBowShoot?.();
            for (let i = 0; i < a.count; i++) this.summonMinion(owner, a.minion, a.max);
            return;
        }
        if (a.kind === 'line' || a.kind === 'fan') {
            const mid = (a.length ?? a.radius) * 0.6, inside = a.kind === 'line' ? inBand : inFan;
            this.shakeCamera(0.14, 0.3);
            this.sound.playBigExplosion?.();
            if (a.breath) this.spawnBreath(pos, dir, a);
            else this.particles.spawnBurst(pos.x + dir.x * mid, (p.floorY ?? 0) + 0.3, pos.z + dir.z * mid, 0xef4444, 24, 5.0);
            if (!p.isFalling && inside(p.x - pos.x, p.z - pos.z, dir, a) && !(a.breath && wallBetween(pos, p, this.colliders))) this.dealSlam(owner, a.mult, v(dir.x, dir.z), opt);
            return;
        }
        this.shakeCamera(a.kind === 'stomp' ? 0.2 : 0.14, 0.3);
        this.slamAttack(owner, pos, a.radius, a.mult, opt);
    },

    // 吐いた炎・冷気: 扇の中へ、15 度ごと・距離 2 ごとに、粒を散らす。壁の向こうには出さない
    spawnBreath(pos, dir, { radius, arc, breath }) {
        const floor = this.player.floorY ?? 0, base = Math.atan2(dir.x, dir.z), n = Math.round(arc / 15), colors = BREATH_COLORS[breath].puff;
        for (let i = 0; i <= n; i++) {
            const t = base + (i / n - 0.5) * arc * Math.PI / 180;
            for (let d = 2; d < radius; d += 2) {
                const at = { x: pos.x + Math.sin(t) * d, z: pos.z + Math.cos(t) * d };
                if (wallBetween(pos, at, this.colliders)) break;
                if (Math.hypot(at.x - this.player.x, at.z - this.player.z) < 2.5) continue;   // 目の前の粒は、大きな箱に見えて、画面をふさぐ
                this.particles.spawnBurst(at.x, floor + 0.4 + Math.random() * 1.2, at.z, colors[(i + d / 2) % 3], 6, 3, 1.3 + d * 0.06);
            }
        }
    },

    // 突進が、壁にぶつかった（大きな隙ができる）
    bossHitsWall(owner, a) {
        this.shakeCamera(0.2, 0.3);
        this.sound.playBigExplosion?.();
        this.particles.spawnBurst(owner.x, owner.floorY + 1, owner.z, 0xb8a07a, 24, 4.0);
        this.addPopup(a?.wallFlip ? 'ひっくり返った！ 今だ！' : '壁にぶつかった！ 今だ！', '#fde68a', owner.x, owner.z);
    },

    // 岩投げ・斧投げ・毒針・氷のつぶて: 投げる瞬間の、プレイヤーの方向へ、まっすぐ飛ぶ（途中で曲がらない）。壁・柱に当たると、砕ける
    throwBossRock(owner, a, dir, dist) {
        const dmg = Math.max(1, Math.floor(this.monsterAttackValue(owner) * a.mult));
        const from = owner.floorY + owner.baseScaleY * 0.7, to = (this.player.floorY ?? 0) + 1.0, n = a.count ?? 1, volley = n > 1 ? { hit: false } : null;
        for (let i = 0; i < n; i++) {   // count 個を、狙った向きを中心に、spread 度ずつ開く
            const t = Math.atan2(dir.x, dir.z) + (i - (n - 1) / 2) * (a.spread ?? 0) * Math.PI / 180;
            const rock = new Projectile(owner.x, owner.z, Math.sin(t), Math.cos(t), false, a.speed, dmg, { type: 'rock', shape: a.shape, radius: a.radius, label: a.name, inflict: a.inflict, volley, sourceMonster: owner });
            rock.setHeight(from, Math.max(-9, Math.min(9, (to - from) / Math.max(0.2, dist / a.speed))));
            this.projectiles.push(rock);
            this.scene.add(rock.mesh);
        }
        this.sound.playBowShoot?.();
    }
};
