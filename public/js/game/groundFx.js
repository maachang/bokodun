// 雨の水たまり・雪の積もったまだら（地面の見た目）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   外のマップ（envOutdoor）で、雨・嵐の間は、地面に暗い水たまり（雨粒の波紋つき）・雪・吹雪の間は、白い雪のまだらを出す。
//   （雪・吹雪の白いまだら＝雪だまりは、ユーザー指示 2026-11-30 で、出さない。ambience.json の weather.visual に kind: 'snow' の ground を書けば、また出せる）
//   場所は、マスの座標から決まる（歩いても動かない。同じ場所には、いつも同じ形）。プレイヤーの周り（RANGE）だけ、決まった数の板を使い回す。
//   壁・水・橋・段差のある所には出さない。天気が消えるときは、weatherFx と同じ強さ k で、なめらかに消える。数値は weather.visual[天気].ground（草案・仮）。
import * as THREE from '/js/three.module.js';

const CELL = 5, RANGE = 20, POOL = 64;   // 場所の決め方の 1 区画（ワールド単位）・プレイヤーの周りの範囲・板の数

// 区画 (a, b) から、決まった乱数（0〜1）を取り出す（i: 何番目の値か）
const hash = (a, b, i) => { const x = Math.sin(a * 127.1 + b * 311.7 + i * 74.7) * 43758.5453; return x - Math.floor(x); };

export const groundFxMethods = {
    // (x, z) の周り（半径 size）に、水のマス（川・海・池・水たまりの穴）があるか
    waterTileNear(x, z, size) {
        const ts = this.mapData?.tileSize || 4, lay = this.mapData?.layout, leg = this.mapData?.legend;
        if (!lay) return false;
        for (const [dx, dz] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
            const def = this.objectDefinitions?.[leg?.[lay[Math.floor((z + dz) / ts)]?.[Math.floor((x + dx) / ts)]]];
            if (def && (def.type === 'liquid_tile' || def.type === 'sea_tile' || def.waterBelow)) return true;
        }
        return false;
    },

    // 板を作る（初回のみ）
    _groundPool() {
        if (this.groundFx) return this.groundFx;
        const geo = new THREE.CircleGeometry(1, 20); geo.rotateX(-Math.PI / 2);
        const items = [];
        for (let i = 0; i < POOL; i++) {
            const mat = new THREE.MeshBasicMaterial({ color: 0x223344, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
            const mesh = new THREE.Mesh(geo, mat); mesh.visible = false; mesh.renderOrder = 2;
            this.scene.add(mesh); items.push(mesh);
        }
        return (this.groundFx = { items, timer: 0, t: 0, kind: null });
    },

    // 毎フレーム呼ぶ（updateWeatherFx の最後から）。g: ground の設定（なければ null）・k: 天気の強さ（0〜1）
    updateGroundFx(dt, g, k, dayK) {
        const fx = this._groundPool(), on = !!g && k > 0.001;
        fx.t += dt; fx.timer -= dt;
        if (!on) { if (fx.shown) { for (const m of fx.items) m.visible = false; fx.shown = false; } return; }
        const snow = g.kind === 'snow', pr = this.player;
        if (fx.timer <= 0 || fx.g !== g) {   // 0.3 秒ごと（天気が変わったときはすぐ）に、周りの区画から、板の場所を選び直す
            fx.timer = 0.3; fx.g = g;
            const ts = this.mapData?.tileSize || 4, hs = this.heightStep || 1, n = Math.ceil(RANGE / CELL);
            const a0 = Math.floor(pr.x / CELL), b0 = Math.floor(pr.z / CELL);
            let used = 0;
            for (let da = -n; da <= n && used < POOL; da++) for (let db = -n; db <= n && used < POOL; db++) {
                const a = a0 + da, b = b0 + db;
                if (hash(a, b, 0) > g.prob) continue;
                const size = g.size[0] + hash(a, b, 1) * (g.size[1] - g.size[0]);
                const x = (a + hash(a, b, 2)) * CELL, z = (b + hash(a, b, 3)) * CELL;
                if (Math.hypot(x - pr.x, z - pr.z) > RANGE) continue;
                if (this.isInsideWall(x, z)) continue;
                const r = Math.floor(z / ts), c = Math.floor(x / ts);
                if (this.waterTileNear(x, z, size)) continue;   // 川・海・池の上には出さない
                if (this.bridgeCells?.has(`${r},${c}`)) continue;
                const lv = this.heightLevelAt(x, z);
                if ([[size, 0], [-size, 0], [0, size], [0, -size]].some(([dx, dz]) => this.heightLevelAt(x + dx, z + dz) !== lv || this.isInsideWall(x + dx, z + dz))) continue;   // 段差・壁の際には出さない
                const m = fx.items[used++];
                m.position.set(x, lv * hs + 0.03, z); m.scale.set(size, 1, size * (0.6 + hash(a, b, 4) * 0.5)); m.rotation.y = hash(a, b, 5) * Math.PI;
                m.userData.ph = hash(a, b, 6) * 6.28; m.visible = true;
            }
            for (let i = used; i < POOL; i++) fx.items[i].visible = false;
            fx.shown = true;
        }
        const tint = 0.25 + 0.75 * dayK;   // 夜は暗く
        for (const m of fx.items) {
            if (!m.visible) continue;
            m.material.color.setRGB(g.color[0] * tint, g.color[1] * tint, g.color[2] * tint);
            // 雨: 波紋のように、ゆっくり明るさがゆれる。雪: ゆれない
            m.material.opacity = g.alpha * k * (snow ? 1 : 0.85 + 0.15 * Math.sin(fx.t * 3 + m.userData.ph));
        }
    }
};
