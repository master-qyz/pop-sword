// 剑头：第一只刺死的有本事的怪坐上剑尖，多出一个技能键，按一下就用它的本事，用了怪还在。砍还是砍，刺还是刺。
// 关卡写 heads = ['frog'] 这样，列上谁能坐剑尖（写了才用这一套）：串几只剑就多长几截；有剑头就不换，后面串的都排在里头；挨打先从里头掉，剑头最后掉；想换就把整串放掉再去刺。
import { Frog } from './heads/frog.js';
import { Fire } from './heads/fire.js';
import { Boar } from './heads/boar.js';
export const HEADS = { frog: Frog, fire: Fire, boar: Boar };
