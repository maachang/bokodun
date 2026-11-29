// ログイン・登録・パスワード再設定・冒険者の作成のページの BGM。ゲーム本体（three.js）を読まずに、BGM の部品（audioBgm.js）だけで鳴らす。
// ブラウザの決まりで、音は、最初の操作（クリック・キー入力）のあとに鳴り始める。右下の小さなボタンで、ON / OFF（ゲームの設定と同じ、ブラウザの保存を使う）。
//   startAuthBgm(track, sound, doc) : track（bgm.json の曲名）を、最初の操作で鳴らし始める。sound を省くと、新しい MiniSound を作る（create.html は、効果音と同じものを渡す）
import { MiniSound } from '/js/audio/audioUi.js';
import { bgmSounds } from '/js/audio/audioBgm.js';
import { showSoundHint } from '/js/soundHint.js';

Object.assign(MiniSound.prototype, bgmSounds);

export async function startAuthBgm(track, sound = new MiniSound(), doc = document) {
    let def;
    try { def = await (await fetch('/data/bgm.json')).json(); } catch { return sound; }   // 曲データがなくても、ページは使える
    sound.setBgmTracks(def);
    showSoundHint(doc);   // 最初の操作までの案内
    sound.playBgm(track);   // 音がまだ使えない（最初の操作の前）ので、覚えておく
    const start = () => {
        try { sound.init(); if (sound._bgmWant && !sound._bgm) sound.playBgm(sound._bgmWant); } catch { /* 音が使えなくても、ページは使える */ }
        for (const e of ['pointerdown', 'keydown']) doc.removeEventListener(e, start, true);
    };
    for (const e of ['pointerdown', 'keydown']) doc.addEventListener(e, start, true);
    const b = doc.createElement('button');
    b.type = 'button';
    b.style.cssText = 'position:fixed;right:12px;bottom:12px;width:auto;margin:0;padding:6px 10px;font-size:13px;border-radius:16px;background:rgba(17,24,39,.8);border:1px solid #334155;color:#e5e7eb;cursor:pointer;z-index:10';
    const label = () => { b.textContent = sound.bgmEnabled === false ? '♪ BGM: OFF' : '♪ BGM: ON'; };
    label();
    b.onclick = () => { try { sound.init(); sound.setBgmEnabled(sound.bgmEnabled === false); } catch { /* 音が使えない */ } label(); };
    doc.body.appendChild(b);
    return sound;
}
