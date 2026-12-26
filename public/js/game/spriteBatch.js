// 草・花・木の板（スプライト）を、まとめて描く。1 枚 = 1 命令だと、草地で数百命令になるため。
//   ・見た目は、1 枚ずつ描くときと同じ。半透明の板は、奥から手前の順に描く必要があるので、three.js と同じ順に並べて、「続いている板」をまとめて 1 命令にする。
//     間に、別の半透明の物（人・敵・水・影など）が入る所で、命令を分ける（重なりの順番が崩れない）。
//   ・板の位置・大きさ・画像は、マップを作ったときに 1 回だけ GPU へ送る。毎フレーム送るのは、描く板の番号だけ。
//   ・画像は、SLOTS 枚までを 1 つの材質で使う（GPU が一度に使える画像は、少なくとも 16 枚）。
// 板そのもの（THREE.Sprite）は、位置・表示・材質の入れ物として使い、シーンには置かない（表示の切り替えは updateCullChunks。js/game/renderSupport.js）
import * as THREE from '/js/three.module.js';

export const SLOTS = 12;
const SPRITE_RADIUS = Math.SQRT1_2;   // three.js の、板の視界判定の半径（1×1 の板の対角線の半分）

const VERT = `
attribute vec4 quad;    // 足元からのずれ（xy）・画像の位置（zw）
attribute vec3 tint;
attribute vec2 look;    // 画像の番号・切り抜きのしきい値
varying vec2 vQuadUv;
varying vec3 vTint;
flat varying vec2 vLook;
#include <fog_pars_vertex>
void main() {
    vQuadUv = quad.zw; vTint = tint; vLook = look;
    vec4 mvPosition = viewMatrix * vec4(position, 1.0);
    mvPosition.xy += quad.xy;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}`;

const FRAG = `
uniform sampler2D maps[${SLOTS}];
varying vec2 vQuadUv;
varying vec3 vTint;
flat varying vec2 vLook;
#include <common>
#include <fog_pars_fragment>
void main() {
    vec4 diffuseColor = vec4(vTint, 1.0);
    int slot = int(vLook.x + 0.5);
    vec4 texel;
    ${Array.from({ length: SLOTS }, (_, i) => `${i ? 'else ' : ''}if (slot == ${i}) texel = texture2D(maps[${i}], vQuadUv);`).join('\n    ')}
    diffuseColor *= texel;
    if (diffuseColor.a < vLook.y) discard;
    vec3 outgoingLight = diffuseColor.rgb;
    #include <opaque_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
}`;

const materialPool = [];   // 画像の組ごとの材質 { blend, cut }

const plainTexture = (t) => t.offset.x === 0 && t.offset.y === 0 && t.repeat.x === 1 && t.repeat.y === 1 && t.rotation === 0;

// まとめて描ける板か（回転・画像の切り出し・全体の半透明など、特別な設定がないもの）
export function canBatch(sprite) {
    const m = sprite.material;
    return !!m.map && plainTexture(m.map) && m.rotation === 0 && m.opacity === 1 && m.sizeAttenuation && m.depthTest && m.depthWrite && m.fog !== false
        && m.blending === THREE.NormalBlending && !m.alphaMap && sprite.renderOrder === 0;
}

// 奥から順（z の大きい順。同じなら、作った順）の板 items [{ z, id, set }] を、間に入る物の奥行き breaks（大きい順）と、画像の組 set の変わり目で分ける。戻り: [[始め, 終わり], ...]
export function splitRuns(items, breaks) {
    const runs = [];
    let b = 0, start = 0;
    for (let i = 0; i < items.length; i++) {
        const before = b;
        while (b < breaks.length && breaks[b] >= items[i].z) b++;
        if (i > start && (b !== before || items[i].set !== items[i - 1].set)) { runs.push([start, i]); start = i; }
    }
    if (items.length) runs.push([start, items.length]);
    return runs;
}

export const farToNear = (a, b) => b.z - a.z || a.id - b.id;

export class SpriteBatch {
    // chunks: buildCullChunks の区画（{ group, sprites, trees }）。区画の中の、まとめて描く板だけを、c.batched に入れる
    constructor(scene, chunks) {
        this.scene = scene;
        this.chunks = chunks;
        this.meshes = [];   // 使い回すメッシュ（1 命令 = 1 つ）
        this.slots = new Map();   // 画像 → 番号
        this.items = [];
        this.buildVertices();
        this.materials = [];
        const textures = [...this.slots.keys()];
        for (let s = 0; s * SLOTS < textures.length; s++) this.materials.push(this.materialsOf(s, textures.slice(s * SLOTS, (s + 1) * SLOTS)));
        this.index = new THREE.BufferAttribute(new Uint32Array(this.items.length * 6), 1).setUsage(THREE.DynamicDrawUsage);
        this.sphere = new THREE.Sphere(); this.frustum = new THREE.Frustum(); this.proj = new THREE.Matrix4(); this.v = new THREE.Vector3();
        this.visible = []; this.opaque = []; this.breaks = [];
    }

    // 材質は、マップを替えても使い回す（捨てると、マップを開くたびにシェーダーを作り直して、止まる）。替えるのは、使う画像だけ
    materialsOf(n, textures) {
        if (!materialPool[n]) {
            const make = (transparent) => new THREE.ShaderMaterial({
                uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), maps: { value: [] } }, vertexShader: VERT, fragmentShader: FRAG, fog: true, transparent
            });
            materialPool[n] = { blend: make(true), cut: make(false) };
        }
        for (const m of Object.values(materialPool[n])) m.uniforms.maps.value = Array.from({ length: SLOTS }, (_, i) => textures[i] ?? textures[0]);
        return materialPool[n];
    }

    buildVertices() {
        const pos = [], quad = [], tint = [], look = [];
        // 画像の番号は、枚数の多い順（よく使う画像が同じ組に入り、組の変わり目での分割が減る）
        const uses = new Map();
        for (const c of this.chunks) for (const s of [...c.sprites, ...c.trees.map(t => t.sprite)]) if (canBatch(s)) uses.set(s.material.map, (uses.get(s.material.map) ?? 0) + 1);
        for (const [map] of [...uses].sort((a, b) => b[1] - a[1])) this.slots.set(map, this.slots.size);
        const add = (sprite, mat) => {
            const n = this.slots.get(mat.map), e = sprite.matrix.elements;
            const w = Math.hypot(e[0], e[1], e[2]), h = Math.hypot(e[4], e[5], e[6]);
            const item = { base: pos.length / 3, set: Math.floor(n / SLOTS), id: sprite.id, z: 0, x: e[12], y: e[13], wz: e[14], r: SPRITE_RADIUS * Math.max(w, h, Math.hypot(e[8], e[9], e[10])) };
            for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
                pos.push(e[12], e[13], e[14]);
                quad.push((u - sprite.center.x) * w, (v - sprite.center.y) * h, u, v);
                tint.push(mat.color.r, mat.color.g, mat.color.b);
                look.push(n % SLOTS, mat.alphaTest);
            }
            this.items.push(item);
            return item;
        };
        for (const c of this.chunks) {
            c.batched = [];
            for (const s of c.sprites) if (canBatch(s)) c.batched.push({ sprite: s, blend: add(s, s.material) });
            for (const t of c.trees) if (canBatch(t.sprite)) c.batched.push({ sprite: t.sprite, near: t.near, blend: add(t.sprite, t.near), cut: add(t.sprite, t.far) });
            for (const b of c.batched) b.sprite.removeFromParent();
        }
        this.attributes = {};
        for (const [name, arr, size] of [['position', pos, 3], ['quad', quad, 4], ['tint', tint, 3], ['look', look, 2]]) this.attributes[name] = new THREE.Float32BufferAttribute(arr, size);
    }

    // 1 命令ぶんのメッシュ（頂点と番号の置き場は共有し、描く範囲だけが違う）
    meshAt(i) {
        if (this.meshes[i]) return this.meshes[i];
        const geo = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(this.attributes)) geo.setAttribute(name, a);
        geo.setIndex(this.index);
        geo.boundingSphere = new THREE.Sphere();   // three.js は、この中心の奥行きで、ほかの半透明の物との順番を決める
        const mesh = new THREE.Mesh(geo, this.materials[0].blend);
        mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
        mesh.userData.spriteBatch = true;
        this.scene.add(mesh);
        return (this.meshes[i] = mesh);
    }

    // 視界に入る板を集める。近い木・草は奥行きを計算し（blend）、遠い木は順番が要らない（cut）
    collect() {
        const { visible, opaque, frustum, sphere, v, proj } = this;
        visible.length = opaque.length = 0;
        for (const c of this.chunks) {
            if (!c.group.visible) continue;
            for (const b of c.batched) {
                if (!b.sprite.visible) continue;
                const far = b.cut && b.sprite.material !== b.near, it = far ? b.cut : b.blend;
                sphere.center.set(it.x, it.y, it.wz); sphere.radius = it.r;
                if (!frustum.intersectsSphere(sphere)) continue;
                if (far) opaque.push(it);
                else { it.z = v.set(it.x, it.y, it.wz).applyMatrix4(proj).z; visible.push(it); }
            }
        }
        visible.sort(farToNear);
        opaque.sort((a, b) => a.set - b.set);
    }

    // 板のほかの、半透明の物の奥行き（three.js の並べ替えと同じ計算）
    collectBreaks() {
        const { breaks, frustum, v, proj } = this;
        breaks.length = 0;
        this.scene.traverseVisible((o) => {
            const m = o.material;
            if (!m || o.userData.spriteBatch || o.renderOrder !== 0) return;
            if (!(Array.isArray(m) ? m.some(x => x?.transparent) : m.transparent)) return;
            if (o.isSprite) {
                if (o.frustumCulled && !frustum.intersectsSprite(o)) return;
                v.setFromMatrixPosition(o.matrixWorld);
            } else {
                if (o.frustumCulled && !frustum.intersectsObject(o)) return;
                const holder = o.boundingSphere !== undefined ? o : o.geometry;
                if (holder.boundingSphere === null) holder.computeBoundingSphere();
                v.copy(holder.boundingSphere.center).applyMatrix4(o.matrixWorld);
            }
            breaks.push(v.applyMatrix4(proj).z);
        });
        breaks.sort((a, b) => b - a);
    }

    // 描く直前（scene.onBeforeRender。すべての位置の計算が済んだあと）に呼ぶ
    update(camera) {
        if (!this.items.length) return;
        this.proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this.frustum.setFromProjectionMatrix(this.proj);
        this.collect();
        if (this.visible.length) this.collectBreaks();
        let used = 0, at = 0;
        const arr = this.index.array;
        const draw = (list, from, to, kind) => {
            const mesh = this.meshAt(used++), first = list[from];
            const start = at;
            for (let i = from; i < to; i++) {
                const b = list[i].base;
                arr[at++] = b; arr[at++] = b + 1; arr[at++] = b + 2; arr[at++] = b; arr[at++] = b + 2; arr[at++] = b + 3;
            }
            mesh.geometry.setDrawRange(start, at - start);
            mesh.geometry.boundingSphere.center.set(first.x, first.y, first.wz);
            mesh.material = this.materials[first.set][kind];
            mesh.visible = true;
        };
        for (const [a, b] of splitRuns(this.opaque, [])) draw(this.opaque, a, b, 'cut');
        for (const [a, b] of splitRuns(this.visible, this.breaks)) draw(this.visible, a, b, 'blend');
        for (let i = used; i < this.meshes.length; i++) this.meshes[i].visible = false;
        if (at) { this.index.clearUpdateRanges(); this.index.addUpdateRange(0, at); this.index.needsUpdate = true; }
    }

    dispose() {
        for (const m of this.meshes) { m.removeFromParent(); m.geometry.dispose(); }
        this.meshes = [];
    }
}
