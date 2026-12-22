// 占位：在正式敌人就位前以基础敌人代替。
import { defs } from './basic.js';
export const alias = (map) => Object.fromEntries(Object.entries(map).map(([id, base]) => [id, { ...defs[base], id, arch: base }]));
