// 敌人注册表。每个文件导出 defs{ id: def } 与 register(arch)（注册模型原型）。
import * as basic from './basic.js';
import * as forest from './forest.js';
import * as desert from './desert.js';
import * as ice from './ice.js';
import * as castle from './castle.js';
const packs = [basic, forest, desert, ice, castle];
export const ENEMIES = Object.assign({}, ...packs.map((p) => p.defs));
export const registerEnemies = (arch) => packs.forEach((p) => p.register(arch));
