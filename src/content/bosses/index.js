// Boss 注册表：id → { name, title, cls }
import { KingSlime } from './kingslime.js';
import { Treant } from './treant.js';
import { Sandworm } from './sandworm.js';
import { SwordSaint } from './swordsaint.js';
import { DemonKing } from './demonking.js';
export const BOSSES = {
  kingslime: { name: '史莱姆大王', title: '一刀变两个，两刀变四个', cls: KingSlime },
  treant: { name: '千年古树', title: '年轮有多厚，剑就得多长', cls: Treant },
  sandworm: { name: '吞沙长虫', title: '来比比，谁更长', cls: Sandworm },
  swordsaint: { name: '无锋剑圣', title: '他的剑，也在变长', cls: SwordSaint },
  demonking: { name: '噬月魔王', title: '一剑开天', cls: DemonKing },
};
