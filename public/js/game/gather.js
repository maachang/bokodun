// 採取ポイント: 外の世界のマップで、すでにある草・花・シダ・木・岩・サボテンなどの物体の上に、「ここで素材が取れる」目印を重ねる。
//   GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/drop-list.md 5 章（ユーザー決定 2026-12-08「既存の植物・岩に重ねる」「少なめ（1 メッシュに 3〜6 か所）」）。
//   マップのデータは変えない。マップを開くとき、マップ ID から決まる乱数（毎回同じ）で、物体と床の文字から、地域に合う素材を決める。
//   Eキーで取る（1〜3 個）。取ったら目印が消え、ゲーム内の 2〜3 日（2880〜4320 分）で復活する。数値・割り当てはすべて草案・仮。
import * as THREE from '/js/three.module.js';

export const GATHER_PER_MESH = [3, 6];   // 1 メッシュ（マップ）あたりの採取ポイントの数〔仮〕
export const GATHER_PER_MESH_BY_MAP = { w_02_10: [8, 12], w_02_11: [8, 12] };   // 火山地帯（3-11・3-12）は、素材の依頼が多いので、多めにする〔草案・仮。2026-12-13〕
export const GATHER_SPACING = 8;   // 採取ポイント同士の最小の間隔（マス）〔仮〕
export const GATHER_RESPAWN = [2880, 4320];   // 復活までのゲーム内の分（2〜3 日）〔仮〕
export const GATHER_COUNT = [1, 3];   // 1 回で取れる個数〔仮〕
const GATHER_REACH = 1.8;   // E で取れる距離（物体の縁から。立ち木・岩壁は大きいので、中心からこの距離 + 物体の半径）

// 物体（objects.json の ID）× 床の文字（s 雪・u ツンドラ・r 岩・i 氷・g 草・f 森の床・d 砂・w 湿地・m 山）→ 取れる素材［素材 ID, 重み］
//   2 つめ以降のルールは、同じ物体でも床が違えば別の素材。床を null にすると、どの床でも。〔仮〕
const MEADOW = ['meadow_grass', 'weed_flower', 'roadside_flowers', 'bush_flower', 'path_flower', 'lavender_flower'];
// マカヒキ島（K。3×3 メッシュ）。このマップの ID の草・木には、島だけの素材（和の薬草・古い苔）が取れる。共通のルールより先に当てる〔仮。2026-12-11〕
export const K_ISLAND_MAPS = ['w_12_02', 'w_12_03', 'w_12_04', 'w_13_02', 'w_13_03', 'w_13_04', 'w_14_02', 'w_14_03', 'w_14_04'];
export const GATHER_RULES = [
    { maps: K_ISLAND_MAPS, objs: MEADOW, floors: 'g', mats: [['wa_herb', 3], ['antidote_grass', 1], ['wild_strawberry', 1]] },   // K 島の草原
    { maps: K_ISLAND_MAPS, objs: [...MEADOW, 'fern', 'great_tree_a', 'great_tree_b'], floors: 'f', mats: [['old_moss', 2], ['wa_herb', 2], ['forest_mushroom', 2]] },   // K 島の森（遺跡の近く）
    { objs: MEADOW, floors: 'g', mats: [['antidote_grass', 3], ['wild_strawberry', 2], ['aroma_herb', 1]] },   // 草原
    { objs: MEADOW, floors: 'f', mats: [['forest_mushroom', 3], ['antidote_grass', 1]] },
    { objs: ['fern'], floors: 'f', mats: [['forest_mushroom', 3], ['jungle_moss', 2]] },   // 樹海
    { objs: ['great_tree_a', 'great_tree_b'], floors: 'f', mats: [['magic_branch', 2], ['tree_sap', 3]] },
    { objs: ['highland_weed', 'highland_grass'], floors: 'mr', mats: [['mountain_herb', 3], ['copper_ore', 1]] },   // 山地・高原
    { objs: ['highland_weed', 'highland_grass'], floors: 'gu', mats: [['aroma_herb', 3], ['rock_salt', 2]] },
    { objs: ['highland_weed', 'highland_grass', 'snow_grass', 'snow_dry_grass'], floors: 'si', mats: [['snow_flower', 3], ['cold_mushroom', 2], ['ice_crystal', 1]] },   // 極寒・雪原
    { objs: ['snow_flower', 'snow_moss', 'snow_grass', 'snow_dry_grass'], floors: 'ur', mats: [['snow_flower', 3], ['cold_mushroom', 3]] },
    { objs: ['cliff_volcanic_wall'], floors: null, pref: 4, mats: [['lava_rock', 3], ['sulfur', 3], ['flame_stone', 1]] },   // 火山地帯（3-11・3-12。黒い火山岩の壁。火炎石は、まれ〔仮。2026-12-11〕）
    { objs: ['cliff_rock_wall'], floors: null, mats: [['iron_ore', 3], ['copper_ore', 3], ['magic_crystal_raw', 1], ['mithril_ore_raw', 1]] },   // 岩山（ミスリルは、まれ〔仮〕）
    { objs: ['cactus', 'succulent'], floors: 'dm', mats: [['cactus_pulp', 1]] },   // 砂漠
    { objs: ['arid_grass', 'dead_tree'], floors: 'd', mats: [['desert_salt', 3], ['amber', 1]] },
    { objs: ['arid_grass'], floors: 'mrg', mats: [['rock_salt', 3], ['aroma_herb', 2]] },   // 乾燥地帯
    { objs: ['marsh_grass', 'marsh_weed'], floors: 'wf', mats: [['poison_herb', 3], ['swamp_mushroom', 3], ['peat', 2]] },   // 湿地
    { objs: ['cattail_cluster', 'cattail_single'], floors: null, mats: [['water_grass', 3], ['clear_water', 2]] },   // 水辺
    { objs: ['palm', 'tropical_tree'], floors: null, mats: [['palm_fruit', 1]] },   // 南国
    { objs: ['seashell_drift'], floors: 'w', mats: [['seashell', 4], ['pearl_shell', 1]] },   // 浜辺の貝殻（真珠貝は、まれ〔仮。2026-12-12〕）
    { objs: ['clam_drift'], floors: 'w', mats: [['seashell', 4], ['pearl_shell', 1]] },   // 浜辺の二枚貝（貝殻と同じ〔仮。2026-12-12〕）
    { objs: ['coral_drift'], floors: 'w', mats: [['coral_piece', 4], ['pearl_shell', 1]] },   // 浜辺の珊瑚のかけら〔仮〕
    { objs: ['bamboo'], floors: null, mats: [['bamboo', 1]] },   // マカヒキ島の竹やぶ〔仮〕
];

// マップ ID と座標から決まる乱数（毎回同じ。暗号用ではない）
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

// マップ mapData の採取ポイントを決める（外の世界 w_* だけ）。[{ r, c, mat, key }]。同じマップなら、毎回同じ
export function pickGatherPoints(mapData) {
    if (!/^w_\d+_\d+$/.test(mapData.id ?? '') || !mapData.floorLayer) return [];
    const byObj = {};
    for (const rule of GATHER_RULES) for (const o of rule.objs) (byObj[o] ??= []).push(rule);
    const cand = [];
    mapData.layout.forEach((row, r) => { for (let c = 0; c < row.length; c++) {   // 行は、読み込み後は文字列・生のデータでは配列（どちらも添字で読める）
        const name = mapData.legend?.[String(row[c])];
        const rules = name && byObj[name];
        if (!rules) continue;
        const fl = mapData.floorLayer[r]?.[c];
        const rule = rules.find((x) => (!x.maps || x.maps.includes(mapData.id)) && (x.floors === null || x.floors.includes(fl)));
        if (rule) cand.push({ r, c, rule });
    } });
    const rnd = rng(hash(mapData.id));
    const per = GATHER_PER_MESH_BY_MAP[mapData.id] ?? GATHER_PER_MESH;
    const want = per[0] + Math.floor(rnd() * (per[1] - per[0] + 1));
    // 選ぶ順: 候補の多いルール（草原の草など）ばかりにならないよう、候補数の平方根で割り引く（岩・砂漠・湿地なども、出やすくする。数値は仮）
    const size = new Map(); for (const k of cand) size.set(k.rule, (size.get(k.rule) ?? 0) + 1);
    for (const k of cand) k.key = -Math.log(1 - rnd()) * Math.sqrt(size.get(k.rule)) / (k.rule.pref ?? 1);   // pref: 優先（火山の壁は、周りの草花より先に選ぶ〔仮〕）
    cand.sort((x, y) => x.key - y.key);
    const out = [];
    for (const k of cand) {
        if (out.length >= want) break;
        if (out.some((p) => Math.hypot(p.r - k.r, p.c - k.c) < GATHER_SPACING)) continue;
        const total = k.rule.mats.reduce((s, m) => s + m[1], 0);
        let x = rnd() * total, mat = k.rule.mats[0][0];
        for (const [id, w] of k.rule.mats) { if ((x -= w) < 0) { mat = id; break; } }
        out.push({ r: k.r, c: k.c, mat, key: `${k.r},${k.c}` });
    }
    return out;
}

export const gatherMethods = {
    // マップを開いたとき: 採取ポイントの目印（素材の小さな絵・ひし形・光の輪）を置く。取ったあと復活していないものは、置かない
    spawnGatherPoints(mapData, tileSize) {
        this.gatherPoints = [];
        const taken = this.gatherTaken?.[mapData.id] ?? {};
        const tex = this.dropMarkTextures();
        for (const p of pickGatherPoints(mapData)) {
            const wx = p.c * tileSize + tileSize / 2, wz = p.r * tileSize + tileSize / 2;
            const y = this.heightLevelAtTile(p.r, p.c) * this.heightStep;
            const g = new THREE.Group();
            const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dropTexture(p.mat), alphaTest: 0.05 }));
            icon.scale.set(0.55, 0.55, 1);
            const diamond = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.diamond, color: 0x86efac, transparent: true, depthWrite: false }));   // 採取ポイントは、緑（ドロップの黄色と区別）
            const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: this.getGlowTexture(), color: 0x86efac, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
            halo.rotation.x = -Math.PI / 2; halo.position.y = 0.05;
            g.add(icon, diamond, halo);
            g.position.set(wx, y, wz);
            this.scene.add(g);
            const pt = { ...p, mapId: mapData.id, x: wx, z: wz, y, g, icon, diamond, halo, t: Math.random() * 6 };
            pt.g.visible = !(taken[p.key] > this.gameMinutes());
            this.gatherPoints.push(pt);
        }
    },

    // 毎フレーム: ゆれ・復活
    updateGather(dt) {
        const L = this.gatherPoints;
        if (!L?.length) return;
        const now = this.gameMinutes();
        for (const p of L) {
            if (!p.g.visible) { if (!(this.gatherTaken?.[p.mapId]?.[p.key] > now)) p.g.visible = true; continue; }
            p.t += dt;
            p.icon.position.y = 1.2 + Math.sin(p.t * 3) * 0.06;
            p.diamond.position.y = 1.9 + Math.sin(p.t * 3) * 0.06;
            p.diamond.scale.set(Math.max(0.04, Math.abs(Math.cos(p.t * Math.PI * 2))) * 0.28, 0.38, 1);
            p.halo.material.opacity = 0.35 + 0.15 * Math.sin(p.t * 2.5);
        }
    },

    // Eキー: 近くの採取ポイントで素材を取る。取れたら true
    tryGather() {
        let best = null, bd = GATHER_REACH;
        for (const p of this.gatherPoints ?? []) {
            if (!p.g.visible) continue;
            const d = Math.hypot(this.player.x - p.x, this.player.z - p.z);
            if (d <= bd && Math.abs(p.y - (this.player.floorY ?? p.y)) < 1.5) { best = p; bd = d; }
        }
        if (!best) return false;
        const [lo, hi] = GATHER_COUNT, n = lo + Math.floor(Math.random() * (hi - lo + 1)) + (this.highPerk?.('explorer', 'gather') ?? 0);   // 探検家は 1 個多い（js/game/highJobs.js）
        this.addItem(best.mat, n);
        this.addPopup?.(`採取: ${this.items?.[best.mat]?.name ?? best.mat}${n > 1 ? ` ×${n}` : ''}`, '#86efac');
        const [r0, r1] = GATHER_RESPAWN;
        ((this.gatherTaken ??= {})[best.mapId] ??= {})[best.key] = this.gameMinutes() + r0 + Math.floor(Math.random() * (r1 - r0 + 1));
        best.g.visible = false;
        return true;
    }
};
