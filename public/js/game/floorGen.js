// 入るたびに作り直すダンジョンの階を、乱数で作る（制御できるランダム。docs/places-ledger-spec.md 8 章「特徴つきの生成」）。画面に依存しない（テストから、そのまま呼べる）。
//   型: maze（迷路）・trap（罠の回廊）・hall（広間）・dark（暗闇）。決まっているのは型と割合。広さ・数・密度は、すべて草案・仮（下の KINDS）
//   作るのは、手書きのマップ（public/data/maps/*.json）と同じ形。壁は '1'・床は '0'（罠の描画が、壁を '1' で見分けるため）
//   守ること: 必ず通れる。よけられない罠（HARD）を 1 つも踏まずに、入口から、次の階段と、全部の宝箱へ行ける（checkFloor で確かめ、だめなら作り直す）

const DIRS = [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']];
// 置く物の文字 → 物体（objects.json）。敵の文字は、a から順に割り当てる
export const TILES = {
    '1': 'brick_wall', '<': 'stairs_stone_up', '>': 'stairs_stone_down', T: 'cave_torch',
    W: 'treasure_chest_wood', U: 'treasure_chest_copper', I: 'treasure_chest_iron', S: 'treasure_chest_silver', G: 'treasure_chest_gold', B: 'treasure_chest_black', R: 'treasure_chest_rainbow',
    '^': 'spike_trap', '%': 'electric_barrier', '!': 'pop_crumbling_floor', '*': 'wall_dart_trap',            // HARD: 踏めば、ほぼ必ず受ける（崩れる床は、走れない人もいるので、こちらに入れる。矢は、すぐ横の壁から飛ぶ）
    O: 'deep_trap_pit', P: 'deep_trap_gas', N: 'deep_trap_needle', A: 'deep_trap_alarm', J: 'deep_trap_warp',   // HARD: 踏むと作動する罠（js/game/deepTraps.js）
    V: 'deep_trap_blow', K: 'deep_trap_rock',                                                                 // 吹き飛ばし（周期）・落石（通路を 8 秒ふさぐ）
    '|': 'pop_chomper', '+': 'fire_jet_trap', '=': 'rail_buzzsaw'                                              // 周期で動く。タイミングを見れば、無傷で通れる
};
export const HARD = new Set(['^', '%', '!', '*', 'O', 'P', 'N', 'A', 'J']);
const TIMED = '|+=VK';   // 待てば通れる罠
const CHEST_CHAR = { wood: 'W', copper: 'U', iron: 'I', silver: 'S', gold: 'G', black: 'B', rainbow: 'R' };
export const CHESTS = new Set(Object.values(CHEST_CHAR));

// 型ごとの形と数（草案・仮）。size: 1 辺のマス。lane: 通路に置く（よけられる）罠と数。floor: 部屋の床に置く罠と数。foes: 敵の数。dark: 明かりなしの視界（1 マス = 4）
export const KINDS = {
    maze: { label: '迷路', size: 35, wall: 6, foes: 9, chests: [2, 3], lane: { set: ['K'], n: 6 }, floor: { set: ['O', 'J'], n: 12 }, torches: 14 },
    trap: { label: '罠の回廊', size: 47, wall: 6, foes: 8, chests: [2, 3], lane: { set: ['|', '+', '=', '|', '+', '=', 'K'], n: 20 }, floor: { set: ['^', '%', '!', '*', 'O', 'P', 'N', 'A', 'J', 'V'], n: 32 }, torches: 16 },
    hall: { label: '広間', size: 45, wall: 7, foes: 14, turrets: 4, chests: [1, 2], lane: { set: [], n: 0 }, floor: { set: ['A', 'V', 'V'], n: 16 }, torches: 22 },
    dark: { label: '暗闇', size: 46, wall: 6, foes: 10, chests: [2, 3], lane: { set: [], n: 0 }, floor: { set: ['O', 'P', '^'], n: 20 }, torches: 0, dark: { near: 1, far: 14 } }
};

/** 種（seed）から、同じ並びの乱数を作る（同じ種なら、同じ階になる。調べ直し・テスト用） */
export function seeded(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const pick = (r, list) => list[Math.floor(r() * list.length)];
function shuffle(r, list) {
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    return list;
}
export function pickWeight(r, table) {
    const E = Object.entries(table);
    let v = r() * E.reduce((s, [, w]) => s + w, 0);
    for (const [k, w] of E) { if (v < w) return k; v -= w; }
    return E[E.length - 1][0];
}

const newGrid = (n) => ({ n, g: Array.from({ length: n }, () => Array(n).fill('1')), lanes: [] });   // lanes: 通路のマス（部屋でない所）
const at = (f, x, y) => f.g[y]?.[x] ?? '1';
function carve(f, x0, y0, x1, y1, lane = false) {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
        if (f.g[y][x] === '1' && lane) f.lanes.push([x, y]);
        f.g[y][x] = '0';
    }
}

// 迷路: 1 マス幅の通路。行き止まりの一部は、つないで輪にする（同じ道を戻るだけにしない）。広めの部屋を 4 つ
function digMaze(f, r) {
    const cells = Math.floor((f.n - 3) / 2), key = (x, y) => y * cells + x, px = (c) => 2 + c * 2;
    const seen = new Set([0]), stack = [[0, 0]];
    f.g[2][2] = '0';
    while (stack.length) {
        const [x, y] = stack[stack.length - 1];
        const next = DIRS.map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => a >= 0 && b >= 0 && a < cells && b < cells && !seen.has(key(a, b)));
        if (!next.length) { stack.pop(); continue; }
        const [a, b] = pick(r, next);
        seen.add(key(a, b)); stack.push([a, b]);
        carve(f, px(x), px(y), px(a), px(b));
    }
    for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) {
        const shut = DIRS.filter(([dx, dy]) => at(f, px(x) + dx, px(y) + dy) === '1');
        const inside = shut.filter(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < cells && y + dy < cells);
        if (shut.length === 3 && inside.length && r() < 0.4) { const [dx, dy] = pick(r, inside); f.g[px(y) + dy][px(x) + dx] = '0'; }
    }
    for (let i = 0; i < 4; i++) { const x = px(int(r, 1, cells - 4)), y = px(int(r, 1, cells - 4)); carve(f, x, y, x + 4, y + 4); }
    for (let y = 0; y < f.n; y++) for (let x = 0; x < f.n; x++) if (at(f, x, y) === '0' && laneAxis(f, x, y)) f.lanes.push([x, y]);
}

// 部屋と通路: div×div の区画に 1 部屋ずつ。となりの部屋どうしを、曲がる通路（1 マス幅）でつなぐ。全部の部屋がつながったあと、loops 本だけ余分に足す
function digRooms(f, r, { div, min, max, loops }) {
    const step = Math.floor((f.n - 2) / div), rooms = [];
    for (let j = 0; j < div; j++) for (let i = 0; i < div; i++) {
        const top = step - 4, w = Math.min(top, int(r, min, max)), h = Math.min(top, int(r, min, max));
        const x0 = i * step + 2 + int(r, 0, step - 3 - w), y0 = j * step + 2 + int(r, 0, step - 3 - h);
        rooms.push({ i, j, x0, y0, x1: x0 + w - 1, y1: y0 + h - 1 });
    }
    rooms.forEach((m) => carve(f, m.x0, m.y0, m.x1, m.y1));
    const room = (i, j) => (i >= 0 && j >= 0 && i < div && j < div ? rooms[j * div + i] : null);
    const join = (a, b) => {
        if (a.i > b.i || a.j > b.j) [a, b] = [b, a];
        if (a.j === b.j) {   // 横どうし: 区画の境の列で曲がる
            const ya = int(r, a.y0, a.y1), yb = int(r, b.y0, b.y1), mid = b.i * step;
            carve(f, a.x1 + 1, ya, mid, ya, true); carve(f, mid, ya, mid, yb, true); carve(f, mid, yb, b.x0 - 1, yb, true);
        } else {
            const xa = int(r, a.x0, a.x1), xb = int(r, b.x0, b.x1), mid = b.j * step;
            carve(f, xa, a.y1 + 1, xa, mid, true); carve(f, xa, mid, xb, mid, true); carve(f, xb, mid, xb, b.y0 - 1, true);
        }
    };
    const joined = new Set(), id = (a, b) => [rooms.indexOf(a), rooms.indexOf(b)].sort((x, y) => x - y).join();
    const seen = new Set([rooms[0]]), stack = [rooms[0]];
    while (stack.length) {
        const a = stack[stack.length - 1], next = DIRS.map(([dx, dy]) => room(a.i + dx, a.j + dy)).filter((b) => b && !seen.has(b));
        if (!next.length) { stack.pop(); continue; }
        const b = pick(r, next);
        seen.add(b); stack.push(b); joined.add(id(a, b)); join(a, b);
    }
    const extra = shuffle(r, rooms.flatMap((a) => [room(a.i + 1, a.j), room(a.i, a.j + 1)].filter((b) => b && !joined.has(id(a, b))).map((b) => [a, b])));
    extra.slice(0, loops).forEach(([a, b]) => join(a, b));
}

// 広間: 端から端まで見渡せる 1 つの広い空間。太い柱の列と、間を仕切る長い壁
function digHall(f, r) {
    carve(f, 2, 2, f.n - 3, f.n - 3);
    for (let y = 7; y < f.n - 8; y += 7) for (let x = 7; x < f.n - 8; x += 7) {
        if (r() < 0.8) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) f.g[y + dy][x + dx] = '1';
    }
    for (let i = 0; i < 5; i++) {
        const len = int(r, 8, 14), a = int(r, 5, f.n - 6 - len), b = int(r, 5, f.n - 6), flat = r() < 0.5;
        for (let k = 0; k < len; k++) { if (flat) f.g[b][a + k] = '1'; else f.g[a + k][b] = '1'; }
    }
}

// 通路のマスの向き: 'x'（東西へ抜ける）・'z'（南北へ抜ける）・null（曲がり角・分かれ道・部屋）
function laneAxis(f, x, y) {
    const [n, e, s, w] = DIRS.map(([dx, dy]) => at(f, x + dx, y + dy) !== '1');
    if (e && w && !n && !s) return 'x';
    return n && s && !e && !w ? 'z' : null;
}

/** (x, y) から歩いて行ける所までの歩数。block の文字のマスは通らない。Map（"x,y" → 歩数） */
export function walkFrom(layout, x, y, block = HARD) {
    const dist = new Map([[`${x},${y}`, 0]]), queue = [[x, y]];
    for (let i = 0; i < queue.length; i++) {
        const [cx, cy] = queue[i], d = dist.get(`${cx},${cy}`) + 1;
        for (const [dx, dy] of DIRS) {
            const nx = cx + dx, ny = cy + dy, ch = layout[ny]?.[nx], k = `${nx},${ny}`;
            if (ch === undefined || ch === '1' || '<>'.includes(ch) || block.has(ch) || dist.has(k)) continue;
            dist.set(k, d); queue.push([nx, ny]);
        }
    }
    return dist;
}

// 階段・扉を置ける所: 1 方向だけが床の、壁のくぼみ。{ x, y: 階段, fx, fy: その前の床, sx, sy: 出てくる位置, angle: 階段を背にする向き }
function alcoves(f) {
    const lane = new Set(f.lanes.map(String)), out = [];
    for (let y = 1; y < f.n - 1; y++) for (let x = 1; x < f.n - 1; x++) {
        if (at(f, x, y) !== '1') continue;
        const open = DIRS.filter(([dx, dy]) => at(f, x + dx, y + dy) !== '1');
        if (open.length !== 1) continue;
        const [dx, dy] = open[0], fx = x + dx, fy = y + dy, deep = at(f, fx + dx, fy + dy) === '0';
        out.push({ x, y, fx, fy, sx: deep ? fx + dx : fx, sy: deep ? fy + dy : fy, angle: Math.atan2(-dx, -dy), room: !lane.has(`${fx},${fy}`) });
    }
    return out.some((a) => a.room) ? out.filter((a) => a.room) : out;
}

// 入口と、次の階段を、遠く離して決める
function placeEnds(f, r) {
    const spots = alcoves(f);
    if (spots.length < 2) return null;
    const from = (a) => { const d = walkFrom(f.g, a.fx, a.fy); return spots.map((s) => ({ s, d: d.get(`${s.fx},${s.fy}`) ?? -1 })).sort((p, q) => q.d - p.d); };
    const start = from(pick(r, spots))[0].s, far = from(start), goals = far.filter((p) => p.d >= far[0].d * 0.8 && p.d > 12 && Math.abs(p.s.x - start.x) + Math.abs(p.s.y - start.y) > 3);
    return goals.length ? { start, goal: pick(r, goals).s } : null;
}

const near = (a, x, y, d) => Math.max(Math.abs(a.fx - x), Math.abs(a.fy - y)) <= d;

function placeChests(f, r, ends, count, table) {
    const dist = walkFrom(f.g, ends.start.fx, ends.start.fy), lane = new Set(f.lanes.map(String)), out = [];
    const ways = (x, y) => DIRS.filter(([dx, dy]) => at(f, x + dx, y + dy) !== '1').length;
    const spots = shuffle(r, [...dist.keys()].map((k) => k.split(',').map(Number)).filter(([x, y]) => dist.get(`${x},${y}`) > 8 && !near(ends.goal, x, y, 2) && !near(ends.start, x, y, 3)));
    const good = spots.filter(([x, y]) => ways(x, y) === 1 || (ways(x, y) === 2 && !laneAxis(f, x, y) && !lane.has(`${x},${y}`)));   // 行き止まり・部屋の角（通り道をふさがない）
    for (const [x, y] of good) {
        if (out.length >= count) break;
        if (out.some((c) => Math.abs(c.x - x) + Math.abs(c.y - y) < 8)) continue;
        f.g[y][x] = CHEST_CHAR[pickWeight(r, table)]; out.push({ x, y });
    }
    return out;
}

function placeTraps(f, r, ends, chests, K) {
    const free = (x, y) => at(f, x, y) === '0' && !near(ends.start, x, y, 2) && !near(ends.goal, x, y, 1);
    const clear = (x, y) => DIRS.every(([dx, dy]) => !HARD.has(at(f, x + dx, y + dy)) && !TIMED.includes(at(f, x + dx, y + dy)));   // 罠は、続けて並べない（1 つごとに、待つ所がある）
    let n = 0;
    for (const [x, y] of shuffle(r, [...f.lanes])) {
        if (n >= K.lane.n) break;
        if (free(x, y) && laneAxis(f, x, y) && clear(x, y)) { f.g[y][x] = pick(r, K.lane.set); n++; }
    }
    const reach = () => { const d = walkFrom(f.g, ends.start.fx, ends.start.fy); return [{ x: ends.goal.fx, y: ends.goal.fy }, ...chests].every((c) => d.has(`${c.x},${c.y}`)); };
    const cells = [];
    for (let y = 1; y < f.n - 1; y++) for (let x = 1; x < f.n - 1; x++) if (free(x, y)) cells.push([x, y]);
    n = 0;
    for (const [x, y] of shuffle(r, cells)) {
        if (n >= K.floor.n) break;
        if (!free(x, y)) continue;
        const wall = DIRS.some(([dx, dy]) => at(f, x + dx, y + dy) === '1');
        f.g[y][x] = pick(r, K.floor.set.filter((c) => c !== '*' || wall));   // 矢の罠は、壁の横だけ（壁の穴から飛ぶ）
        if (reach()) n++; else f.g[y][x] = '0';   // これを踏まないと進めなくなるなら、置かない
    }
}

function placeTorches(f, r, ends, K) {
    const walls = (x, y) => DIRS.filter(([dx, dy]) => at(f, x + dx, y + dy) === '1').length, lane = new Set(f.lanes.map(String)), put = [];
    const cells = [];
    for (let y = 1; y < f.n - 1; y++) for (let x = 1; x < f.n - 1; x++) if (at(f, x, y) === '0' && walls(x, y) >= 1 && !(x === ends.start.sx && y === ends.start.sy) && !(x === ends.goal.sx && y === ends.goal.sy)) cells.push([x, y]);
    const beside = (a) => cells.find(([x, y]) => near(a, x, y, 2) && !(x === a.fx && y === a.fy) && !lane.has(`${x},${y}`));
    for (const c of [beside(ends.start), beside(ends.goal)]) if (c) { f.g[c[1]][c[0]] = 'T'; put.push(c); }   // 入口と階段のそばには、必ず 1 本（暗い階でも、目印になる）
    for (const [x, y] of shuffle(r, cells)) {
        if (put.length >= K.torches) break;
        if (at(f, x, y) !== '0' || put.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) < 6)) continue;
        f.g[y][x] = 'T'; put.push([x, y]);
    }
}

// 敵: 大きい敵（wide）は、まわり 1 マスも床の所だけ（狭い通路に、体が埋まらない）。入口と、階段の前には置かない
function placeFoes(f, r, ends, K, kind, band) {
    const chars = {}, char = (id) => (chars[id] ??= String.fromCharCode(97 + Object.keys(chars).length));
    const open = (x, y) => [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => at(f, x + dx, y + dy) !== '1'));
    const cells = [], put = [];
    for (let y = 1; y < f.n - 1; y++) for (let x = 1; x < f.n - 1; x++) if (at(f, x, y) === '0' && !near(ends.start, x, y, 6) && !near(ends.goal, x, y, 2)) cells.push([x, y]);
    const place = (n, gap, listOf) => {
        let k = 0;
        for (const [x, y] of shuffle(r, cells)) {
            if (k >= n) break;
            if (at(f, x, y) !== '0' || put.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) < gap)) continue;
            f.g[y][x] = char(pick(r, listOf(x, y))); put.push([x, y]); k++;
        }
    };
    place(K.turrets ?? 0, 9, () => band.turret);
    place(K.foes, 4, (x, y) => (kind === 'dark' ? band.dark : open(x, y) ? [...band.wide, ...band.slim] : band.slim));
    return { enemies: Object.fromEntries(Object.entries(chars).map(([id, c]) => [c, id])), foes: put };
}

// 落とし穴で落ちてきたとき・転送の罠で出る所: 階段へ行ける、何もない床。敵・罠・両端から離す
function pickSpots(f, r, ends, foes, n) {
    const d = walkFrom(f.g, ends.start.fx, ends.start.fy), out = [];
    const quiet = (x, y) => [-1, 0, 1].every((b) => [-1, 0, 1].every((a) => '01T'.includes(at(f, x + a, y + b)))) && !foes.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) < 5);
    for (const [x, y] of shuffle(r, [...d.keys()].map((k) => k.split(',').map(Number)))) {
        if (out.length >= n) break;
        if (at(f, x, y) !== '0' || near(ends.start, x, y, 4) || near(ends.goal, x, y, 4) || !quiet(x, y) || out.some((s) => Math.abs(s.x - x) + Math.abs(s.z - y) < 5)) continue;
        out.push({ x, z: y, angle: r() * Math.PI * 2 });
    }
    return out;
}

/** 作った階の点検。問題の一覧（空なら合格） */
export function checkFloor(map) {
    const bad = [], L = map.layout, d = walkFrom(L, map.spawn.x, map.spawn.z);
    const beside = (x, y) => DIRS.some(([dx, dy]) => d.has(`${x + dx},${y + dy}`));
    L.forEach((row, y) => [...row].forEach((ch, x) => {
        if ('<>'.includes(ch) && !beside(x, y)) bad.push(`階段・扉へ行けない ${x},${y}`);
        if (CHESTS.has(ch) && !d.has(`${x},${y}`)) bad.push(`宝箱へ行けない ${x},${y}`);
        if ((x === 0 || y === 0 || x === row.length - 1 || y === L.length - 1) && ch !== '1') bad.push(`外周に穴 ${x},${y}`);
    }));
    if (L.join('').match(/</g)?.length !== 1 || L.join('').match(/>/g)?.length !== 1) bad.push('入口・出口の数');
    return bad;
}

function tryFloor(r, kind, o) {
    const K = KINDS[kind], f = newGrid(K.size);
    if (kind === 'maze') digMaze(f, r);
    else if (kind === 'hall') digHall(f, r);
    else digRooms(f, r, kind === 'trap' ? { div: 3, min: 4, max: 6, loops: 1 } : { div: 4, min: 4, max: 7, loops: 3 });
    const ends = placeEnds(f, r);
    if (!ends) return null;
    f.g[ends.start.y][ends.start.x] = '<';
    f.g[ends.goal.y][ends.goal.x] = '>';
    const chests = placeChests(f, r, ends, int(r, ...K.chests), o.band.chests);
    if (!chests.length) return null;
    placeTraps(f, r, ends, chests, K);
    placeTorches(f, r, ends, K);
    const { enemies, foes } = placeFoes(f, r, ends, K, kind, o.band), spots = pickSpots(f, r, ends, foes, 6);
    if (spots.length < 2) return null;
    const pos = (a) => ({ x: a.sx, z: a.sy, angle: a.angle });
    const map = {
        id: o.id, name: o.name, type: 'indoor', tileSize: 4, wallHeight: K.wall, chestLoot: 'rank', spawn: pos(ends.start), enemies, legend: { ...TILES },
        environment: { hasCeiling: true, footstep: 'stone', floorType: 'stone', ceilingTexture: 'brick', ambientLight: 0x6a6478, directionalLight: 0xb0a8c8, fogColor: 0x0c0a12, skyColor: 0x0c0a12, visibility: 0.7,   // 背景は、霧と同じ色（遠くの開口部が、黒い四角に見えないように）
            fogNear: 8, fogFar: kind === 'hall' ? 110 : 36, ...(K.dark && { darkness: K.dark }) },
        layout: f.g.map((row) => row.join('')), ...(o.band.enemyRank && { enemyRank: o.band.enemyRank }), generated: { kind }
    };
    map.links = { [`${ends.start.x},${ends.start.y}`]: { nextMap: o.up }, [`${ends.goal.x},${ends.goal.y}`]: { nextMap: o.down } };
    map.spawnFrom = { [o.down]: pos(ends.goal) };   // 下の階から上ってきたら、下り階段の前に出る
    Object.assign(map, { pitTo: o.down, fallSpot: spots[0], warpSpots: spots });
    return map;
}

/** 階を 1 つ作る。o: { id, name, kind?, kinds（型 → 割合）, band（敵・宝箱の表）, up, down（つながる階の ID） }。同じ seed なら、同じ階 */
export function generateFloor(seed, o) {
    const r = seeded(seed), kind = KINDS[o.kind] ? o.kind : pickWeight(r, o.kinds);
    for (let i = 0; i < 50; i++) {
        const map = tryFloor(r, kind, o);
        if (map && !checkFloor(map).length) { Object.assign(map.generated, { seed, tries: i + 1 }); return map; }
    }
    throw new Error(`階を作れない: ${o.id} ${kind} seed=${seed}`);
}
