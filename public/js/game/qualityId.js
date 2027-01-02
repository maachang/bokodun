// 素材の品質と、道具の ID の対応（「素材 ID + _q1〜_q3」）。ほかの部品を読み込まない（どこからでも使えるように）。仕様は docs/item-spec.md 6 章
//   保存の検証（validates/character.js）も、同じ形の ID を受け付ける。変えるときは、両方を直す
export const MAX_QUALITY = 3;
export const QUALITY_PRICE = [1, 2, 4, 8];   // 売値の倍率（+0〜+3。ユーザー決定 2026-12-21）

const MARK = /_q([1-3])$/;
export const qualityOf = (id) => Number(MARK.exec(id ?? '')?.[1] ?? 0);
export const baseItemId = (id) => String(id ?? '').replace(MARK, '');
export const qualityId = (base, q) => (q > 0 ? `${base}_q${q}` : base);
// 品質の付く素材か（食べられる素材＝肉には、付かない。仮）
export const hasQuality = (def) => !def?.eat;
