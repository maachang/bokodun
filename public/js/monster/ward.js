// バリア（結界）: 光って知らせる → 張る（受けたダメージを吸い取る） → 切れる・破られる → しばらくして、また張る。Monster のメソッド（this は Monster。public/js/entities.js が組み込む）
//   this.ward（定義）がある敵だけ。最終ダンジョンのゴーレム 2 体は public/data/deepDungeons.json の bosses.skills（js/game/deepBoss.js が付ける）、ほかの敵は combat.json の enemyDefense.barrier（js/game/enemyDefense.js が付ける）。
//   ward: { warn 予兆の秒・up 張っている秒・cool 張り直すまでの秒・absorb 吸い取る量（最大 HP に対する割合）・reflect 魔法を跳ね返す割合・color・first 最初に張るまでの秒・once 1 回きり }。up がなければ、破られるまで切れない
import * as THREE from '/js/three.module.js';

let texture = null;
function wardTexture() {
    if (texture) return texture;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 20, 64, 64, 63);
    r.addColorStop(0, 'rgba(255,255,255,0.18)'); r.addColorStop(0.75, 'rgba(255,255,255,0.35)'); r.addColorStop(0.92, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return (texture = new THREE.CanvasTexture(c));
}

// 封印の結界の絵（最終 30 階のデーモンロード。js/game/deepBoss.js）: ボスを包む、光る多面体。敵の絵の子にする（敵と一緒に消える）
export function makeSeal(m) {
    const r = m.baseScaleY * 0.62, geo = new THREE.IcosahedronGeometry(r, 1);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x7c3aed, transparent: true, opacity: 0.2, depthWrite: false }));
    mesh.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xc4b5fd, transparent: true, opacity: 0.7, wireframe: true, depthWrite: false })));
    mesh.scale.set(1 / m.baseScaleX, 1 / m.baseScaleY, 1); mesh.position.set(0, 0.5, 0);
    mesh.renderOrder = mesh.children[0].renderOrder = 2;
    return mesh;
}

export const wardMethods = {
    updateWard(dt) {
        const W = this.ward;
        if (!W || !this.active || this.wardState === 'done') return;
        this.wardState ??= 'cool';
        this.wardTimer ??= W.first ?? W.cool * (0.4 + Math.random() * 0.3);   // 最初は、戦い始めて少したってから（2 体が、同時に張らないようにずらす）
        if (this.wardState === 'cool' && this.state !== 'chase') return;   // 気付かれていない間は、進まない
        this.wardTimer -= dt;
        if (this.wardTimer <= 0 && this.wardState === 'cool' && (this.bossAtk?.state ?? 'idle') !== 'idle') { this.wardTimer = 0; return; }   // 専用の攻撃と、その隙の間は、張り直さない（反撃の機会を消さない）
        if (this.wardTimer <= 0) {
            if (this.wardState === 'cool') this.setWard('warn', W.warn);
            else if (this.wardState === 'warn') { this.wardLeft = Math.round(this.maxHp * W.absorb); this.setWard('up', W.up ?? Infinity); }
            else this.setWard('cool', W.cool);
        }
        if (this.wardMesh) {
            const warn = this.wardState === 'warn', a = this.aiTimer ?? 0;
            this.wardMesh.material.opacity = this.spriteMat.opacity * (warn ? 0.15 + 0.45 * Math.abs(Math.sin(this.wardTimer * 12)) : 0.75 + 0.1 * Math.sin(a * 4));
            const k = warn ? 1.7 - 0.45 * (1 - this.wardTimer / W.warn) : 1.25;   // 予兆: 外から縮んで、張る
            this.wardMesh.scale.set(k, k, 1);
        }
    },

    setWard(state, sec) {
        this.wardState = state; this.wardTimer = sec;
        if (state === 'cool' || state === 'done') this.clearWard();
        else if (!this.wardMesh) {
            this.wardMesh = new THREE.Sprite(new THREE.SpriteMaterial({ map: wardTexture(), color: this.ward.color ?? '#7dd3fc', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
            this.wardMesh.position.set(0, 0.5, 0); this.wardMesh.renderOrder = 2;
            this.sprite.add(this.wardMesh);
        }
        this.wardHook?.(this, state);
    },

    // 張っている間に受けたダメージを吸い取る。残ったダメージ（破られたときの、はみ出した分）を返す。lastWarded: 直前の攻撃を吸い取ったか
    absorbByWard(amount) {
        this.lastWarded = this.wardState === 'up' && amount > 0;
        if (!this.lastWarded) return amount;
        this.wardLeft -= amount;
        if (this.wardLeft > 0) return 0;
        const over = -this.wardLeft;
        if (this.ward.once) this.setWard('done', 0); else this.setWard('cool', this.ward.cool);   // once: 1 回きり（通常の敵）
        return over;
    },

    clearWard() {
        if (this.wardMesh) { this.sprite.remove(this.wardMesh); this.wardMesh.material.dispose(); this.wardMesh = null; }
    }
};
