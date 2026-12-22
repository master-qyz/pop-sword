// 名剑（可在兵器架切换）。每把剑：外形 + 一条改变玩法的特性。
// profile(z, len) 返回宽度倍率，或 { w, x }（x 为中线偏移，单位半宽）。
import { merge, box, cyl, sph, rbox } from '../render/geo.js';

const basicHilt = (grip, guard, gem) => () => merge([
  { g: cyl(0.075, 0.085, 0.5, 8), c: grip, p: [0, 0, -0.3], r: [Math.PI / 2, 0, 0] },
  { g: rbox(0.72, 0.15, 0.17, 0.06), c: guard, p: [0, 0, 0] },
  { g: sph(0.12, 10, 8), c: gem, p: [0, 0, -0.6] },
  { g: box(0.16, 0.2, 0.2), c: gem, p: [0, 0, 0.02] },
]);

export const SWORDS = {
  iron: {
    id: 'iron', name: '初心剑', price: 0, desc: '村口铁匠随手打的剑，据说"用着用着就长了"。', trait: '均衡，无特性',
    hilt: basicHilt(0x8a4b2b, 0xf2b632, 0xe8413c), width: 1, tip: 4.2,
    apply() {},
  },
};
export const swordList = () => Object.values(SWORDS);
