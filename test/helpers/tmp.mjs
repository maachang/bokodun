// テストの補助: 一時フォルダ。テストで /tmp を使うときは、必ず、これを使う（テストのファイルが終わると、成功でも失敗でも、消える）
//   fs.mkdtempSync を直接使わない（消し忘れで、/tmp に 180GB たまったため。2027-01-03。test/tmp_cleanup.test.mjs が確かめる）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const made = [];
process.on('exit', () => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

export function tmpDir(prefix) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    made.push(dir);
    return dir;
}
