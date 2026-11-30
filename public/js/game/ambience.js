// 環境音の選択。マップの種類（ID の接頭辞・type・マップ名）から、その場の環境音（風・波・鳥・水滴・炎・ざわめき）を選ぶ。
//   中身・規則は public/data/ambience.json（草案・仮）。鳴らす仕組みは、public/js/audio/audioAmbience.js。規則の判定は、BGM と共通（pickByRules）
import { pickByRules } from '/js/game/bgm.js';

const WILD = new Set(['field', 'forest', 'mountain', 'desert', 'snow', 'coast']);   // 周りの水面で、波に切り替わる環境音（町・城・洞窟などは、そのまま）
const WATER_RADIUS = 10;   // 水面を数える範囲（プレイヤーの周り何マスか）
const WATER_ON = 0.25;     // 範囲の 25% 以上が水面なら、波
const WATER_OFF = 0.12;    // いったん波になったら、12% 未満になるまで、波のまま

export const ambienceMethods = {
    // マップに合う環境音の名前（規則に当たらなければ、屋外は default.open・屋内は default.indoor）
    ambienceForMap(mapId, type, name = '') {
        const def = this.ambDef;
        if (!def) return null;
        return pickByRules(def.rules, mapId, type, name) ?? (type === 'indoor' ? def.default?.indoor : def.default?.open) ?? null;
    },

    // このマップの足音の床の種類（ambience.json の footsteps の規則。当たらなければ null＝マップの environment.footstep に任せる）
    footstepForMap() {
        return pickByRules(this.ambDef?.footsteps?.rules, this.currentMapId ?? '', this.bgmMapType, this.bgmMapName);
    },

    // プレイヤーの周り（RADIUS マス以内）の、水面（海・湖・池）の割合 0〜1。マップの床の並びから、一度だけ積算表（累積和）を作り、あとは、毎回、四角い範囲を足し引きするだけ。水面は、名前が sea・water で始まる物（溶岩・毒沼・急流は含まない）
    localWaterRatio(radius = WATER_RADIUS) {
        const md = this.currentMapData;
        if (!md?.layout?.length) return 0;
        if (this._waterGrid?.mapId !== this.currentMapId) {
            const rows = md.layout.map((r) => (typeof r === 'string' && md.layoutFormat === 'ids' ? r.trim().split(/\s+/) : Array.isArray(r) ? r : [...r]));
            const cols = Math.max(...rows.map((r) => r.length)), isW = {};
            for (const [k, name] of Object.entries(md.legend ?? {})) isW[k] = /^(sea|water)/.test(name);
            const sum = Array.from({ length: rows.length + 1 }, () => new Array(cols + 1).fill(0));
            for (let r = 0; r < rows.length; r++) for (let c = 0; c < cols; c++) sum[r + 1][c + 1] = sum[r][c + 1] + sum[r + 1][c] - sum[r][c] + (isW[String(rows[r][c])] ? 1 : 0);
            this._waterGrid = { mapId: this.currentMapId, sum, rows: rows.length, cols };
        }
        const g = this._waterGrid, ts = md.tileSize || 4;
        const c0 = Math.max(0, Math.floor(this.player.x / ts) - radius), c1 = Math.min(g.cols, Math.floor(this.player.x / ts) + radius + 1);
        const r0 = Math.max(0, Math.floor(this.player.z / ts) - radius), r1 = Math.min(g.rows, Math.floor(this.player.z / ts) + radius + 1);
        const area = Math.max(1, (c1 - c0) * (r1 - r0));
        return (g.sum[r1][c1] - g.sum[r0][c1] - g.sum[r1][c0] + g.sum[r0][c0]) / area;
    },

    // 今、鳴らす環境音。外の野山の環境音（草原・森・山・砂漠・極寒・海岸）は、マップ名ではなく、周りの水面の割合で「波」にするか決める。
    // マップ名で決めると、水面が続く地図の境目で、波と森の音が急に切り替わる（水面は、見た目が同じなので、音の変化だけが目立つ）。入るときと出るときで、境目をずらして、波と野山の音が行ったり来たりしない
    ambienceChoose() {
        const def = this.ambDef;
        let name = this.ambienceForMap(this.currentMapId ?? '', this.bgmMapType, this.bgmMapName);
        if (!name || this.bgmMapType !== 'open' || !WILD.has(name) || /湿地/.test(this.bgmMapName ?? '')) return name;   // 湿地帯は、水が多くても、波にしない（湿った森の音）
        const ratio = this.localWaterRatio();
        const coast = ratio >= (this.ambCoast ? WATER_OFF : WATER_ON);
        this.ambCoast = coast;
        if (coast) return 'coast';
        return name === 'coast' ? (def.default?.open ?? 'field') : name;   // 水辺でなければ、「海岸」の名前のマップも、野原の音
    },

    // 毎フレーム呼ぶ。0.5 秒ごとに、環境音を選び直して、変わっていたら切り替える（マップを移ったときに、切り替わる）
    updateAmbience(dt) {
        this.ambTimer = (this.ambTimer ?? 0) - dt;
        if (this.ambTimer > 0 || !this.sound?.playAmbience) return;
        this.ambTimer = 0.5;
        const name = this.ambienceChoose();
        if (this.sound) this.sound.ambNight = this.clockPhase?.() === 'night';   // 夜は、小鳥が鳴かない
        if (name && name !== this.ambCurrent) { this.ambCurrent = name; this.sound.playAmbience(name); }
        const over = (name && this.ambienceOverlayChoose?.(name)) || null;   // 天気・夜の、重ねる音（js/game/clock.js）
        if (over !== (this.ambOvCurrent ?? null)) { this.ambOvCurrent = over; this.sound.playAmbienceOverlay?.(over); }
    }
};
