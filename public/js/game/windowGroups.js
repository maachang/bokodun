// 建物のグループ化（窓の制御用）。同じ種類の建物のマスで、上下左右につながったかたまりを、1 つの建物（グループ）とする。
//   同じ建物の窓は、すべて同じ扉（営業時間）に結びつく＝そろって灯る・暗くなる（ユーザー指示 2026-11-30「グループ化して、単純に光らせる・光らせない」）。
//   窓の宣言は、ambience.json の weather.life.windowKinds（建物の種類ごと）。マスの座標は、マップの layout の (列 c, 行 r)。links のキーは "列,行"。
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// 窓を持つ建物（kind が parts か painted）の、つながったマスのかたまりを求める。{ groups: [{ name, tiles: [[c, r], ...] }], groupOf: Map('c,r' → グループの番号) }
export function buildingGroups(mapData, kinds) {
    const lay = mapData?.layout ?? [], leg = mapData?.legend ?? {};
    const nameAt = (c, r) => leg[lay[r]?.[c]];
    const isWin = (n) => ['parts', 'painted'].includes(kinds?.[n]?.kind);
    const groups = [], groupOf = new Map();
    for (let r = 0; r < lay.length; r++) for (let c = 0; c < lay[r].length; c++) {
        const n = nameAt(c, r);
        if (!isWin(n) || groupOf.has(`${c},${r}`)) continue;
        const g = { name: n, tiles: [] }, stack = [[c, r]], id = groups.length;
        groupOf.set(`${c},${r}`, id);
        while (stack.length) {
            const [cc, rr] = stack.pop(); g.tiles.push([cc, rr]);
            for (const [dx, dz] of SIDES) {
                const k = `${cc + dx},${rr + dz}`;
                if (nameAt(cc + dx, rr + dz) === n && !groupOf.has(k)) { groupOf.set(k, id); stack.push([cc + dx, rr + dz]); }
            }
        }
        groups.push(g);
    }
    return { groups, groupOf };
}

// 酒場・宿屋の行き先か（city_inn・town_pub・village_pub・slum_bar など）
export const isPubLink = (link) => /(^|_)(pub|inn|bar)(_|$)/.test(link?.nextMap ?? '');

// グループごとの、扉の行き先（営業時間のある扉）。扉のマスが、建物のマスに隣り合う（斜めも含む）か、建物の中にあるとき、その建物の扉。なければ null
//   hoursOf(link): その行き先に営業時間があれば、その値（なければ null）。pubOf(link): 酒場・宿屋の行き先か
export function groupLinks(groups, links, hoursOf, pubOf = () => false) {
    const out = groups.map(() => ({ link: null, pub: false }));
    for (const [key, link] of Object.entries(links ?? {})) {
        if (!link?.nextMap) continue;
        const [lc, lr] = key.split(',').map(Number), hours = hoursOf(link), pub = pubOf(link);
        if (!hours && !pub) continue;
        groups.forEach((g, i) => {
            const d = Math.min(...g.tiles.map(([c, r]) => Math.max(Math.abs(c - lc), Math.abs(r - lr))));
            if (d > 1) return;
            if (hours && !out[i].link) out[i].link = link;
            if (pub) out[i].pub = true;
        });
    }
    return out;
}
