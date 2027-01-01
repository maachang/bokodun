// クラーケンの見た目（船のイベント。js/game/krakenRaid.js）: 曲がって動く足（吸盤つきの立体）と、海から出る本体（絵）
//   足は、5 つの点を通る曲線にそった、先細りの管。点の目標の位置を、攻撃の状態から決めて、なめらかに近づける
import * as THREE from '/js/three.module.js';

const RINGS = 26, SIDES = 10, SUCKERS = 26, UP = new THREE.Vector3(0, 1, 0);
const SKIN = new THREE.Color(0xb04a58), RADIUS = 0.85;

export class KrakenLeg {
    // m: 当たり判定の敵（見えない）、inward: 甲板の内側への向き、deckY: 甲板の高さ
    constructor(scene, m, inward, deckY) {
        this.scene = scene; this.m = m; this.i = inward; this.s = new THREE.Vector3().crossVectors(inward, UP); this.deckY = deckY;
        this.t = Math.random() * 9; this.swing = 0; this.sink = 0;
        this.at = new THREE.Vector3(m.x, deckY, m.z);
        this.base = this.at.clone().addScaledVector(inward, -2.6).setY(-1.6);
        this.pts = Array.from({ length: 5 }, (_, k) => this.base.clone().addScaledVector(UP, -4 + k * 0.4));   // 海の中から、せり上がる
        this.curve = new THREE.CatmullRomCurve3(this.pts);
        const geo = new THREE.BufferGeometry(), idx = [];
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SIDES * 3), 3));
        for (let r = 0; r < RINGS; r++) for (let k = 0; k < SIDES; k++) {
            const a = r * SIDES + k, b = r * SIDES + (k + 1) % SIDES;
            idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
        }
        geo.setIndex(idx);
        this.mat = new THREE.MeshLambertMaterial({ color: SKIN, emissive: 0x2a1420, side: THREE.DoubleSide });
        this.tube = new THREE.Mesh(geo, this.mat);
        this.cups = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 5), new THREE.MeshLambertMaterial({ color: 0xf0c4bc, emissive: 0x3a2826 }), SUCKERS * 2);
        this.tube.frustumCulled = this.cups.frustumCulled = false;
        scene.add(this.tube, this.cups);
    }

    // 甲板の上の点: 根元から dir へ d、高さ h
    on(dir, d, h) { return this.at.clone().addScaledVector(dir, d).setY(this.deckY + h); }

    // 状態ごとの、5 つの点の目標と、近づく速さ
    target(held, player, dt) {
        const st = this.m.bossAtk, a = st?.atk, i = this.i, w = Math.sin(this.t * 1.7), v = Math.cos(this.t * 1.1), B = this.base;
        const dir = st?.dir ? new THREE.Vector3(st.dir.x, 0, st.dir.z) : i, rail = this.on(i, -1.5, 2.1);
        if (held) { const q = new THREE.Vector3(player.x, 0, player.z).sub(this.at).setY(0), d = q.length() || 1; q.divideScalar(d); const n = new THREE.Vector3(-q.z, 0, q.x); return [[B, this.on(i, -1.5, 1.2), this.on(q, d * 0.7, 0.5).addScaledVector(n, 1.9), this.on(q, d + 1.5, 0.75 + w * 0.1), this.on(q, d * 0.8, 1.0).addScaledVector(n, -1.4)], 12]; }   // 体の周りに、低く巻きつく（目の前をふさがない）
        if (a?.id === 'slam' && st.state === 'wind') return [[B, this.on(i, -2, 3.6), this.on(i, -1.8, 6.6), this.on(i, -0.8, 9.4), this.on(i, 1.4, 11 + w * 0.3)], 5];
        if (a?.id === 'slam' && st.state === 'rest') return [[B, this.on(i, -1.4, 1.7), this.on(dir, 3, 0.75), this.on(dir, 8, 0.5), this.on(dir, a.length - 0.6, 0.35 + Math.abs(w) * 0.1)], 24];
        if (a?.id === 'sweep' && (st.state === 'wind' || st.state === 'rest')) {
            const half = a.arc * Math.PI / 360;
            this.swing = st.state === 'wind' ? -half : Math.min(half, this.swing + dt * half * 7);
            const q = dir.clone().applyAxisAngle(UP, this.swing);
            return [[B, rail, this.on(q, 2.4, 1.5), this.on(q, 5.2, 1.2), this.on(q, a.radius - 0.4, 1.1 + w * 0.2)], st.state === 'wind' ? 6 : 26];
        }
        if (a?.id === 'grab' && (st.state === 'wind' || st.state === 'rest') && st.pos) {
            const q = new THREE.Vector3(st.pos.x, 0, st.pos.z).sub(this.at).setY(0), d = q.length() || 1; q.divideScalar(d);
            const wind = st.state === 'wind' || this.m.vipReach, up = wind ? 5.2 : 0.4;   // vipReach: 護衛の商人へ伸びている（js/game/krakenEscort.js）
            return [[B, this.on(i, -1.7, 3.2), this.on(q, d * 0.4, 3 + up * 0.7), this.on(q, d * 0.8, 1.2 + up), this.on(q, d, up)], wind ? 5 : 20];
        }
        return [[B, this.on(i, -1.9, 2.8), this.on(i, -0.9 + w * 0.3, 5.2 + v * 0.3).addScaledVector(this.s, w * 0.6), this.on(i, 1.3, 5 + w * 0.5).addScaledVector(this.s, v * 1.2), this.on(i, 1.6 + v * 0.5, 2.9 + w * 0.4).addScaledVector(this.s, v * 1.9)], 4];
    }

    // 毎フレーム。倒れたら、海へ沈む。沈み切ったら true
    update(dt, held, player) {
        this.t += dt;
        const dead = !this.m.active, [goal, rate] = this.target(held && !dead, player, dt), k = 1 - Math.exp(-dt * (dead ? 3 : rate));
        if (dead) this.sink += dt * 9;
        goal.forEach((g, n) => this.pts[n].lerp(dead ? g.setY(this.base.y - this.sink) : g, k));
        const c = this.m.spriteMat.color;   // 被弾の白・赤と、予備動作の橙の点滅は、見えない絵の色をそのまま使う
        this.mat.color.setRGB(SKIN.r * c.r, SKIN.g * c.g, SKIN.b * c.b);
        this.shape();
        return dead && this.sink > 11;
    }

    shape() {
        const pos = this.tube.geometry.attributes.position, axis = new THREE.Vector3().crossVectors(this.i, UP), mat = new THREE.Matrix4(), q = new THREE.Quaternion(), scale = new THREE.Vector3();
        const under = new THREE.Vector3(), side = new THREE.Vector3(), p = new THREE.Vector3(), T = new THREE.Vector3(), o = new THREE.Vector3();
        const frame = (u) => {
            this.curve.getPoint(u, p); this.curve.getTangent(u, T);
            under.crossVectors(T, axis); if (under.lengthSq() < 1e-4) under.set(0, -1, 0); under.normalize();
            side.crossVectors(under, T).normalize();
            return RADIUS * (1 - u * 0.86);
        };
        for (let r = 0; r <= RINGS; r++) {
            const rad = frame(r / RINGS);
            for (let k = 0; k < SIDES; k++) {
                const a = k / SIDES * Math.PI * 2;
                o.copy(p).addScaledVector(side, Math.cos(a) * rad).addScaledVector(under, Math.sin(a) * rad);
                pos.setXYZ(r * SIDES + k, o.x, o.y, o.z);
            }
        }
        pos.needsUpdate = true; this.tube.geometry.computeVertexNormals();
        for (let n = 0; n < SUCKERS; n++) {   // 内側に、2 列の吸盤
            const rad = frame(0.16 + n / SUCKERS * 0.82);
            q.setFromUnitVectors(UP, under); scale.set(rad * 0.3, rad * 0.16, rad * 0.3);
            for (const e of [-1, 1]) this.cups.setMatrixAt(n * 2 + (e > 0 ? 1 : 0), mat.compose(o.copy(p).addScaledVector(under, rad * 0.88).addScaledVector(side, e * rad * 0.42), q, scale));
        }
        this.cups.instanceMatrix.needsUpdate = true;
    }

    dispose() { for (const x of [this.tube, this.cups]) { this.scene.remove(x); x.geometry.dispose(); x.material.dispose(); } }
}

// 本体: 海から半分出た、大きな絵。攻撃は効かない
export function makeKrakenBody(scene, texture, x, z) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
    s.center.set(0.5, 0); s.scale.set(17, 16.6, 1); s.position.set(x, -18, z);
    scene.add(s);
    return s;
}
