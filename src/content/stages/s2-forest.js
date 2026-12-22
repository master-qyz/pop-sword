// 第二关：蘑菇幽林。青紫暮色，巨菇当伞盖，荧光从脚下亮起；三座精灵树屋藏在林子深处。
export default {
  id: 's2', name: '蘑菇幽林', sub: '蘑菇比树高，胆子比剑大', seed: 23, radius: 54, shape: [[2, 0.06, 0.6], [3, 0.05, 2.1], [7, 0.02, 0.4]],
  look: { sky: 0xb48ae0, sun: 0xd8c4ff, sunI: 2.0, hemiSky: 0xb8e4ff, hemiGround: 0x8a62d8, hemiI: 1.5, fog: [1.5, 4.0], sunDir: [0.5, 1, 0.3] },
  sky: {
    low: 0x2a2470, haze: 0xc48ae4, mid: 0x5a5cc8, top: 0x1c1a5c, lay: 'shroom', layC: [0x3a2f86, 0x5a48ac, 0x8a68cc, 0x8ffcf0], accent: '0.9',
    sun: { az: -0.42, el: 0.2, r: 0.085, c: 0xe8fff4, halo: 0x9fe8f0, crescent: [0.045, 0.02] }, stars: 0.9,
    sea: { base: 0x3a3490, shade: 0x5a4ab4, puff: 0x8a6cd4, light: 0xc49af0 }, clouds: { n: 22, c: 0x6a58c0, c2: 0xc8a4f4, emissive: 0x181038 }, islet: 'forest', islets: 11,
    motes: [{ kind: 'glow', n: 260, c: [0x7ffff0, 0xb8ff8a, 0xffe07a, 0xff9ae0], vel: [0.25, 0.4, 0.15], size: 0.2, h: 9, sway: 1.8 }],
  },
  ground: { style: 'moss', top: 0x2f9a90, top2: 0x26807e, top3: 0x4cb898, edge: 0x5a4ab8, rim: 0x7ff0c0, side: 0x6a4a9a, side2: 0x44307a, deep: 0x4a3c9c, path: 0x7f80c0, path2: 0x453f8c, water: 0x5ff6e6, water2: 0x2fc0ec, foam: 0xd0fff4 },
  grass: { n: 5200, c0: 0x1f6f78, c1: 0x63dcb4, c2: 0xff9ae0, h: 1.05 },
  finisher: { pitch: 0.24 },
  music: 'forest', growL0: 5.4, xpK: 2.75, killK: 0.4, coinK: 0.55, hpMul: 1.7, bossHpMul: 1.35, coinMul: 1.5, goalLen: 21,
  quota: 680, alive: [20, 57], rate: [4.8, 7], regrow: 20,
  table: [{ id: 'bat', w: 4, from: 0, n: [8, 13], form: 'flock' }, { id: 'sprout', w: 3.4, from: 0, n: [4, 7] }, { id: 'boar', w: 2, from: 0.18, n: [2, 4], form: 'arc', max: 8 }, { id: 'sporeling', w: 3, from: 0.34, n: [5, 9] }, { id: 'shroom', w: 1, from: 0.55, n: [2, 4], max: 6 }],
  elites: [0.32, 0.58, 0.84],
  boss: 'treant',
  build(w) {
    const g = w.rng, warm = () => ({ tint: g.pick([0xffffff, 0xffffff, 0xffe0c8, 0xe0e4ff]) });
    // 荧光湖居中偏北，溪水从湖里流向东南；林间小径绕湖一圈，三岔通往三座树屋
    w.pool(4, -17, 6.5); w.pool(-3, -21, 5); w.pool(10, -14, 3.6); w.stream([[9, -13], [18, -6], [25, 6], [36, 12], [54, 16]], 2.6); w.pool(26, 7, 3.4);
    w.path([[2, 56], [-3, 36], [2, 18], [0, 0], [-9, -8], [-14, -20], [-8, -32], [4, -34], [16, -27], [19, -16]], 3); w.path([[-14, -20], [-26, -23], [-34, -24]], 2.4); w.path([[16, -27], [27, -31]], 2.4); w.path([[2, 18], [16, 24], [27, 29]], 2.4); w.path([[0, 0], [-14, 6], [-27, 10]], 2.4);
    w.addProp('elf', -38.5, -24, { rot: 0.95, scale: 1 }); w.addProp('elf', 32, -33.5, { rot: -0.75, scale: 1.08 }); w.addProp('elf', 31.5, 32, { rot: -2.3, scale: 0.95 });
    // 巨菇王庭：西侧一圈大伞盖
    w.ring('cap3', -33, 12, 7.5, 5, { a0: 2.2, arc: 4.4, pad: 0.1 }); w.put('horn2', -33, 12, { scale: 1.1 }); w.grove('mini', -32, 12, 5.5, 9);
    for (const [x, z] of [[14, -37], [-20, -36], [41, -8], [-9, 31], [40, 18], [-24, 32]]) w.put('cap3', x, z);
    for (const [x, z] of [[-24, -14], [10, 12.5], [19, 14], [-13, 22], [28, -20], [-3, -41], [-44, 0], [14, 42], [36, 4]]) w.put('root', x, z);
    for (const [x, z, r, n] of [[-24, -31, 7, 4], [22, 38, 6, 3], [36, -20, 6, 4], [-16, 38, 7, 4], [8, 27, 4, 2], [20, -9, 4, 2], [-20, 0, 4, 2]]) w.grove('cap2', x, z, r, n);
    for (const [x, z, r, n] of [[13, -22, 4, 3], [-11, -27, 4, 3], [30, 13, 5, 4], [-40, 22, 6, 4], [2, 40, 5, 3]]) w.grove('horn2', x, z, r, n);
    // 暮色树林围住外圈，靠近中央只剩零星
    for (const [x, z, r, n] of [[-31, -36, 8, 10], [18, -44, 7, 8], [44, -18, 6, 7], [40, 30, 7, 9], [-32, 34, 8, 11], [-46, 8, 5, 6], [12, 34, 6, 7], [-16, -8, 4, 4], [22, 19, 4, 4]]) w.grove('dusk', x, z, r, n, warm());
    w.scatter('cap1', 15, { r0: 9, clump: 2, spread: 3 }); w.scatter('horn1', 11, { r0: 9, clump: 2, spread: 2.4 }); w.scatter('moss', 12, { r0: 11, clump: 1 });
    w.scatter('mini', 20, { r0: 6, clump: 3, spread: 2 }); w.scatter('fern', 24, { r0: 6, clump: 3, spread: 2.2 });
    w.addFlora({ n: 380, shape: 'flower', c0: 0x2f8f88, c2: 0xffffff, colors: [0x7ff6ff, 0xc8a4ff, 0xff9ae0], h: 0.9, patch: [[4, -9, 5], [-7, -14, 4], [28, 12, 5], [-22, 9, 5], [5, 24, 5]] });
  },
};
