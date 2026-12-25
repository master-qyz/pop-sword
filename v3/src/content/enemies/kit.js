// 各岛的怪共用的积木：预警、出手判定、抛投、会摆动作的骨架。
// 约定：凡是会伤人的出手，都先 telegraph 挂上 e.warn（或者打出弹丸、用 enemies.leap 飞扑）；enemies.js 靠它限制同时亮着的红圈、按站加快前摇。每种怪只留一招。
import * as THREE from 'three';
import { ai } from '../../play/enemies.js';
import { SH } from '../../render/fx.js';
import { TAU, angDiff, angOf, clamp, dist2, rand } from '../../core/util.js';

// ———————————— 预警 ————————————
/** 亮出预警并挂到 e.warn（e 是敌人或弹丸）。o.life 是招式自己的秒数，这一站出手快慢由 fx.warn 折算；o.follow 跟着谁走 */
export function telegraph(e, G, kind, o) {
  const w = G.fx.warn(kind, o.x ?? e.x, o.z ?? e.z, o);
  w.T = o.life; w.onDone = () => { if (e.warn === w) e.warn = null; }; // 预警圈会被回收再用，结束时必须松手，免得误伤别人的
  return (e.warn = w);
}
/** 填充跟着招式进度走：僵直、冰冻、减速时不会先满后打。放在 pose 里（每帧都会调），st 为这一招已经过去的秒数 */
export function pace(e, st = e.st) { const w = e.warn; if (w?.T && !e.leap) w.t = Math.min(w.life * st / w.T, w.life - 0.035); }
export const unwarn = (o) => { if (o.warn) { o.warn.cancelled = true; o.warn = null; } };

// ———————————— 判定 ————————————
/** 主角是否踩在圆内（按脚下算，给一点宽容） */
export const inside = (G, x, z, r) => dist2(x, z, G.hero.x, G.hero.z) < (r + G.hero.r * G.hero.scale * 0.4) ** 2;
/** 主角是否在 e 前方的扇形内（贴脸时按体型放宽） */
export const inSector = (e, G, r, half) => { const d = ai.distHero(e, G); return d < r + G.hero.r * G.hero.scale * 0.4 && Math.abs(angDiff(e.ang, ai.toHero(e, G))) < half + Math.asin(Math.min(1, 0.3 / Math.max(d, 0.3))); };
/** 以 id 这种怪的名义伤到主角：弹丸、残留物结算时出手的那只多半已经不在了，记账得记对 */
export function bite(G, id, x, z) { const E = G.enemies, a = E.acting; E.acting = { id }; const ok = G.hero.hurt(1, x, z); E.acting = a; return ok; }
/** 预判主角 t 秒后的位置（闪避时的高速不算数），保证落在岛上 */
export function ahead(G, t) {
  const h = G.hero, k = t * Math.min(1, 8 / (Math.hypot(h.vx, h.vz) || 1)), o = { x: h.x + h.vx * k, z: h.z + h.vz * k };
  G.world.clampIn(o, 1); return o;
}
/** 远程怪站多远：刚好在横扫之外；剑比屏幕还长时就站在画面边上，不许躲到画面外头去。好一会儿没砍倒谁，它们就越凑越近，不许在远处一直磨 */
export function lurk(G, near = 6.5) { const e = G.enemies.acting, h = G.hero, cap = e ? G.view.edge(angOf(e.x - h.x, e.z - h.z)) - 1.5 : 30; return Math.min(cap, Math.max(near, G.sword.reach + 1.6)) * (1 - 0.65 * clamp((G.enemies.dry - 1.2) / 2.5, 0, 1)); }
/** 越往后越急（0～1，第三站起拉满）：剑长以后小怪活不过两秒，再慢悠悠走近、看清楚了才动手，就等于没来过 */
const haste = (G) => Math.min(1, (G.stage?.def.depth ?? 0) / 2);
/** 出场后第一次出手的等待秒数 */
export const first = (G, a, b) => rand(a, b) * (1 - 0.7 * haste(G));
/** 站位 far 往外多远就能开打。刷怪点在剑尖外四到八米，后几站一露头就动手 */
export const inAim = (G, d, far) => d < far + 4 + 3 * haste(G);
/** 同类里正在出手的数量，用来错开攻击节奏 */
export const busy = (G, id) => { let n = 0; for (const o of G.enemies.list) if (o.def.id === id && o.act) n++; return n; };
/** 是否为导演清场（Boss 登场 / 换阶段），此时不触发死亡机制 */
export const swept = (hit) => hit.sign === undefined && hit.raw === 1 && hit.amount === 1;
/** 我方等效伤害：随剑长成长，用于"借力打力"的机制 */
export const might = (G, k) => Math.max(10 * (G.stage?.def.hpMul ?? 1), G.stats.dmg * (1 + G.sword.shown * 0.05)) * k;
/** 匀速转身（指数趋近的 ai.turn 起手太快，绕背没意义）。返回还差多少弧度 */
export const turnBy = (e, a, rate, dt) => { const d = angDiff(e.ang, a); e.ang += clamp(d, -rate * dt, rate * dt); return Math.abs(d); };

/** 出手范围：m 为正常个头的米数，跟着体型一起变（越往后的岛怪越大），预警圈与判定都用它 */
export const span = (e, m) => m * (0.3 + 0.7 * e.scale) + e.r;
/** 临时鼓起来 / 缩下去。只乘除自己那一份，按站放大的那一份不会被改回去 */
export function puff(e, k) { e.scale *= k / (e.puffK ?? 1); e.puffK = k; }

// ———————————— 抛投 ————————————
/** 把弹丸 s 高高抛向 (x,z)：从剑上面飞过去，砍不着，只能躲。落点亮圈，落地后调 land(x, z, r) */
export function lob(s, x, z, r, G, land) {
  const o = { x, z }; G.world.clampIn(o, 1);
  const d = Math.hypot(o.x - s.x, o.z - s.z), y0 = s.y, top = 1.8 + d * 0.16;
  s.t = 0; s.air = s.solid = true; s.fly = s.life = telegraph(s, G, 'circle', { x: o.x, z: o.z, r, life: clamp(0.7 + d * 0.035, 0.8, 1.35) }).life;
  s.speed = d / s.fly; s.ang = angOf(o.x - s.x, o.z - s.z); s.onEnd = () => land(o.x, o.z, r);
  every(G, () => { const p = clamp(s.t / s.fly, 0, 1); s.y = y0 * (1 - p) + 4 * top * p * (1 - p) + 0.3 * p; if (p < 1 && G.shots.list.includes(s)) return false; unwarn(s); return true; });
}

// ———————————— 演出 ————————————
/** 预先建好稍后会切换的模型，避免战斗中途卡一下 */
export const warm = (G, ...names) => { for (const n of names) G.arch.get(n); };
/** 挂一个随世界推进的任务：fn(dt) 返回 true 即移除；切关时随 world.tick 一起清空 */
export function every(G, fn) {
  const T = G.world.tick;
  let f = T.find((q) => q.jobs);
  if (!f) { f = (dt) => { const J = f.jobs; for (let i = J.length - 1; i >= 0; i--) if (J[i](dt)) J.splice(i, 1); }; f.jobs = []; T.push(f); }
  f.jobs.push(fn);
}
/** 纯视觉模型（冰刺、刀光）：借用我方弹丸通道绘制，不参与任何命中 */
export function prop(G, arch, x, z, o) { return G.shots.fire({ x, z, y: 0, ang: 0, speed: 0, r: 0.01, arch, friendly: true, pierce: true, ...o }); }
/** 从地里顶出来再缩回去的一簇（冰刺、树根） */
export function sprouting(G, arch, x, z, k, life = 0.75) {
  const s = prop(G, arch, x, z, { ang: rand(TAU), scale: 0.01, life, y: -0.1 });
  every(G, () => { const p = s.t / s.life, u = Math.min(1, p / 0.2); s.scale = k * (p < 0.2 ? 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2 : p > 0.7 ? Math.max(0.01, 1 - (p - 0.7) / 0.3) : 1); return p >= 1; });
  return s;
}

// ———————————— 拼装骨架 ————————————
const L = new THREE.Matrix4(), LM = new THREE.Matrix4(), LP = new THREE.Vector3(), LQ = new THREE.Quaternion(), LE = new THREE.Euler(), LS = new THREE.Vector3();
/** 写入当前部件的局部姿态，供 rig 的 pose 函数调用 */
export function at(x, y, z, rx = 0, ry = 0, rz = 0, s = 1, order = 'YXZ') { L.compose(LP.set(x, y, z), LQ.setFromEuler(LE.set(rx, ry, rz, order)), LS.setScalar(s)); }
/** 活着时逐部件渲染（挥拳、扇翅、挥剑），被斩时用整体模型 whole 切开。parts: [[原型名, pose(e)]]，pose 里调用 at()，返回 false 则不画 */
export function rig(e, whole, parts) {
  const A = e.G.arch, w = A.get(whole), P = parts.map(([n, pose]) => [A.get(n).dyn, pose]);
  e.arch = { ...w, dyn: { push(m, plane, flash, color) {
    if (plane) { w.dyn.push(m, plane, flash, color); return; }
    for (const [dyn, pose] of P) if (!pose) dyn.push(m, null, flash, color); else if (pose(e) !== false) dyn.push(LM.multiplyMatrices(m, L), null, flash, color);
  } } };
}
