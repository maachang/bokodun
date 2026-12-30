#!/usr/bin/env python3
"""
sync_sd_images.py

sdServer の画像を、画像ID（sdId）で問い合わせて、更新のあった画像だけを取り込み直すツール。
 - 対象: public/data/enemies.json / npcs.json / objects.json / icons.json（アイコン。キー = アイテム ID）の、sdId を持つエントリ（objects.json は imageFile も持つもの）
 - 判定: sdServer の image_updated_at が、scripts/sdImages.manifest.json に保存した値と違えば更新
 - 取り込み: 透明部分を自動クロップして（エントリに flip: true があれば、左右反転も）、エントリの画像ファイルに上書き（エントリに cropBottom があれば、さらに画像の下をその割合だけ切り取る。fullHeight があれば、高さ = fullHeight × (1 - cropBottom)）
 - 反映: 敵は scale の幅（高さは維持）、NPC・オブジェクトは aspect を、新しい画像の縦横比で更新
 - 宝箱（objects.json の treasure_chest_*。dropSdId＝閉じた画像、dropOpenSdId＝開いた画像）は、特別扱い: 取り込んだあと、閉じた画像と開いた画像の「胴（下側）の幅」が同じになるように、開いた画像の表示幅（dropOpenWidth）と縦横比（dropAspect・dropOpenAspect）を計算して書く（ユーザー指示 2026-12-07）。画像は public/images/drop/ に置く
 - 記録: manifest に imageUpdatedAt（sdServer 側の更新時刻）と fileUpdatedAt（画像ファイルの更新時刻）を保存
画像の URL（/uploads/…）は更新のたびに変わるため、保存するのは ID だけで、URL は毎回 API から取得する。

使い方:
  python3 scripts/sync_sd_images.py            # 更新対象の一覧を表示するだけ（書き込まない）
  python3 scripts/sync_sd_images.py --apply    # 更新のあった画像を取り込む
  python3 scripts/sync_sd_images.py --apply --force   # 時刻に関係なく、全件取り込む
  python3 scripts/sync_sd_images.py --retrim   # 取り込み済みの画像の透明な余白を、すべて切り直す（sdServer には、つながない）
  オプション: --sd http://127.0.0.1:3010（sdServer の URL）、--id 121（指定IDだけ）
"""
import argparse, datetime, io, json, os, re, sys, urllib.request
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(ROOT, 'scripts', 'sdImages.manifest.json')
IMG = os.path.join(ROOT, 'public', 'images')


def iso(ts):
    return datetime.datetime.fromtimestamp(ts, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.%f')[:-3] + 'Z'


def trim(im, margin=2):
    """透明部分を切る。ほぼ透明（アルファ 16 以下）のうすいにじみは、数えない。余白は 2 画素"""
    bb = im.getchannel('A').point(lambda v: 255 if v > 16 else 0).getbbox()
    if not bb: return im
    return im.crop((max(0, bb[0] - margin), max(0, bb[1] - margin), min(im.width, bb[2] + margin), min(im.height, bb[3] + margin)))


ICON_SIZE = 128


def icon_fit(im):
    """アイコン: 透明な余白は切らず、128×128 の正方形に収める（縦横比を保つ。ちがう大きさなら、縮小・拡大して、中央に置く）"""
    if im.size == (ICON_SIZE, ICON_SIZE): return im
    r = min(ICON_SIZE / im.width, ICON_SIZE / im.height)
    sm = im.resize((max(1, round(im.width * r)), max(1, round(im.height * r))), Image.LANCZOS)
    out = Image.new('RGBA', (ICON_SIZE, ICON_SIZE), (0, 0, 0, 0))
    out.paste(sm, ((ICON_SIZE - sm.width) // 2, (ICON_SIZE - sm.height) // 2))
    return out


def apply_size(path, key, kind, d0, im):
    """画像の縦横比を、エントリへ反映（aspect、または scale の幅。高さは維持）"""
    ratio = im.width / im.height
    if kind in ('npc', 'object') and 'aspect' in d0:
        set_field(path, key, 'aspect', lambda _: str(round(ratio, 3)))
    elif 'scale' in d0:
        set_field(path, key, 'scale', lambda _: str(round(d0['scale'][1] * ratio, 2)))


def targets():
    """(データファイル, キー, sdId, 画像の相対パス, 種別) の一覧"""
    out = []
    p = os.path.join(ROOT, 'public/data/enemies.json')
    for k, v in json.load(open(p, encoding='utf-8')).items():
        if 'sdId' not in v:
            continue
        f = v.get('imageFile')
        if f is None:
            continue  # texture 指定の旧形式は、imageFile を持たないので対象外
        out.append((p, k, int(v['sdId']), 'enemies/' + f, 'enemy'))
    p = os.path.join(ROOT, 'public/data/npcs.json')
    for k, v in json.load(open(p, encoding='utf-8')).items():
        if 'sdId' in v:
            out.append((p, k, int(v['sdId']), v['texture'].replace('/images/', '', 1), 'npc'))
    p = os.path.join(ROOT, 'public/data/objects.json')
    for k, v in json.load(open(p, encoding='utf-8')).items():
        if 'sdId' in v and v.get('imageFile'):
            out.append((p, k, int(v['sdId']), 'objects/' + v['imageFile'], 'object'))
    p = os.path.join(ROOT, 'public/data/icons.json')   # 武器・防具・魔法・道具のアイコン（キー = アイテム ID。128×128・透過。余白は切らず、正方形のまま取り込む）
    for k, v in json.load(open(p, encoding='utf-8')).items():
        if isinstance(v, dict) and 'sdId' in v:
            out.append((p, k, int(v['sdId']), 'icons/%s.png' % k, 'icon'))
    return out


def set_field(path, key, field, fn):
    """JSON のテキストの書式を保ったまま、key エントリ内の最初の field を fn(旧値文字列) で置き換える"""
    t = open(path, encoding='utf-8').read()
    i = t.index('"%s": {' % key)
    m = re.compile(r'"%s": \[\s*([0-9.]+),' % field if field == 'scale' else r'"%s": ([0-9.]+)' % field).search(t, i)
    new = fn(m.group(1))
    t = t[:m.start(1)] + new + t[m.end(1):]
    open(path, 'w', encoding='utf-8').write(t)


def chest_targets():
    """宝箱: (キー, 閉じた画像の sdId, 開いた画像の sdId, 閉じた画像の名前, 開いた画像の名前)"""
    p = os.path.join(ROOT, 'public/data/objects.json')
    return [(k, int(v['dropSdId']), int(v['dropOpenSdId']), v['dropImage'], v['dropOpenImage'])
            for k, v in json.load(open(p, encoding='utf-8')).items() if 'dropSdId' in v and 'dropOpenSdId' in v]


def body_width(im, frac):
    """画像の下側（frac の割合）の、絵のある幅（画素）。宝箱の胴の幅"""
    a = im.convert('RGBA').getchannel('A').point(lambda v: 255 if v > 16 else 0)
    bb = a.crop((0, int(im.height * (1 - frac)), im.width, im.height)).getbbox()
    return bb[2] - bb[0]


def chest_align(key):
    """閉じた画像と開いた画像の胴の幅を、同じにそろえる: 閉じた画像の表示幅（dropWidth）を基準に、開いた画像の表示幅・縦横比を、エントリへ書く"""
    p = os.path.join(ROOT, 'public/data/objects.json')
    d = json.load(open(p, encoding='utf-8'))[key]
    c = Image.open(os.path.join(IMG, 'drop', d['dropImage'])); o = Image.open(os.path.join(IMG, 'drop', d['dropOpenImage']))
    w = d.get('dropWidth', 1.4)
    ow = w * (body_width(c, 0.4) / body_width(o, 0.3)) * o.width / c.width   # 閉じた胴の幅 = w × 胴/全幅（閉）。開いた胴の幅 = ow × 胴/全幅（開）。この 2 つを等しくする
    set_field(p, key, 'dropAspect', lambda _: str(round(c.width / c.height, 3)))
    set_field(p, key, 'dropOpenAspect', lambda _: str(round(o.width / o.height, 3)))
    set_field(p, key, 'dropOpenWidth', lambda _: str(round(ow, 3)))
    return round(ow, 3)


def chest_stale(api, man, force):
    """更新のあった宝箱（閉じた・開いたの、どちらかが更新）。戻り値: [(キー, [(sdId, 名前), ...])]"""
    out = []
    for key, cid, oid, cn, on in chest_targets():
        st = [(sid, n) for sid, n in ((cid, cn), (oid, on)) if sid in api and (force or
              man.get(str(sid), {}).get('imageUpdatedAt') != api[sid]['image_updated_at'] or not os.path.exists(os.path.join(IMG, 'drop', n)))]
        if st: out.append((key, st))
    return out


def chest_apply(sd, api, man, todo):
    for key, st in todo:
        for sid, n in st:
            im = trim(Image.open(io.BytesIO(urllib.request.urlopen(sd + api[sid]['image_path']).read())).convert('RGBA'))
            dst = os.path.join(IMG, 'drop', n)
            im.save(dst, optimize=True)
            man[str(sid)] = {'imageUpdatedAt': api[sid]['image_updated_at'], 'fileUpdatedAt': iso(os.path.getmtime(dst))}
        print('  宝箱 %-22s 開いた画像の幅を、胴の幅にそろえた: dropOpenWidth = %s' % (key, chest_align(key)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sd', default='http://127.0.0.1:3010')
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--id', type=int)
    ap.add_argument('--retrim', action='store_true')
    a = ap.parse_args()

    if a.retrim:                                    # 取り込み済みの画像を、切り直す（sdServer には、つながない）
        man = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else {}
        n = 0
        for path, key, sid, rel, kind in targets():
            dst = os.path.join(IMG, rel)
            if not os.path.exists(dst): continue
            if json.load(open(path, encoding='utf-8'))[key].get('cropBottom'): continue   # 下を切った画像は、切り直さない（切り取りは、取り込み時の 1 回）
            im0 = Image.open(dst).convert('RGBA'); im = trim(im0)
            if im.size == im0.size: continue
            im.save(dst, optimize=True)
            apply_size(path, key, kind, json.load(open(path, encoding='utf-8'))[key], im)
            if str(sid) in man: man[str(sid)]['fileUpdatedAt'] = iso(os.path.getmtime(dst))
            print('  ID %-4d %-32s %dx%d → %dx%d' % (sid, rel, im0.width, im0.height, im.width, im.height)); n += 1
        json.dump(dict(sorted(man.items(), key=lambda x: int(x[0]))), open(MANIFEST, 'w'), indent=2)
        open(MANIFEST, 'a').write('\n')
        print('切り直し: %d 枚' % n)
        return

    # sdServer の一覧は、1 回で返る件数に上限がある（limit を大きくしても 120 件ほど）。全件が取れるまで、offset でページ送りする
    api, off = {}, 0
    while True:
        res = json.load(urllib.request.urlopen('%s/api/images?limit=100&offset=%d' % (a.sd, off)))
        for i in res['items']: api[int(i['id'])] = i
        off += len(res['items'])
        if not res['items'] or off >= res.get('total', 0): break
    man = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else {}
    todo, seen = [], {}
    for path, key, sid, rel, kind in targets():
        if a.id and sid != a.id:
            continue
        if sid not in api:
            print('sdServer に ID %d がない: %s' % (sid, key)); continue
        if not api[sid]['image_path']:   # 予約登録だけで、まだ画像がない（それまでは、代わりの画像を使う）
            print('まだ画像がない（予約登録だけ）: ID %d %s' % (sid, key)); continue
        stale = a.force or man.get(str(sid), {}).get('imageUpdatedAt') != api[sid]['image_updated_at'] \
            or not os.path.exists(os.path.join(IMG, rel))
        if stale:
            todo.append((path, key, sid, rel, kind))
    ctodo = chest_stale(api, man, a.force)
    print('更新対象: %d 件（宝箱 %d 種）' % (len(todo), len(ctodo)))
    for path, key, sid, rel, kind in todo:
        print('  ID %-4d %-28s %s (sd: %s)' % (sid, rel, '' if a.apply else '←更新あり', api[sid]['image_updated_at']))
    for key, st in ctodo:
        print('  宝箱 %-22s %s' % (key, ' '.join('ID %d %s' % x for x in st) + ('' if a.apply else ' ←更新あり')))
    if not a.apply:
        return

    done = set()
    for path, key, sid, rel, kind in todo:
        if sid not in done:
            src = Image.open(io.BytesIO(urllib.request.urlopen(a.sd + api[sid]['image_path']).read())).convert('RGBA')
            seen[sid] = icon_fit(src) if kind == 'icon' else trim(src)
            drop = os.path.join(IMG, 'drop', '%s.png' % key)
            if kind == 'icon' and os.path.exists(drop): src.save(drop, optimize=True)   # 素材は、地面に落ちる絵も、同じ画像から（元の大きさのまま）
            done.add(sid)
        im = seen[sid]
        d0 = json.load(open(path, encoding='utf-8'))[key]
        crop = d0.get('cropBottom')   # 画像の下を切り取る割合（世界樹: 根の広がりを切る）。切った後の板の高さ = fullHeight × (1 - crop)
        if crop: im = im.crop((0, 0, im.width, int(im.height * (1 - crop))))
        if d0.get('flip'): im = ImageOps.mirror(im)   # エントリに flip: true があれば、左右を反転して取り込む（同じ sdId の画像で、向きの違う 2 枚を作る。狛犬の左右）
        dst = os.path.join(IMG, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        im.save(dst, optimize=True)
        apply_size(path, key, kind, d0, im)
        if crop and 'fullHeight' in d0: set_field(path, key, 'height', lambda _: str(round(d0['fullHeight'] * (1 - crop), 2)))
        man[str(sid)] = {'imageUpdatedAt': api[sid]['image_updated_at'], 'fileUpdatedAt': iso(os.path.getmtime(dst))}
    chest_apply(a.sd, api, man, ctodo)
    json.dump(dict(sorted(man.items(), key=lambda x: int(x[0]))), open(MANIFEST, 'w'), indent=2)
    open(MANIFEST, 'a').write('\n')
    print('取り込み完了: %d 件（画像 %d 枚）' % (len(todo), len(done)))


if __name__ == '__main__':
    main()
