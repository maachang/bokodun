// 敵のノックバックが、壁で止まる（public/js/monster/monsterStatus.js の applyKnockback）。
//   以前は、壁ぎわで殴られた敵が壁の中に入り、攻撃が届かず、出ても来られなくなった
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

globalThis.document ??= { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const { Monster } = await import(path.join(copyGameModules('knock-'), 'entities.js'));
const enemies = JSON.parse(fs.readFileSync('public/data/enemies.json', 'utf-8')), tex = new Proxy({}, { get: () => ({}) });
const wall = (minX, maxX, minZ, maxZ, more = {}) => ({ minX, maxX, minZ, maxZ, ...more });
const make = (id) => { const m = new Monster(id, 0, 0, tex, { ...enemies[id], id }); m.speed = 0; return m; };
const push = (m, dir, walls, scale = 2, dt = 1 / 30) => { m.stun(9); m.knockback.set(dir.x * 12 * scale, 0, dir.z * 12 * scale); for (let i = 0; i < 40; i++) m.applyKnockback ? m.applyKnockback(dt, walls) : m.update(dt, { x: 0, z: -3, radius: 0.4 }, walls, [], null, null, 1); };

test('ノックバック: 全部の敵が、壁に入らず、壁の手前で止まる', () => {
    for (const [id, e] of Object.entries(enemies)) {
        const m = make(id), gap = m.radius + 0.5, W = [wall(-20, 20, gap, gap + 4)];
        for (let i = 0; i < 5; i++) push(m, { x: 0, z: 1 }, W);
        assert.ok(m.z + m.radius <= gap + 1e-9, `${id}: z=${m.z} 半径=${m.radius} 壁=${gap}`);
        assert.ok(e, id);
    }
});

test('ノックバック: 斜めに押されると、壁に沿って滑る。壁がなければ、これまでどおり押される', () => {
    const W = [wall(-50, 50, 1.2, 5)], a = make('skeleton'), b = make('skeleton');
    push(a, { x: 0.7, z: 0.7 }, W); push(b, { x: 0.7, z: 0.7 }, []);
    assert.ok(Math.abs(a.x - b.x) < 1e-9 && a.x > 1, '壁に沿う向きは、同じだけ動く');
    assert.ok(a.z + a.radius <= 1.2 && b.z > 1);
});

test('ノックバック: 消えた壁（disabled）は、通り抜ける。壁に触れている敵も、壁から離れる向きには押される', () => {
    const a = make('skeleton'); push(a, { x: 0, z: 1 }, [wall(-9, 9, 1, 2, { disabled: true })]); assert.ok(a.z > 1);
    const b = make('skeleton'), W = [wall(-9, 9, b.radius - 0.1, 4)];   // 体が、少し壁に重なっている
    push(b, { x: 0, z: 1 }, W); assert.equal(b.z, 0, '壁の奥へは、進まない');
    push(b, { x: 0, z: -1 }, W); assert.ok(b.z < -1, '離れる向きには、動く');
});
