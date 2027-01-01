// 森の道の、止まった馬車と、道をふさぐ倒木（マップの coach。scripts/world/coach_raid.py）。GameEngine のメソッド（this は GameEngine）。すべて立体で作る
//   coach: { at: 馬車の真ん中の [列, 行]（北を向く）, logs: 倒木の [列, 行] の一覧 }
import * as THREE from '/js/three.module.js';

// 馬車（車体と馬）の当たり判定。真ん中からの距離（x: 左右・n: 北・s: 南）。敵の回り込み（js/game/coachRaid.js）にも使う
const COACH_BOX = { x: 1.7, n: 7.6, s: 3.2 };
const LOG_HALF = { x: 6, z: 1.1 };

export const coachVisualMethods = {
    coachBox([c, r], ts) { const x = (c + 0.5) * ts, z = (r + 0.5) * ts; return { minX: x - COACH_BOX.x, maxX: x + COACH_BOX.x, minZ: z - COACH_BOX.n, maxZ: z + COACH_BOX.s }; },

    buildCoach(mapData, ts) {
        const { at, logs } = mapData.coach, mat = (color, map) => new THREE.MeshLambertMaterial({ color, map: map ?? null });
        const M = { body: mat('#e8925a', this.textures?.woodWall), dark: mat('#6b4527'), roof: mat('#c0603c', this.textures?.woodWall), iron: mat('#2c2a2a'), cloth: mat('#c9a25e'), horse: [mat('#a3673c'), mat('#7d5638')], mane: mat('#33241c'), log: mat('#d9ab78', this.textures?.woodWall), cut: mat('#c7a06a') };
        const X = (at[0] + 0.5) * ts, Z = (at[1] + 0.5) * ts;
        const put = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(X + x, y, Z + z); o.rotation.set(rx, ry, rz); this.addStatic(o); return o; };
        const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), rod = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
        // 車体・屋根・窓・戸・御者台
        put(box(2.3, 1.9, 4.2), M.body, 0, 2.05, 0.7);
        put(box(2.5, 0.16, 4.5), M.dark, 0, 1.08, 0.7);
        put(rod(1.3, 1.3, 4.6, 14).scale(1, 1, 0.42), M.roof, 0, 3.0, 0.7, Math.PI / 2);
        for (const s of [-1, 1]) {
            for (const z of [-0.6, 2.0]) put(box(0.06, 0.8, 0.9), M.dark, s * 1.16, 2.35, z);
            put(box(0.08, 1.6, 0.95), M.roof, s * 1.17, 1.95, 0.7);
            put(box(0.1, 0.1, 0.12), M.cloth, s * 1.23, 1.9, 1.0);
        }
        put(box(2.0, 0.14, 0.9), M.dark, 0, 1.75, -1.9);
        put(box(2.0, 0.8, 0.12), M.body, 0, 1.45, -2.4);
        // 車輪（輪・軸・スポーク）。後ろが大きい
        for (const s of [-1, 1]) for (const [z, r] of [[-1.5, 0.72], [2.1, 0.92]]) {
            put(new THREE.TorusGeometry(r, 0.09, 6, 20), M.dark, s * 1.42, r + 0.08, z, 0, Math.PI / 2);
            put(rod(0.15, 0.15, 0.3), M.iron, s * 1.42, r + 0.08, z, 0, 0, Math.PI / 2);
            for (let i = 0; i < 4; i++) put(box(0.07, r * 2, 0.07), M.body, s * 1.42, r + 0.08, z, i * Math.PI / 4);
        }
        // 馬 2 頭と、かじ棒
        put(rod(0.07, 0.07, 4.6, 6), M.dark, 0, 1.1, -4.4, Math.PI / 2);
        [-0.8, 0.8].forEach((x, i) => this.buildHorse(put, rod, box, M, M.horse[i], x, -5.0));
        for (const [c, r] of logs) this.buildLogs(M, (c + 0.5) * ts, (r + 0.5) * ts);
        this.colliders.push(this.coachBox(at, ts));
    },

    // 馬（北を向く）: 胴・首・頭・耳・脚・たてがみ・尾・引き具
    buildHorse(put, rod, box, M, coat, x, z) {
        put(rod(0.42, 0.46, 1.9, 12), coat, x, 1.65, z, Math.PI / 2);
        for (const [dz, r] of [[-0.95, 0.42], [0.95, 0.46]]) put(new THREE.SphereGeometry(r, 12, 8), coat, x, 1.65, z + dz);
        put(rod(0.2, 0.32, 1.15, 10), coat, x, 2.3, z - 1.3, -0.6);
        put(box(0.07, 1.05, 0.22), M.mane, x, 2.45, z - 1.12, -0.6);
        put(rod(0.13, 0.21, 0.85, 10), coat, x, 2.68, z - 1.95, -1.95);
        for (const s of [-1, 1]) {
            put(new THREE.ConeGeometry(0.06, 0.24, 6), coat, x + s * 0.11, 2.98, z - 1.62);
            for (const dz of [-0.85, 0.85]) { put(rod(0.13, 0.09, 1.25, 8), coat, x + s * 0.24, 0.8, z + dz); put(rod(0.1, 0.12, 0.18, 8), M.mane, x + s * 0.24, 0.09, z + dz); }
        }
        put(rod(0.05, 0.13, 1.0, 8), M.mane, x, 1.35, z + 1.45, -0.25);
        put(new THREE.TorusGeometry(0.44, 0.06, 6, 16), M.dark, x, 1.68, z - 0.7);
    },

    // 道をふさぐ倒木: 太い丸太を 3 本、積む
    buildLogs(M, x, z) {
        for (const [dy, dz, r, tilt] of [[0.55, 0.55, 0.55, 0.02], [0.5, -0.55, 0.5, -0.03], [1.38, 0.02, 0.48, 0.04]]) {
            const o = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, LOG_HALF.x * 2, 12), [M.log, M.cut, M.cut]);
            o.rotation.set(0, tilt, Math.PI / 2);
            o.position.set(x, dy, z + dz);
            this.scene.add(o);
        }
        this.colliders.push({ minX: x - LOG_HALF.x, maxX: x + LOG_HALF.x, minZ: z - LOG_HALF.z, maxZ: z + LOG_HALF.z });
    }
};
