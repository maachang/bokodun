// 時間帯の見た目（空の色・光の色・霧）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
// 外（open で、天井のないマップ）だけに効く。屋内・洞窟・地下は、マップの元の色のまま。
//   元の色（マップの environment）= this.envRaw。そこに、時間帯の補正（ambience.json の weather.light の時刻ごとの値を、なめらかにつないだもの）を掛けて、光・空・霧に反映する。
//   端の移動で色を切り替える間（applyEnvBlend）も、元の色の切り替えが終わってから、時間帯の補正を掛ける。
//   補正の値（草案・仮。2026-11-29）: weather.light の keys。h 時の amb（環境光に掛ける色）・dir（太陽光に掛ける色）・sky（空と霧を寄せる色 color と、寄せる割合 mix）・fog（霧の遠さに掛ける倍率）。
//   空の色・光は、見た目だけ。明るさは、描画の色（0〜1）に掛けるだけで、ゲームの当たり判定・敵の感知は変わらない。
import * as THREE from '/js/three.module.js';

const lerp = (a, b, k) => a + (b - a) * k;

// 時刻 hour（0〜24）の補正を、keys（h の昇順）から、なめらかにつないで求める（24 時は 0 時と同じ。ぐるっとつなぐ）。{ amb:[r,g,b], dir:[r,g,b], sky:{ color:[r,g,b], mix }, fog }
export function lightAt(keys, hour) {
    const h = ((hour % 24) + 24) % 24;
    let a = keys[keys.length - 1], b = keys[0];
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].h <= h) { a = keys[i]; b = keys[(i + 1) % keys.length]; }
    }
    const span = ((b.h - a.h) + 24) % 24 || 24, k = Math.min(1, (((h - a.h) + 24) % 24) / span);
    const mix3 = (x, y) => x.map((v, i) => lerp(v, y[i], k));
    return { amb: mix3(a.amb, b.amb), dir: mix3(a.dir, b.dir), sky: { color: mix3(a.sky.color, b.sky.color), mix: lerp(a.sky.mix, b.sky.mix, k) }, fog: lerp(a.fog, b.fog, k) };
}

export const timeLightMethods = {
    // マップの元の色（光・空・霧）を読む
    readEnv() {
        const fog = this.scene.fog;
        return {
            ambient: this.ambientLight.color.clone(), dir: this.dirLight.color.clone(),
            fogColor: fog ? fog.color.clone() : new THREE.Color(0), fogNear: fog ? fog.near : 10, fogFar: fog ? fog.far : 50,
            sky: this.scene.background?.isColor ? this.scene.background.clone() : new THREE.Color(0)
        };
    },

    // 元の色に、時間帯の補正を掛けて、光・空・霧に反映する（外のマップだけ。屋内は、元の色のまま）
    applyTimeOfDay() {
        const raw = this.envRaw;
        if (!raw || !this.scene.fog) return;
        const keys = this.ambDef?.weather?.light?.keys;
        const L = this.envOutdoor && keys?.length ? lightAt(keys, this.clockHour()) : null;
        const tmp = (this._tlTmp ??= new THREE.Color());
        this.ambientLight.color.copy(raw.ambient); this.dirLight.color.copy(raw.dir);
        this.scene.fog.color.copy(raw.fogColor); this.scene.fog.near = raw.fogNear; this.scene.fog.far = raw.fogFar;
        const sky = this.scene.background?.isColor ? this.scene.background : (this.scene.background = new THREE.Color());
        sky.copy(raw.sky);
        if (L) {
            this.ambientLight.color.multiply(tmp.setRGB(...L.amb));
            this.dirLight.color.multiply(tmp.setRGB(...L.dir));
            tmp.setRGB(...L.sky.color, THREE.SRGBColorSpace);   // 空・霧の色は、見た目の色（sRGB）で書く。光に掛ける amb・dir は、描画の内部の値（線形）の倍率
            sky.lerp(tmp, L.sky.mix); this.scene.fog.color.lerp(tmp, L.sky.mix);
            this.scene.fog.near *= L.fog; this.scene.fog.far *= L.fog;
        }
        const tv = this.lifeTavern ? this.lifeDef?.()?.tavernLight : null;   // 酒場・宿屋の中: 夜は、暗く・暖色に（js/game/life.js）
        if (tv) {
            const T = lightAt(tv.keys, this.clockHour());
            this.ambientLight.color.multiply(tmp.setRGB(...T.amb)); this.dirLight.color.multiply(tmp.setRGB(...T.dir));
            const m = 0.4 + 0.6 * T.amb[1]; this.scene.fog.color.multiplyScalar(m); sky.multiplyScalar(m);   // 霧・背景の色も、暗く
        }
        const wx = this.envOutdoor ? this.wxLook?.() : null;   // 天気の見た目（js/game/weatherFx.js）: くもり・暗さ・霧
        if (wx) {
            const dim = lerp(1, wx.cfg.dim ?? 1, wx.k), day = Math.max(0.15, L ? (L.amb[0] * 0.3 + L.amb[1] * 0.6 + L.amb[2] * 0.1) : 1);   // 夜は、くもりの色も暗く
            this.ambientLight.color.multiplyScalar(dim); this.dirLight.color.multiplyScalar(dim);
            tmp.setRGB(...wx.cfg.sky, THREE.SRGBColorSpace).multiplyScalar(day);
            sky.lerp(tmp, (wx.cfg.mix ?? 0.5) * wx.k); this.scene.fog.color.lerp(tmp, (wx.cfg.mix ?? 0.5) * wx.k);
            const fs = lerp(1, wx.cfg.fog ?? 1, wx.k); this.scene.fog.near *= fs; this.scene.fog.far *= fs;
        }
        const dk = this.envDark;   // 暗いマップ: 明かりがなければ、霧を近くにする
        if (dk) { this.scene.fog.near = dk.near ?? 2; this.scene.fog.far = dk.far ?? 14; }
        const lt = this.player?.buffs?.light;   // 明かり（魔法のライト・たいまつ）: 暗さで悪くなった視界を、元の霧に近づける。最低でも minFar までは見える（ただし元の霧より遠くはならない）
        if (lt?.t > 0) {
            const f = this.scene.fog, k = lt.restore ?? 0.8;
            f.near += (raw.fogNear - f.near) * k; f.far += (raw.fogFar - f.far) * k;
            f.far = Math.max(f.far, Math.min(raw.fogFar, lt.minFar ?? 0));
        }
        if ((this.player?.debugLift || 0) > 0) { this.scene.fog.near = 2000; this.scene.fog.far = 4000; }   // デバッグで浮いている間（Shift+U）は、霧を出さない（時間帯・天気の霧の補正で、霧が戻らないように）
        this.fitCameraFar();
    },

    // 今の明るさ（時間帯。0〜1。夜は低い）。雨・雪の粒の濃さに使う
    wxDaylight() {
        const keys = this.ambDef?.weather?.light?.keys;
        if (!this.envOutdoor || !keys?.length) return 1;
        const L = lightAt(keys, this.clockHour());
        return Math.min(1, Math.max(0.15, L.amb[0] * 0.3 + L.amb[1] * 0.6 + L.amb[2] * 0.1));
    },

    // 毎フレーム呼ぶ。0.25 秒ごとに、時間帯の補正を掛け直す（1 日 24 分なので、色の変化はゆっくり）
    updateTimeOfDay(dt) {
        this._todTimer = (this._todTimer ?? 0) - dt;
        if (this._todTimer > 0 || this.envBlend) return;   // 端の移動の色の切り替え中は、そちらが反映する
        this._todTimer = 0.25;
        this.applyTimeOfDay();
    }
};
