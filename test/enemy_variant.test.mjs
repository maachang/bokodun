// 敵の個体差（public/js/game/enemyVariant.js。割合・倍率は草案・仮 2026-12-21）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const combat = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data/combat.json'), 'utf-8'));

async function mod() {
    return await import(path.join(copyGameModules('variant-'), 'game', 'enemyVariant.js'));
}
const mkMonster = (over = {}) => ({ name: 'スライム', exp: 100, maxHp: 50, hp: 50, speed: 2, baseSpeed: 2, isBoss: false, ...over });

test('データ: 弱い 15%・強い 12%・レア 1%（残りは普通）。割合の合計は 1 以下', () => {
    const t = combat.enemyVariants, p = Object.fromEntries(t.map((v) => [v.id, v.p]));
    assert.deepEqual(p, { weak: 0.15, strong: 0.12, rare: 0.01 });
    assert.ok(t.reduce((a, v) => a + v.p, 0) <= 1);
});

test('rollVariant: 乱数の位置で、弱い → 強い → レア → 普通（null）が決まる', async () => {
    const { rollVariant } = await mod(), t = combat.enemyVariants;
    assert.equal(rollVariant(t, () => 0).id, 'weak');
    assert.equal(rollVariant(t, () => 0.149).id, 'weak');
    assert.equal(rollVariant(t, () => 0.15).id, 'strong');
    assert.equal(rollVariant(t, () => 0.27).id, 'rare');
    assert.equal(rollVariant(t, () => 0.28), null, '普通');
    assert.equal(rollVariant(t, () => 0.999), null);
});

test('弱い個体: 経験値 ×0.7・HP ×0.8。名前・速さは変わらない', async () => {
    const { enemyVariantMethods } = await mod(), g = { ...enemyVariantMethods, rules: { combat } }, m = mkMonster();
    g.applyEnemyVariant(m, () => 0);
    assert.equal(m.variant, 'weak'); assert.equal(m.exp, 70); assert.equal(m.maxHp, 40); assert.equal(m.hp, 40);
    assert.equal(m.name, 'スライム'); assert.equal(m.speed, 2); assert.notEqual(m.fleeing, true);
});

test('強い個体: 経験値 ×1.5・HP ×1.3・攻撃 ×1.2・名前に【強】', async () => {
    const { enemyVariantMethods } = await mod(), g = { ...enemyVariantMethods, rules: { combat } }, m = mkMonster();
    g.applyEnemyVariant(m, () => 0.2);
    assert.equal(m.sparkle, undefined); assert.equal(m.variant, 'strong'); assert.equal(m.exp, 150); assert.equal(m.maxHp, 65); assert.equal(m.atkScale, 1.2); assert.equal(m.name, '【強】スライム'); assert.equal(m.baseScaleX, 1.2); assert.deepEqual(m.tint, [1.15, 0.75, 0.75]);
});

test('レア: 経験値 ×30・お金 ×3・速さ ×1.6・名前に【レア】', async () => {
    const { enemyVariantMethods } = await mod(), g = { ...enemyVariantMethods, rules: { combat } }, m = mkMonster();
    g.applyEnemyVariant(m, () => 0.275);
    assert.equal(m.variant, 'rare'); assert.equal(m.exp, 3000); assert.equal(m.goldScale, 3); assert.equal(m.speed, 3.2); assert.equal(m.baseSpeed, 3.2); assert.equal(m.name, '【レア】スライム'); assert.equal(m.fleeing, true, 'レアは逃げ続ける');
});

test('普通・ボス: 何も変わらない（ボスは乱数がレアでも対象外）', async () => {
    const { enemyVariantMethods } = await mod(), g = { ...enemyVariantMethods, rules: { combat } };
    const a = mkMonster(); assert.equal(g.applyEnemyVariant(a, () => 0.9), null); assert.deepEqual(a, mkMonster());
    const b = mkMonster({ isBoss: true }); assert.equal(g.applyEnemyVariant(b, () => 0.275), null); assert.deepEqual(b, mkMonster({ isBoss: true }));
});
