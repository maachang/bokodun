// 空の太陽・月・星。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   外のマップ（envOutdoor）だけ。プレイヤーを中心にした、遠い空に置く（歩いても近づかない）。地形・建物は、これらの手前に描く（先に、後ろへ描き足すだけ）。
//   方角: 東 = +x・南 = +z・北 = -z（constants.js の方角と同じ）。太陽は、東から昇り、南を通って、西へ沈む。月も同じ向き。
//   太陽: sun.rise〜sun.set 時（既定 5〜20 時）に、半円を描く。低いほど橙・赤く、高いほど白っぽい。月: moon.rise〜moon.set 時（既定 19.5〜翌 5.5 時）。満ち欠けは cycleDays 日で 1 周（日が替わるごとに 1 段階）。
//   星: 夜（暗いとき）に、現れる。夜空は、1 日で 1 周ゆっくり回り、まばたきする。
//   雲（雨・嵐・雪のくもり）が強いほど、太陽・月・星は見えなくなる（weatherFx.js の wxLook）。
//   数値は ambience.json の weather.sky（草案・仮）。絵は、コードで作る（画像ファイルなし）。
import * as THREE from '/js/three.module.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// n×n の RGBA の絵を、関数 fn(u, v)（-1〜1）の戻り値 [r,g,b,a]（0〜1）から作る
function makeTexture(n, fn) {
    const d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const px = fn((x + 0.5) / n * 2 - 1, 1 - (y + 0.5) / n * 2), k = (y * n + x) * 4;
        for (let c = 0; c < 4; c++) d[k + c] = Math.round(Math.min(1, Math.max(0, px[c])) * 255);
    }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.needsUpdate = true; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
    return t;
}

// 太陽: 明るい円盤と、広がるにじみ
export const sunTexture = () => makeTexture(64, (u, v) => { const r = Math.hypot(u, v); const core = 1 - smooth(0.2, 0.26, r), glow = Math.exp(-Math.max(0, r - 0.2) * 5) * (1 - smooth(0.7, 1, r)); return [1, 1, 1, Math.max(core, glow * 0.55)]; });

// 月: 円盤（模様つき）と、満ち欠け。phase: 0〜1（0 新月・0.5 満月）。明るい側だけ光る
export const moonTexture = (phase) => makeTexture(64, (u, v) => {
    const r = Math.hypot(u, v), edge = 1 - smooth(0.46, 0.5, r);
    if (edge <= 0) return [0, 0, 0, 0];
    const half = Math.sqrt(Math.max(0, 1 - (v / 0.5) ** 2)) * 0.5, s = phase < 0.5 ? 1 : -1, lit = smooth(-0.03, 0.03, u * s - half * Math.cos(phase * 2 * Math.PI));   // 明るい側の縁（欠け際）
    const crater = 0.82 + 0.18 * Math.sin(u * 23 + Math.sin(v * 17) * 2) * Math.sin(v * 19 + u * 5), glow = Math.exp(-Math.max(0, r - 0.45) * 9) * 0.35;
    const b = lit * crater;
    return [0.93 * b + 0.15 * (1 - lit), 0.95 * b + 0.18 * (1 - lit), 1 * b + 0.28 * (1 - lit), Math.max(edge * (0.12 + 0.88 * lit), glow * lit)];
});

// 空に重ねて描く材質（深さを見ない・先に描く＝地形が、あとから手前に描かれる）
const skyMat = (M, opts) => new M({ ...opts, transparent: false, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false, opacity: 0 });

// 半円の上の位置（0〜1）。昇る時刻 rise から、沈む時刻 set まで。範囲の外（地平線の下）は null
export function arcT(hour, rise, set) {
    const span = ((set - rise) % 24 + 24) % 24 || 24, t = (((hour - rise) % 24 + 24) % 24) / span;
    return t <= 1 ? t : null;
}

// 弧の上の向き（単位ベクトル）。t=0 が東の地平線・0.5 が南の空の一番高い所・1 が西の地平線
export function arcDir(t, peak) {
    const a = t * Math.PI, e = Math.sin(a) * peak;
    return new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), 0.45 * Math.sin(a) * Math.cos(e)).normalize();
}

export const skyFxMethods = {
    makeSkyFx(cfg) {
        const R = cfg.radius ?? 30, group = new THREE.Group();
        const sun = new THREE.Sprite(skyMat(THREE.SpriteMaterial, { map: sunTexture() })), moon = new THREE.Sprite(skyMat(THREE.SpriteMaterial, { map: moonTexture(0.5) }));
        sun.scale.set(cfg.sun?.size ?? 7, cfg.sun?.size ?? 7, 1); moon.scale.set(cfg.moon?.size ?? 5, cfg.moon?.size ?? 5, 1);
        const root = new THREE.Group(), stars = [0, 1].map(() => {
            const n = Math.round((cfg.stars?.count ?? 400) / 2), p = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) { let x, y, z; do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1; } while (x * x + y * y + z * z > 1 || x * x + y * y + z * z < 0.1); const l = Math.hypot(x, y, z); p[i * 3] = x / l * R; p[i * 3 + 1] = y / l * R; p[i * 3 + 2] = z / l * R; }
            const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
            const pts = new THREE.Points(g, skyMat(THREE.PointsMaterial, { color: 0xdfe8ff, size: cfg.stars?.size ?? 0.22, sizeAttenuation: true }));
            pts.frustumCulled = false; return pts;
        });
        root.rotation.z = 0.5; root.add(...stars);   // 星空は、少し傾けて回す
        group.add(sun, moon, root);
        for (const o of [sun, moon, ...stars]) o.renderOrder = -1000;
        group.visible = false;
        return { group, sun, moon, stars, root, t: 0, phaseKey: -1, R };
    },

    // 毎フレーム呼ぶ。空の物を、時刻と天気に合わせて動かす・濃さを変える
    updateSkyFx(dt) {
        const cfg = this.ambDef?.weather?.sky;
        if (!cfg || !this.scene) return;
        if (!this.skyFx) { this.skyFx = this.makeSkyFx(cfg); this.scene.add(this.skyFx.group); }
        const fx = this.skyFx;
        fx.group.visible = !!this.envOutdoor;
        if (!fx.group.visible) return;
        fx.group.position.copy(this.camera.position);
        fx.t += dt;
        const hour = this.clockHour(), R = fx.R, dayK = this.wxDaylight?.() ?? 1, wx = this.wxLook?.();
        const cover = wx ? Math.min(1, wx.k * (wx.cfg.mix ?? 0.5) * 1.2) : 0, clear = 1 - cover;   // 雲の厚さ
        // 太陽
        const st = arcT(hour, cfg.sun?.rise ?? 5, cfg.sun?.set ?? 20);
        if (st === null) fx.sun.material.opacity = 0;
        else {
            const e = Math.sin(st * Math.PI), warm = Math.min(1, e * 2.5);
            fx.sun.position.copy(arcDir(st, cfg.sun?.peak ?? 0.75)).multiplyScalar(R);
            fx.sun.material.color.setRGB(1, 0.5 + 0.45 * warm, 0.2 + 0.65 * warm);   // 低いほど、橙・赤
            fx.sun.material.opacity = Math.min(1, e * 8) * clear;
        }
        // 月（満ち欠けは、日が替わるごとに 1 段階）
        const mt = arcT(hour, cfg.moon?.rise ?? 19.5, cfg.moon?.set ?? 5.5), cycle = cfg.moon?.cycleDays ?? 8, key = Math.floor(this.gameMinutes() / 1440) % cycle;
        if (key !== fx.phaseKey) { fx.phaseKey = key; fx.moon.material.map?.dispose?.(); fx.moon.material.map = moonTexture((key + 0.5) / cycle); fx.moon.material.needsUpdate = true; }
        if (mt === null) fx.moon.material.opacity = 0;
        else {
            fx.moon.position.copy(arcDir(mt, cfg.moon?.peak ?? 0.7)).multiplyScalar(R);
            fx.moon.material.opacity = Math.min(1, Math.sin(mt * Math.PI) * 8) * smooth(0.75, 0.35, dayK) * clear;   // 暗いほど、はっきり
        }
        // 星（夜だけ。ゆっくり回り、まばたきする）
        const night = smooth(0.5, 0.2, dayK) * clear * (wx?.cfg?.rain ? 1 - wx.k : 1);   // 雨・嵐の夜は、星を出さない（ユーザー指示 2026-12-05。降り始め・やむときは、なめらかに消える・出る）
        fx.root.rotation.y = hour / 24 * Math.PI * 2;
        fx.stars[0].material.opacity = night * (0.8 + 0.2 * Math.sin(fx.t * 2.3)); fx.stars[1].material.opacity = night * (0.8 + 0.2 * Math.sin(fx.t * 2.3 + 3));
    }
};
