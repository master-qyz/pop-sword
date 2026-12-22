// 无尽剑途：四季与昼夜拼成一座岛，怪越打越硬，剑越砍越长。每 150 杀来一位老熟人（Boss 轮换）。
// 强度、经验金币倍率、敌人池都由 director 的无尽分支驱动；这里的 pool 是解锁顺序（at 为击杀数）。
export default {
  id: 'endless', name: '无尽剑途', sub: '剑没有尽头，你也别想下班', endless: true, seed: 71, radius: 62, shape: [[2, 0.045, 0.4], [3, 0.05, 1.9], [5, 0.035, 0.9]],
  look: { sky: 0xffd8c0, sun: 0xffe8c4, sunI: 2.2, hemiSky: 0xf4ecff, hemiGround: 0xb0a0d8, hemiI: 1.5, fog: [1.6, 4.4] },
  sky: {
    low: 0x6a78d8, haze: 0xffd2bc, mid: 0xc49af0, top: 0x3a3fae, lay: 'cloud', layC: [0xfff0e8, 0xf4cce4, 0xc8a8ec, 0xb090e0], stars: 0.9,
    sun: { az: 0.35, el: 0.16, r: 0.12, c: 0xfff6d8, halo: 0xffd8a0 },
    sea: { base: 0x9a90e4, shade: 0xc0a8ec, puff: 0xf0c8e0, light: 0xfff0e4 }, clouds: { n: 24, c: 0xc8a8e8, c2: 0xfff0e8 }, islet: 'ice', islets: 11,
    motes: [{ kind: 'petal', n: 150, c: [0xffb8d8, 0xfff0a8, 0xa8f0e0], vel: [2, -0.7, 0.8], size: 0.17, h: 14 }, { kind: 'glow', n: 110, c: [0xffe07a, 0x9ff6ff], vel: [0.2, 0.5, 0.1], size: 0.17, h: 10, sway: 1.6 }],
  },
  ground: { top: 0x6ccf8c, top2: 0x55bb84, top3: 0x9ae89a, edge: 0x5a6cc0, rim: 0xd4ffb0, side: 0x9a78c8, side2: 0x5f4a9c, deep: 0xb09ae4, path: 0xf4d8b0, path2: 0xb89ac8, water: 0x6fdcf8, water2: 0x4aa4f0, tile: 0xf0e4dc, tile2: 0xd0c0dc, accent: 0xffc82e },
  grass: { n: 5200, c0: 0x2f8f6a, c1: 0x9ff09a, c2: 0xffb0dc, h: 1 },
  finisher: { time: 2.6, after: 2.3, pitch: 0.26 },
  music: 'endless', growL0: 9, hpMul: 1, bossHpMul: 1, coinMul: 1, goalLen: 30,
  quota: 150, alive: [14, 52], rate: [2.8, 4.6], regrow: 11,
  bosses: ['kingslime', 'treant', 'sandworm', 'swordsaint', 'demonking'],
  pool: [
    { id: 'slime', at: 0, w: 4, n: [6, 10] }, { id: 'goblin', at: 0, w: 3.4, n: [5, 8], form: 'arc' }, { id: 'shroom', at: 25, w: 1.4, n: [2, 4], max: 6 }, { id: 'bat', at: 50, w: 3.4, n: [8, 14], form: 'flock' }, { id: 'sprout', at: 80, w: 2.6, n: [4, 7] },
    { id: 'boar', at: 110, w: 1.8, n: [2, 4], form: 'arc', max: 8 }, { id: 'sporeling', at: 150, w: 2.6, n: [5, 9] }, { id: 'skeleton', at: 180, w: 3, n: [5, 9], form: 'line' }, { id: 'cactus', at: 215, w: 1.2, n: [2, 4], max: 7 }, { id: 'scorpion', at: 250, w: 2.6, n: [4, 8] },
    { id: 'mummy', at: 285, w: 3, n: [5, 9], form: 'arc' }, { id: 'swordling', at: 320, w: 3, n: [6, 11], form: 'flock' }, { id: 'snowman', at: 360, w: 2.6, n: [4, 7], form: 'arc' }, { id: 'icemage', at: 400, w: 1.4, n: [2, 3], max: 6 }, { id: 'golem', at: 440, w: 1.4, n: [2, 3], max: 6 },
    { id: 'imp', at: 480, w: 3.2, n: [8, 13], form: 'flock' }, { id: 'knight', at: 530, w: 2, n: [3, 6], form: 'line', max: 12 }, { id: 'gargoyle', at: 580, w: 1.6, n: [2, 4], max: 8 }, { id: 'warlock', at: 630, w: 1.4, n: [2, 3], max: 6 },
  ],
  table: [{ id: 'slime', w: 4, from: 0, n: [6, 10] }, { id: 'goblin', w: 3, from: 0, n: [5, 8], form: 'arc' }],
  elites: [0.3, 0.6, 0.88],
  boss: 'kingslime',
  build(w) {
    const g = w.rng, stick = (l) => ({ lean: g.range(0.03, l), leanDir: g.range(0, 6.28) });
    // 中央圆场，四条路通向四季：南草原、东沙漠、北魔城、西雪原
    w.plaza(0, 0, 9.5); w.path([[0, 9], [2, 26], [-2, 44], [1, 64]], 3.6); w.path([[9, 0], [24, -3], [42, 2]], 3.6); w.path([[0, -9], [-2, -24], [0, -42]], 3.6); w.path([[-9, 0], [-24, 3], [-42, 0]], 3.6);
    w.pool(20, 21, 5.5); w.pool(25, 17, 4); w.stream([[23, 21], [32, 30], [44, 42]], 2.6);
    w.addProp('idol', 0, -50, { rot: 0, scale: 0.9 }); w.addProp('obelisk', 47, 2, { rot: 0.4, scale: 1 }); w.addProp('hut', 9, 46, { rot: 3.5, scale: 1 }); w.addProp('hut', -9, 45, { rot: 2.7, scale: 1 });
    for (const [x, z] of [[-46, 2], [-34, -22], [-30, 24], [27, -36]]) w.addProp('sword5', x, z, { scale: 1, ...stick(0.14) });
    for (const s of [-1, 1]) { w.put('tower', s * 11, -44, { rot: 0 }); w.put('tower', s * 22, -36, { rot: 0 }); for (let i = 0; i < 3; i++) { w.put('pillar', 18 + i * 9, 6 * s, { force: true }); w.put('sword3', -18 - i * 9, 6 * s + 1, { force: true, ...stick(0.2) }); } }
    for (const [x, z, r, n] of [[16, 38, 7, 8], [-18, 40, 7, 8], [34, 44, 5, 5], [-34, 36, 6, 6], [15, 15, 3, 3]]) w.grove('tree', x, z, r, n);
    for (const [x, z, r, n] of [[34, 18, 7, 4], [40, -16, 8, 4], [18, -18, 5, 2]]) { w.grove('rock', x, z, r, n); w.grove('pot', x, z, r, 5); }
    for (const [x, z, r, n] of [[-20, -14, 6, 7], [-46, 20, 7, 7], [-44, -14, 5, 5], [-20, 16, 5, 5]]) { for (let i = 0; i < n; i++) w.grove('sword1', x, z, r, 1, stick(0.36)); w.grove('ice2', x, z, r + 2, 2); }
    for (const [x, z, r, n] of [[14, -30, 6, 3], [-14, -31, 6, 3], [33, -24, 7, 3], [-26, -42, 6, 3], [28, 30, 5, 3]]) w.grove('cap2', x, z, r, n);
    w.scatter('cap3', 5, { r0: 22 }); w.scatter('pillar', 5, { r0: 24 }); w.scatter('rock', 9, { r0: 12 }); w.scatter('tree', 14, { r0: 12, clump: 2, spread: 3 }); w.scatter('pot', 12, { r0: 8, clump: 3, spread: 1.6 }); w.scatter('bush', 26, { r0: 7, clump: 3, spread: 2.6 }); w.scatter('sword1', 14, { r0: 12, lean: 0.2 });
    w.addFlora({ n: 520, shape: 'flower', c0: 0x2f8f6a, c2: 0xffe14a, colors: [0xff7ab8, 0xffffff, 0xffc05e, 0xb89aff], h: 1, patch: [[7, 14, 5], [-12, 10, 5], [12, -12, 5], [-10, -14, 5], [22, 27, 5]] });
  },
};
