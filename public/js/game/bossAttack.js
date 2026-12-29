// ボスの専用の攻撃を、プレイヤーに当てる（動きと予告は js/monster/bossAttacks.js）。GameEngine のメソッド（this は GameEngine）
import * as THREE from '/js/three.module.js';
import { Projectile } from '/js/projectile.js';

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

export const bossAttackMethods = {
    // pos: 輪の中心、dir・dist: 攻撃の瞬間の、ボスからプレイヤーへの向きと距離
    bossAttackLand(owner, a, pos, dir, dist) {
        if (a.kind === 'rock') { this.throwBossRock(owner, a, dir, dist); return; }
        const opt = { label: a.name, knock: a.knock, staminaLoss: a.staminaLoss, regenDelay: a.regenDelay, pierce: true }, p = this.player;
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
            this.particles.spawnBurst(pos.x + dir.x * mid, (p.floorY ?? 0) + 0.3, pos.z + dir.z * mid, 0xef4444, 24, 5.0);
            if (!p.isFalling && inside(p.x - pos.x, p.z - pos.z, dir, a)) this.dealSlam(owner, a.mult, v(dir.x, dir.z), opt);
            return;
        }
        this.shakeCamera(a.kind === 'stomp' ? 0.2 : 0.14, 0.3);
        this.slamAttack(owner, pos, a.radius, a.mult, opt);
    },

    // 突進が、壁にぶつかった（大きな隙ができる）
    bossHitsWall(owner, a) {
        this.shakeCamera(0.2, 0.3);
        this.sound.playBigExplosion?.();
        this.particles.spawnBurst(owner.x, owner.floorY + 1, owner.z, 0xb8a07a, 24, 4.0);
        this.addPopup(a?.wallFlip ? 'ひっくり返った！ 今だ！' : '壁にぶつかった！ 今だ！', '#fde68a', owner.x, owner.z);
    },

    // 岩投げ・斧投げ: 投げる瞬間の、プレイヤーの方向へ、まっすぐ飛ぶ（途中で曲がらない）。壁・柱に当たると、砕ける
    throwBossRock(owner, a, dir, dist) {
        const dmg = Math.max(1, Math.floor(this.monsterAttackValue(owner) * a.mult));
        const rock = new Projectile(owner.x, owner.z, dir.x, dir.z, false, a.speed, dmg, { type: 'rock', shape: a.shape, radius: a.radius, label: a.name, sourceMonster: owner });
        const from = owner.floorY + owner.baseScaleY * 0.7, to = (this.player.floorY ?? 0) + 1.0;
        rock.setHeight(from, Math.max(-9, Math.min(9, (to - from) / Math.max(0.2, dist / a.speed))));
        this.projectiles.push(rock);
        this.scene.add(rock.mesh);
        this.sound.playBowShoot?.();
    }
};
