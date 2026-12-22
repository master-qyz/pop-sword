// 仇人：打死你的怪扛走你的断剑，起个诨名，在那座岛等你。最多等三局。
import { ENEMIES } from './enemies/index.js';
import { pick } from '../core/util.js';
const HEAD = ['铁头', '大牙', '歪嘴', '独眼', '老六', '二愣', '阿呆', '胖墩', '三刀', '无敌', '隔壁', '夜路', '滚刀', '笑面', '没睡醒的', '刚下班的', '不讲理的', '练过的', '远房表哥'];
export const foeName = (id) => `${pick(HEAD)}${ENEMIES[id]?.name ?? '怪'}`;
/** 谁来当仇人：普通怪杀的就是它；Boss 或太硬的怪杀的，由岛上的小怪捡走 */
export const foeId = (killer, table) => { const d = ENEMIES[killer]; if (d && !d.armor && !d.noElite) return killer; return (table.find((e) => { const q = ENEMIES[e.id]; return !q.armor && !q.noElite; }) ?? { id: 'goblin' }).id; };
