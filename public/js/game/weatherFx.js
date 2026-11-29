// 天気の見た目（雨・嵐・雪・吹雪）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   外のマップ（envOutdoor）だけ。今の天気（clock.js の weatherHere。雪の地域では、雨が雪・嵐が吹雪）に合わせて、
//   1. 空・霧がくもり（灰色へ寄る）・光が暗くなる・霧が近くなる（timeLight.js の applyTimeOfDay が、wxLook() を使って掛ける）
//   2. 雨粒（細い線）・雪（白い点）が、プレイヤーの周りに降る（地面に対して止まっていて、歩くと流れる）
//   3. 嵐は、雷（音の雷と同時に、ぱっと明るくなる）
//   天気が変わるときは、いったん消えてから、次の天気が入る（約 3 秒）。数値は ambience.json の weather.visual（草案・仮）。
import * as THREE from '/js/three.module.js';

const FADE = 3;   // 天気の見た目が入る・消えるまでの秒
const BOX = 26, TOP = 16;   // 降らせる範囲（プレイヤーの周り、横 BOX・高さ TOP）。この外へ出た粒は、反対側から戻す

// 降る粒の入れ物（雨は線・雪は点）
class Precip {
    constructor(max, rain) {
        this.max = max; this.rain = rain;
        this.pos = new Float32Array(max * 3);   // 粒の位置（世界の座標）
        this.vel = new Float32Array(max);       // 粒ごとの落ちる速さの係数（0.8〜1.2）
        for (let i = 0; i < max; i++) this.vel[i] = 0.8 + Math.random() * 0.4;
        this.geo = new THREE.BufferGeometry();
        this.attr = new THREE.BufferAttribute(rain ? new Float32Array(max * 6) : this.pos, 3);
        this.geo.setAttribute('position', this.attr);
        this.mat = rain ? new THREE.LineBasicMaterial({ color: 0xb4c8e0, transparent: true, opacity: 0, depthWrite: false, fog: false })
            : new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, transparent: true, opacity: 0, depthWrite: false, fog: false });
        this.obj = rain ? new THREE.LineSegments(this.geo, this.mat) : new THREE.Points(this.geo, this.mat);
        this.obj.frustumCulled = false; this.obj.visible = false;
        this.obj.renderOrder = 100;   // 水面（半透明）より、あとに描く（先に描くと、水面が雨粒を塗りつぶして、川の上で雨が消えて見える）
        this.placed = false;
    }
    // 粒を、プレイヤーの周りへ散らす（初回・マップを移ったとき）
    scatter(cx, cy, cz) {
        for (let i = 0; i < this.max; i++) { this.pos[i * 3] = cx + (Math.random() - 0.5) * BOX; this.pos[i * 3 + 1] = cy - 4 + Math.random() * TOP; this.pos[i * 3 + 2] = cz + (Math.random() - 0.5) * BOX; }
        this.placed = true;
    }
    // dt 秒進める。cfg: { count, speed, len（雨の線の長さ）, wind（横に流れる速さ）, sway（雪の横ゆれ）}。n 個だけ使う
    step(dt, cam, cfg, n, t) {
        const [cx, cy, cz] = cam, h = BOX / 2, p = this.pos, speed = cfg.speed ?? 10, wind = cfg.wind ?? 0, len = cfg.len ?? 0.5;
        for (let i = 0; i < n; i++) {
            const k = i * 3;
            p[k + 1] -= speed * this.vel[i] * dt; p[k] += wind * dt + (this.rain ? 0 : Math.sin(t * 1.3 + i) * (cfg.sway ?? 0) * dt);
            p[k + 2] += this.rain ? 0 : Math.cos(t * 0.9 + i * 1.7) * (cfg.sway ?? 0) * dt * 0.6;
            if (p[k + 1] < cy - 4) p[k + 1] += TOP;   // 足もとより下へ落ちたら、上へ戻す
            if (p[k] < cx - h) p[k] += BOX; else if (p[k] > cx + h) p[k] -= BOX;
            if (p[k + 2] < cz - h) p[k + 2] += BOX; else if (p[k + 2] > cz + h) p[k + 2] -= BOX;
            if (this.rain) {   // 雨粒: 落ちる向きに伸びた短い線
                const a = this.attr.array, m = i * 6, dx = -wind / speed * len, dy = len;
                a[m] = p[k]; a[m + 1] = p[k + 1]; a[m + 2] = p[k + 2]; a[m + 3] = p[k] + dx; a[m + 4] = p[k + 1] + dy; a[m + 5] = p[k + 2];
            }
        }
        this.geo.setDrawRange(0, this.rain ? n * 2 : n);
        this.attr.needsUpdate = true;
    }
}

export const weatherFxMethods = {
    // 今の天気の見た目の設定（ambience.json の weather.visual[天気]。なければ null）
    wxTarget() {
        const kind = this.envOutdoor && this.ambCurrent ? this.weatherHere?.(this.ambCurrent) : 'clear';
        return { kind, cfg: kind && kind !== 'clear' ? this.ambDef?.weather?.visual?.[kind] ?? null : null };
    },

    // 今、見えている天気と、その強さ k（0〜1）。timeLight.js の applyTimeOfDay が、空・光・霧に掛ける
    wxLook() {
        const s = this.wxState;
        return s && s.cfg && s.k > 0.001 ? { cfg: s.cfg, k: s.k, kind: s.kind } : null;
    },

    // 毎フレーム呼ぶ。天気の見た目の強さをなめらかに変え、雨・雪を降らせ、雷の光を出す
    updateWeatherFx(dt) {
        const st = (this.wxState ??= { kind: 'clear', cfg: null, k: 0 });
        const want = this.wxTarget(), outdoor = !!this.envOutdoor;
        if (st.outdoor !== undefined && outdoor !== st.outdoor) {   // 建物へ入った・出た: 雨・雪は、すぐ切り替える（入れば、降らない・水たまりも消える。出れば、すぐ降っている）
            st.kind = want.kind; st.cfg = want.cfg; st.k = want.cfg ? 1 : 0;
        }
        st.outdoor = outdoor;
        if (want.kind !== st.kind) {   // 天気が変わった: 今のを消してから、次を入れる
            if (st.cfg) st.k = Math.max(0, st.k - dt / FADE);   // 前の天気が見えているときだけ、消えるのを待つ（晴れからは、すぐ入る）
            else st.k = 0;
            if (st.k <= 0) { st.kind = want.kind; st.cfg = want.cfg; }
        } else st.k = st.cfg ? Math.min(1, st.k + dt / FADE) : 0;   // 晴れ（見た目なし）は、0 のまま
        if (!this.weatherFx) {
            this.weatherFx = { rain: new Precip(1200, true), snow: new Precip(1200, false), t: 0 };
            this.scene.add(this.weatherFx.rain.obj, this.weatherFx.snow.obj);
        }
        const fx = this.weatherFx, cfg = st.cfg, k = st.k, cam = [this.camera.position.x, this.camera.position.y, this.camera.position.z];
        fx.t += dt;
        const dayK = this.wxDaylight?.() ?? 1;
        for (const [kindOf, pr] of [['rain', fx.rain], ['snow', fx.snow]]) {
            const on = cfg?.[kindOf] && k > 0.001;
            pr.obj.visible = !!on;
            if (!on) { pr.placed = false; continue; }
            if (!pr.placed) pr.scatter(...cam);
            const c = cfg[kindOf];
            pr.mat.opacity = (c.alpha ?? 0.5) * k * (0.35 + 0.65 * dayK);   // 夜は、粒も暗く
            pr.step(dt, cam, c, Math.min(pr.max, Math.round((c.count ?? 500) * k)), fx.t);
        }
        this.updateGroundFx?.(dt, cfg?.ground ? cfg.ground : null, k, dayK);   // 水たまり・雪のまだら（groundFx.js）
        // 雷の光: ぱっと明るくなり、すぐ戻る（光の強さだけ変える。色は、applyTimeOfDay が決める）
        this.lightning = (this.lightning ?? 0) * Math.exp(-dt * 8);
        const f = this.lightning > 0.01 ? this.lightning : 0;
        this.ambientLight.intensity = 0.8 + 1.6 * f; this.dirLight.intensity = 0.9 + 1.2 * f;
    },

    // 雷（音の雷と同時）: power 0〜1。外で、雷の鳴る天気のときだけ光る。2 回目の弱い光を、少しあとに足す
    flashLightning(power = 1) {
        if (!this.envOutdoor || !this.wxLook()) return;
        this.lightning = Math.max(this.lightning ?? 0, power);
        setTimeout(() => { this.lightning = Math.max(this.lightning ?? 0, power * 0.6); }, 130);
    }
};
