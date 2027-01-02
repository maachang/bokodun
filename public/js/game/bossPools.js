// 床に残る、黒い沼（リッチの「死の沼」「冥府の沼」。enemies.json の attacks の pool: { t: 残る秒, dps: 毎秒のダメージ }）と、「魂喰い」。GameEngine のメソッド（this は GameEngine）
//   slow: 墨だまり（クラーケン）。ダメージはなく、上にいる間、足がこの倍率まで遅くなる
//   kind: 'fire'（レッドドラゴンの燃える床）・'poison'（グリーンドラゴンの毒の霧）・'acid'（アント女王の酸の沼）。色と名前だけが違う
//   沼: 中にいる間、0.5 秒ごとにダメージ（防具では減らない）。重なっていても、1 つ分。浮遊中は受けない。沼を作った敵が倒れると、消える。数値は仮（docs/enemy-spec.md）
import * as THREE from '/js/three.module.js';
import { poolElement } from '/js/game/elementGuard.js';

const LOOK = {   // 床の色・ふちと泡の色・知らせの名前と色
    swamp: { floor: 0x1b0730, edge: 0x9333ea, name: '黒い沼', text: '#c084fc' }, ink: { floor: 0x07070c, edge: 0x475569, bubble: 0x9333ea, name: '墨', text: '#94a3b8' },
    fire: { floor: 0x7c1d06, edge: 0xff8a1f, name: '燃える床', text: '#fb923c' }, poison: { floor: 0x24400a, edge: 0x84cc16, name: '毒の霧', text: '#a3e635' },
    acid: { floor: 0x4a5a08, edge: 0xd9f99d, name: '酸の沼', text: '#d9f99d' }
};
const TICK = 0.5, FADE = 1;   // ダメージの間隔・消える前に薄くなる秒数

export const bossPoolMethods = {
    spawnBossPool(owner, x, z, radius, { t, dps, slow, kind }) {
        const look = LOOK[kind ?? (slow ? 'ink' : 'swamp')];
        const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), new THREE.MeshBasicMaterial({ color: look.floor, transparent: true, opacity: 0.85, depthWrite: false }));
        mesh.add(new THREE.Mesh(new THREE.RingGeometry(radius * 0.93, radius, 40), new THREE.MeshBasicMaterial({ color: look.edge, transparent: true, opacity: 0.9, depthWrite: false })));
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(x, (this.player.floorY ?? 0) + 0.05, z);
        mesh.renderOrder = mesh.children[0].renderOrder = -2;   // 攻撃の予告（赤い輪）と、敵の絵より先に描く
        this.scene.add(mesh);
        (this.bossPools ??= []).push({ owner, x, z, radius, t, dps: dps ?? 0, slow, look, el: poolElement(kind ?? (slow ? 'ink' : 'swamp')), mesh, bubble: 0 });
    },

    updateBossPools(dt) {
        const p = this.player, pools = this.bossPools ?? [];
        if (!pools.length) return;
        let inside = null;
        for (const o of pools) {
            o.t -= dt; o.bubble -= dt;
            if (!o.owner.active) o.t = Math.min(o.t, 0);
            const k = Math.max(0, Math.min(1, o.t / FADE));
            o.mesh.material.opacity = 0.85 * k; o.mesh.children[0].material.opacity = 0.9 * k;
            if (o.bubble <= 0 && o.t > 0) {   // ぶくぶくと、泡が立つ
                const a = Math.random() * Math.PI * 2, r = Math.random() * o.radius * 0.8;
                o.bubble = 0.25;
                this.particles.spawnBurst(o.x + Math.cos(a) * r, o.mesh.position.y + 0.1, o.z + Math.sin(a) * r, o.look.bubble ?? o.look.edge, 2, 1.2);
            }
            if (o.t > 0 && Math.hypot(p.x - o.x, p.z - o.z) <= o.radius && (!inside || o.dps > inside.dps)) inside = o;
            if (inside?.slow && !p.isFalling && !this.isFloating() && !this.isStatusImmune?.('slow')) (p.status ??= {}).slow = { ...p.status?.slow, t: Math.max(p.status?.slow?.t ?? 0, 0.3), scale: inside.slow };   // 墨だまり: 上にいる間だけ、足が遅い
        }
        for (const o of pools) if (o.t <= 0) { this.scene.remove(o.mesh); for (const m of [o.mesh, ...o.mesh.children]) { m.geometry.dispose(); m.material.dispose(); } }
        this.bossPools = pools.filter((o) => o.t > 0);
        if (!inside?.dps || p.isFalling || p.dying || p.hp <= 0 || this.isFloating()) { this.poolTick = 0; return; }
        this.poolTick = (this.poolTick ?? 0) - dt;
        if (this.poolTick > 0) return;
        this.poolTick += TICK;
        const raw = Math.max(1, Math.round(inside.dps * TICK)), dmg = this.elementTick?.(inside.el, raw) ?? raw;   // 守り石・属性の無効
        if (dmg <= 0) return;
        p.hp = Math.max(0, p.hp - dmg);
        this.sound.playHurt?.();
        this.addPopup(`${inside.look.name} -${dmg}`, inside.look.text);
        if (p.hp <= 0) this.playerDie(`${inside.look.name}で力尽きた…`);
    },

    // 魂喰い: a.phase が start（始めた。手下が紫に光る）・fail（手下がいなくなって失敗）・なし（手下を全部吸い取って、回復）。吸い取った手下は、経験値・ドロップなし
    devourMinions(owner, a) {
        const men = this.monsters.filter((x) => x.active && x.minionOf === owner);
        if (a.phase === 'start') {
            for (const x of men) x.drain = a.windup;
            this.addPopup('魂を喰らおうとしている！ 手下を倒せ！', '#f5d0fe', owner.x, owner.z, undefined, 1800);
        } else if (a.phase === 'fail') this.addPopup('魂喰いに失敗した！ 今だ！', '#fde68a', owner.x, owner.z);
        else {
            for (const x of men) { x.hp = 0; x.active = false; this.particles.spawnBurst(x.x, (x.floorY ?? 0) + 1, x.z, 0x9333ea, 20, 4); }
            const heal = Math.min(owner.maxHp - owner.hp, Math.round(owner.maxHp * a.heal * men.length));
            owner.hp += heal;
            this.particles.spawnBurst(owner.x, owner.floorY + 1.2, owner.z, 0xc084fc, 30, 4);
            this.addPopup(`魂喰い HP +${heal}`, '#c084fc', owner.x, owner.z);
        }
    }
};
