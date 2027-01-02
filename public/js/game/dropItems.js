// 地面に落ちたドロップ（素材・お金・道具・鍵・武器・防具・アクセサリ）の表示・目印・取得・寿命。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/drop-list.md 7 章（ユーザー決定 2026-12-07。数値は草案・仮）。画像は、素材とお金が public/images/drop/<ID>.png、それ以外は、持ち物のアイコン public/images/icons/<ID>.png（ユーザー決定 2026-12-28。docs/drop-image-list.md）。
//   素材は体当たり（触れる）で取れる。マップを替えても消えない（そのマップに戻れば、残っている）。頭上でひし形が回り、足もとに光の輪。極上は光の柱も出る。3 分で消える（最後の 10 秒は点滅）。
//   武器・防具・アクセサリは、拾ったときに、持っていればお金になる（takeDrop）。
import * as THREE from '/js/three.module.js';
import { DROP_LIFE, dropMark, dropVisible, isGoldDrop } from '/js/game/drops.js';
import { isDeepMap } from '/js/game/deepDungeon.js';
import { baseItemId } from '/js/game/qualityId.js';
import { isUnknownDrop } from '/js/game/unidentified.js';

const DROP_GAP = 0.8;   // 落とし物どうしを離す距離（絵の幅と同じ）〔仮〕
const PICKUP_R = 0.9;   // 触れて取れる距離〔仮〕

function canvasTexture(w, h, draw) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    draw(cv.getContext('2d'), w, h);
    return new THREE.CanvasTexture(cv);
}

export const dropItemMethods = {
    dropImage(id) { id = baseItemId(id); id = this.iconIdOf?.(id) ?? id; return `/images/${this.materialDefs?.materials?.[id] || isGoldDrop(id) ? 'drop' : 'icons'}/${id}.png`; },

    dropTexture(id) {
        if (isUnknownDrop(id)) return this.unknownTexture(id);   // 未鑑定の品は、影絵
        const T = (this.dropTextures ??= {});
        return T[id] ??= new THREE.TextureLoader().load(this.dropImage(id));
    },

    // 目印のひし形（白。色は、素材の色を掛ける）と、光の柱（上へ消える帯）の絵。1 回だけ作る
    dropMarkTextures() {
        return this.dropMarkTex ??= {
            diamond: canvasTexture(64, 96, (g, w, h) => {
                g.beginPath(); g.moveTo(w / 2, 2); g.lineTo(w - 2, h / 2); g.lineTo(w / 2, h - 2); g.lineTo(2, h / 2); g.closePath();
                g.fillStyle = 'rgba(255,255,255,0.95)'; g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,1)'; g.stroke();
            }),
            beam: canvasTexture(32, 256, (g, w, h) => {
                const gr = g.createLinearGradient(0, h, 0, 0);   // 下が濃く、上へ消える
                gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
                g.fillStyle = gr; g.fillRect(0, 0, w, h);
                g.globalCompositeOperation = 'destination-in';   // 横は、中心が濃く、左右へ消える
                const gx = g.createLinearGradient(0, 0, w, 0);
                gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(0.5, 'rgba(0,0,0,1)'); gx.addColorStop(1, 'rgba(0,0,0,0)');
                g.fillStyle = gx; g.fillRect(0, 0, w, h);
            })
        };
    },

    // 倒した敵 m の近くへ、素材 id を n 個、落とす（画像・目印つき）
    spawnDrop(id, n, m, ev = false) {
        const { x, z } = this.dropSpot(m);
        this.spawnDropAt(id, n, x, z, 0, ev);
    },

    // 落とす場所: 敵の近く。ほかの落とし物と絵が重なるときは、少しずつ離して選び直す（壁の中は避ける。どこも無理なら、最初の場所。数値は仮）
    dropSpot(m) {
        let first = null;
        m = this.insideMap?.(m) ?? m;   // 隣のマップの側で倒した敵は、端の内側に落とす（js/game/foeCarry.js）
        for (let i = 0; i < 24; i++) {
            const a = Math.random() * Math.PI * 2, r = 0.1 + Math.random() * 0.4 + i * 0.05, s = { x: m.x + Math.cos(a) * r, z: m.z + Math.sin(a) * r };
            first ??= s;
            if ((this.dropItems ?? []).every((d) => Math.hypot(d.x - s.x, d.z - s.z) >= DROP_GAP) && !(i && this.isInsideWall?.(s.x, s.z))) return s;
        }
        return first;
    },

    // 位置 (x, z)・落ちてから age 秒たった状態で、ドロップを置く（マップへ戻ったときの復元にも使う）
    spawnDropAt(id, n, x, z, age, ev = false) {   // ev: イベントアイテム（消えない。js/game/drops.js）
        const y = this.getFloorHeight(x, z, this.player.heightLevel);
        const mark = dropMark(id, ev, ['S', 'SS', 'SSS'].includes(this.accessoryDef?.(id.replace(/^unknown:/, ''))?.rank)), tex = this.dropMarkTextures();
        const g = new THREE.Group();
        const item = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dropTexture(id), alphaTest: 0.05 }));
        item.scale.set(0.8, 0.8, 1);
        const diamond = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.diamond, color: mark.color, transparent: true, depthWrite: false }));
        const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: this.getGlowTexture(), color: mark.color, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
        halo.rotation.x = -Math.PI / 2; halo.position.y = 0.04;
        g.add(item, diamond, halo);
        let beam = null;
        if (mark.beam) {
            beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.beam, color: mark.color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
            beam.scale.set(0.35, 4, 1); beam.position.y = 2;
            g.add(beam);
        }
        g.position.set(x, y, z);
        this.scene.add(g);
        (this.dropItems ??= []).push({ id, n, x, z, y, age, g, item, diamond, halo, ev });
    },

    // 拾ったもの（id を n 個）を受け取り、画面に出す文字を返す
    takeDrop(id, n) {
        if (isGoldDrop(id)) { this.player.gold = (this.player.gold ?? 0) + n; this.sound?.playCoin?.(); this.updateUI?.(); return `${n}G`; }
        if (isUnknownDrop(id)) return this.takeUnknown(id);   // 宝箱の装備（js/game/unidentified.js）
        if (this.accessoryDef?.(id) || this.equipDefOf?.(id)) return this.takeGear(id);   // 武器・防具・アクセサリ（js/game/enemyChest.js）
        const name = this.items?.[id]?.name ?? id, added = this.addItem(id, n);
        this.updateUI?.();
        return added === 0 ? `${name}（持ちきれない）` : `${name}${n > 1 ? ` ×${n}` : ''}`;
    },

    // 毎フレーム: 回転・ゆれ・点滅・寿命・取得
    updateDrops(dt) {
        const L = this.dropItems;
        if (!L?.length) return;
        for (let i = L.length - 1; i >= 0; i--) {
            const d = L[i];
            d.age += dt;
            const vis = dropVisible(d.age, d.ev);
            const dx = d.x - this.player.x, dz = d.z - this.player.z;
            const touch = vis !== null && dx * dx + dz * dz < PICKUP_R * PICKUP_R && Math.abs(d.y - (this.player.floorY ?? d.y) + 1.3) < 1.5;
            const full = touch && isUnknownDrop(d.id) && this.unknownFull();   // 未鑑定の品がいっぱいなら、拾わずに残す（知らせるのは、触れたときに 1 回）
            if (full && !d.told) this.addPopup?.('未鑑定の品を、これ以上持てない', '#f87171');
            d.told = full;
            if (touch && !full) {
                this.addPopup?.(`入手: ${this.takeDrop(d.id, d.n)}`, '#fde68a');
                this.removeDrop(i);
                continue;
            }
            if (vis === null) { this.removeDrop(i); continue; }
            d.g.visible = vis;
            d.item.position.y = 0.5 + Math.sin(d.age * 3) * 0.06;
            d.diamond.position.y = 1.3 + Math.sin(d.age * 3) * 0.06;
            d.diamond.scale.set(Math.max(0.04, Math.abs(Math.cos(d.age * Math.PI * 2))) * 0.28, 0.38, 1);   // 1 秒に 1 回転（コマのように幅が変わる）
            d.halo.material.opacity = 0.35 + 0.15 * Math.sin(d.age * 2.5);
        }
    },

    // マップを出るとき、落ちているドロップを、そのマップの分として覚える（消さない。近くで戦っていて、途中でマップが切り替わっても、戻れば残っている）。
    //   消えるまでの時間は、マップを離れている間も進む（3 分で消える。離れた時刻 at を覚えて、戻ったときに、離れていた分を足す）
    stashDrops(mapId) {
        const L = this.dropItems ?? [];
        if (L.length && !isDeepMap(mapId)) (this.dropStore ??= {})[mapId] = [...(this.dropStore?.[mapId] ?? []), ...L.map(({ id, n, x, z, age, ev }) => ({ id, n, x, z, age, ev, at: Date.now() }))];
        while (this.dropItems?.length) this.removeDrop(this.dropItems.length - 1);
    },

    // マップへ入ったとき、そのマップに覚えてあるドロップを、置き直す
    restoreDrops(mapId) {
        const L = this.dropStore?.[mapId];
        if (!L) return;
        delete this.dropStore[mapId];
        for (const d of L) {
            const age = d.age + (Date.now() - d.at) / 1000;   // 離れていた間の時間も進める
            if (dropVisible(age, d.ev) !== null) this.spawnDropAt(d.id, d.n, d.x, d.z, age, d.ev);   // 3 分たっていたら、戻らない（消えた）
        }
    },

    removeDrop(i) {
        const d = this.dropItems[i];
        this.scene.remove(d.g);
        d.g.traverse((o) => { o.material?.dispose?.(); o.geometry?.dispose?.(); });   // 画像・目印の絵は共有なので、消さない
        this.dropItems.splice(i, 1);
    }
};
