"""世界の外のマップの物体 ID の登録表（物体名 → 番号）。

これまでは、「1 文字＝物体 1 つ」で、文字を手で選んでいた（文字が足りなくなり、ほかの部品と衝突して、壁に化けた。ユーザー指示 2026-11-30）。
今は、物体名で書く: `O.cattail_single`（番号の int）。番号は、object_ids.json に保存する。
  ・これまでの物体の番号は、そのまま（マップ JSON の番号が変わらない）。
  ・新しい物体は、`O.add('名前')` で、2000 以降の空いている番号を自動で割り当てて、object_ids.json に保存する（衝突しない・枯渇しない）。
  ・番号から名前: `O.name_of(番号)`。
"""
import json, os

_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'object_ids.json')
NEW_ID_FROM = 2000


class _Objects:
    def __init__(self):
        self.ids = json.load(open(_PATH, encoding='utf-8'))
        self._names = {v: k for k, v in self.ids.items()}
        assert len(self._names) == len(self.ids), 'object_ids.json: 同じ番号が、複数の名前にある'

    def __getattr__(self, name):
        try: return self.__dict__['ids'][name]
        except KeyError: raise AttributeError(f'物体 {name!r} は、object_ids.json にない（新しい物体は O.add({name!r}) で登録する）') from None

    def add(self, name):
        """新しい物体を登録する（すでにあれば、その番号）。2000 以降の、空いている番号を割り当てて、保存する"""
        if name in self.ids: return self.ids[name]
        i = max(NEW_ID_FROM, max(self.ids.values()) + 1)
        self.ids[name] = i; self._names[i] = name
        json.dump(dict(sorted(self.ids.items(), key=lambda kv: kv[1])), open(_PATH, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        return i

    def name_of(self, i):
        return self._names[int(i)]

    def __contains__(self, name):
        return name in self.ids


O = _Objects()
