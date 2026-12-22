// 第四关：霜月剑冢。雪原上插满历代剑客的巨剑，粉色极光压在冰蓝天幕上；三座剑冢碑守着三条剑道。
export default {
  id: 's4', name: '霜月剑冢', sub: '每把大剑，都曾嫌自己太短', seed: 53, radius: 61, shape: [[2, 0.05, 2.6], [3, 0.055, 0.8], [6, 0.03, 1.1]],
  look: { sky: 0xffd0e4, sun: 0xffe4ee, sunI: 2.0, hemiSky: 0xe4ecff, hemiGround: 0x8aa8f0, hemiI: 1.5, fog: [1.6, 4.4], sunDir: [0.6, 1, 0.45] },
  sky: {
    low: 0x7aa0ec, haze: 0xffcfe4, mid: 0xb8a8f4, top: 0x3a55c8, lay: 'peak', layC: [0x7f9ce8, 0x9fb4f2, 0xc8c8f8, 0xffffff], accent: '0.85',
    sun: { az: 0.36, el: 0.22, r: 0.11, c: 0xffffff, halo: 0xfff0fa }, stars: 0.8, aurora: [0x5cf0d0, 0xff8ad8],
    sea: { base: 0x8fb0f0, shade: 0xb0c4f8, puff: 0xd8def8, light: 0xffeef6 }, clouds: { n: 22, c: 0xb4c4f4, c2: 0xfff2fa, emissive: 0x282848 }, islet: 'ice', islets: 12,
    motes: { kind: 'snow', n: 320, c: [0xffffff, 0xe4f0ff, 0xffe4f2], vel: [1.6, -2.1, 0.7], size: 0.13, h: 18, sway: 1.2 }, glowA: 0.85,
  },
  ground: { style: 'snow', top: 0xcfdffa, top2: 0xb4ccf6, top3: 0xe6f0fe, edge: 0x92b2f0, rim: 0xffffff, side: 0x86a4ec, side2: 0x5c70c8, deep: 0x9cb6f2, path: 0xb4cbf4, path2: 0x86a4e4, ice: true, water: 0x7fd0f8, water2: 0x5ab4f0, foam: 0xf4ffff },
  grass: { n: 1700, shape: 'shard', c0: 0x7fb4f0, c1: 0xf4fcff, c2: 0xffb0dc, h: 0.9 },
  finisher: { pitch: 0.23 },
  music: 'ice', growL0: 6, xpK: 4.56, killK: 0.25, coinK: 0.55, ultK: 0.7, hpMul: 4.4, bossHpMul: 2.4, coinMul: 1.8, goalLen: 41,
  quota: 900, alive: [22, 69], rate: [5.6, 8.6], regrow: 9,
  table: [{ id: 'swordling', w: 3.4, from: 0, n: [6, 10], form: 'flock' }, { id: 'snowman', w: 3.4, from: 0, n: [4, 7], form: 'arc' }, { id: 'golem', w: 1.5, from: 0.2, n: [1, 3], max: 6 }, { id: 'icemage', w: 1.7, from: 0.38, n: [2, 3], max: 7 }, { id: 'goblin', w: 2, from: 0.1, n: [6, 9], form: 'line' }],
  elites: [0.24, 0.48, 0.7, 0.9],
  boss: 'swordsaint',
  build(w) {
    const g = w.rng, stick = (l = 0.2) => ({ lean: g.range(0.04, l), leanDir: g.range(0, 6.28) });
    // 冻湖在东南，剑道自南向北，再分向东西两座碑
    w.pool(27, 18, 8.5); w.pool(34, 11, 6); w.pool(21, 25, 5); w.pool(36, 20, 5);
    w.path([[-2, 64], [2, 46], [-2, 26], [0, 0], [1, -18], [0, -38]], 4.4); w.path([[0, -8], [-16, -12], [-32, -8], [-41, -4]], 3.2); w.path([[1, -18], [16, -24], [31, -27]], 3.2);
    w.addProp('tomb', 0, -46, { rot: 0, scale: 1.2 }); w.addProp('tomb', -46, -3, { rot: 1.4, scale: 1 }); w.addProp('tomb', 37, -31, { rot: -0.85, scale: 1 });
    // 七把擎天巨剑：远远就能看见的主角
    for (const [x, z, r, s] of [[-17, -31, 0.3, 1], [19, -39, -0.35, 1.08], [-33, 19, 0.8, 1.05], [45, -8, -0.9, 0.95], [28, 40, 2.6, 1], [-20, 45, 3.5, 0.92], [14, 9.5, 0.5, 0.9]]) w.addProp('sword5', x, z, { rot: r, scale: s, ...stick(0.13) });
    // 剑道两侧列剑
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) w.put(i % 2 ? 'sword3b' : 'sword3', s * 6, 38 - i * 14.5 - (s > 0 ? 3 : 0), { rot: s * 0.3, scale: 0.95, ...stick(0.12) });
    w.ring('sword3', 0, -46, 9.5, 6, { a0: 1.9, arc: 2.5, scale: 1, ...stick(0.14) }); w.ring('sword1', -46, -3, 6, 7, { a0: 0.2, arc: 3 }); w.ring('sword1', 37, -31, 6, 7, { a0: 3.6, arc: 3 });
    // 乱剑坡：一片插得横七竖八
    for (const [x, z, r, n] of [[-22, 4, 7, 8], [12, -12, 5, 5], [-30, -30, 8, 9], [40, 34, 6, 6], [-10, 16, 5, 5], [30, -14, 6, 6], [-42, 28, 7, 7], [12, 34, 6, 6], [-26, 36, 6, 6]]) for (let i = 0; i < n; i++) w.grove('sword1', x, z, r, 1, stick(0.42));
    for (const [x, z, r, n] of [[-26, -21, 6, 3], [43, 8, 6, 2], [-40, 14, 5, 2], [8, 46, 6, 2], [27, -45, 6, 2]]) for (let i = 0; i < n; i++) w.grove('sword3', x, z, r, 1, stick(0.24));
    // 小墓碑方阵
    for (const [cx, cz, a] of [[-14, 28, 0.2], [-34, -17, 0.5], [18, -30, -0.4], [15, 20, 0.1]]) for (let i = 0; i < 9; i++) { const u = (i % 3 - 1) * 2.7, v = (Math.floor(i / 3) - 1) * 2.7; w.put('grave', cx + u * Math.cos(a) + v * Math.sin(a), cz - u * Math.sin(a) + v * Math.cos(a), { rot: a, scale: g.range(0.95, 1.2), ...stick(0.14) }); }
    for (const [x, z, r] of [[-9, -24, 0.4], [22, -2, 1.2], [-22, -40, 0.9], [44, 22, 1.8], [-38, 38, 0.2], [9, 26, -0.4], [-50, -20, 1.2], [48, -22, 0.4]]) w.put('icewall', x, z, { rot: r });
    for (const [x, z, r, n] of [[-44, -30, 8, 9], [14, -52, 6, 6], [52, 0, 5, 6], [38, 44, 7, 8], [-10, 53, 6, 6], [-50, 16, 5, 6], [-30, -46, 6, 7]]) w.grove('pine', x, z, r, n);
    w.scatter('pine', 9, { r0: 15 }); w.scatter('ice2', 12, { r0: 12, tint: 0xffffff }); w.grove('ice2', 27, 18, 9, 4, { force: true }); w.scatter('ice', 24, { r0: 7, clump: 3, spread: 2 });
  },
};
