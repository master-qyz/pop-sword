// 关卡表。每关只写自己不一样的地方：地图或玩法、三颗星各要什么、结算亮哪三个数、记哪几项纪录。
// from/to：闯岛那类从第几段打到第几段；mode：自带玩法的关，见同目录各文件。soon：还在做，选关里先占着位置。
import { Grill } from './grill.js';
import { Ski } from './ski.js';
import { Egg } from './egg.js';
import { Pond } from './pond.js';
import { Race } from './race.js';
import { Wheat } from './wheat.js';
import { Door } from './door.js';
import { Ice } from './ice.js';
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const LONG = (S) => [S.max.toFixed(1), '米', '剑最长'], ULT = (S) => [S.ult, '只', '一次放最多'], ALL = (S) => [S.skewer, '只', '一共串了'];
export const LEVELS = [
  { id: 'slope', no: '1-1', name: '果冻坡', pic: 'jelly', win: '石墙劈开了', from: 0, to: 2, line: '剑够长，才劈得开路', goals: (S) => [[S.time <= 150, '两分半以内打完', mmss(S.time)], [S.stab >= 4, '一剑串四只', `${S.stab} 只`], [S.hurt <= 3, '挨打不超过三下', `${S.hurt} 下`]], nums: (S) => [LONG(S), ULT(S), ALL(S)], recs: [['time', '最快', -1], ['stab', '一剑串最多', 1]] },
  { id: 'wheat', no: '1-2', name: '割麦子', pic: 'wheat', win: '麦子割完了', mode: Wheat, line: '一剑割倒一大片，小心里头藏着的', goals: (S) => [[S.left >= 30, '收工还剩三十秒', `${Math.max(0, Math.floor(S.left ?? 0))} 秒`], [S.mow >= 100, '一剑割一百棵', `${S.mow ?? 0} 棵`], [S.hurt <= 5, '挨打不超过五下', `${S.hurt} 下`]], nums: (S) => [LONG(S), [S.wheat ?? 0, '棵', '一共割了'], ALL(S)], recs: [['left', '剩的时间最多', 1], ['mow', '一剑割最多', 1]] },
  { id: 'race', no: '1-3', name: '野猪赛道', pic: 'boar', win: '猪大王飞上天了', mode: Race, line: '挑起草垛砸回去，迎面挑翻猪大王', goals: (S) => [[S.time <= 95, '95 秒内打完', mmss(S.time)], [S.scoop >= 6, '一次挑起六样', `${S.scoop ?? 0} 样`], [S.flips >= 4, '挑翻猪大王四次', `${S.flips ?? 0} 次`]], nums: (S) => [[S.returns ?? 0, '样', '砸中大王'], [S.scoop ?? 0, '样', '一挑最多'], [S.flips ?? 0, '次', '挑翻大王']], recs: [['time', '最快', -1], ['scoop', '一次挑最多', 1], ['flips', '挑翻最多', 1]] },
  { id: 'grill', no: '1-4', name: '烤串摊', pic: 'cat', win: '打烊，数钱', mode: Grill, line: '客人点单，串好上菜', goals: (S) => [[S.coin >= 1700, '赚够 1700 金币', `${S.coin} 枚`], [S.multi >= 3, '一串喂饱三位', `${S.multi} 位`], [!S.lost, '一位都没气走', S.lost ? `走了 ${S.lost} 位` : '都吃上了']], nums: (S) => [[S.coin, '枚', '金币'], [S.fed, '位', '喂饱了'], ALL(S)], recs: [['coin', '赚得最多', 1], ['multi', '一串喂最多', 1]] },
  { id: 'pond', no: '1-5', name: '蛙塘', pic: 'frog', win: '蛙大王踹飞了', mode: Pond, line: '舌头粘住花，把自己弹过去', goals: (S) => [[S.time <= 75, '75 秒以内过塘', mmss(S.time)], [S.gold >= 3, '三朵金莲花都踩到', `${S.gold} 朵`], [S.chain >= 8, '一口气连飞 8 下', `${S.chain} 下`]], nums: (S) => [[S.flies ?? 0, '下', '一共飞了'], [S.chain ?? 0, '下', '连飞最多'], LONG(S)], recs: [['time', '最快', -1], ['chain', '连飞最多', 1]] },
  { id: 'egg', no: '1-6', name: '守蛋', pic: 'egg', win: '小龙出壳了', mode: Egg, line: '拖火画圈，一锅端', goals: (S) => [[S.egg >= 10, '蛋还剩十格血', `${S.egg} 格`], [S.pot >= 8, '一锅烧到八只', `${S.pot} 只`], [S.pots >= 15, '一共烧十五锅', `${S.pots} 锅`]], nums: (S) => [[S.caught, '只', '一共圈住'], [S.stab, '只', '一剑穿过'], [S.egg, '格', '蛋剩的血']], recs: [['egg', '蛋剩的血最多', 1], ['pot', '一锅烧得最多', 1], ['pots', '锅数最多', 1]] },
  { id: 'gate', no: '1-7', name: '门神', pic: 'head', win: '敲开门，门神睡着了', mode: Door, line: '让它的手，打到它自己脸上', goals: (S) => [[S.time <= 155, '155 秒内敲开门', mmss(S.time)], [S.ways >= 4, '用四种办法打脸', `${S.ways} 种`], [S.hurt <= 6, '挨打不超过六下', `${S.hurt} 下`]], nums: (S) => [[S.faces, '次', '打脸'], [S.ways, '种', '打脸办法'], ULT(S)], recs: [['time', '最快', -1], ['ways', '办法最多', 1], ['ult', '一次放最多', 1]] },
  { id: 'ski', no: '2-1', name: '滑雪', pic: 'man', win: '滑到底了', mode: Ski, line: '弯里按住，出弯松手', goals: (S) => [[S.crash <= 3, '撞墙不超过三次', `${S.crash} 次`], [S.drift >= 30, '甩过三十个弯', `${S.drift} 个`], [S.line >= 7, '一口气串七只', `${S.line} 只`]], nums: (S) => [LONG(S), [S.air?.toFixed(1) ?? 0, '秒', '飞最久'], ALL(S)], recs: [['line', '一口气串最多', 1], ['time', '最快', -1]] },
  { id: 'ice', no: '2-2', name: '冰湖', pic: 'ice', win: '全漏进洞里了', mode: Ice, line: '往洞里打，撞着谁带走谁', goals: (S) => [[S.time <= 180, '三分钟以内打完', mmss(S.time)], [S.shot >= 6, '一杆进洞六只', `${S.shot} 只`], [S.hurt <= 8, '挨打不超过八下', `${S.hurt} 下`]], nums: (S) => [[S.sunk ?? 0, '只', '打进洞里'], [S.shot ?? 0, '只', '一杆最多'], LONG(S)], recs: [['shot', '一杆进洞最多', 1], ['time', '最快', -1]] },
];
/** 从头打到尾，测试用（网址带 ?z=几） */
export const FULL = { id: 'full', no: '1-7', name: '门神', pic: 'head', win: '门神劈开了', from: 0, line: '轰开石门，把老大的岛拽过来', goals: (S) => [[S.time <= 330, '五分半以内打完', mmss(S.time)], [S.stab >= 6, '一剑串六只', `${S.stab} 只`], [S.hurt <= 8, '挨打不超过八下', `${S.hurt} 下`]], nums: (S) => [LONG(S), ULT(S), ALL(S)], recs: [['time', '最快', -1], ['max', '剑最长', 1], ['stab', '一剑串最多', 1]] };
