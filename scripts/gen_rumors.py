#!/usr/bin/env python3
"""パブの情報（public/data/rumors.json）の places・pubs（どの外のマップにあるか）を、マップのつながり（links）から作り直す。
   町・村・ダンジョンを足す・動かしたときに実行する: python3 scripts/gen_rumors.py
   文章・情報料（hints・tips・near・price など）は手で書いたもので、変えない。"""
import collections, glob, json, os, re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'data')
load = lambda f: json.load(open(os.path.join(ROOT, f), encoding='utf8'))
maps = {os.path.basename(f)[:-5]: json.load(open(f, encoding='utf8')) for f in sorted(glob.glob(os.path.join(ROOT, 'maps', '*.json')))}
WORLD = re.compile(r'w_\d+_\d+$')
near = collections.defaultdict(set)
for i, m in maps.items():
    for t in re.findall(r'"nextMap": "([^"]+)"', json.dumps(m.get('links') or {})):
        near[i].add(t); near[t].add(i)


def cell_of(i):
    """つながりをたどって、最初に着く外のマップ。1 つに決まらない（テスト用のひな形）ときは None"""
    seen, q = {i}, [i]
    while q:
        hit = sorted(x for x in q if WORLD.match(x))
        if hit: return hit[0] if len(hit) == 1 else None
        q = [y for x in q for y in sorted(near[x]) if not (y in seen or seen.add(y))]
    return None


bosses = {k for k, v in load('enemies.json').items() if isinstance(v, dict) and v.get('boss')}
D = load('rumors.json')
D['places'] = {}
for i in load('deepDungeons.json')['final']['seal']:
    m = maps[i]; text = json.dumps([m.get('enemies'), m.get('foes'), m.get('legend')]); c = cell_of(i)
    D['places'][i] = {'map': c, 'area': maps[c]['name'], 'bosses': [b for b in load('enemies.json') if b in bosses and f'"{b}"' in text]}
D['pubs'] = {i: c for i in maps if re.match(r'(city_inn|town_pub|village_pub)', i) and '_2f' not in i for c in [cell_of(i)] if c}


def dump(v, depth=0):
    """2 段目までは 1 行 1 件"""
    if isinstance(v, dict) and depth < 2 and any(isinstance(x, (dict, list)) for x in v.values()):
        pad = ' ' * (depth + 1)
        return '{\n' + ',\n'.join(f'{pad}{json.dumps(k, ensure_ascii=False)}: {dump(x, depth + 1)}' for k, x in v.items()) + '\n' + ' ' * depth + '}'
    return json.dumps(v, ensure_ascii=False)


open(os.path.join(ROOT, 'rumors.json'), 'w', encoding='utf8').write(dump(D) + '\n')
print('places', len(D['places']), 'pubs', len(D['pubs']))
