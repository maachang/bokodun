// ボスの専用の攻撃を、プレイヤーに当てる（動きと予告は js/monster/bossAttacks.js）。GameEngine のメソッド（this は GameEngine）
import * as THREE from '/js/three.module.js';
import { Projectile } from '/js/projectile.js';
import { attackHit } from '/js/game/elementGuard.js';
import { BREATH_COLORS, rayAngles } from '/js/monster/bossAttacks.js';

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
    // 帯・扇（line・fan）は、当たったかどうかを返す（外すと武器が刺さる攻撃のため）
    // pos: 輪の中心、dir・dist: 攻撃の瞬間の、ボスからプレイヤーへの向きと距離
    bossAttackLand(owner, a, pos, dir, dist) {
        if (a.kind === 'rock') { this.throwBossRock(owner, a, dir, dist); return; }
        if (a.kind === 'combo') { this.addPopup(`${a.name}！`, '#f0abfc', owner.x, owner.z); return; }
        if (a.kind === 'stagger') {
            this.addPopup(a.text ?? '手下を失って、ひるんだ！ 今だ！', '#fde68a', owner.x, owner.z);
            return;
        }
        if (a.kind === 'doom') { this.startDoom(owner, a); return; }
        if (a.kind === 'devour') { this.devourMinions(owner, a); return; }
        if (a.kind === 'split') { this.bossSplits(owner, a); return; }   // 分裂・合体（js/game/bossSplit.js）
        if (a.kind === 'drink') { this.bossDrinks(owner, a); return; }
        if (a.kind === 'parry') {   // 構えを殴られて、斬り返す
            this.shakeCamera(0.14, 0.3);
            this.sound.playAttack?.(true);
            if (dist <= a.reach && !this.player.isFalling) this.dealSlam(owner, a.mult, new THREE.Vector3(dir.x, 0, dir.z), { label: a.counter, knock: a.knock, pierce: true });
            return;
        }
        const opt = { label: a.name, knock: a.knock, staminaLoss: a.staminaLoss, regenDelay: a.regenDelay, inflict: a.inflict, inner: a.inner, pierce: true, hit: attackHit(a) }, p = this.player;
        const v = (x, z) => new THREE.Vector3(x, 0, z);
        if (a.kind === 'charge') {
            this.shakeCamera(0.14, 0.3);
            this.sound.playBigExplosion?.();
            const before = p.hp;
            if (!p.isFalling) this.dealSlam(owner, a.mult, v(dir.x, dir.z), opt);
            if (a.drain) this.bossDrain(owner, a.drain, before - p.hp);
            return;
        }
        if (a.eggs) { this.layEggs(owner, a); return; }   // 産卵（js/game/bossEggs.js）
        if (a.kind === 'summon') {
            this.sound.playBowShoot?.();
            if (a.shout) this.addPopup(a.name, '#f0abfc', owner.x, owner.z);
            for (let i = 0; i < a.count; i++) this.summonMinion(owner, a.minions ? a.minions[i % a.minions.length] : a.minion, a.max);
            return;
        }
        if (a.kind === 'line' || a.kind === 'fan') {
            const mid = (a.length ?? a.radius) * 0.6, inside = a.kind === 'fan' ? inFan : (dx, dz) => rays.some((r) => inBand(dx, dz, r, a));
            const rays = rayAngles(a).map((t) => ({ x: dir.x * Math.cos(t) + dir.z * Math.sin(t), z: dir.z * Math.cos(t) - dir.x * Math.sin(t) }));   // 五つ首の炎は 5 本
            this.shakeCamera(0.14, 0.3);
            this.sound.playBigExplosion?.();
            if (a.breath) for (const r of rays) this.spawnBreath(pos, r, a);
            else if (a.element === 'thunder') this.spawnThunder(pos, dir, a);
            else this.particles.spawnBurst(pos.x + dir.x * mid, (p.floorY ?? 0) + 0.3, pos.z + dir.z * mid, 0xef4444, 24, 5.0);
            const before = p.hp, hit = !p.isFalling && inside(p.x - pos.x, p.z - pos.z, dir, a) && !((a.breath || a.element) && wallBetween(pos, p, this.colliders));
            if (hit) this.dealSlam(owner, a.mult, v(dir.x, dir.z), opt);
            if (hit && a.drain) this.bossDrain(owner, a.drain, before - p.hp);
            if (a.pool) this.breathPool(owner, pos, dir, a);
            return hit;
        }
        this.shakeCamera(a.kind === 'stomp' ? 0.2 : 0.14, 0.3);
        const spots = [pos, ...(pos.more ?? [])];
        const at = spots.find((o) => Math.hypot(this.player.x - o.x, this.player.z - o.z) <= a.radius) ?? pos;   // 輪がいくつあっても、当たるのは 1 回
        this.slamAttack(owner, at, a.radius, a.mult, opt);
        if (a.hold && !this.isFloating() && Math.hypot(this.player.x - at.x, this.player.z - at.z) <= a.radius) this.startGrab(owner, a);   // 巻きつき（js/game/krakenRaid.js）
        if (a.pool) for (const o of spots) if (o === pos || !this.isInsideWall(o.x, o.z)) this.spawnBossPool(owner, o.x, o.z, a.radius, a.pool);
        if (a.element === 'fire' && !a.fall) this.spawnFlamePillar(pos, a.radius);
        if (a.fall === 'fireball' || a.fall === 'bottle_fire') for (const o of spots) this.spawnFlamePillar(o, a.radius);
        if (a.fall === 'icicle' || a.fall === 'bottle_ice') for (const o of spots) this.particles.spawnBurst(o.x, (this.player.floorY ?? 0) + 0.5, o.z, 0x8fdcff, 14, 4);
        if (a.fall === 'bottle_poison' || a.fall === 'hands') for (const o of spots) this.particles.spawnBurst(o.x, (this.player.floorY ?? 0) + 0.5, o.z, a.fall === 'hands' ? 0xd6d3c4 : 0x84cc16, 14, 4);
        if (a.fall === 'acid') for (const o of spots) this.particles.spawnBurst(o.x, (this.player.floorY ?? 0) + 0.4, o.z, 0xbef264, 14, 4);
        if (a.fall === 'crystal') for (const o of spots) this.particles.spawnBurst(o.x, (this.player.floorY ?? 0) + 0.5, o.z, 0xe2f1ff, 14, 4);
        if (a.fall === 'light') for (const o of spots) for (const y of [0.4, 1.8, 3.2]) this.particles.spawnBurst(o.x, (this.player.floorY ?? 0) + y, o.z, 0xfde68a, 8, 4);
        if (a.kind === 'stomp' && a.breath) this.spawnBreath(pos, dir, { ...a, arc: 360 });   // 吹雪: まわり全部
        if (a.rally) this.rallyMinions(owner, a.rally);
        if (a.miss) return dist <= a.radius;   // 引力の外へ逃げられたら、大きな隙
    },

    // 吐いた息の跡に、霧・炎が残る。扇の真ん中あたりに置く。壁の中・壁の向こうになるときは、手前へ寄せる
    breathPool(owner, pos, dir, a) {
        for (const k of [0.5, 0.3]) {
            const at = { x: pos.x + dir.x * a.radius * k, z: pos.z + dir.z * a.radius * k };
            if (this.isInsideWall(at.x, at.z) || wallBetween(pos, at, this.colliders)) continue;
            this.spawnBossPool(owner, at.x, at.z, a.pool.radius, a.pool);
            return;
        }
    },

    // 吸血の牙: 与えたダメージの rate 倍を回復する（体当たりと同じ吸血〔profile.lifesteal〕の分を含めて、rate 倍）
    bossDrain(owner, rate, damage) {
        const heal = Math.min(owner.maxHp - owner.hp, Math.round(damage * Math.max(0, rate - (owner.profile?.lifesteal ?? 0))));
        if (!(heal > 0) || owner.hp <= 0) return;
        owner.hp += heal;
        this.particles.spawnBurst(owner.x, owner.floorY + 1.4, owner.z, 0xdc2626, 24, 3);
        this.addPopup(`${owner.profile?.landing ? '命' : '血'}を吸われた！ 敵の HP +${heal}`, '#f87171', owner.x, owner.z);
    },

    // 奈落の引力: 予備動作の間、プレイヤーを、ボスのほうへ引き寄せる（壁・段差の決まりは、歩くときと同じ）。浮遊中は、引かれない
    bossPull(owner, a, dt) {
        const p = this.player, dx = owner.x - p.x, dz = owner.z - p.z, d = Math.hypot(dx, dz);
        if (d < 1.5 || d > a.radius * 2.5 || p.isFalling || p.dying || p.hp <= 0 || this.isFloating()) return;
        const step = Math.min(a.pull * dt, d - 1.5) / d;
        this.movePlayer(dx * step, dz * step);
    },

    // 薬を飲み終えた（森の魔女）: 最大 HP の heal 倍を回復する
    bossDrinks(owner, a) {
        const heal = Math.min(owner.maxHp - owner.hp, Math.round(owner.maxHp * a.heal));
        owner.hp += heal;
        this.particles.spawnBurst(owner.x, owner.floorY + 1.4, owner.z, 0x4ade80, 24, 3);
        this.addPopup(`${a.notes?.done ?? (a.repair ? '体を修復した！' : '薬を飲んだ！')} 敵の HP +${heal}`, '#4ade80', owner.x, owner.z);
    },

    // 動きの知らせ: pull=引き寄せ始めた / drink=薬を飲み始めた / drinkBroken=瓶を割って止めた / repair・repairBroken=自己修復 / parry=受け流しの構え / parryEnd=構えが、何も殴られずに終わった / stuck=武器が床に刺さった / miss=牙を外した（大きな隙ができる） / needWard=結界の力をためている / wardBroken=結界を破られて失敗した / revive=倒れたあと立ち上がる / shadow=背後に影が出た（前を向いていると、影が足元に隠れて見えにくいため、文字でも知らせる）
    bossNote(owner, what) {
        if (what === 'miss') this.addPopup('牙をよけた！ 今だ！', '#fde68a', owner.x, owner.z);
        else if (what === 'stuck') this.addPopup(owner.bossAtk?.atk?.miss?.note ?? `${owner.bossAtk?.atk?.miss?.weapon ?? '武器'}が床に刺さった！ 今だ！`, '#fde68a', owner.x, owner.z);
        else if (what === 'parry') this.addPopup('構えた！ 手を止めろ！', '#38bdf8', undefined, undefined, 1, 1000);
        else if (what === 'needWard') this.addPopup('結界の力をためている！ 破れ！', '#fde047', undefined, undefined, 1, 1800);
        else if (what === 'wardBroken') this.addPopup('結界を破って止めた！ 今だ！', '#fde68a', owner.x, owner.z);
        else if (what === 'pull') this.addPopup('引き寄せられる！ 離れろ！', '#f5d0fe', undefined, undefined, 1, 1600);
        else if (what === 'drink') this.addPopup('薬を飲もうとしている！ 殴って止めろ！', '#4ade80', undefined, undefined, 1, 1800);
        else if (what === 'repair') this.addPopup(owner.bossAtk?.atk?.notes?.start ?? '体を直している！ 殴って止めろ！', '#7dd3fc', undefined, undefined, 1, 2000);
        else if (what === 'repairBroken') { this.particles.spawnBurst(owner.x, owner.floorY + 2, owner.z, 0xe2f1ff, 24, 4); this.addPopup(owner.bossAtk?.atk?.notes?.broken ?? '修復を止めた！ 今だ！', '#fde68a', owner.x, owner.z); }
        else if (what === 'drinkBroken') { this.particles.spawnBurst(owner.x, owner.floorY + 3, owner.z, 0x4ade80, 20, 4); this.addPopup('瓶を割った！ 今だ！', '#fde68a', owner.x, owner.z); }
        else if (what === 'revive') { this.shakeCamera(0.2, 0.4); this.sound.playBigExplosion?.(); this.addPopup(owner.profile.revive.text, '#fbbf24', undefined, undefined, 1, 2000); }
        else if (what === 'revived') { this.shakeCamera(0.25, 0.5); this.sound.playBigExplosion?.(); this.particles.spawnBurst(owner.x, owner.floorY + 2, owner.z, owner.profile.revive.dark ? 0xa855f7 : 0xfbbf24, 40, 7); }
        else if (what === 'split') this.addPopup('体が激しく震えている！', '#93c5fd', undefined, undefined, 1, 1000);
        else if (what === 'parryEnd') this.addPopup('構えが解けた！ 今だ！', '#fde68a', owner.x, owner.z);
        else if (what === 'shadow') this.addPopup('背後に影！ 前へ走れ！', '#f87171', undefined, undefined, 1, 1000);
    },

    // 号令: 生きている手下を、しばらく強める（速さと攻撃）
    rallyMinions(owner, { t, rate }) {
        const men = this.monsters.filter((x) => x.active && x.minionOf === owner);
        for (const x of men) x.rally = { t, rate };
        if (men.length) this.addPopup('手下が勢いづいた！', '#fb923c', owner.x, owner.z);
    },

    // 炎の柱: 輪の中から、炎の粒が立ちのぼる
    spawnFlamePillar(pos, radius) {
        const floor = this.player.floorY ?? 0, colors = BREATH_COLORS.fire.puff;
        for (let i = 0; i < 10; i++) {
            const t = i * Math.PI / 5, r = radius * (i % 2 ? 0.85 : 0.4), x = pos.x + Math.sin(t) * r, z = pos.z + Math.cos(t) * r;
            if (Math.hypot(x - this.player.x, z - this.player.z) < 1.5) continue;   // 目の前の粒は、画面をふさぐ
            for (const y of [0.3, 1.4, 2.5]) this.particles.spawnBurst(x, floor + y, z, colors[(i + Math.round(y)) % 3], 5, 2.5, 1.6);
        }
    },

    // 雷の帯: 正面の帯に、雷を 3 本落とす。壁の向こうには出さない
    spawnThunder(pos, dir, { length }) {
        for (const k of [0.2, 0.5, 0.8]) {
            const at = { x: pos.x + dir.x * length * k, z: pos.z + dir.z * length * k };
            if (wallBetween(pos, at, this.colliders)) break;
            this.spellEffects?.play('lightning', at.x, at.z, { radius: 1.5 });
        }
    },

    // 吐いた炎・冷気: 扇の中へ、15 度ごと・距離 2 ごとに、粒を散らす。壁の向こうには出さない。帯（length）なら、まっすぐ。inner の内側には出さない
    spawnBreath(pos, dir, { length, width = 0, radius = length, arc = 0, breath, inner = 2 }) {
        if (width) {   // 帯: 左右に 3 列
            for (const k of [-0.35, 0, 0.35]) this.spawnBreath({ x: pos.x + dir.z * width * k, z: pos.z - dir.x * width * k }, dir, { length, breath });
            return;
        }
        const floor = this.player.floorY ?? 0, base = Math.atan2(dir.x, dir.z), n = Math.round(arc / (arc > 180 ? 30 : 15)), colors = BREATH_COLORS[breath].puff;
        for (let i = 0; i <= n; i++) {
            const t = base + (n ? i / n - 0.5 : 0) * arc * Math.PI / 180;
            for (let d = inner; d < radius; d += 2) {
                const at = { x: pos.x + Math.sin(t) * d, z: pos.z + Math.cos(t) * d };
                if (wallBetween(pos, at, this.colliders)) break;
                if (Math.hypot(at.x - this.player.x, at.z - this.player.z) < 2.5) continue;   // 目の前の粒は、大きな箱に見えて、画面をふさぐ
                this.particles.spawnBurst(at.x, floor + 0.4 + Math.random() * 1.2, at.z, colors[(i + Math.round(d / 2)) % 3], 6, 3, 1.3 + d * 0.06);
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

    // 岩投げ・斧投げ・毒針・氷のつぶて・投げナイフ: 投げる瞬間の、プレイヤーの方向へ、まっすぐ飛ぶ（途中で曲がらない）。壁・柱に当たると、砕ける
    throwBossRock(owner, a, dir, dist) {
        const dmg = Math.max(1, Math.floor(this.monsterAttackValue(owner) * a.mult));
        const from = owner.floorY + (a.from ?? owner.baseScaleY * 0.7), to = (this.player.floorY ?? 0) + 1.0, n = a.count ?? 1, volley = n > 1 || a.boomerang ? { hit: false } : null;
        for (let i = 0; i < n; i++) {   // count 個を、狙った向きを中心に、spread 度ずつ開く
            const t = Math.atan2(dir.x, dir.z) + (i - (n - 1) / 2) * (a.spread ?? 0) * Math.PI / 180;
            const rock = new Projectile(owner.x, owner.z, Math.sin(t), Math.cos(t), false, a.speed, dmg, { type: 'rock', shape: a.shape, radius: a.radius, label: a.name, element: attackHit(a)?.el, inflict: a.inflict, regenDelay: a.regenDelay, homing: a.homing, life: a.life, boomerang: a.boomerang, volley, sourceMonster: owner });
            if (a.boomerang) { rock.setHeight(to + 0.2, 0); owner.thrown = rock; }   // 行きも帰りも、胸の高さを、まっすぐ飛ぶ
            else rock.setHeight(from, Math.max(-9, Math.min(9, (to - from) / Math.max(0.2, dist / a.speed))));
            this.projectiles.push(rock);
            this.scene.add(rock.mesh);
        }
        this.sound.playBowShoot?.();
    }
};
