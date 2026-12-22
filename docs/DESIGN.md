# 《越斩越长》设计与接口

俯视角 3D 动作。一句话：**把怪活着串在剑上，三只同色的凑齐就合体，剑当场窜长。**
Three.js r185（`vendor/`），纯 ES 模块，无构建步骤。`node tools/serve.mjs` 后打开 http://localhost:5173/ 。

玩法规则（斩、串、合、甩、奇招、渡口、天象、剑压、剑谱、名剑）全部写在 [V2.md](V2.md)。本文只写引擎、美术规范、坐标约定和各模块接口，两边说法不一时以 V2.md 为准。

## 1. 剑
- **剑长 = 射程 = 威力 = 孔数。** 命中长一点（`sword.grow`），合体、砍倒大件、上一阶时猛地窜一截。停手 4 秒后慢慢缩，最多缩到本局最长的 85%。挨打断 8%。
- **剑阶** `content/tiers.js`：0 凡铁(草木栏) / 1 青锋 5m(树) / 2 赤焰 8m(巨石) / 3 紫电 12m(房屋) / 4 金虹 17m(柱塔) / 5 霜月 24m(城墙巨像) / 6 开天 32m(万物)。每升一阶多一个孔；剑阶不足会弹刀并提示“需要 N 米”。
- **甜区**：剑身最外 22% 命中 = 1.7 倍伤害、1.8 倍生长。剑越长甜区越远，走位方式随之改变。
- **终结斩**：Boss 血量归零 → 举剑狂按让剑疯长到数百米 → 剑刃朝下一刀劈开 Boss。

## 2. 美术与文案
- 粗描边三阶卡通、饱和纯色、圆润大头造型、切口用明亮纯色填充。描边统一深紫墨 `#1d1238`，不要纯黑。
- 每关一个主色：草绿 / 青紫暮色森林 / 橙红沙漠配青绿点缀 / 冰蓝配粉霞 / 绯紫夜空配巨月。
- 敌人要可爱、剪影清楚、一眼能分辨威胁；俯视角看到的主要是头顶和正面上半部，把特征放在那里。模型朝 +Z，脚底在 y=0。
- 文案全部简体中文，短句、口语、带一点幽默。不用 emoji。

## 3. 架构
全局上下文 `G`（见 `src/main.js`）：`bus save time run stage view audio input arch stats fx debris splits world combat enemies shots pickups hero sword director finisher powers beads game kept ui omen ferry guard`。
坐标：Y 向上，地面 XZ；**角度 a 的方向 = (sin a, 0, cos a)**，等于 three 的 `rotation.y`。1 单位 = 1 米。
每帧：`game.frame(real)` → `sim(dt)` → `draw()`。`dt` 受顿帧/慢动作影响，`real` 不受。**所有逻辑用 `dt`，不用 setTimeout / Date。**

| 模块 | 作用 |
|---|---|
| `render/geo.js` | `merge([{g,c,ct,p,r,s,flat}])` 用基本体拼模型（`box sph dome cyl cone cap ico tor lathe ext rbox`） |
| `render/batch.js` | `G.arch.define(name, build, {max, cut, outline, shadow})`；`G.arch.get(name).dyn.push(matrix, plane, flash, color)` 每帧推入实例 |
| `render/toon.js` | `toonMat()` / `toonMesh(geo,{mat,outline,shadow})`：层级模型（Boss）用，`mat.userData.flash.value` 控制闪白 |
| `render/debris.js` | `G.debris.cut(arch, matrix, point, normal, opts)` 切两半；`toss` 整块抛飞 |
| `render/split.js` | `G.splits.cut(group, point, normal, opts)` 切层级模型 |
| `render/fx.js` | `G.fx.burst/pop/spark/dust/puff/leaves/stars/ring/spot/warn/text`，`ArcTrail` 弧光；形状常量 `SH` |
| `play/sword.js` | `len` 当前剑长、`best` 缩短下限的依据（挨打会降）、`peak` 本局纪录（只增，结算用它）、`grow/chip/surge` |
| `play/combat.js` | `arc / line / blast(x,z,r,dmg,o) / strike(target, hit)` |
| `play/enemies.js` | `spawn(id,x,z,o)`、`targets`、`addTarget/removeTarget`、AI 积木 `ai.*` |
| `play/shots.js` | `fire({x,z,ang,speed,r,color,...})`，敌弹可被斩碎；`friendly:true` 为我方 |
| `play/world.js` | 浮岛、`addProp/scatter`、`near/collide/blocked/randomNear/outside/clampIn`、`tick`（每帧回调数组） |
| `content/bosses/base.js` | Boss 基类；参考实现 `kingslime.js` |
| `play/beads.js` `play/powers.js` `play/bursts.js` | 剑上串着的怪：串与合 / 按等级实现效果 / 合体那一下的样子 |
| `play/director.js` | 一座岛的节奏：猎 → 预警 → Boss，刷怪、凶度、飞扑、魂潮 |
| `play/ferry.js` `ui/journey.js` | 渡口、倒下、通关的三维布景 / 盖在上面的牌子和按钮 |
| `play/omen.js` `play/kept.js` `core/guard.js` | 天象逐帧部分 / 没打完的一局 / 浏览器手势防护 |
| `play/finisher.js` | 终结斩；关卡可用 `def.finisher={time,auto,tap,cap,after,pitch}` 与 `def.onFinisher(phase,fin,G)` |

命中对象 `hit`：`{ kind:'sweep'|'spin'|'back'|'thrust'|'ult'|'blast'|'dot'|..., amount, ang(从主角指向目标), dir(受力方向), sign, tip, swing, raw, knock, noGrow }`。`hit.raw` 存在表示非近战。
敌人实例常用字段：`x z y yOff ang tiltX tiltZ squash scale r h hp state st cd t stun elite warn`。

### 总线事件 `G.bus.on(type, fn)`
`state{state,prev} stageStart(def) tier{tier,first,down} hit{t,hit,res} kill{e,hit} cut(prop) landmark(prop) combo(n) comboEnd(n) multikill(n) swing(w) swingEnd(w) thrust(T) dash(d) dashEnd(d) ult ultReady parry(shot) prehurt{dmg,cancel} hurt{dmg,lost} predeath{cancel} heal(n) coin(v) elite(def) bossWarn(bossInfo) boss(boss) finisher{phase,len,boss} inputmode(mode) stick(stick) hidden nav('left'|'right'|'up'|'down'|'ok'|'back'|'alt') clash{boss,lost,n} bossPhase{boss,phase} sever{boss,hand} keys`。串、合、甩、贼、魂潮那一组见 V2.md 第 5 节。

### UI 接口（`src/ui/ui.js` 的 `class UI`，构造参数 G）
- `show(name, data)`：全屏面板，`null` 关闭。name：`title press swords dex settings help pause ferry dead(res) result(res) ending`。
- `hud(on)`、`update(realDt)`（每帧）、`toast(text)`、`banner({title,sub,color,life,slim})`（战斗中一律用 `slim` 窄款；同时来几条会排队、合并）、`cine(on)` 黑边、`flash(color,sec)`、`mash(on, len, progress0to1)` 终结斩连打提示、`drawOverlay(ctx2d)`（飘字画布，每帧，CSS 像素坐标）。
- UI 调用游戏：`G.game.begin({carry,press}) restart() pause() resume() cross() land(i) toTitle() buySword(id) equip(id) setPress(n)`；`G.input.press(name) hold('attack',on)`；`G.save.data.settings` + `G.save.write()`。
- `res = { win, run, len, depth, newLen, newDepth, bonus, pressUp, beads[{k,lv,id}], almost[文案], land, foe }`。
- 提到按键一律用 `hud.js` 的 `keyTag(mode, id)`，玩家能换键。面板里默认焦点加 `data-first`，可选项加 `data-n`；方向键默认跳到该方向最近的一个，布局特殊的面板自己实现 `nav(d)`。

### 音频接口（`src/core/audio.js` 的 `class AudioSys`）
`unlock() play(name, opts) music(track|null) setIntensity(0..1) setVolumes() duck(on)`。`opts.x` 为世界坐标用于声像，`opts.vol`、`opts.pitch` 为音量与音高倍率。未知名称必须有合理兜底，不得抛错。
曲目：`title meadow forest desert ice castle ferry boss final night`（`night` 给月黑）。
音效名（串、合一类见 V2.md 第 5 节）：`swing{len,pitch} thrust{len} ult ultReady slice{n,tip} hit{n,tip} clang parry cutsoft cutwood{big} cutstone{big} thud grass{n} spit xp coin heal shard hurt dash death pick click deny forge warning elite eliteDown slam bossjump bosssplit tierUp{tier} tierBack tierDown landmark multikill{n} finisherStart mash{n} finisherHold finisherSlash finisherImpact victory zap burn freeze explode wave shield revive roar charge laser teleport summon burrow emerge swordclash arrow bite magic break`

## 4. 内容规划
敌人（id 固定）：
- 共用积木在 `kit.js`：预警（`telegraph / pace / unwarn`，凡是伤人的出手都要挂 `e.warn` 或打出弹丸）、站位（`lurk / inAim / first`）、抛射、地面残留、罩子。`heavy(hit)` 指捅、甩、合体爆发、万丈，盾、罩子、铁甲都只吃这一套
- 草原 `basic.js`：`slime goblin`；`shroom` 直射与抛射交替，抛射落地留一滩毒
- 森林 `forest.js`：`bat` 成群快速飞行；`boar` 从剑外起跑直线冲锋（长条预警留到冲完）；`sprout` 树桩怪，隔着剑从地底伸根，被砍倒后原地留下会再长的根；`sporeling` 爆爆菇，被斩后爆炸，可连锁炸同伴
- 沙漠 `desert.js`：`cactus` 静止发射环形刺；`skeleton` 持盾，正面挡刀（重击、锋 2 级、绕背可破）；`scorpion` 钻地绕到脚后跟，尾刺扎空会卡住；`mummy` 拦腰斩断后上半身继续爬（`mummyhalf`）
- 冰原 `ice.js`：`snowman` 抛雪球（抛物线+落点预警）；`golem` 大块头，砸地；`swordling` 悬浮飞剑，瞄准后疾刺；`icemage` 自带罩子，炸过的地方留一片滑冰
- 天城 `castle.js`：`imp` 成群飞扑；`knight` 重甲，重击或锋 2 级破甲；`warlock` 传送、追踪弹、给同伴套罩子；`gargoyle` 石化时弹刀，扑击后露出破绽
Boss：`kingslime`（已完成）、`treant`、`sandworm`、`swordsaint`、`demonking`。

## 5. 数值入口
- 全局：`content/balance.js` 的 `BAL`（命中、击杀、道具的生长与掉落系数）。
- 每座岛 `stages/*.js`：只写脾气（`table` 怪物表、`home` 布景照第几站搭、`coinK` 小怪掉币概率倍率、`boss`、外观与 `build`）；强度按第几站定，在 `content/islands.js`。可斩物的剑阶与大小由 `world.fit` 按站数折算，复生间隔见 `world.js` 的 `REGROW`。
- 画质：`view.setQuality(0.55..1)`；`lod.low` 时碎块不描边不投影、上限降低。自动档由 `view.adapt` 逐档下调，刚降到底时评判一次，没好转就退回起始档，以后再慢两成才重试。
- 新 Boss 请实现静态方法 `prewarm(G)`：警告期间每帧调用一次、每次只备一个部件，全部备好返回 true。`base.js` 的 `shove()` 只推人不伤人，身体接触一律用它。

## 6. 测试
`tools/harness.mjs`：`open({w,h,dpr,touch,save})` 打开手动步进的页面，`t.ev(fn)`、`t.step(n)`、`t.shot(path)`、`t.errors`、`installBot(t.page, skill)` 机器人试玩。软件渲染较慢：多用 `step`，少截图。
性能预算：桌面 60fps，中端手机 40fps+；同屏敌人 ≤ 60，单个敌人模型 ≤ 1500 三角形，draw call 清怪 ≤ 170、Boss 战 ≤ 220（含阴影）。
