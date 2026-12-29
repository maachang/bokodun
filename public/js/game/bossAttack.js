// ボスの専用の攻撃を、プレイヤーに当てる（動きと予告は js/monster/bossAttacks.js）。GameEngine のメソッド（this は GameEngine）
import { Projectile } from '/js/projectile.js';

export const bossAttackMethods = {
    // pos: 輪の中心、dir・dist: 攻撃の瞬間の、ボスからプレイヤーへの向きと距離
    bossAttackLand(owner, a, pos, dir, dist) {
        if (a.kind === 'rock') { this.throwBossRock(owner, a, dir, dist); return; }
        this.shakeCamera(a.kind === 'stomp' ? 0.2 : 0.14, 0.3);
        this.slamAttack(owner, pos, a.radius, a.mult, { label: a.name, knock: a.knock, staminaLoss: a.staminaLoss, pierce: true });
    },

    // 岩投げ: 投げる瞬間の、プレイヤーの方向へ、まっすぐ飛ぶ（途中で曲がらない）。壁・柱に当たると、砕ける
    throwBossRock(owner, a, dir, dist) {
        const dmg = Math.max(1, Math.floor(this.monsterAttackValue(owner) * a.mult));
        const rock = new Projectile(owner.x, owner.z, dir.x, dir.z, false, a.speed, dmg, { type: 'rock', radius: a.radius, label: a.name, sourceMonster: owner });
        const from = owner.floorY + owner.baseScaleY * 0.7, to = (this.player.floorY ?? 0) + 1.0;
        rock.setHeight(from, Math.max(-9, Math.min(9, (to - from) / Math.max(0.2, dist / a.speed))));
        this.projectiles.push(rock);
        this.scene.add(rock.mesh);
        this.sound.playBowShoot?.();
    }
};
