// 剑阶：剑长达到 min 米即进入该阶，决定剑的颜色与"能斩断什么"。
// cut 是该阶新解锁的可斩物描述；道具的 tier 字段与此下标对应。
export const TIERS = [
  { min: 0,  name: '凡铁', cut: '杂草木栏', edge: 0xffffff, face: 0xbfd4ea, dark: 0x7f97bd, glow: 0x8fe9ff, trail: 0xffffff, trail2: 0x7fd8ff },
  { min: 5,  name: '青锋', cut: '树木',     edge: 0xf2fff4, face: 0x7df0b0, dark: 0x2aa978, glow: 0xc8ff5e, trail: 0xe9ff9e, trail2: 0x38e08a },
  { min: 8,  name: '赤焰', cut: '巨石',     edge: 0xfff3c4, face: 0xff9a3d, dark: 0xe04a2b, glow: 0xffe14a, trail: 0xffe98a, trail2: 0xff6a2b },
  { min: 12, name: '紫电', cut: '房屋营帐', edge: 0xfbeaff, face: 0xb779ff, dark: 0x6a35d9, glow: 0x7af6ff, trail: 0xd9f6ff, trail2: 0x9a4dff },
  { min: 17, name: '金虹', cut: '石柱高塔', edge: 0xffffff, face: 0xffd84a, dark: 0xe89a10, glow: 0xffffff, trail: 0xffffff, trail2: 0xffc21f },
  { min: 24, name: '霜月', cut: '城墙巨像', edge: 0xffffff, face: 0x8fd3ff, dark: 0x3b74f2, glow: 0xffffff, trail: 0xffffff, trail2: 0x4a8dff },
  { min: 32, name: '开天', cut: '万物',     edge: 0xffffff, face: 0xff6fae, dark: 0xb51f8a, glow: 0xfff06a, trail: 0xfff4b0, trail2: 0xff3f9a },
];
export const tierOf = (len) => { let t = 0; for (let i = 0; i < TIERS.length; i++) if (len >= TIERS[i].min) t = i; return t; };
