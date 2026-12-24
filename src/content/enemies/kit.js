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
/** 以 id 这种怪的名义伤到主角：弹丸、残留物结算时出手的那只多半已经不在了，仇人名单得记对 */
export function bite(G, id, x, z) { const E = G.enemies, a = E.acting; E.acting = { id }; const ok = G.hero.hurt(1, x, z); E.acting = a; return ok; }
/** 预判主角 t 秒后的位置（闪避时的高速不算数），保证落在岛上 */
export function ahead(G, t) {
  const h = G.hero, k = t * Math.min(1, 8 / (Math.hypot(h.vx, h.vz) || 1)), o = { x: h.x + h.vx * k, z: h.z + h.vz * k };
  G.world.clampIn(o, 1); return o;
}
/** 远程怪站多远：刚好在横扫之外、串又够得着的地方 */
export const lurk = (G, near = 9) => Math.max(near, Math.min(G.sword.reach + 1.6, 30));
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

/** 出手范围：m 为正常个头的米数，跟着体型一起变（天象会把怪放大到 1.5 倍、缩到 0.74 倍），预警圈与判定都用它 */
export const span = (e, m) => m * (0.3 + 0.7 * e.scale) + e.r;
/** 临时鼓起来 / 缩下去。只乘除自己那一份，当了贼、赶上天象时体型不会被改回去 */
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

// ======== 旧接口：四座岛改完就删 ========
/** 是不是用捅的：串、甩、合体爆发、万丈这类重击，盾、罩子、铁甲都吃这一套 */
const HEAVY = new Set(['thrust', 'throw', 'burst', 'ult']);
export const heavy = (hit) => HEAVY.has(hit.kind);
/**
 * 地上的残留（毒渍、冰面）。r 半径，life 秒数；on(p, dt) 在主角踩着时每帧调用，off(p) 在离开时调用。
 * 全场最多 7 滩，再多就先收掉最老的，免得没处下脚
 */
export function puddle(G, arch, x, z, r, life, on, off) {
  const L = G.world.puddles, p = { G, x, z, r, t: 0, life, in: false, s: prop(G, arch, x, z, { ang: rand(TAU), scale: 0.01, life: life + 1, y: 0.03 }) };
  if (L.length >= 7) L[0].life = Math.min(L[0].life, L[0].t + 0.3); L.push(p);
  every(G, (dt) => {
    p.t += dt; const u = p.life - p.t, k = Math.min(1, p.t / 0.18, u / 0.3);
    if (u <= 0 || p.s.t < p.t - 0.5) { p.s.t = 1e9; if (p.in) off?.(p); L.splice(L.indexOf(p), 1); return true; }
    p.s.scale = r * Math.max(0.01, k) * (1 + Math.sin(p.t * 5 + x) * 0.02);
    const was = p.in; p.in = k > 0.8 && G.hero.alive && dist2(x, z, G.hero.x, G.hero.z) < (r * 0.92) ** 2;
    if (p.in) on(p, dt); else if (was) off?.(p);
    return false;
  });
  return p;
}

// ———————————— 罩子 ————————————
/** 给 t 套一层罩子：挥砍一律弹开，也串不走，得先捅破。owner 倒下、被串走，罩子跟着没 */
export function shroud(t, owner, G) {
  if (t.ward) return;
  const was = t.takeHit, s = prop(G, 'hexward', t.x, t.z, { scale: 0.01, life: 12, spin: 1.7 }); let T = 0; t.ward = true; t.hex = s;
  const off = () => { s.t = 1e9; if (t.hex !== s) return; t.hex = null; t.ward = false; t.takeHit = was; };
  const pop = (loud) => {
    off(); G.fx.burst(t.x, 0.9 * t.scale, t.z, { n: 12, colors: [0x8dff5a, 0xeaffb0, 0xffffff], r: 0.8 * t.scale, speed: [4, 10], up: [2, 7], size: [0.16, 0.34], shape: SH.shard, g: 18 }); if (loud) G.audio.play('break', { x: t.x });
  };
  t.takeHit = (hit) => {
    if (!t.ward) { off(); return was(hit); } // 当了贼、被清了罩子
    if (swept(hit)) { off(); return was(hit); }
    if (hit.kind === 'dot') return { blocked: true };
    if (!heavy(hit)) { t.flash = 0.35; hint(G, 'ward', 5, t.x, t.h + 1, t.z, '有罩子，先串破'); return { blocked: true }; }
    pop(true); G.fx.ring(t.x, t.z, 2 * t.scale, { color: 0x8dff5a, life: 0.3 }); G.fx.text(t.x, t.h + 0.8, t.z, '破', { size: 26, color: '#c8ff9a', pop: 1.9, life: 0.7 });
    hit.amount = Math.min(hit.amount, t.hp * 0.5); t.stun = Math.max(t.stun, 0.9); return was(hit); // 捅破还剩半条命，正好接着串
  };
  every(G, (dt) => {
    T += dt; if (!t.alive || !t.ward || t.hex !== s || s.t < T - 0.5) { off(); return true; } // 弹丸被清场时罩子也得跟着没
    if (!owner.alive || T > 8.5) { pop(false); return true; }
    s.x = t.x; s.z = t.z; s.y = t.y + t.yOff + 0.05; s.scale = Math.max(t.r / 0.62, 0.8) * Math.min(1, T / 0.2); return false;
  });
}

// ———————————— 尸首里再冒一只 ————————————
/** 从尸体里冒出新实例：短暂不可命中，避免被同一刀带走；同类过多时放弃 */
export function rise(G, id, e, cap, o) {
  let n = 0; for (const q of G.enemies.list) if (q.id === id) n++;
  if (n >= cap || G.enemies.count > 70) return null;
  const c = G.enemies.spawn(id, e.x, e.z, { instant: true, minion: true, scale: e.elite ? 1 : e.scale / (e.puffK ?? 1), ...o });
  G.enemies.removeTarget(c); c.hideT = 0.42; c.ang = e.ang;
  return c;
}
export const unveil = (e, dt, G) => { if (e.hideT > 0 && (e.hideT -= dt) <= 0) G.enemies.addTarget(e); };

/** 每隔一阵才弹一次的飘字提示 */
const hintAt = {};
export function hint(G, key, gap, x, y, z, str, o) {
  const now = G.time.now, t = hintAt[key];
  if (t !== undefined && now >= t && now - t < gap) return;
  hintAt[key] = now; G.fx.text(x, y, z, str, { size: 21, color: '#ffe9a8', life: 1.5, ...o });
}
