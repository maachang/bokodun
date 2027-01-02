// 未鑑定の品（宝箱から出る武器・防具・アクセサリ）と、鑑定。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/item-spec.md 7 章「未鑑定の品と鑑定」。数値は combat.json の identify（仮）。人間の敵が落とす装備と、依頼の報酬は、はじめから分かる（js/game/enemyChest.js の takeGear）
//   player.unknown = [{ id: 本当の ID, plus?: 1 }]（最大 max 個）。鑑定するまで、装備も売却もできない。「+1」付きかどうかは、拾ったときに決まる
//   鑑定: セージ（大賢者も）は無料で、道具の画面からいつでも。だれでも、道具屋（shops.json の identify: true）でお金を払えば頼める
//   地面に落ちている間の ID は「unknown:本当の ID」（js/game/dropItems.js）
import * as THREE from '/js/three.module.js';

const MARK = 'unknown:';
export const isUnknownDrop = (id) => String(id).startsWith(MARK);
export const unknownDropId = (id) => MARK + id;
const realId = (id) => (isUnknownDrop(id) ? id.slice(MARK.length) : id);
// 種類ごとの名前と、影絵に使うアイコン（中身が分からないように、種類ごとに同じ絵。仮）
const KINDS = {
    weapon: { name: '未鑑定の武器', icon: 'long_sword' }, armor: { name: '未鑑定の鎧', icon: 'plate_mail' }, helm: { name: '未鑑定の兜', icon: 'iron_helm' },
    shield: { name: '未鑑定の盾', icon: 'kite_shield' }, accessory: { name: '未鑑定のアクセサリ', icon: 'ruby' }
};
const gold = (n) => `${n.toLocaleString('en-US')}G`;
const note = (t) => `<div style="margin:6px 0;color:#94a3b8">${t}</div>`;

export const unidentifiedMethods = {
    identifyDef() { return this.rules?.combat?.identify ?? null; },
    unknownList() { return (this.player.unknown ??= []); },
    unknownKind(id) { return KINDS[this.accessoryDef?.(id) ? 'accessory' : this.equipDefOf(id)?.kind] ?? KINDS.weapon; },
    unknownGrade(id) { if (this.equipDefOf?.(id)?.def.cursed) return 'high'; const rank = this.accessoryDef?.(id)?.rank; return rank && rank !== 'B' ? 'high' : 'low'; },   // high: A ランク以上のアクセサリ

    // 拾えるか（持てる数の上限）。拾えなければ、地面に残る
    unknownFull() { return this.unknownList().length >= this.identifyDef().max; },

    // 未鑑定の品を受け取る。画面に出す文字を返す
    takeUnknown(dropId, rnd = Math.random) {
        const id = realId(dropId), e = this.accessoryDef?.(id) ? null : this.equipDefOf(id);
        const plain = !e || (e.kind === 'weapon' && this.weaponClasses?.[e.def.weaponClass]?.attack === 'cast');   // アクセサリと、「+」の効き目がない杖・ロッドには、付かない
        this.unknownList().push({ id, ...(!plain && rnd() < this.identifyDef().plusChance ? { plus: 1 } : {}) });
        return this.unknownKind(id).name;
    },

    // セージの力で鑑定できるか・道具屋の代金
    canIdentify(u) { return this.supportLevel('sage') >= this.identifyDef().sage[this.unknownGrade(u.id)]; },
    identifyFee(u) { return this.canIdentify(u) ? 0 : this.identifyDef().fee[this.unknownGrade(u.id)]; },

    // i 番目を鑑定する（shop: 道具屋で頼む。セージの力で分かるものは、道具屋でも無料）。{ ok, message }
    identifyItem(i, shop = false) {
        const u = this.unknownList()[i], p = this.player;
        if (!u) return { ok: false, message: '鑑定する品がありません' };
        const fee = this.identifyFee(u);
        if (fee && !shop) return { ok: false, message: '今の力では、鑑定できません（道具屋で、お金を払うと鑑定できます）' };
        if ((p.gold ?? 0) < fee) return { ok: false, message: `お金が足りません（${gold(fee)}・所持 ${gold(p.gold ?? 0)}）` };
        p.gold = (p.gold ?? 0) - fee;
        p.unknown.splice(i, 1);
        const text = this.takeGear(u.id, u.plus ?? 0);
        this.updateEquipHud?.(); this.updateUI?.(); this.sound?.playItemGet?.();
        return { ok: true, message: `${this.unknownKind(u.id).name}は、${text}` };
    },

    // ---- 道具屋の画面 ----
    identifyChoices(m) {
        const list = this.unknownList().map((u, i) => ({ label: `${this.unknownKind(u.id).name}　${this.identifyFee(u) ? gold(this.identifyFee(u)) : '無料（セージの力）'}`, act: () => { m.note = this.identifyItem(i, true).message; m.index = Math.min(m.index, this.unknownList().length); } }));
        return [...list, { label: 'もどる', act: () => { m.screen = 'top'; m.index = 2; m.note = ''; } }];
    },
    identifyInfo() { return note(`${this.unknownList().length ? '鑑定すると、装備したり、売ったりできるようになる' : '未鑑定の品は、持っていない（宝箱から出る）'}　${this.unknownList().length}/${this.identifyDef().max} 個　所持金 ${gold(this.player.gold ?? 0)}`); },

    // ---- 道具の画面（js/playUi.js）に出す一覧（HTML）。持っていなければ '' ----
    unknownHtml() {
        const L = this.unknownList();
        if (!L.length) return '';
        const row = (u, i) => `<div class="cols" style="--c:1fr auto;margin:2px 0"><span>${this.unknownIcon(u.id)}${this.unknownKind(u.id).name}</span><span>${this.canIdentify(u) ? `<button data-identify="${i}">鑑定する</button>` : `<small>道具屋で鑑定（${gold(this.identifyFee(u))}）</small>`}</span></div>`;
        return `<div class="title" style="margin-top:8px">未鑑定の品（${L.length}/${this.identifyDef().max}）</div>${L.map(row).join('')}`;
    },
    unknownIcon(id, px = 24) { return `<img class="ic" src="/images/icons/${this.unknownKind(id).icon}.png" alt="" width="${px}" height="${px}" style="width:${px}px;height:${px}px;filter:brightness(0) invert(0.55)">`; },

    // 地面に出す絵: 影絵（灰色に塗りつぶした形）に「？」。種類ごとに 1 回だけ作る
    unknownTexture(dropId) {
        const { icon } = this.unknownKind(realId(dropId)), T = (this.unknownTextures ??= {});
        if (T[icon]) return T[icon];
        const cv = document.createElement('canvas'), g = cv.getContext('2d'), img = new Image(), S = 128;
        cv.width = cv.height = S;
        const tex = T[icon] = new THREE.CanvasTexture(cv);
        img.onload = () => {
            g.drawImage(img, 0, 0, S, S);
            g.globalCompositeOperation = 'source-in'; g.fillStyle = '#64748b'; g.fillRect(0, 0, S, S);
            g.globalCompositeOperation = 'source-over'; g.font = 'bold 84px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.lineWidth = 10; g.strokeStyle = '#0f172a'; g.strokeText('?', S / 2, S / 2 + 4); g.fillStyle = '#fde68a'; g.fillText('?', S / 2, S / 2 + 4);
            tex.needsUpdate = true;
        };
        img.src = `/images/icons/${icon}.png`;
        return tex;
    },

    // セージのレベルが上がって、できるようになったこと（訓練所の文。なければ ''）
    identifyNews(job, lv) {
        const D = this.identifyDef();
        return D && this.supportDef('sage')?.jobs.includes(job) && lv === D.sage.high && this.supportLevel('sage') === lv ? 'A ランク以上のアクセサリも、鑑定できるようになった' : '';
    }
};
