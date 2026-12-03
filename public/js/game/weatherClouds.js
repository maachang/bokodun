// 雨雲（天気予報のような、島の上を流れる雲）。外のマップの天気は、その場所の真上の雲で決まる（ユーザー指示 2026-12-03）。
//   雲は、番号 i ごとに、決まった周期（寿命）で、生まれては消える。生まれる場所・種類・大きさは、（番号, 何代目か）から決まる乱数（同じ時刻なら、いつも同じ配置）。
//   風で、一定の向きにゆっくり流れ、寿命の半ばで島の上の決めた点を通る。強さは、寿命の中で、育って、消える（sin）。
//   種類: L（小雨雲・広くて弱い）・H（雨雲）・S（積乱雲・せまくて強い。嵐になる）。数値は、ambience.json の weather.clouds（草案・仮）。
//   純粋な関数だけ（ゲームの状態を持たない）。
function hash(a, b) {   // 整数 2 つから、0〜1 の乱数（同じ入力なら、いつも同じ）
    let h = (Math.imul(a | 0, 0x9E3779B1) ^ Math.imul((b | 0) + 0x7F4A7C15, 0x85EBCA6B)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D) >>> 0; h = Math.imul(h ^ (h >>> 12), 0x297A2D39) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const lerp = (a, b, t) => a + (b - a) * t;

// 雲 i の、時刻 tMin（ゲーム内の分）の状態 { x, y, r, s0, type }（出ていない・消えているときは null）
export function cloudAt(i, tMin, c) {
    const life = lerp(c.lifeHours[0], c.lifeHours[1], hash(i, 1)) * 60;
    const u = tMin + hash(i, 2) * life, gen = Math.floor(u / life), age = u - gen * life;
    const k = (n) => hash(i * 7 + n, gen);
    const roll = k(1) * c.types.reduce((a, t) => a + t.weight, 0);
    let acc = 0, type = c.types[c.types.length - 1];
    for (const t of c.types) { acc += t.weight; if (roll < acc) { type = t; break; } }
    const env = Math.sin(Math.PI * age / life);
    const mid = [k(2) * c.world[0], k(3) * c.world[1]];
    const x = mid[0] + c.wind[0] * (age - life / 2), y = mid[1] + c.wind[1] * (age - life / 2);
    return { x, y, r: lerp(type.radius[0], type.radius[1], k(4)), s0: type.peak * env, type };
}

// 場所 (x, y)（島全体のマス座標）・時刻 tMin の天気の段階: 0 晴れ・1 小雨・2 大雨・3 嵐。bias は、その地域の雨のふり方（砂漠 0・ふつう 1・森や山は 1 より大きい）
export function cloudLevel(x, y, tMin, c, bias = 1) {
    let lv = 0;
    for (let i = 0; i < c.count; i++) {
        const cl = cloudAt(i, tMin, c), dx = x - cl.x, dy = y - cl.y;
        if (dx * dx + dy * dy >= cl.r * cl.r) continue;
        const s = cl.s0 * (1 - (dx * dx + dy * dy) / (cl.r * cl.r)) * bias;
        let n = 0;
        for (let j = 0; j < cl.type.levels.length; j++) if (s >= cl.type.levels[j]) n = j + 1;
        if (n > lv) lv = n;
    }
    return lv;
}
