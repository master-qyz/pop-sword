// 第三关：赤沙遗迹。大太阳、长影子；中央残破圆场，北面狮身石像，东西两座方尖碑，西南一汪绿洲。
export default {
  id: 's3', name: '赤沙遗迹', sub: '石柱等了三千年，就等你来砍', seed: 37, radius: 58, shape: [[2, 0.055, 1.6], [4, 0.04, 0.3], [5, 0.03, 2.2]],
  look: { sky: 0xffe0a8, sun: 0xffe6bc, sunI: 2.5, hemiSky: 0xfff2dc, hemiGround: 0xe89a68, hemiI: 1.45, fog: [1.6, 4.4], sunDir: [-0.75, 0.85, 0.35] },
  sky: {
    low: 0xe8905a, haze: 0xffe2ac, mid: 0xffc27a, top: 0x35b4cc, lay: 'dune', layC: [0xe08a50, 0xeaa468, 0xf6c288, 0xf8d6a4], accent: '0.85',
    sun: { az: -0.3, el: 0.12, r: 0.17, c: 0xfffae0, halo: 0xfff0b8 },
    sea: { base: 0xe89a5c, shade: 0xf4b474, puff: 0xffd298, light: 0xffecc4 }, clouds: { n: 20, c: 0xf0b888, c2: 0xfff2d8, emissive: 0x402818 }, islet: 'desert', islets: 11,
    motes: [{ kind: 'streak', n: 150, c: [0xffe8c0, 0xffd090], vel: [15, 0.1, 3], size: 0.12, h: 8, sway: 0.4 }, { kind: 'snow', n: 120, c: [0xffd8a0, 0xf0a868], vel: [7, 0.2, 2], size: 0.09, h: 8, sway: 0.8 }],
  },
  ground: { style: 'sand', top: 0xf7b466, top2: 0xec9c50, top3: 0xffcf8a, edge: 0xd87a40, rim: 0xffe4ac, side: 0xcc6a3c, side2: 0x96443a, deep: 0xeaa060, path: 0xffdfa6, path2: 0xd08a4a, water: 0x3fd8cc, water2: 0x1fa8b8, foam: 0xeafff4, tile: 0xffe2b0, tile2: 0xf0bc80, accent: 0x2fbfae },
  grass: { n: 900, c0: 0xc07a30, c1: 0xf4d468, c2: 0x7fd8a0, h: 0.95 },
  finisher: { pitch: 0.24 },
  music: 'desert', growL0: 5.4, xpK: 3.61, killK: 0.25, coinK: 0.55, ultK: 0.8, hpMul: 2.8, bossHpMul: 3.2, coinMul: 1.5, goalLen: 36,
  quota: 790, alive: [21, 63], rate: [5.2, 7.6], regrow: 15,
  table: [{ id: 'skeleton', w: 4, from: 0, n: [5, 8], form: 'line' }, { id: 'scorpion', w: 3, from: 0.08, n: [4, 7] }, { id: 'mummy', w: 3.2, from: 0.24, n: [5, 9], form: 'arc' }, { id: 'cactus', w: 1.5, from: 0.3, n: [2, 4], max: 8 }, { id: 'slime', w: 1.2, from: 0, to: 0.3, n: [6, 9] }],
  elites: [0.28, 0.54, 0.8],
  boss: 'sandworm',
  build(w) {
    const g = w.rng, up = () => ({ lean: g.range(0, 0.07), leanDir: g.range(0, 6) });
    // 中轴石道：南 → 圆场 → 狮身石像；东西两翼各一条
    w.plaza(0, 0, 10.5); w.plaza(0, -37, 9); w.plaza(38, -6, 6.5); w.plaza(-37, -15, 6.5);
    w.path([[2, 60], [-3, 42], [1, 24], [0, 8]], 4); w.path([[0, -8], [1, -20], [0, -32]], 4.6); w.path([[9, -1], [22, 1], [34, -5]], 3); w.path([[-9, -2], [-22, -5], [-33, -13]], 3); w.path([[-3, 28], [-16, 28], [-25, 24]], 2.6);
    // 绿洲
    w.pool(-32, 23, 6); w.pool(-37, 19, 4.4); w.pool(-28, 27.5, 3.6); w.ring('cact', -33, 22, 9.5, 8, { a0: 1.4, arc: 4.6 }); w.grove('cactb', -31, 21, 10, 8); w.grove('pot', -24.5, 21.5, 2, 4);
    // 地标
    w.addProp('sphinx', 0, -43, { rot: 0, scale: 1.12 }); w.addProp('obelisk', 41, -7, { rot: 0.5, scale: 1 }); w.addProp('obelisk', -40, -17, { rot: -0.2, scale: 1 });
    // 圆场立柱（断续一圈）与神道双排柱
    w.ring('pillar', 0, 0, 13.4, 8, { a0: Math.PI / 8, scale: 0.95, force: true }); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) w.put('pillar', s * 5.4, -18 - i * 6.2, { rot: 0, scale: 1, force: true, ...up() });
    w.ring('pillar', 41, -7, 6.6, 3, { a0: 2.2, arc: 2.2, force: true }); w.ring('pillar', -40, -17, 6.6, 3, { a0: 4.2, arc: 2.2, force: true });
    // 断墙：几处坍塌的院落
    for (const [x, z, a, n] of [[19, 24, 0.2, 3], [27, 31, 1.5, 3], [-18, -29, 0.4, 3], [-24, -36, 1.8, 2], [21, -26, -0.5, 3], [30, -30, 1.2, 2], [-20, 10, 1.4, 2], [14, 45, 0.1, 3], [-45, 4, 1.5, 2]]) w.row('wall', x - Math.cos(a) * 2 * (n - 1), z + Math.sin(a) * 2 * (n - 1), x + Math.cos(a) * 2 * (n - 1), z - Math.sin(a) * 2 * (n - 1), n, { scale: 1.05, pad: -0.4 });
    for (const [x, z, r, n] of [[22, 27, 4, 7], [-21, -32, 4, 6], [25, -28, 4, 6], [6, -39, 3, 4], [-6.5, -39, 3, 4], [38, -1, 4, 4], [-19, 13, 3, 4], [13, 41, 4, 5], [7, 6, 3, 3]]) w.grove('pot', x, z, r, n, { force: true });
    for (const [x, z, r, n] of [[46, 12, 6, 4], [38, 28, 7, 5], [-46, -30, 6, 3], [-14, -46, 6, 4], [18, -42, 6, 4], [-10, 48, 6, 4], [48, -20, 5, 3], [-48, 8, 5, 3], [30, 14, 4, 2], [-10, 17, 3, 2], [14, -13, 3, 2], [-27, -2, 3, 2]]) w.grove('mesa', x, z, r, n);
    w.scatter('dead', 13, { r0: 14 }); w.scatter('cact', 16, { r0: 13, clump: 2, spread: 4 }); w.scatter('cactb', 18, { r0: 8, clump: 2, spread: 3 }); w.scatter('pot', 9, { r0: 9, clump: 3, spread: 1.6 });
  },
};
