// ボスの分裂（スライムエンペラー。enemies.json の attacks の kind: split）。GameEngine のメソッド（this は GameEngine）
//   pieces: { type: 分かれた体の種類, count: 数, scale: ボスの絵に対する大きさ, far: ボスから離れて出る距離 }。絵は、ボスと同じものを小さくして使う
//   動き（姿を消す・時間・隙）は、js/monster/bossLeapSplit.js。数値は仮（docs/enemy-spec.md）
import { Monster } from '/js/entities.js';

export const bossSplitMethods = {
    splitPieces(owner) { return this.monsters.filter((x) => x.active && x.splitOf === owner); },

    // phase: start（分かれる）/ merge（残った体が、合体して戻る）/ fail（全部倒された）
    bossSplits(owner, a) {
        if (a.phase === 'start') { this.spawnPieces(owner, a); return; }
        this.particles.spawnBurst(owner.x, owner.floorY + 1.2, owner.z, 0x3b9bff, 30, 4);
        if (a.phase === 'fail') { this.addPopup('分かれた体を全部倒した！ 今だ！', '#fde68a', owner.x, owner.z); return; }
        const rest = this.splitPieces(owner), heal = Math.min(owner.maxHp - owner.hp, Math.round(owner.maxHp * a.heal * rest.length));
        for (const m of rest) {   // 倒したのではないので、経験値・素材は出ない
            this.particles.spawnBurst(m.x, m.floorY + 0.6, m.z, 0x3b9bff, 12, 3);
            m.active = false; m.deathStarted = true; m.deathTimer = 99;   // 倒れる演出を出さずに、次の更新（updateCombat）で消す
        }
        owner.hp += heal;
        this.addPopup(`合体した！ 敵の HP +${heal}`, '#4ade80', owner.x, owner.z);
    },

    spawnPieces(owner, a) {
        const { type, count, scale, far } = a.pieces, def = this.enemyDefinitions?.[type], t0 = Math.random() * Math.PI * 2;
        if (!def) return;
        this.sound.playBigExplosion?.();
        for (let i = 0; i < count; i++) {
            const at = this.eggSpot(owner, t0 + i * Math.PI * 2 / count, far);   // 壁・崖なら、手前へ寄せる（js/game/bossEggs.js）
            const m = new Monster(type, at.x, at.z, this.textures, { ...def, id: type, name: '分裂した体', texture: owner.type, imageFile: this.enemyDefinitions[owner.type]?.imageFile, scale: [owner.baseScaleX * scale, owner.baseScaleY * scale, 1] });
            m.noChest = true; m.splitOf = owner;
            m.floorY = this.getFloorHeight(at.x, at.z);
            m.sprite.position.set(at.x, m.floorY, at.z);
            m.state = 'chase'; m.lostTimer = 0; m.appearAlpha = 1; m.spriteMat.opacity = 1;
            this.attachMonsterHooks(m);
            this.monsters.push(m);
            this.scene.add(m.sprite);
            this.particles.spawnBurst(at.x, m.floorY + 0.8, at.z, 0x3b9bff, 14, 3.5);
        }
        this.addPopup(`分裂した！ ${a.t} 秒以内に全部倒せ！`, '#93c5fd', undefined, undefined, 1, 2200);
    }
};
