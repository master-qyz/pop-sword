// 赤沙遗迹
export default {
  id: 's3', name: '赤沙遗迹', sub: '剑，才刚刚睡醒', seed: 11, radius: 52,
  look: { sky: 0x8fdcff, sun: 0xfff0cf, sunI: 2.3, hemiSky: 0xffffff, hemiGround: 0x9fd06a, hemiI: 1.55, fog: [1.6, 4.2] },
  ground: { top: 0x7ed957, top2: 0x68c94c, top3: 0xa4e86a, edge: 0x4fae3e, side: 0xb8754a, side2: 0x7a4a3a },
  grass: { n: 6500, c0: 0x3d9e3f, c1: 0x9bec5a, c2: 0xffe45c, h: 1 },
  music: 'desert', growL0: 6, hpMul: 1, coinMul: 1, goalLen: 11,
  // 导演参数：quota 为召出 Boss 所需击杀；alive 为场上同时存在数；table 按进度(0-1)解锁
  quota: 170, alive: [12, 34],
  table: [{ id: 'cactus', w: 3, from: 0.00 }, { id: 'skeleton', w: 3, from: 0.15 }, { id: 'scorpion', w: 3, from: 0.30 }, { id: 'mummy', w: 3, from: 0.45 }],
  elites: [0.4, 0.75],
  boss: 'sandworm',
  build(w) {
    w.scatter('hut', 5, { r0: 20, r1: 0.82, pad: 3, scale: 1 });
    w.scatter('tree', 26, { r0: 9, clump: 4, spread: 6 });
    w.scatter('rock', 16, { r0: 10 });
    w.scatter('fence', 16, { r0: 8, clump: 2, spread: 2.5 });
    w.scatter('bush', 40, { r0: 6, clump: 3, spread: 3 });
  },
};
