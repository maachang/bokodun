// 時間による街の変化。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   ユーザー指示 2026-11-29: 夜は窓が灯り（街＝多く・町＝まばら・村＝酒場だけ・深夜は一部だけ）・営業時間外の店は扉が閉まる・街の人は夕方に減り夜は少し深夜は 0 人・屋台は夕方〜夜は提灯で明るく深夜は店じまい。
//   数値（時間帯・割合・営業時間）は ambience.json の weather.life（草案・仮）。屋外の街（settlement）だけ。生活の時間帯: dawn・day・evening・night・midnight。
import * as THREE from '/js/three.module.js';
import { windowRank } from '/js/game/mapVisuals.js';
import { lightAt } from '/js/game/timeLight.js';
import { buildingGroups, groupLinks, isPubLink } from '/js/game/windowGroups.js';

const hash = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const WARM = new THREE.Color('#ffd27a');   // 灯りの窓の色
// 壁のテクスチャ（64×64）に、絵で描いてある窓の位置（px。x, y, 幅, 高さ。左上が原点）。夜は、この上に、灯りの重ね板を置く
const PAINTED = { shopWall: [[15, 25, 34, 26]], innWall: [[12, 22, 16, 20], [36, 22, 16, 20]], shoji: [[4, 4, 56, 56]], brickWindow: [[18, 12, 28, 38]] };   // shoji（K の城の障子）: 夜は、中の灯りで、和紙が暖かく光る（営業時間なし。夜はずっと）
const GUARD = /guard|soldier|coachman/;    // 夜も立つ人（衛兵・馬車の御者）

export const lifeMethods = {
    lifeDef() { return this.ambDef?.weather?.life ?? null; },

    // 今の生活の時間帯（dawn・day・evening・night・midnight）
    lifePhase(hour = this.clockHour?.() ?? 12) {
        const ph = this.lifeDef()?.phases;
        if (!ph) return 'day';
        for (const [name, [a, b]] of Object.entries(ph)) if (hour >= a && hour < b) return name;
        return 'day';
    },

    // 今のマップの、街の大きさ（city・town・village）
    lifeSize(mapId = this.currentMapId ?? '') {
        for (const r of this.lifeDef()?.size ?? []) if (new RegExp(r.match).test(mapId)) return r.size;
        return 'village';
    },

    // 街の大きさごとの上書き（weather.life.sizeOverride。歓楽街 district は、夜も灯り・人が残る）。なければ base
    lifeOv(key, base) { return this.lifeDef()?.sizeOverride?.[this.lifeSize()]?.[key] ?? base; },

    // マップを作る前に呼ぶ: 街（建物・屋台のあるマップ）か。窓・屋台・人の時間の変化は、街だけ
    lifeReset(mapData) {
        const names = Object.values(mapData?.legend ?? {});
        this.lifeTown = mapData?.type === 'open' && !mapData?.environment?.indoor && names.some((n) => /_door$|_building$|_house$|^stall/.test(n));
        const tv = this.lifeDef()?.tavern;
        this.lifeTavern = !!tv && new RegExp(tv.match).test(mapData?.id ?? '');   // 酒場・宿屋の中（客が夜に増える）
        this.nightWindows = []; this.stallLamps = []; this.stallCells = []; this.npcsAway = []; this.streetLamps = []; this.indoorGlows = []; this.windowInst = []; this._lifeKey = null;
    },

    // 街灯を、大通り（石畳の道・広場）の脇に、決まった間隔で自動に並べる（街・町だけ。間隔は weather.life.lamps.spacing）。マップを作り終えたあとに呼ぶ
    lifeBuildLamps(mapData, tileSize) {
        if (this.lifeTavern) { this.lifeBuildIndoorGlows(mapData, tileSize); return; }
        const gap = this.lifeDef()?.lamps?.spacing?.[this.lifeSize(mapData.id)] ?? 0;
        if (!this.lifeTown || !gap) return;
        const leg = mapData.legend ?? {}, lay = mapData.layout, rows = lay.length, cols = lay[0].length;
        const nameAt = (c, r) => leg[lay[r]?.[c]];
        const road = (c, r) => /^(paved_road|plaza_stone)$/.test(nameAt(c, r) ?? '');
        const solid = (c, r) => { const d = this.objectDefinitions?.[nameAt(c, r)]; return !!d && (d.solid || d.type === 'block' || d.type === 'tree'); };
        const links = new Set(Object.keys(mapData.links ?? {}));
        const glow = this.getGlowTexture(), placed = [];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
            if (!road(c, r) || [...links].some((k) => { const [lc, lr] = k.split(',').map(Number); return Math.abs(lc - c) + Math.abs(lr - r) <= 1; })) continue;
            const side = [[0, -1], [1, 0], [0, 1], [-1, 0]].find(([dx, dz]) => solid(c + dx, r + dz));   // 建物・木の際（道の端）
            if (!side || placed.some(([pc, pr]) => Math.hypot(pc - c, pr - r) < gap)) continue;
            placed.push([c, r]);
            const x = c * tileSize + tileSize / 2 + side[0] * tileSize * 0.36, z = r * tileSize + tileSize / 2 + side[1] * tileSize * 0.36;
            const y = (this.heightLevelAtTile?.(r, c) ?? 0) * (this.heightStep || 1);
            const g = new THREE.Group();
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.5, 0.12), new THREE.MeshLambertMaterial({ color: 0x2a2a2e })); post.position.y = 1.25;
            const lm = new THREE.MeshBasicMaterial({ color: 0x5a4a30 });
            const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.36), lm); lantern.position.y = 2.7;
            const cap = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.5), new THREE.MeshLambertMaterial({ color: 0x2a2a2e })); cap.position.y = 2.98;
            const hm = new THREE.SpriteMaterial({ map: glow, color: new THREE.Color('#ffc060'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
            const halo = new THREE.Sprite(hm); halo.scale.set(3.2, 3.2, 1); halo.position.y = 2.7; halo.visible = false;
            const pm = new THREE.MeshBasicMaterial({ map: glow, color: new THREE.Color('#ffb050'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
            const pool = new THREE.Mesh(new THREE.PlaneGeometry(tileSize * 2.4, tileSize * 2.4), pm); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.06; pool.visible = false;
            g.add(post, lantern, cap, halo, pool); g.position.set(x, y, z);
            this.scene.add(g); this.streetLamps.push({ lm, hm, pm, halo, pool });
        }
    },

    // 酒場・宿屋の中の、壁灯・燭台・暖炉に、光の輪を置く（明るさは、updateLife が、時間帯で変える）
    lifeBuildIndoorGlows(mapData, tileSize) {
        const re = new RegExp(this.lifeDef().tavernLight.match), glow = this.getGlowTexture();
        const lay = mapData.layout, leg = mapData.legend ?? {};
        for (let r = 0; r < lay.length; r++) for (let c = 0; c < lay[0].length; c++) {
            if (!re.test(leg[lay[r][c]] ?? '')) continue;
            const x = c * tileSize + tileSize / 2, z = r * tileSize + tileSize / 2, y = (this.heightLevelAtTile?.(r, c) ?? 0) * (this.heightStep || 1);
            const hm = new THREE.SpriteMaterial({ map: glow, color: new THREE.Color('#ffb860'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
            const halo = new THREE.Sprite(hm); halo.scale.set(4.2, 4.2, 1); halo.position.set(x, y + 2.0, z);
            const pm = new THREE.MeshBasicMaterial({ map: glow, color: new THREE.Color('#ffa848'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
            const pool = new THREE.Mesh(new THREE.PlaneGeometry(tileSize * 2.4, tileSize * 2.4), pm); pool.rotation.x = -Math.PI / 2; pool.position.set(x, y + 0.06, z);
            this.scene.add(halo, pool); (this.indoorGlows ??= []).push({ hm, pm });
        }
    },

    // 酒場・宿屋に、夜に増えるお客と、街の外の扉の前に立つ人を足す（spawnNpcs が、いつもの NPC に続けて、置く）。置き場所は、歩ける空いたマス。lifeExtra: 何番目か・どの組か
    lifeExtraNpcs(mapData, tileSize) {
        const tv = this.lifeDef()?.tavern;
        if (!tv) return [];
        const out = [], taken = (x, z) => out.some((o) => o.x === x && o.z === z) || (mapData.npcs ?? []).some((n) => n.x === x && n.z === z);
        const free = (x, z) => x >= 0 && z >= 0 && z < mapData.layout.length && x < mapData.layout[0].length && !this.isInsideWall(x * tileSize + tileSize / 2, z * tileSize + tileSize / 2) && !taken(x, z);
        const links = Object.entries(mapData.links ?? {}).map(([k, l]) => ({ x: Number(k.split(',')[0]), z: Number(k.split(',')[1]), l }));
        if (this.lifeTavern) {   // 中: 出入口から離れた、空いたマス
            const staffRe = new RegExp(tv.staff), pool = (mapData.npcs ?? []).map((n) => n.id).filter((id) => !staffRe.test(id)), ids = pool.length ? pool : tv.pool;
            let idx = 0;
            for (let z = 2; z < mapData.layout.length - 1 && idx < 8; z++) for (let x = 1; x < mapData.layout[0].length - 1 && idx < 8; x++) {
                if (hash(x * 3 + 1, z * 5 + 2) > 0.22 || !free(x, z) || links.some((k) => Math.abs(k.x - x) + Math.abs(k.z - z) < 3)) continue;
                if (out.some((o) => Math.abs(o.x - x) + Math.abs(o.z - z) < 3)) continue;
                out.push({ id: ids[idx % ids.length], x, z, lifeExtra: { group: 'extra', idx: idx++ } });
            }
        } else if (this.lifeTown) {   // 外: 酒場・宿屋の扉の前
            const re = new RegExp(tv.match);
            let idx = 0;
            for (const k of links) {
                if (!re.test(k.l.nextMap ?? '') || !k.l.back) continue;
                let n = 0;
                for (const [dx, dz] of [[-1, 1], [1, 1], [0, 2], [-2, 1], [2, 1]]) {
                    if (n >= 3 || !free(k.l.back.x + dx, k.l.back.z + dz)) continue;
                    out.push({ id: tv.pool[(idx + n) % tv.pool.length], x: k.l.back.x + dx, z: k.l.back.z + dz, lifeExtra: { group: 'outside', idx: n } }); n++;
                }
                idx += 3;
            }
        }
        return out;
    },

    // 行き先の扉の営業時間（link: マップの links の 1 つ）。なければ null（いつも開いている）
    shopHours(link) {
        const key = `${link?.nextMap ?? ''}|${link?.params?.shopId ?? ''}`;
        for (const h of this.lifeDef()?.hours ?? []) if (new RegExp(h.match).test(key)) return h;
        return null;
    },

    // 今、この扉の店は、営業時間外か
    shopClosed(link) {
        const h = this.shopHours(link);
        if (!h || !this.lifeTown) return false;
        const hour = this.clockHour();
        return h.open <= h.close ? !(hour >= h.open && hour < h.close) : !(hour >= h.open || hour < h.close);
    },

    // 営業時間外の店の扉の近く（3.4 以内）にいる間、画面下の帯に出す文。なければ null
    closedDoorNotice() {
        if (!this.lifeTown) return null;
        for (const d of this.doors ?? []) {
            if (!d.link?.nextMap || Math.hypot(this.player.x - d.x, this.player.z - d.z) > 3.4 || !this.shopClosed(d.link)) continue;
            const h = this.shopHours(d.link);
            return `営業時間外です（${h.open}時〜${h.close}時）`;
        }
        return null;
    },

    // 建物の種類（legend の名前）の、窓の宣言（weather.life.windowKinds）。kind: parts（立体の窓ガラス）・painted（壁のテクスチャの絵の窓）・indoor（屋内から見る壁の窓）・none（窓として扱わない）。lit: house・shop・guild・temple・inn・always・outside
    windowKind(name) { return this.lifeDef()?.windowKinds?.[name]; },

    // 窓を登録する（mapVisuals の faceParts から。glass: 自ら光る窓ガラスの材質）
    lifeRegisterWindow(mesh, color, rank, name, x, z) {
        if (!this.nightWindows) return;
        const g = mesh.geometry.parameters;   // 窓ガラスの箱の大きさ
        this.nightWindows.push({ mat: { color: new THREE.Color(color) }, size: [g.width, g.height, g.depth], matrix: mesh.matrixWorld.clone(), base: new THREE.Color(color), rank, inn: this.windowKind(name)?.lit === 'inn', shop: ['shop', 'guild', 'temple'].includes(this.windowKind(name)?.lit), x, z, link: null });   // 宣言のない建物は、ふつうの家の窓として扱う（漏れは、テストが見つける）
    },

    // 屋内の壁の窓（wall_deco の wall_window_*）の窓ガラスを登録する（tilesStructure の wall_deco から）。屋内から見る窓: 夜は、外が暗い色になる（灯らない）
    lifeRegisterDecoGlass(face, glass) {
        if (!this.nightWindows) return;
        face.updateMatrixWorld(true);
        for (const g of glass) {
            const p = g.pmesh.geometry.parameters;
            this.nightWindows.push({ mat: { color: new THREE.Color(g.color) }, size: [p.width, p.height, p.depth], matrix: g.pmesh.matrixWorld.clone(), base: new THREE.Color(g.color), indoor: true, rank: 0, inn: false, shop: false, x: undefined, z: undefined, link: null });
            face.remove(g.pmesh);
        }
    },

    // 壁の画像の窓（ステンドグラス）を登録する（tilesStructure の wall_image から）。屋内から見る窓: 夜は、外が暗いので、暗くなる（絵は、見える程度に残す）
    lifeRegisterImageGlass(name, imgMat) {
        if (!this.nightWindows || this.windowKind(name)?.kind !== 'image') return;
        this.nightWindows.push({ mat: { color: new THREE.Color(0xffffff) }, base: new THREE.Color(0xffffff), direct: imgMat, indoor: true, rank: 0, inn: false, shop: false, x: undefined, z: undefined, link: null });
    },

    // 外の明るさ（時間帯。0.15〜1。屋内でも、外の時間で決まる）。窓の外が、明るいか暗いか
    lifeDaylight() {
        const keys = this.ambDef?.weather?.light?.keys;
        if (!keys?.length) return 1;
        const L = lightAt(keys, this.clockHour());
        return Math.min(1, Math.max(0.15, L.amb[0] * 0.3 + L.amb[1] * 0.6 + L.amb[2] * 0.1));
    },

    // 壁のテクスチャに絵で描いてある窓（shopWall・innWall）に、灯りの重ね板を足す（tilesStructure の block から）。外に向いた面ごと
    lifeRegisterPaintedWindows(t) {
        const { c, r, objDef, tileSize: ts, visEnv: env, wx, wz } = t, name = env.nameOf?.(env.charAt(c, r)) ?? '', decl = this.windowKind(name);
        const wins = decl?.kind === 'painted' ? PAINTED[decl.texture] : null;   // 壁の絵の窓の位置は、宣言の texture から
        if (!wins || !this.nightWindows) return;
        const wallH = env.wallH * (objDef.hasRoof ? 0.92 : 1);
        const y0 = (this.heightLevelAtTile?.(r, c) ?? 0) * (this.heightStep || 1);
        for (const [dx, dz] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
            const nt = env.defOf(env.charAt(c + dx, r + dz));
            if (env.charAt(c + dx, r + dz) === undefined || (nt && ['block', 'door', 'wall_image', 'wall_deco'].includes(nt.type))) continue;
            for (const [px, py, pw, ph] of wins) {
                const o = new THREE.Object3D();
                o.position.set(wx + dx * (ts / 2 + 0.03), y0 + wallH * (1 - (py + ph / 2) / 64), wz + dz * (ts / 2 + 0.03));
                o.rotation.y = Math.atan2(dx, dz); o.updateMatrix();
                const mx = o.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(((px + pw / 2) / 64 - 0.5) * ts, 0, 0));   // 面の中の、窓の横の位置
                this.nightWindows.push({ mat: { color: new THREE.Color(0x000000) }, size: [pw / 64 * ts, ph / 64 * wallH, 0.02], matrix: mx, base: new THREE.Color(0x000000), overlay: true, always: decl.lit === 'always', dim: decl.lit === 'outside', rank: windowRank(c, r, dx, dz), inn: decl.lit === 'inn', shop: ['shop', 'guild', 'temple'].includes(decl.lit), x: wx, z: wz, link: null });
            }
        }
    },

    // 登録した窓ガラスを、大きさごとに、色つきの INSTANCE（1 つの描画）にして、シーンに足す（マップを作った直後に、1 回）。窓ごとに、色を変えられる
    lifeBuildWindowMeshes() {
        this.windowInst = [];
        const bySize = new Map();
        for (const w of this.nightWindows ?? []) { if (w.direct) continue; const k = w.size.join('|') + (w.dim ? '|d' : w.overlay ? '|o' : ''); if (!bySize.has(k)) bySize.set(k, []); bySize.get(k).push(w); }
        for (const [k, ws] of bySize) {
            const [sx, sy, sz] = ws[0].size, ov = !!ws[0].overlay, dim = !!ws[0].dim;   // overlay: 壁の絵の窓の上に重ねる灯り（加算。消えているときは黒）・dim: 昼以外に、窓を暗くする板（通常の重ね。夜の外の色）
            const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial(dim ? { color: 0x060b16, transparent: true, opacity: 0, depthWrite: false } : ov ? { color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false } : { color: 0xffffff }), ws.length);
            if (ov || dim) inst.renderOrder = 3;
            inst.userData.dim = dim;
            ws.forEach((w, i) => { inst.setMatrixAt(i, w.matrix); inst.setColorAt(i, w.base); w.inst = inst; w.idx = i; });
            inst.instanceMatrix.needsUpdate = true; inst.instanceColor.needsUpdate = true; inst.frustumCulled = false;
            this.scene.add(inst); this.windowInst.push(inst);
        }
    },

    // 窓の色を、INSTANCE に反映する
    lifeFlushWindows() {
        for (const w of this.nightWindows ?? []) { if (w.inst) w.inst.setColorAt(w.idx, w.mat.color); if (w.direct) w.direct.color.copy(w.mat.color); }
        for (const inst of this.windowInst ?? []) if (inst.userData.dim) inst.material.opacity = this._dimAlpha ?? 0;   // 暗くする板の濃さ
        for (const inst of this.windowInst ?? []) if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    },

    // 店・ギルド・神殿の建物の窓に、いちばん近い扉の行き先（営業時間のある扉）をひも付ける（マップを作った直後に 1 回）。営業時間に合わせて、窓を灯す・消すため
    lifeLinkWindows() {
        const ts = this.mapData?.tileSize || 4, kinds = this.lifeDef()?.windowKinds;
        const { groups, groupOf } = buildingGroups(this.mapData, kinds);
        const gl = groupLinks(groups, this.mapData?.links, (l) => this.shopHours(l), isPubLink);   // 同じ建物の窓は、同じ扉（営業時間・酒場）に結びつく
        for (const w of this.nightWindows ?? []) {
            if (w.x === undefined) continue;
            const gid = groupOf.get(`${Math.floor(w.x / ts)},${Math.floor(w.z / ts)}`);
            if (gid === undefined) continue;
            w.group = gid;
            if (gl[gid].pub) w.inn = true;   // 酒場・宿屋の扉のある建物は、酒場の窓（村では、ふつうの家の姿の酒場）
            if (w.shop) w.link = gl[gid].link;
        }
    },

    // 屋台を登録する（街の地図の、stall で始まる家具から）: 提灯の光と、屋台のそばの人の判定に使う
    lifeRegisterStall(t) {
        if (!this.lifeTown || !/^stall/.test(t.mapData.legend?.[t.char] ?? '')) return;
        this.stallCells.push({ x: t.wx, z: t.wz });
        const m = new THREE.SpriteMaterial({ map: this.getGlowTexture(), color: new THREE.Color('#ffb050'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
        const lamp = new THREE.Sprite(m); lamp.scale.set(3.4, 3.4, 1); lamp.position.set(t.wx, 2.3, t.wz); lamp.visible = false;
        this.scene.add(lamp); this.stallLamps.push(lamp);
    },

    // 街の人を登録する（spawnNpcs から）。rank: 夜に残るかを決める固定の値・stall: 屋台のそばの人
    lifeRegisterNpc(npc, id, src) {
        npc.lifeAnimal = !!this.lifeDef()?.animals && new RegExp(this.lifeDef().animals.match).test(id);   // 猫など（雨の日・寒い地域では出てこない）
        npc.lifeCold = npc.lifeAnimal && !!this.lifeDef().animals.coldMaps?.includes(this.mapData?.id ?? this.currentMapId);
        if (src?.lifeExtra) { npc.lifeExtra = src.lifeExtra; npc.lifeRank = 0; npc.lifeGuard = false; npc.lifeStall = false; return; }   // 夜に増える客・扉の前の人
        if (this.lifeTavern) { npc.lifeRank = hash(npc.x * 0.37, npc.z * 0.53); npc.lifeGuard = new RegExp(this.lifeDef().tavern.staff).test(id); npc.lifeTavernGuest = !npc.lifeGuard; npc.lifeStall = false; return; }   // 酒場の中のいつものお客（昼は少ない）
        npc.lifeRank = hash(npc.x * 0.37, npc.z * 0.53);
        npc.lifeGuard = GUARD.test(id);
        npc.lifeStall = (this.stallCells ?? []).some((s) => Math.hypot(s.x - npc.x, s.z - npc.z) < 10);
    },

    // マップを作った直後に呼ぶ（spawnNpcs の最後）: 1 秒の待ちなしに、すぐ、今の時間帯・天気に合わせる（入った・出たとき、一瞬、昼の人数・窓が見えて、すぐ消えるのを防ぐ）
    lifeApplyNow() {
        this.lifeBuildWindowMeshes();   // 窓ガラスは、街でなくても（村の家・城の窓など）、ここで描く
        if (!this.lifeDef() || !(this.lifeTown || this.lifeTavern || this.nightWindows?.length)) return;
        this._lifeTrack = this.ambienceChoose?.() ?? this.ambCurrent;   // 環境音の名前（天気の読み替えに使う。まだ ambCurrent は前のマップのまま）
        this._lifeT = 0; this._lifeKey = null;
        this.lifeLinkWindows();
        try { this.updateLife(0); } finally { this._lifeTrack = undefined; }
    },

    // 毎フレーム呼ぶ。1 秒ごとに、窓・屋台・人を、今の時間帯に合わせる
    updateLife(dt) {
        const def = this.lifeDef();
        const winOnly = !(this.lifeTown || this.lifeTavern);   // 街・酒場でなくても、窓（城の障子・屋内の窓など）は、時間に合わせる
        if (!def || (winOnly && !this.nightWindows?.length)) return;
        this._lifeT = (this._lifeT ?? 0) - dt;
        if (this._lifeT > 0) return;
        this._lifeT = 1;
        const phase = this.lifePhase(), size = this.lifeSize(), dayK = this.lifeTown ? (this.wxDaylight?.() ?? 1) : this.lifeDaylight();
        // 窓: 灯る割合（rank が割合より小さい窓が点く。夜が深くなるほど、少しずつ消える）。灯った窓は暖色・灯らない窓は、暗い夜の色
        const frac = def.windows.lit[size]?.[phase] ?? 0, innFrac = def.windows.inn?.[phase] ?? 0;
        const dark = phase !== 'day';   // 明け方・夕方・夜・深夜（昼は、窓は普通の色）
        const outK = this.lifeDaylight(), glow = Math.min(1, (1 - dayK) * 1.8), glowOn = dark ? Math.max(glow, 0.75) : glow;   // 灯る窓は、夕方でも、はっきり暖色
        const offScale = { dawn: 0.2, day: 1, evening: 0.12, night: 0.08, midnight: 0.06 }[phase] ?? 1;   // 灯らない窓は、夕方から、くすんだ暗い色（線形の倍率。夜は、ほぼ真っ暗）
        const outScale = Math.max(0.25, (outK - 0.15) / 0.85);   // 外の明るさ（夜でも、絵が見える程度に残す）
        this._dimAlpha = 1 - outScale;
        for (const w of this.nightWindows ?? []) {
            if (w.dim) { w.mat.color.setRGB(0, 0, 0); continue; }   // 神殿の窓（絵）を暗くする板: 濃さは、_dimAlpha
            if (w.direct) { w.mat.color.setScalar(outScale); continue; }   // ステンドグラス: 外の明るさ
            if (w.indoor) { w.mat.color.copy(w.base).multiplyScalar(Math.max(0.05, (outK - 0.15) / 0.85)); continue; }   // 屋内から見る窓: 外の明るさ（夜は、外が暗い）
            if (w.overlay && w.always) { w.mat.color.setRGB(0, 0, 0); if (dark) w.mat.color.copy(WARM).multiplyScalar(0.35 * Math.max(0.5, glow)); continue; }   // 障子: 夜は、中の灯りで暖かく光る
            // 店・ギルド・神殿: 営業中なら灯り、営業時間外なら灯らない（ほかの窓・宿屋は、割合で決める）
            const lit = w.link ? dark && !this.shopClosed(w.link) : w.rank < (w.inn ? innFrac : frac);
            if (w.overlay) { w.mat.color.setRGB(0, 0, 0); if (lit) w.mat.color.copy(WARM).multiplyScalar(0.4 * glowOn); continue; }   // 壁の絵の窓: 灯っているときだけ、暖色を足す
            w.mat.color.copy(w.base).multiplyScalar(Math.min(0.12 + 0.88 * dayK, offScale));
            if (lit) w.mat.color.lerp(WARM, glowOn);
        }
        this.lifeFlushWindows();
        if (winOnly) return;
        if (this.lifeTavern) {   // 酒場・宿屋の中: 光（暗く・暖色）と、壁灯・暖炉の光の輪
            this.applyTimeOfDay?.();
            const g = def.tavernLight.glow[phase] ?? 0.25;
            for (const l of this.indoorGlows ?? []) { l.hm.opacity = g * 0.55; l.pm.opacity = g * 0.4; }
            this.lifeKeepNpcs(def, phase); return;
        }
        // 屋台の提灯: 夕方・夜は明るく、深夜は消す
        const lamp = (this.lifeOv('stallLamp', def.stall.lamp)[phase] ?? 0) * Math.min(1, (1 - dayK) * 2.5 + 0.35);
        for (const l of this.stallLamps ?? []) { l.visible = lamp > 0.01; l.material.opacity = lamp * 0.8; }
        // 街灯: 夕方〜夜は点き、深夜は少し弱く
        const lg = (this.lifeOv('lampGlow', def.lamps?.glow ?? {})[phase] ?? 0) * Math.min(1, (1 - dayK) * 2.5 + 0.35);
        for (const l of this.streetLamps ?? []) { l.halo.visible = l.pool.visible = lg > 0.01; l.hm.opacity = lg * 0.9; l.pm.opacity = lg * 0.55; l.lm.color.set(lg > 0.01 ? '#ffd890' : '#5a4a30'); }
        this.lifeKeepNpcs(def, phase);
    },

    // 人: 残る割合より rank が大きい人は、いなくなる（衛兵は残す）。屋台のそばの人は、屋台の割合。酒場・宿屋: 客の割合・夜に増える客・扉の前の人
    lifeKeepNpcs(def, phase) {
        // 天気: 外の街では、雨・嵐で外にいる人が減る（嵐はほとんどいない。雪は、あまり減らない。weather.life.weatherCrowd。酒場の中は、天気に関わらない）
        const wx = this.lifeTown ? this.weatherHere?.(this._lifeTrack ?? this.ambCurrent ?? '') ?? 'clear' : 'clear', wk = def.weatherCrowd?.[wx] ?? 1;
        const key = `${phase}|${wx}`;
        if (key === this._lifeKey) return;
        this._lifeKey = key;
        const tv = def.tavern;
        const hideAnimals = def.animals?.hideIn?.includes(wx);
        const keep = (n) => {
            if (n.lifeAnimal && (hideAnimals || n.lifeCold) && !n.lifeTavernGuest) return false;   // 猫: 雨の日・寒い地域では、いない
            if (n.lifeExtra) return n.lifeExtra.idx < Math.round((tv[n.lifeExtra.group]?.[phase] ?? 0) * wk);
            if (n.lifeTavernGuest) return n.lifeRank < (tv.customers[phase] ?? 1);
            return n.lifeGuard || n.lifeRank < (n.lifeStall ? this.lifeOv('stallCrowd', def.stall.crowd) : this.lifeOv('crowd', def.crowd))[phase] * wk;
        };
        for (const n of [...this.npcs]) if (n.lifeRank !== undefined && !keep(n)) { this.npcs.splice(this.npcs.indexOf(n), 1); this.scene.remove(n.sprite); this.npcsAway.push(n); }
        for (const n of [...this.npcsAway]) if (keep(n)) { this.npcsAway.splice(this.npcsAway.indexOf(n), 1); this.npcs.push(n); this.scene.add(n.sprite); }
    }
};
