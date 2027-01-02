// テストの一時フォルダが、終わったら消えること（test/helpers/tmp.mjs。.claude/CLAUDE.md「テストの一時ファイルは、終わったら消す」）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { tmpDir } from './helpers/tmp.mjs';

test('fs.mkdtemp を直接使うテストはない（test/helpers/tmp.mjs の tmpDir を使う）', () => {
    const bad = fs.readdirSync('test', { recursive: true }).filter((f) => f.endsWith('.mjs') && f !== path.join('helpers', 'tmp.mjs') && f !== 'tmp_cleanup.test.mjs' && /mkdtemp/.test(fs.readFileSync(path.join('test', f), 'utf-8')));
    assert.deepEqual(bad, []);
    const mixed = fs.readdirSync('test').filter((f) => f.endsWith('.test.mjs') && f !== 'tmp_cleanup.test.mjs').filter((f) => { const s = fs.readFileSync(path.join('test', f), 'utf-8'); return /from 'bun:test'/.test(s) && /copyGameModules|tmpDir/.test(s); });
    assert.deepEqual(mixed, [], 'bun:test で書くと、終わっても消えない。node:test を使う');
});

test('bun の変換キャッシュを無効にして、テストを動かしている（付けないと、写しごとのキャッシュが ~/.bun にたまる）', () => {
    assert.equal(process.env.BUN_RUNTIME_TRANSPILER_CACHE_PATH, '0', '「bun run test」か「BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 bun test …」で実行する');
    assert.match(JSON.parse(fs.readFileSync('package.json', 'utf-8')).scripts.test, /^BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 bun test/);
});

test('テストが成功しても失敗しても、一時フォルダは残らない', () => {
    const dir = tmpDir('tmpclean-'), box = path.join(dir, 'box'), file = path.join(dir, 'x.test.mjs'); fs.mkdirSync(box);
    fs.writeFileSync(file, `import test from 'node:test'; import fs from 'node:fs'; import { copyGameModules } from ${JSON.stringify(path.resolve('test/helpers/game.mjs'))};
const d = copyGameModules('a-'); test('x', () => { if (!fs.existsSync(d + '/game.js') || process.env.BAD) throw new Error('ng'); });`);
    for (const BAD of ['', '1']) {
        const r = spawnSync(process.execPath, ['test', file], { env: { ...process.env, TMPDIR: box, BAD }, encoding: 'utf-8' });
        assert.equal(r.status === 0, !BAD, r.stderr); assert.deepEqual(fs.readdirSync(box).filter((f) => f.startsWith('a-')), [], `BAD=${BAD}`);
    }
});
