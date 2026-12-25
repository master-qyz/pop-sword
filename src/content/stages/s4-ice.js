// 第四关：霜月剑冢。雪原上插满历代剑客的巨剑，粉色极光压在冰蓝天幕上；三座剑冢碑守着三条剑道。
const DIM = 0x9fb4e8; // 剑冢的旧剑一律压成灰蓝，和雪地贴着
export default {
  id: 's4', name: '霜月剑冢', sub: '每把大剑，都曾嫌自己太短', seed: 53, radius: 61, shape: [[2, 0.05, 2.6], [3, 0.055, 0.8], [6, 0.03, 1.1]],
  look: { sky: 0xffd0e4, sun: 0xffe4ee, sunI: 2.0, hemiSky: 0xe4ecff, hemiGround: 0x8aa8f0, hemiI: 1.5, fog: [1.6, 4.4], sunDir: [0.6, 1, 0.45] },
  sky: {
    low: 0x7aa0ec, haze: 0xffcfe4, mid: 0xb8a8f4, top: 0x3a55c8, lay: 'peak', layC: [0x7f9ce8, 0x9fb4f2, 0xc8c8f8, 0xffffff], accent: '0.85',
    sun: { az: 0.36, el: 0.22, r: 0.11, c: 0xffffff, halo: 0xfff0fa }, stars: 0.8, aurora: [0x5cf0d0, 0xff8ad8],
    sea: { base: 0x8fb0f0, shade: 0xb0c4f8, puff: 0xd8def8, light: 0xffeef6 }, clouds: { n: 22, c: 0xb4c4f4, c2: 0xfff2fa, emissive: 0x282848 }, islet: 'ice', islets: 12,
    motes: { kind: 'snow', n: 320, c: [0xffffff, 0xe4f0ff, 0xffe4f2], vel: [1.6, -2.1, 0.7], size: 0.13, h: 18, sway: 1.2 }, glowA: 0.85,
  },
  // 雪地压到中间调、花纹收淡：雪人冰法师是白的，得靠地比它们暗
  ground: { style: 'snow', top: 0x98b3ef, top2: 0x8ca8ea, top3: 0xacc4f7, edge: 0x7f9ee6, rim: 0xffffff, side: 0x86a4ec, side2: 0x5c70c8, deep: 0x9cb6f2, path: 0x839ee4, path2: 0x6f8ad8, ice: true, water: 0x7fd0f8, water2: 0x5ab4f0, foam: 0xf4ffff },
  grass: { n: 1100, shape: 'shard', c0: 0x7096e0, c1: 0xb4ccf8, c2: 0xb0a8f0, h: 0.8 },
  finisher: { pitch: 0.23 },
  music: 'ice', home: 3,
  table: [{ id: 'snowman', w: 3.2, from: 0, n: [2, 4], form: 'arc' }, { id: 'swordling', w: 3.2, from: 0, n: [2, 4] }, { id: 'goblin', w: 2.2, from: 0.1, n: [3, 5], form: 'line' }, { id: 'icemage', w: 2, from: 0.3, n: [2, 3], max: 5 }],
  boss: 'swordsaint',
  build(w) {
    const g = w.rng, stick = (l = 0.2) => ({ lean: g.range(0.04, l), leanDir: g.range(0, 6.28) });
    // 冻湖在东南，剑道自南向北，再分向东西两座碑
    w.pool(27, 18, 8.5); w.pool(34, 11, 6); w.pool(21, 25, 5); w.pool(36, 20, 5);
    w.path([[-2, 64], [2, 46], [-2, 26], [0, 0], [1, -18], [0, -38]], 4.4); w.path([[0, -8], [-16, -12], [-32, -8], [-41, -4]], 3.2); w.path([[1, -18], [16, -24], [31, -27]], 3.2);
    w.addProp('tomb', 0, -46, { rot: 0, scale: 1.2, grade: 1 }); w.addProp('tomb', -46, -3, { rot: 1.4, scale: 1 }); w.addProp('tomb', 37, -31, { rot: -0.85, scale: 1 });
    // 插着的剑全退到半径 30 米开外，围成一圈看台：中间是打架的地方，会飞的剑才是怪
    for (const [x, z, r, s] of [[-17, -33, 0.3, 1], [21, -40, -0.35, 1.08], [-34, 17, 0.8, 1.05], [45, -8, -0.9, 0.95], [28, 40, 2.6, 1], [-20, 45, 3.5, 0.92], [-40, -22, 0.5, 0.9]]) w.addProp('sword5', x, z, { rot: r, scale: s, ...stick(0.13), grade: 1 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) w.put(i % 2 ? 'sword3b' : 'sword3', s * (8.5 + i), 34 + i * 8, { rot: s * 0.3, scale: 0.95, grade: 0, tint: DIM, ...stick(0.12) });
    w.ring('sword3', 0, -46, 9.5, 6, { a0: 1.9, arc: 2.5, scale: 1, tint: DIM, ...stick(0.14) }); w.ring('sword1', -46, -3, 6, 7, { a0: 0.2, arc: 3, tint: DIM }); w.ring('sword1', 37, -31, 6, 7, { a0: 3.6, arc: 3, tint: DIM });
    // 乱剑坡：贴着岛边，一片插得横七竖八
    for (const [x, z, r, n] of [[-32, -36, 7, 8], [42, 34, 6, 6], [-44, 28, 7, 7], [14, 48, 6, 6], [-30, 42, 6, 6], [51, -20, 5, 5]]) for (let i = 0; i < n; i++) w.grove('sword1', x, z, r, 1, { tint: DIM, ...stick(0.42) });
    for (const [x, z, r, n] of [[-46, 14, 5, 2], [47, 12, 5, 2], [6, 50, 5, 2], [27, -46, 6, 2]]) for (let i = 0; i < n; i++) w.grove('sword3', x, z, r, 1, { tint: DIM, ...stick(0.24) });
    // 小墓碑方阵
    for (const [cx, cz, a] of [[-19, 31, 0.2], [-34, -13, 0.5], [22, -28, -0.4]]) for (let i = 0; i < 9; i++) { const u = (i % 3 - 1) * 2.7, v = (Math.floor(i / 3) - 1) * 2.7; w.put('grave', cx + u * Math.cos(a) + v * Math.sin(a), cz - u * Math.sin(a) + v * Math.cos(a), { rot: a, scale: g.range(0.95, 1.2), ...stick(0.14) }); }
    for (const [x, z, r] of [[-24, -8, 0.4], [30, -6, 1.2], [-22, -42, 0.9], [44, 22, 1.8], [-38, 38, 0.2], [-50, -20, 1.2]]) w.put('icewall', x, z, { rot: r });
    for (const [x, z, r, n] of [[-44, -30, 8, 9], [14, -52, 6, 6], [52, 0, 5, 6], [38, 44, 7, 8], [-10, 53, 6, 6], [-50, 16, 5, 6], [-30, -46, 6, 7]]) w.grove('pine', x, z, r, n);
    w.scatter('pine', 7, { r0: 30 }); w.scatter('ice2', 9, { r0: 24 }); w.grove('ice2', 27, 18, 9, 3, { force: true }); w.scatter('ice', 12, { r0: 16, clump: 3, spread: 2 });
  },
};
