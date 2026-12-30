// ゲーム内の時間と天気。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
// 仕様（ユーザー決定 2026-11-29）: ゲーム内の 1 日 = 現実の 24 分（現実の 1 秒 = ゲーム内の 1 分）。歩いている間だけ進む（会話・メニュー・店・宿の演出中は、update が止まるので進まない）。
//   朝 4〜8 時・昼 8〜18 時・夕 18〜22 時・夜 22〜4 時（朝 4 分・昼 10 分・夕 4 分・夜 6 分。草案）。宿に泊まると、夕・夜なら、朝 6 時まで進む（草案）。
//   天気は、全体で 1 つ。kinds の重みで抽選し、ゲーム内の 6〜18 時間ごとに決め直す。地域（環境音の名前）ごとに読み替える（雪の地域では、雨が雪・嵐が吹雪。砂漠は、いつも晴れ）。
//   今は、音だけに効く（夜の環境音・雨・嵐・雪・吹雪）。空の色・明かり・店・敵は、変えない。数値・読み替えは public/data/ambience.json の weather（草案・仮）。
//   保存: サーバーの data.world.gameTime（ゲーム内の分。validates/character.js が、すでに持っている項目）。天気は、保存せず、読み込み時に決め直す。
import { cloudLevel } from '/js/game/weatherClouds.js';
export const MIN_PER_DAY = 1440;
// その場所の時刻 h（0〜24）を、基準の時間割（朝 4・昼 8・夕 18・夜 22・翌朝 28）の時刻へ引き直す。f 時間だけ、朝・昼の始まりが遅く（4+f・8+f）、夕・夜の始まりが早い（18-f・22-f）。翌朝は 28+f。f = 0 なら、そのまま
export function clockWarp(h, f) {
    if (!f) return h;
    const L = [4 + f, 8 + f, 18 - f, 22 - f, 28 + f], S = [4, 8, 18, 22, 28];
    let x = h < L[0] ? h + 24 : h;
    for (let i = 0; i < 4; i++) if (x >= L[i] && x < L[i + 1]) { x = S[i] + (x - L[i]) * (S[i + 1] - S[i]) / (L[i + 1] - L[i]); break; }
    return x % 24;
}
const PHASE_HOUR = { dawn: 5.5, morning: 7, day: 13, evening: 19.5, night: 23, midnight: 1 };   // テストモードで時間帯を選んだときの時刻（各時間帯の、見た目がわかりやすい時刻）

export const clockMethods = {
    weatherDef() { return this.ambDef?.weather ?? null; },

    // 現在のゲーム内の分（初めてなら、startHour 時）
    gameMinutes() {
        this.gameTime ??= (this.weatherDef()?.startHour ?? 8) * 60;
        return this.gameTime;
    },

    // 毎フレーム呼ぶ（update が止まっている間は、呼ばれない）。時計を進め、天気の期限が来たら、決め直す
    updateClock(dt) {
        if (!this.clockFrozen) this.gameTime = this.gameMinutes() + dt;   // 現実の 1 秒 = ゲーム内の 1 分（テストモードで時間帯を選んだ間は、止める）
        if (!this.weather || this.gameTime >= this.weather.until) this.rollWeather();
    },

    // 画面に出す、時刻と天気の文字（例: 「🌙 夜 23:40　☔ 大雨」）。天気は、屋外だけ（屋内・洞窟は、時刻だけ）。表示は仮
    clockLabel() {
        const h = this.clockHour(), ph = this.clockPhase();
        const PH = { dawn: ['🌅', '明け方'], morning: ['🌄', '朝'], day: ['☀️', '昼'], evening: ['🌇', '夕方'], night: ['🌙', '夜'] }[ph] ?? ['', ''];
        const total = Math.floor(this.gameMinutes() % MIN_PER_DAY + 1e-6), hh = Math.floor(total / 60), mm = total % 60;
        let s = `${PH[0]} ${PH[1]} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
        if (this.envOutdoor) {
            const w = this.weatherHere(this.ambCurrent ?? '');
            const WX = { clear: '☀️ 晴れ', rainL: '🌦 小雨', rainH: '☔ 大雨', storm: '⛈ 嵐', snow: '❄️ 雪', snowH: '❄️ 大雪', blizzard: '🌨 吹雪' }[w];
            if (WX) s += `　${WX}`;
        }
        return s;
    },

    // 毎フレーム呼ぶ。文字が変わったときだけ、書き換える
    updateClockHud() {
        const text = this.clockLabel();
        if (text === this._clockText) return;
        this._clockText = text;
        const el = document.getElementById('clockText');
        if (el) el.innerText = text;
    },

    // 0〜24 の時刻（小数）。【2026-12-03】南北で、朝・夕の時刻をずらす（ユーザー指示）: 北の端（マップ 1 行目）は、朝・昼の始まりが latShiftHours 時間遅く、夕・夜の始まりが latShiftHours 時間早い。
    //   南の端（15 行目）は、今のまま。間は、緯度（島全体の y 座標）に比例。ここで返すのは、その場所の時間割に合わせて引き直した時刻（朝 4〜8・昼 8〜18・夕 18〜22・夜 22〜4 の基準の時間割で読める）。
    //   画面の時計の文字（clockLabel）は、世界共通の時刻のまま
    clockHour() { return clockWarp((this.gameMinutes() % MIN_PER_DAY) / 60, this.clockShift()); },

    // 今の場所の、北寄りの度合い 0〜1 × latShiftHours（時間）。島の座標のない場所（屋内など）は、直前の値のまま
    clockShift() {
        const def = this.weatherDef(), hours = def?.latShiftHours ?? 0;
        if (!hours) return 0;
        const pos = this.weatherWorldPos?.();
        if (pos) {
            const S = this.world?.mapSize ?? 64, rows = this.world?.grid?.length ?? 15;
            this._clockShift = hours * Math.min(1, Math.max(0, 1 - (pos.y / S - 0.5) / (rows - 1)));
        }
        return this._clockShift ?? 0;
    },

    // 時間帯の名前（morning・day・evening・night）
    clockPhase() {
        const h = this.clockHour();
        for (const ph of this.weatherDef()?.phases ?? []) if (ph.from <= ph.to ? (h >= ph.from && h < ph.to) : (h >= ph.from || h < ph.to)) return ph.name;
        return 'day';
    },

    // 次に hour 時になるまで、時計を進める（宿・デバッグ用）。天気も決め直す
    skipToHour(hour) {
        const now = this.gameMinutes(), target = hour * 60;
        let next = Math.floor(now / MIN_PER_DAY) * MIN_PER_DAY + target;
        if (next <= now) next += MIN_PER_DAY;
        this.gameTime = next;
        this.rollWeather();
    },

    // 宿に泊まったとき: 夕・夜（18〜4 時）なら、朝 6 時まで進む。昼・朝は、そのまま
    clockAfterInnStay() {
        const ph = this.clockPhase();
        if (ph === 'evening' || ph === 'night') this.skipToHour(6);
    },

    // 天気を抽選する（rng: 0〜1 の乱数。テスト用に差し替えられる）。次の決め直しは、6〜18 ゲーム内時間後
    rollWeather(rng = Math.random) {
        const def = this.weatherDef();
        if (!def) return;
        const entries = Object.entries(def.kinds), total = entries.reduce((a, [, w]) => a + w, 0);
        let r = rng() * total, kind = entries[0][0];
        for (const [k, w] of entries) { if (r < w) { kind = k; break; } r -= w; }
        const [lo, hi] = def.hours ?? [6, 18];
        this.weather = { kind, auto: true, until: this.gameMinutes() + (lo + rng() * (hi - lo)) * 60 };   // auto: 天気は、地域ごとに決まる（weatherKindOf）。kind は、これまでの互換
    },

    // テストモード用（public/index.html の「時間帯」の選択）: 時間帯（dawn・morning・day・evening・night）を選ぶと、その時間帯の時刻にして、時計を止める。空（''）なら、時計を動かす
    setClockPhase(name) {
        if (!name) { this.clockFrozen = false; return; }
        const hour = PHASE_HOUR[name];
        if (hour === undefined) return;
        this.gameTime = Math.floor(this.gameMinutes() / MIN_PER_DAY) * MIN_PER_DAY + hour * 60;
        this.clockFrozen = true;
        this.applyTimeOfDay?.();   // 見た目は、すぐ反映する（音は、0.5 秒以内に切り替わる）
    },

    // テストモード用（「天気」の選択）: 天気（clear・rainL・rainH・storm・snow）を決め、変わらないようにする。空（''）なら、自動（抽選）に戻す
    setWeatherManual(kind) {
        if (!kind) { this.rollWeather(); return; }
        this.setWeather(kind, Infinity);
    },

    // デバッグ・テスト用: 天気を決める（hours 時間続く）
    setWeather(kind, hours = 12) {
        this.weather = { kind, until: this.gameMinutes() + hours * 60 };
    },

    // 今の天気を、その場（環境音の名前 track）での形に読み替える（clear・rainL・rainH・storm・snow・snowH＝大雪・blizzard＝吹雪）
    weatherHere(track) {
        const fixed = this.currentMapData?.environment?.weather;   // 天気が決まっているマップ（クラーケンの船は嵐）
        if (fixed) return fixed;
        const def = this.weatherDef();
        if (!def) return 'clear';
        const climate = this.weatherClimate(track), pos = def.clouds && !(this.weather && !this.weather.auto) ? this.weatherWorldPos() : null;
        const kind = pos ? this.cloudKindAt(pos, climate) : this.weatherKindOf(climate);   // 外のマップ・街は雨雲で。それ以外（屋内など）は、これまでの抽選
        if (kind === 'clear') return 'clear';
        return (climate.map ?? def.defaultMap ?? {})[kind] ?? kind;
    },

    // 今の場所の気候（地域）: climates の先頭から、環境音の名前（tracks）か、マップの名前（mapMatch。北の地域・寒い町・国の街）が当たるもの。なければ defaultClimate
    //   【2026-12-03】外のマップは、周りの水面で変わる環境音（ambCurrent）ではなく、マップごとに決まった環境音（ambienceForMap）で決める（天気を、マップ単位で管理するため。ユーザー指示）
    weatherClimate(track) {
        const def = this.weatherDef();
        let mapId = this.currentMapId ?? '';
        if (this.weatherOuter) { track = this.weatherOuter.track; mapId = this.weatherOuter.id; }   // 街・町・村・宿場・港町: 外のマップの気候の延長（mapLoad.js の resolveWeatherOuter）
        else if (this.bgmMapType === 'open' && !this.envIndoor) track = this.ambienceForMap?.(mapId, 'open', this.bgmMapName ?? '') ?? track;
        return this.climateOf(def, track, mapId);
    },

    // 環境音の名前（track）かマップ ID（mapId）から、気候を引く
    climateOf(def, track, mapId) {
        return def.climates?.find((c) => c.tracks?.includes(track) || (c.mapMatch && new RegExp(c.mapMatch).test(mapId))) ?? def.defaultClimate ?? { id: 'default', map: def.defaultMap };
    },

    // 今いる場所の、島全体のマス座標 { x, y }（外のマップ w_行_列 は、その中の位置。街・町・村は、外のマップの、その街への入口の位置。なければ真ん中）。外のマップと無縁の屋内などは null
    weatherWorldPos() {
        const id = this.weatherOuter?.id ?? this.currentMapId ?? '', m = /^w_(\d{2})_(\d{2})$/.exec(id), md = this.currentMapData;
        if (!m || !md?.layout?.length) return null;
        const S = this.world?.mapSize ?? 64, ts = md.tileSize || 4;   // 外のマップ 1 枚の大きさ（マス）。街の中の地図の大きさではない
        const gate = this.weatherOuter?.gate;   // 街・町・村: 外のマップの、その街への入口の位置（なければ、外のマップの真ん中）
        const inner = !this.weatherOuter;
        return { x: (+m[2]) * S + (inner ? this.player.x / ts : gate ? gate.x : S / 2), y: (+m[1]) * S + (inner ? this.player.z / ts : gate ? gate.z : S / 2) };
    },

    // 雨雲（weatherClouds.js）の、今の場所の天気（読み替える前）。その地域の雨のふり方 bias は、気候の weights（晴れ以外の割合 ÷ baseWet）
    cloudKindAt(pos, climate) {
        const c = this.weatherDef().clouds, w = climate.weights ?? this.weatherDef().kinds ?? { clear: 1 };
        const total = Object.values(w).reduce((a, v) => a + v, 0), bias = total ? (1 - (w.clear ?? 0) / total) / (c.baseWet ?? 0.36) : 1;
        return ['clear', 'rainL', 'rainH', 'storm'][cloudLevel(pos.x, pos.y, this.gameMinutes(), c, bias)];
    },

    // 気候ごとの、今の天気（読み替える前）。自動: 地域ごと・8 ゲーム内時間（slotHours）ごとに、その気候の重み（weights）で、決まった抽選（同じ時間・同じ地域なら、いつも同じ天気）。
    //   手動（テストモードで天気を選んだ）: 全地域で、選んだ天気
    weatherKindOf(climate) {
        const def = this.weatherDef(), w = this.weather;
        if (w && !w.auto) return w.kind ?? 'clear';
        const entries = Object.entries(climate.weights ?? def.kinds ?? { clear: 1 }), total = entries.reduce((a, [, v]) => a + v, 0);
        const slot = Math.floor(this.gameMinutes() / ((def.slotHours ?? 8) * 60)), idh = [...(climate.id ?? 'x')].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7);
        const x = Math.sin(slot * 12.9898 + idh * 0.0137) * 43758.5453, u = x - Math.floor(x);
        let r = u * total;
        for (const [k, v] of entries) { if (r < v) return k; r -= v; }
        return entries[0][0];
    },

    // 基本の環境音（track）に重ねる音の名前（天気を優先。なければ、夜の音。なければ null）
    ambienceOverlayChoose(track) {
        const def = this.weatherDef();
        if (!def || !track || track === 'cave') return null;
        const indoor = this.bgmMapType === 'indoor' || !!this.envIndoor;
        if (indoor && !def.indoorTracks?.includes(track)) return null;
        const w = this.weatherHere(track);
        const wx = def.overlays?.[indoor ? 'indoor' : 'open']?.[w];
        if (wx) return wx;
        return !indoor && this.clockPhase() === 'night' ? (def.night?.[track] ?? null) : null;
    }
};
