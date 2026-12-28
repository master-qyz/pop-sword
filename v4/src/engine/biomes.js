// 岛的六种地表。只管长相：颜色、草、花、点缀；哪格是地是水是石头由规则定，这儿不碰。关卡里写 biome: 'snow' 就换，没写是草甸。
// mode 地皮怎么画：0 草皮 1 雪 2 沙 3 石板；ta tb 相邻两格的深浅；tc 大片变化往哪个颜色去；tip 草尖；soil 土的上下两色；rock 石头暗、亮、另一种；bank 水边的沿；
// blade [草多密, 多高, 多弯]；wet 水的浅色和深色；gi 反弹光认它是什么颜色（跟 ta tb 对上）；trim 石头、门脚下那格的地；flora 见 decor.js
export const BIOMES = {
  meadow: { mode: 0, ta: 0x82c070, tb: 0x8cc97a, tc: 0xa6d47c, tip: 0xd6eeb0, soil: [0xe0b68c, 0xc89a80], rock: [0xb0a0c4, 0xe2d6de, 0xf0ccb4], bank: 0xfbeccb, trim: 0xe6d8bc, blade: [0.16, 1.1, 1], wet: [0x58d8e0, 0x0c62b8], gi: 0x94cc88, moss: 0x8ccc6c, flora: 'meadow' },
  autumn: { mode: 0, ta: 0xaaa048, tb: 0xccbc60, tc: 0xe08c40, tip: 0xffe48c, soil: [0x8a5236, 0x5e3630], rock: [0x645068, 0xb4a09c, 0xa87c64], bank: 0xe6d0a8, trim: 0xa89888, blade: [0.9, 1.15, 1.2], wet: [0x5ccac0, 0x146088], gi: 0xd4bc58, moss: 0xb08c3c, flora: 'autumn' },
  snow: { mode: 1, ta: 0x90acd8, tb: 0xc9daf2, tc: 0xd6e4f8, tip: 0xd8ecf0, soil: [0x8a90a8, 0x5c6484], rock: [0x6a7698, 0xa8b4d0, 0x8c9cc4], bank: 0xf4f9ff, trim: 0xa8b4c8, blade: [0.1, 0.9, 0.6], wet: [0x70dcf0, 0x1a5aa8], gi: 0xbcd2ee, moss: 0xeef6ff, flora: 'snow' },
  desert: { mode: 2, ta: 0xc2874a, tb: 0xefc888, tc: 0xf8d898, tip: 0xe0d088, soil: [0xd08a50, 0xa85c3c], rock: [0xa05a48, 0xeab07c, 0xd07c50], bank: 0xfbe6b4, trim: 0xc49468, blade: [0.05, 1.5, 1.4], wet: [0x50dcd0, 0x0a78a8], gi: 0xf0c480, moss: 0xe8bc78, flora: 'desert' },
  shroom: { mode: 0, ta: 0x2f7a70, tb: 0x429684, tc: 0x5a5fa8, tip: 0x7ce0c0, soil: [0x5c4470, 0x40305c], rock: [0x453a70, 0x8c78b4, 0x6a5a9c], bank: 0xb8a0c8, trim: 0x7c70a0, blade: [0.8, 0.85, 1.2], wet: [0x60d0f0, 0x2a3ca8], gi: 0x4ca890, moss: 0x3f9080, flora: 'shroom' },
  ruins: { mode: 3, ta: 0xe4d6c4, tb: 0xf4e8d6, tc: 0xe8dcc8, tip: 0xb4e078, soil: [0xe0b68c, 0xc89a80], rock: [0xb0a0c4, 0xe2d6de, 0xf0ccb4], bank: 0xfbeccb, trim: 0xe0d2c0, blade: [0.05, 1, 1], wet: [0x60d4cc, 0x146c98], gi: 0xf0e2cc, moss: 0x9ad862, flora: 'ruins' },
};
/**
 * 关卡没写 biome / mood 的，按编号给一套搭配，四五座换一次景，一路走下来像在赶路。写了的听它的。
 * 远征六座（编号 1000 起）一座一景，从草甸走到雪地；拼剑台这些没编号的是正午草甸。
 */
const CAST = [[4, 'meadow', 'day'], [8, 'autumn', 'gold'], [12, 'meadow', 'dawn'], [14, 'desert', 'day'], [16, 'desert', 'dusk'], [19, 'snow', 'dawn'], [22, 'shroom', 'night'], [23, 'ruins', 'storm'], [24, 'autumn', 'gold']], TOUR = [['meadow', 'day'], ['desert', 'day'], ['autumn', 'gold'], ['shroom', 'night'], ['ruins', 'dawn'], ['snow', 'day']];
export const castOf = (lv) => { const d = lv.def, id = d.id ?? 0, c = id >= 1000 ? TOUR[(id - 1000) % TOUR.length] : id > 0 ? CAST.find((q) => id <= q[0])?.slice(1) : null; return { biome: d.biome ?? c?.[0] ?? 'meadow', mood: d.mood ?? (lv.boss ? 'storm' : c?.[1] ?? 'day') }; };
export const biomeOf = (lv) => BIOMES[castOf(lv).biome] ?? BIOMES.meadow;
