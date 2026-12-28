// 地形：一座岛的字符画 → 格子。画面底子（岛、反弹光、特效）都从这儿问"这一格是什么"。
export const T = { land: 0, void: 1, water: 2, ice: 3, rock: 4, door: 5, wood: 6 };
export const HEAD = 20;
const FROM = { '.': 0, ' ': 1, '~': 2, _: 3, '#': 4, D: 5, T: 6 };
export function parse(def) {
  const rows = def.rows, h = rows.length, w = Math.max(...rows.map((r) => r.length)), s = new Uint16Array(HEAD + w * h * 2); let door = null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = rows[y][x] ?? ' '; s[HEAD + (y * w + x) * 2] = FROM[c] ?? 1; if (c === 'D') door = [x, y]; }
  return { w, h, start: s, door, boss: def.boss ?? null, def };
}
export const terr = (lv, s, x, y) => (x < 0 || y < 0 || x >= lv.w || y >= lv.h ? T.void : s[HEAD + (y * lv.w + x) * 2]);
export const setTerr = (lv, s, x, y, t) => { s[HEAD + (y * lv.w + x) * 2] = t; };
