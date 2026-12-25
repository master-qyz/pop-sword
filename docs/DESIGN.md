# 《越斩越长》设计与接口

俯视角 3D 动作。一句话：**打的时候只管砍；一段打完世界停住，拿剑当尺子划一条线，一剑穿过去，线上的怪全串上剑。**
Three.js r185（`vendor/`），纯 ES 模块，无构建步骤。`node tools/serve.mjs` 后打开 http://localhost:5173/ 。

玩法规则（砍、停、穿、剑上的怪、九种招、大家伙、渡口、剑压、名剑）全部写在 [V3.md](V3.md)。本文只写引擎、美术规范、坐标约定和各模块接口，两边说法不一时以 V3.md 为准。[V2.md](V2.md) 是上一代，只作参考。

## 1. 剑
- **剑长 = 射程 = 威力 = 停住时那把尺子的长度。** 命中、砍倒大件长一点（`director.grow`、`sword.gain / give`），停手不缩；挨打断 12%（`sword.chip`）。
- **剑阶** `content/tiers.js`：0 凡铁(草木栏) / 1 青锋 5m(树) / 2 赤焰 8m(巨石) / 3 紫电 12m(房屋) / 4 金虹 17m(柱塔) / 5 霜月 24m(城墙巨像) / 6 开天 32m(万物)。剑阶不足会弹刀（只有火星和声音）。
- **三连挥**：第一刀、第二刀、转整圈，各坐一种怪（`sword.seq` 是下一刀，`crew.seats` 是谁坐在哪）。一段收尾时 `startFinale` 暴涨横扫一大圈。
- **终结斩**：Boss 血量归零 → 举剑狂按让剑疯长到数百米 → 剑刃朝下一刀劈开 Boss。

## 2. 美术与文案
- 粗描边三阶卡通、饱和纯色、圆润大头造型、切口用明亮纯色填充。描边统一深紫墨 `#1d1238`，不要纯黑。
- 每关一个主色：草绿 / 青紫暮色森林 / 橙红沙漠配青绿点缀 / 冰蓝配粉霞 / 绯紫夜空配巨月。
- 敌人要可爱、剪影清楚、一眼能分辨威胁；俯视角看到的主要是头顶和正面上半部，把特征放在那里。模型朝 +Z，脚底在 y=0。
- 文案全部简体中文，短句、口语、带一点幽默。不用 emoji。

## 3. 架构
全局上下文 `G`（见 `src/main.js`）：`bus save time run stage view audio input arch stats fx debris splits world combat enemies shots pickups hero sword director finisher moves crew pick full game kept ui ferry guard`。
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
| `play/sword.js` | `len` 当前剑长、`shown` 画出来的剑长、`peak` 本局纪录（只增，结算用它）、`give/gain/chip`；演出时用 `forced`（姿态）与 `overrideLen`（长度）接管 |
| `play/combat.js` | `arc / line / blast(x,z,r,dmg,o) / strike(target, hit)` |
| `play/enemies.js` | `spawn(id,x,z,o)`、`targets`、`addTarget/removeTarget`、AI 积木 `ai.*` |
| `play/shots.js` | `fire({x,z,ang,speed,r,color,...})`，敌弹可被斩碎；`friendly:true` 为我方 |
| `play/world.js` | 浮岛、`addProp/scatter`、`near/collide/blocked/randomNear/outside/clampIn`、`tick`（每帧回调数组） |
| `content/bosses/base.js` | Boss 基类；参考实现 `kingslime.js` |
| `play/stack.js` `play/board.js` | 纯函数：穿完变什么样 / 怎么摆盘。预览、真穿、机器人共用 |
| `play/pick.js` `ui/pickview.js` | 停住、划线、穿 / 那时盖在上面的标签、三张牌、"穿" |
| `play/crew.js` `play/moves.js` `play/charms.js` | 剑上的怪长什么样、蹲哪儿 / 九种招 / 大家伙的本事 |
| `play/director.js` | 一座岛的节奏：砍 → 收尾 → 停 → … → 老大，每段放哪些怪 |
| `play/ferry.js` `ui/journey.js` | 渡口、倒下、通关的三维布景 / 盖在上面的牌子和按钮 |
| `play/kept.js` `core/guard.js` `core/full.js` | 没打完的一局 / 浏览器手势防护 / 全屏 |
| `play/finisher.js` | 终结斩；关卡可用 `def.finisher={time,auto,tap,cap,after,pitch}` 与 `def.onFinisher(phase,fin,G)` |

命中对象 `hit`：`{ kind:'sweep'|'back'|'finale'|'blast'|'dot'|九种招的种名|..., amount, ang(从主角指向目标), dir(受力方向), sign, tip, swing, raw, knock, noGrow }`。`hit.raw` 存在表示非近战。
敌人实例常用字段：`x z y yOff ang tiltX tiltZ squash scale r h hp state st cd t stun elite warn`。

### 总线事件 `G.bus.on(type, fn)`
`state{state,prev} stageStart(def) segEnd(seg) tier{tier,first,down} hit{t,hit,res} kill{e,hit} cut(prop) landmark(prop) swing(w) swingEnd(w) finale finaleEnd dash(d) dashEnd(d) parry(shot) prehurt{dmg,cancel} hurt{dmg,lost} predeath{cancel} revived heal(n) coin(v) bossWarn(bossInfo) boss(boss) finisher{phase,len,boss} inputmode(mode) stick(stick) hidden full(on) keys nav('left'|'right'|'up'|'down'|'ok'|'back'|'alt')`。
停与剑上的怪：`pick{phase:'in'|'aim'|'touch'|'drag'|'stab'|'hit'|'grow'|'end'} pickline(res) skewer{res,n} crew(seat) big(def)`。

### UI 接口（`src/ui/ui.js` 的 `class UI`，构造参数 G）
- `show(name, data)`：全屏面板，`null` 关闭。name：`title press swords dex settings help pause ferry dead(res) result(res) ending`。
- `hud(on)`、`update(realDt)`（每帧）、`toast(text)`（只给按键、存档这类操作的回话，玩法上的事不许用它解释）、`cine(on)` 黑边、`flash(color,sec)`、`mash(on, len, progress0to1)` 终结斩连打提示、`drawOverlay(ctx2d)`（准星等，每帧，CSS 像素坐标）。
- UI 调用游戏：`G.game.begin({carry,press}) restart() pause() resume() cross() land(i) toTitle() buySword(id) equip(id) setPress(n)`；`G.input.press(name) hold('attack',on)`；`G.save.data.settings` + `G.save.write()`。
- `res = { win, run, len, depth, newLen, newDepth, bonus, pressUp, seats[{k,n,id}], almost[文案], land }`。
- 提到按键一律用 `hud.js` 的 `KEYS[mode][id]` 配 `cap()`，玩家能换键。面板里默认焦点加 `data-first`，可选项加 `data-n`；方向键默认跳到该方向最近的一个，布局特殊的面板自己实现 `nav(d)`。

### 音频接口（`src/core/audio.js` 的 `class AudioSys`）
`unlock() play(name, opts) music(track|null) setIntensity(0..1) setVolumes() duck(on)`。`opts.x` 为世界坐标用于声像，`opts.vol`、`opts.pitch` 为音量与音高倍率。未知名称落到 `blip`，不抛错。
曲目：`title meadow forest desert ice castle ferry boss final`。
音效名：`swing{len,pitch} thrust{len} ult slice{n,tip} hit{n,tip} clang swordclash parry skewer tally{n} merge{lv} raise{len} soul open tear leap{dur} plop ashore{dur} ferry cutsoft cutwood{big} cutstone{big} thud{vol} grass{n} coin heal shard tierUp{tier} tierBack tierDown landmark hurt dash death revive shield click pick deny forge spit warning slam bossjump bosssplit roar charge bite burrow emerge summon bowl bat shatter zap burn freeze explode wave magic finisherStart mash{n} finisherHold finisherSlash finisherImpact victory`

## 4. 内容规划
敌人（id 固定）。每种只留一招，写法见 V3.md 第 10 节；属于哪一种招在 `content/kinds.js`：
- 共用积木在 `kit.js`：预警（`telegraph / pace / unwarn`，凡是伤人的出手都要先看得见）、站位（`lurk / inAim / first`）、抛射（`lob`）
- 青草 `basic.js`：`slime` 飞扑，`goblin` 抡一圈，`shroom` 抛投
- 幽林 `forest.js`：`bat` 飞过来叼一口，`boar` 直线冲锋，`sprout` 地上顶出一排石刺，`sporeling` 跑到跟前炸开
- 赤沙 `desert.js`：`skeleton` 红条里连冲两刀，`scorpion` 尾巴飞上天扎到脚下，`mummy` 近了一头扑上来咬，`cactus` 一跺脚地上顶刺
- 霜月 `ice.js`：`snowman` 抛大雪球，`icemage` 远远丢冰，`swordling` 沿红条劈出一道月牙
- 天城 `castle.js`：`imp` 点着自己扑过来，`knight` 抡圆了连斩两圈，`gargoyle` 砸地顶石刺，`warlock` 远远地招雷
老大：`kingslime treant sandworm swordsaint demonking`，基类 `base.js`。

## 5. 数值入口
- 全局：`content/balance.js` 的 `BAL`（命中、击杀、道具的生长与掉落系数）。
- 每座岛 `stages/*.js`：只写脾气（`table` 怪物表、布景照第几站搭、`boss`、外观与 `build`）；强度按第几站定，在 `content/islands.js`。可斩物的剑阶与大小由 `world.fit` 按站数折算，复生间隔见 `world.js` 的 `REGROW`。
- 画质：`view.setQuality(0.55..1)`；`lod.low` 时碎块不描边不投影、上限降低。自动档由 `view.adapt` 逐档下调，刚降到底时评判一次，没好转就退回起始档，以后再慢两成才重试。
- 新 Boss 请实现静态方法 `prewarm(G)`：警告期间每帧调用一次、每次只备一个部件，全部备好返回 true。`base.js` 的 `shove()` 只推人不伤人，身体接触一律用它。

## 6. 测试
`tools/harness.mjs`：`open({w,h,dpr,touch,save})` 打开手动步进的页面，`t.ev(fn)`、`t.step(n)`、`t.shot(path)`、`t.errors`、`installBot(t.page, skill)` 机器人试玩。软件渲染较慢：多用 `step`，少截图。
性能预算：桌面 60fps，中端手机 40fps+；同屏敌人 ≤ 60，单个敌人模型 ≤ 1500 三角形，draw call 清怪 ≤ 170、Boss 战 ≤ 220（含阴影）。
