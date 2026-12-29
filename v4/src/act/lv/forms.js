// 剑碰到什么，变成什么。只在本关里变，出了这一关就变回来。
// tint 是剑身换的颜色 [刃, 剑身, 血槽, 光]；tip 是套在剑尖上的东西，inset 是往回套多深（米）；flip 跟着挥剑的方向翻面；bend 是整把剑往前弯多少（格）。
// feel 是手感：arc 扫多宽、dur 挥多慢、dmg 多疼、pow 打多远、cool 收招多久、mv 人走多快、reach 套上的头多伸出去几米、room 给头留几格别串怪。
// 越打越彻底、什么时候变、什么时候没，写在各关自己的文件里。
import { merge, sph, rbox, cyl } from '../../engine/geo.js';
import { cast, has } from '../../cast.js';
import { fistGeo } from '../../models.js';
import { lay } from '../../blade.js';
export const FEEL = { arc: 1, dur: 1, dmg: 1, pow: 1, cool: 1, mv: 1, reach: 0, room: 0 };
/** 模型没装上时先拿个圆疙瘩顶着 */
const head = (k, c) => () => (has(k) ? lay(cast(k)) : merge([{ g: rbox(1.1, 0.5, 1.5, 0.2), c, p: [0, 0, 0.8] }]));
export const FORMS = {
  /** 割麦子：缠满麦秆，弯成大镰刀 */
  sickle: { tint: [0xfff6d8, 0xffdf7e, 0xf2b83a, 0xffd84a], tip: head('props_tipsa.sickle', 0xffc83a), inset: 1, flip: true, bend: 0.3, feel: { arc: 1.83, dur: 1.25, reach: 0.9, room: 0.3 } },
  /** 野猪赛道：泥裹成的大棒 */
  club: { tint: [0xd9a878, 0xb87848, 0x8a5230, 0xffc890], tip: head('props_tipsa.club', 0x9a6238), inset: 0.95, feel: { dur: 1.35, dmg: 1.8, pow: 2, cool: 1.3, reach: 0.9, room: 0.35, bat: 6 } },
  /** 烤串摊：烤红了。凉下来还是原来的颜色 */
  hot: { feel: {} },
  /** 蛙塘：一条长舌头 */
  tongue: { tint: [0xffd0da, 0xff98ac, 0xf2708c, 0xffb8c8], tip: head('props_tipsa.tongue', 0xff8aa0), inset: 0.95, big: 1.4, feel: { dur: 1.3, reach: 0.6, room: 0.3, yank: true, whip: 0.9 } },
  /** 守蛋：剑尖拖着火 */
  tail: { tint: [0xfff2c0, 0xffc890, 0xff8a4a, 0xffb040], feel: { dur: 0.78, arc: 1.12, mv: 1.12 } },
  /** 门神：石拳头套上来，成了大锤 */
  hammer: { tint: [0xffffff, 0xe8dcf0, 0xb8a4d0, 0xffd84a], tip: () => { const g = fistGeo(); g.computeBoundingBox(); const b = g.boundingBox, k = 1.75 / (b.max.y - b.min.y); g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); g.scale(k, k, k); return lay(g); }, inset: 0.75, feel: { arc: 0.95, dur: 1.75, dmg: 2.3, pow: 1.5, cool: 1.8, mv: 0.94, reach: 0.95, room: 0.35, slam: true } },
  /** 滑雪：犁着雪结起来的冰壳 */
  crust: { tint: [0xffffff, 0xd6f3ff, 0x8fd8ff, 0x8ff0ff], tip: head('props_tipsb.crust', 0xbfe8ff), inset: 0.9, big: 1.15, feel: { dmg: 1.3, room: 0.3 } },
  /** 冰湖：剑尖冻出一个弯头，成了冰球杆 */
  stick: { tint: [0xffffff, 0xd6f3ff, 0x8fd8ff, 0x8ff0ff], tip: head('props_tipsb.stick', 0x9fe2ff), inset: 0.95, big: 1.15, flip: true, feel: { room: 0.3 } },
};
