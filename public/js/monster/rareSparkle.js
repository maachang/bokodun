// レアの個体の、金色のきらめき（元の絵の色に関係なく、レアだと分かるように）。数値は草案・仮（combat.json の enemyVariants の sparkle）。
//   敵のスプライトの子にするので、消える・見えなくなる（未発見・撃破後の除去）のは、敵と一緒。
//   スプライトは向きの回転を持たないので、横（x）と奥（z）の円で回す（どの向きから見ても、散らばって見える）。
import * as THREE from '/js/three.module.js';

let texture = null;
function sparkTexture() {
    if (texture) return texture;
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const glow = g.createRadialGradient(16, 16, 0, 16, 16, 9);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow; g.fillRect(0, 0, 32, 32);
    g.fillStyle = '#fff';
    g.fillRect(15, 1, 2, 30); g.fillRect(1, 15, 30, 2);   // 十字の光
    texture = new THREE.CanvasTexture(c);
    return texture;
}

export const rareSparkleMethods = {
    // 毎フレーム。this.sparkle（定義）がある敵だけ。alpha は敵の透明度（現れる途中・隠密に合わせる）
    updateSparkle(dt) {
        const def = this.sparkle;
        if (!def) return;
        if (!this.sparks) {
            this.sparks = Array.from({ length: def.count }, (_, i) => {
                const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTexture(), color: def.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
                s.userData.phase = i / def.count;   // 0〜1。出る時をずらす
                this.sprite.add(s);
                return s;
            });
            this.sparkTime = 0;
        }
        this.sparkTime += dt;
        const sx = this.baseScaleX, sy = this.baseScaleY;
        const radius = sx * 0.45 + 0.15;   // 体の少し外側
        this.sparks.forEach((s, i) => {
            const t = (this.sparkTime / def.period + s.userData.phase) % 1;   // 下から上へ、1 周期で消える
            const a = i * 2.4 + this.sparkTime * 0.8;
            const size = def.size * Math.max(1, sx / 2) * Math.sin(t * Math.PI);   // 大きい敵は、粒も大きく
            s.position.set(Math.cos(a) * radius / sx, 0.1 + t * 0.9, Math.sin(a) * radius);
            s.scale.set(size / sx, size / sy, 1);
            s.material.opacity = this.spriteMat.opacity;
        });
    },

    // 撃破したら、きらめきを外す
    clearSparkle() {
        for (const s of this.sparks ?? []) { this.sprite.remove(s); s.material.dispose(); }
        this.sparks = null;
        this.sparkle = null;
    }
};
