// 自动化试玩/截图工具。用法见 docs/DESIGN.md。
//   import { open } from './harness.mjs'
//   const t = await open({ w: 1280, h: 720 });  // 手动步进模式
//   await jump(t, { land: 's3', depth: 2, len: 14, beads: [['slime', 3], ['frost', 2]] }); await t.step(60); await t.shot('/path/a.png'); await t.close();
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { serve } from './serve.mjs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }

export async function open({ w = 1280, h = 720, dpr = 1, port = 0, touch = false, query = '', save = null } = {}) {
  const srv = await serve(port), p = srv.address().port;
  const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch });
  if (save) await ctx.addInitScript((s) => localStorage.setItem('pop-sword-save-v1', JSON.stringify(s)), save);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + (e.stack || e.message)));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver Message|GPU stall/.test(m.text())) errors.push(m.type() + ' ' + m.text()); });
  await page.goto(`http://localhost:${p}/?manual${query}`);
  await page.waitForFunction(() => window.G?.step, null, { timeout: 30000 }).catch(() => {});
  return {
    page, errors,
    ev: (f, a) => page.evaluate(f, a),
    /** 推进 n 帧（默认不渲染中间帧，速度快） */
    step: (n = 1, dt = 1 / 60) => page.evaluate(([n, dt]) => { G.step(n, dt, false); }, [n, dt]),
    shot: async (path, sel) => { await page.evaluate(() => G.view.render()); await (sel ? page.locator(sel) : page).screenshot({ path }); return path; },
    close: async () => { await browser.close(); srv.close(); if (errors.length) console.log('ERRORS:\n' + [...new Set(errors)].slice(0, 12).join('\n')); },
  };
}

/**
 * 直接跳到某一站：land 岛 id（s1..s5）、depth 第几站（0..4）、len 剑长、beads 剑上的怪 [[种, 级]…]（靠柄在前）、omen 天象 id、boss 直接打 Boss、press 剑压、hp 血
 * 不给 len 时用这一站该有的剑长
 */
export const jump = (t, o = {}) => t.page.evaluate(async (o) => {
  const { STAGES } = await import(new URL('src/content/stages/index.js', location.href).href), { KINDS } = await import(new URL('src/content/kinds.js', location.href).href), S = G.sword, d = o.depth ?? 0;
  G.save.data.press = Math.max(G.save.data.press, o.press ?? 0); G.game.begin({ carry: null, press: o.press ?? 0 }); G.run.depth = d; G.run.lands.length = 0;
  S.len = S.shown = S.best = S.peak = o.len ?? [3, 9, 14, 22, 32][d]; S.vel = 0; S.checkTier();
  G.game.enter(STAGES.find((s) => s.id === (o.land ?? 's1')), { omen: o.omen, guest: o.guest });
  for (const [k, lv] of o.beads ?? []) { const b = G.beads.make(k, lv, KINDS[k].food); G.beads.list.push(b); } G.beads.sync();
  if (o.hp) G.hero.hp = o.hp;
  if (o.boss) { G.step(30, 1 / 60, false); G.run.goal = G.stage.def.goal; G.step(200, 1 / 60, false); }
}, o);

/**
 * 注入机器人，会打完整局：斩、串、甩、捡断剑、追魂怪、躲预警、渡口选岛、死后带一颗再开。
 * skill 0..1：反应、躲避、站位、认颜色的本事都随之变化。0.3 ≈ 新手，0.6 ≈ 普通玩家，0.9 ≈ 高手。
 * o.mash 只会乱挥（偶尔误触别的键）；o.auto 自动过渡口和死亡面板（默认开）
 */
export const installBot = (page, skill = 0.6, o = {}) => page.evaluate(([skill, o]) => {
  const G = window.G, I = G.input, B = G.beads; let think = 0, tgt = null, prey = null, strafe = 1, dodgeT = 0, dx = 0, dz = 0, f = 0, wait = 0, toss = 0, tossAng = 0, stabT = 0; const seen = new WeakSet(), mash = !!o.mash;
  I.setMode('pad'); I.bot = true; const R = Math.random;
  const dist = (e) => Math.hypot(e.x - G.hero.x, e.z - G.hero.z);
  /** 下一只该串谁：能合的最香，其次同色，最后随便；水平越低越随便 */
  const hunt = () => {
    let best = null, bs = -1e9; const tip = B.list.at(-1), n = B.list.length, slots = B.slots;
    for (const e of G.enemies.targets) {
      if (!e.alive || !B.ripe(e)) continue; const k = B.kindOf(e), lv = e.lv ?? 1, w = B.want(k, lv); if (w === 'full') continue;
      let s = -dist(e) * 0.9 + R() * (6 - 5 * skill);
      if (w === 'merge') s += 16; else if (tip && tip.k === k && tip.lv === lv) s += 9 * skill; else if (R() > skill) s += 4; else s += n < slots - 2 ? 1 : -7 * skill;
      if (e.soul) s += 14 * skill; if (s > bs) { bs = s; best = e; }
    }
    return bs > -14 ? best : null;
  };
  I.update = function () {
    f++; const h = G.hero, T = G.enemies.targets, st = G.game.state, reach = G.sword.reach; let mx = 0, mz = 0; this.held.thrust = this.held.throw = false; this.attack = false;
    if (st === 'finisher') { if (R() < 0.08 + 0.06 * skill) this.taps++; return; }
    if (st === 'cross' && o.auto !== false) { if (++wait > 40) { wait = 0; const L = G.game.isles, ok = L.map((q, i) => i).filter((i) => L[i].ok), need = h.hp <= 2; const i = need && L[0].ok ? 0 : skill > 0.5 ? ok.at(-1) : ok[Math.floor(R() * ok.length)]; G.game.land(i); } return; }
    if (st !== 'play') return;
    if (--think <= 0 || !tgt?.alive) { // 隔一会儿才重新选目标
      think = Math.round(34 - 24 * skill + R() * 10); if (R() < 0.3) strafe = -strafe;
      let bd = 1e9; tgt = null; for (const e of T) { if (!e.alive || e.soul) continue; const d = dist(e) - e.r + R() * 3 - (e.thief ? 6 : 0) - (e.boss ? 1 : 0); if (d < bd) { bd = d; tgt = e; } }
      prey = mash ? null : hunt();
    }
    if (prey && (!prey.alive || !B.ripe(prey))) prey = null;
    const aimAt = prey && (B.want(B.kindOf(prey), prey.lv ?? 1) !== 'full') ? prey : null, main = aimAt ?? tgt, d = main ? dist(main) - main.r : 1e9, stab = G.sword.stabReach;
    const want = aimAt ? stab * 0.75 : Math.max(1.4, reach * (0.35 + 0.45 * skill));
    if (main) { const a = Math.atan2(main.x - h.x, main.z - h.z), s = d > want ? 1 : d < want * 0.5 ? -1 : 0; mx = Math.sin(a) * s + Math.cos(a) * 0.5 * strafe; mz = Math.cos(a) * s - Math.sin(a) * 0.5 * strafe; this.aim = a + (R() - 0.5) * 0.25 * (1 - skill); }
    else { const a = Math.atan2(-h.x, -h.z); mx = Math.sin(a); mz = Math.cos(a); this.aim = a; }
    // 断剑：看见就去捡
    if (!mash) { const q = B.drops.find((q) => q.t > q.air && !q.told); if (q && R() < 0.4 + 0.6 * skill) { const a = Math.atan2(q.x - h.x, q.z - h.z); mx = Math.sin(a); mz = Math.cos(a); } }
    if (h.hp < h.maxHp) { const q = G.pickups.list.find((p) => p.kind === 'heart' && Math.hypot(p.x - h.x, p.z - h.z) < 14); if (q && R() < skill) { mx = q.x - h.x; mz = q.z - h.z; } }
    // 躲预警：每个预警只掷一次骰子决定看没看见
    for (const w of G.fx.decals.live) {
      if (!['circle', 'sector', 'line'].includes(w.kind) || w.t / w.life < 0.35 || seen.has(w)) continue;
      const m = w.mesh, ox = h.x - m.position.x, oz = h.z - m.position.z, s = Math.sin(m.rotation.y), c = Math.cos(m.rotation.y), lz = ox * s + oz * c, lx = ox * c - oz * s; let hit = false, ax = ox, az = oz;
      if (w.kind === 'line') { hit = Math.abs(lx) < m.scale.x + 0.7 && Math.abs(lz) < m.scale.z + 0.5; const k = lx >= 0 ? 1 : -1; ax = c * k; az = -s * k; }
      else if (w.kind === 'circle') hit = Math.hypot(ox, oz) < m.scale.x + 0.6;
      else { hit = Math.hypot(ox, oz) < m.scale.x + 0.5 && Math.abs(Math.atan2(lx, lz)) < w.u.uP.value.x + 0.2; }
      if (hit) { seen.add(w); if (R() < (mash ? 0.12 : 0.25 + 0.7 * skill)) { const l = Math.hypot(ax, az) || 1; dx = ax / l; dz = az / l; dodgeT = 16; if (R() < 0.3 + 0.6 * skill) this.edges.add('dash'); } }
    }
    for (const s of G.shots.list) if (!s.friendly && !seen.has(s) && Math.hypot(s.x - h.x, s.z - h.z) < 3) { seen.add(s); if (R() < skill * 0.6) { dx = Math.cos(s.ang); dz = -Math.sin(s.ang); dodgeT = 10; } }
    if (dodgeT-- > 0) { mx = dx; mz = dz; }
    const l = Math.hypot(mx, mz); this.move.x = l > 1 ? mx / l : mx; this.move.z = l > 1 ? mz / l : mz;
    if (toss > 0) { toss--; this.held.throw = toss > 2; this.aim = tossAng; return; }
    if (mash) { this.attack = f % 60 < 50; if (R() < 0.004) this.edges.add('thrust'); if (R() < 0.002) this.edges.add('ult'); return; }
    // 剑满了又合不动：甩掉剑尖；打 Boss 时大的也拿去砸
    const boss = G.director.boss?.alive ? G.director.boss : null, tip = B.list.at(-1), stuck = B.list.length >= B.slots - 1;
    if (tip && !G.sword.busy && R() < 0.05 * skill && (stuck && B.want(tip.k, tip.lv) !== 'merge' || (boss && B.list.length > 2 && (tip.lv === 1 || R() < 0.12)))) { const q = boss ?? tgt; if (q && dist(q) < reach + 16) { toss = 22; tossAng = Math.atan2(q.x - h.x, q.z - h.z); this.edges.add('throw'); return; } }
    const inStab = aimAt && d < stab - 0.2; if (inStab) stabT++; else stabT = 0;
    if (inStab && stabT > 14 * (1 - skill)) { this.edges.add('thrust'); this.held.thrust = true; stabT = 0; }
    else this.attack = d < reach + 1.5 && (!aimAt || d > stab) && f % 60 < 40 + 20 * skill || (tgt && dist(tgt) - tgt.r < 1.6);
    if (G.sword.ult >= 1 && T.length > 5 && R() < 0.02 + skill * 0.05) this.edges.add('ult');
  };
}, [skill, o]);
