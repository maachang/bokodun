import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('敵の宝箱ランク: 全ての敵に、決まった 7 段階のどれかがある（docs/enemy-spec.md 5 章）', () => {
    const data = JSON.parse(fs.readFileSync(new URL('../public/data/enemies.json', import.meta.url)));
    const ranks = ['wood', 'copper', 'iron', 'silver', 'gold', 'black', 'rainbow'];
    const bad = Object.entries(data.enemies ?? data).filter(([, e]) => !ranks.includes(e.chestRank)).map(([id]) => id);
    assert.deepEqual(bad, []);
});
