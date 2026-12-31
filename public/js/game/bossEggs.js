// ボスの産む卵（アント女王の「産卵」。enemies.json の attacks の summon に eggs を付ける）。GameEngine のメソッド（this は GameEngine）
//   eggs: { t: かえるまでの秒, radius: 踏める距離, far: ボスからの距離, elite: { type, below } }。minions の種類が、かえって手下になる。HP が below より少ないときは、1 つだけ elite の種類
//   プレイヤーが近づいて踏むと、割れる。浮遊中は、踏めない。産んだボスが倒れると、消える。数値は仮（docs/enemy-spec.md）
//   卵も、手下の数（minionCountHook）に入れる。卵と手下が全部いなくなると、ボスがひるむ（profile.stagger）
import { makeEgg } from '/js/projectileShapes.js';

const HURRY = 2;   // かえる直前の、激しく揺れる秒数

export const bossEggMethods = {
    eggCount(owner) { return (this.bossEggs ?? []).filter((e) => e.owner === owner).length; },

    // 卵を a.count 個、ボスのまわりに、等間隔で産む
    layEggs(owner, a) {
        const { t, far, elite } = a.eggs, t0 = Math.random() * Math.PI * 2;
        for (let i = 0; i < a.count; i++) {
            const at = this.eggSpot(owner, t0 + i * Math.PI * 2 / a.count, far), big = i === 0 && elite && owner.hp < owner.maxHp * elite.below;
            const mesh = makeEgg(big ? 0.75 : 0.55, big), y = this.getFloorHeight(at.x, at.z);
            mesh.position.set(at.x, y, at.z);
            this.scene.add(mesh);
            this.particles.spawnBurst(at.x, y + 0.5, at.z, 0xfef3c7, 10, 2.5);
            (this.bossEggs ??= []).push({ owner, x: at.x, z: at.z, t, radius: a.eggs.radius, max: a.max, type: big ? elite.type : a.minions[i % a.minions.length], mesh });
        }
        this.addPopup('卵を産んだ！ 踏んで割れ！', '#fef3c7', undefined, undefined, 1, 1800);
    },

    // 卵を置く場所: 決めた向きの、far 離れた所。壁・崖・毒沼になるときは、手前へ寄せる
    eggSpot(owner, angle, far) {
        for (const k of [1, 0.75, 0.5, 0.3]) {
            const x = owner.x + Math.sin(angle) * far * k, z = owner.z + Math.cos(angle) * far * k;
            if (!this.isInsideWall(x, z) && !this.monsterTerrainBlocked({ x: owner.x, z: owner.z }, x, z)) return { x, z };
        }
        return { x: owner.x, z: owner.z };
    },

    updateBossEggs(dt) {
        if (!this.bossEggs?.length) return;
        const p = this.player, canStep = !p.isFalling && !p.dying && p.hp > 0 && !this.isFloating();
        for (const e of this.bossEggs) {
            e.t -= dt;
            const hurry = e.t < HURRY;
            e.mesh.rotation.z = Math.sin(e.t * (hurry ? 26 : 5)) * (hurry ? 0.18 : 0.05);
            e.mesh.material.emissive.setHex(hurry && Math.sin(e.t * 16) > 0 ? 0xb91c1c : e.mesh.userData.glow);   // かえる直前は、赤く点滅する
            if (!e.owner.active) e.done = true;
            else if (canStep && Math.hypot(p.x - e.x, p.z - e.z) <= e.radius) {
                e.done = true;
                this.sound.playHit?.();
                this.particles.spawnBurst(e.x, e.mesh.position.y + 0.4, e.z, 0xd9f99d, 20, 4);
                this.addPopup('卵を割った！', '#fde68a', e.x, e.z);
            } else if (e.t <= 0) { e.done = true; this.summonMinion(e.owner, e.type, e.max, e); }
        }
        for (const e of this.bossEggs) if (e.done) { this.scene.remove(e.mesh); e.mesh.geometry.dispose(); e.mesh.material.dispose(); }
        this.bossEggs = this.bossEggs.filter((e) => !e.done);
    }
};
