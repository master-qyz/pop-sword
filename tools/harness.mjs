// 自动化试玩/截图工具。用法见 docs/DESIGN.md。
//   import { open } from './harness.mjs'
//   const t = await open({ w: 1280, h: 720 });  // 手动步进模式
//   await t.ev(() => G.game.startStage(0)); await t.step(60); await t.shot('/path/a.png'); await t.close();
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
 * 注入机器人。skill 0..1：反应速度、躲避概率、站位（甜区意识）、转向频率都随之变化。
 * 0.3 ≈ 新手，0.6 ≈ 普通玩家，0.9 ≈ 高手。
 */
export const installBot = (page, skill = 0.6) => page.evaluate((skill) => {
  const G = window.G, I = G.input; let f = 0, pickT = 0, think = 0, tgt = null, strafe = 1, dodgeT = 0, dx = 0, dz = 0; const seen = new WeakSet();
  I.setMode('pad'); I.bot = true;
  I.update = function () {
    f++; const h = G.hero, T = G.enemies.targets, reach = G.sword.reach; let mx = 0, mz = 0;
    if (--think <= 0 || !tgt?.alive) { // 隔一会儿才重新选目标
      think = Math.round(34 - 24 * skill + Math.random() * 10); if (Math.random() < 0.3) strafe = -strafe;
      let bd = 1e9; tgt = null; for (const e of T) { if (!e.alive) continue; const d = Math.hypot(e.x - h.x, e.z - h.z) - e.r + Math.random() * 3; if (d < bd) { bd = d; tgt = e; } }
    }
    const d = tgt ? Math.hypot(tgt.x - h.x, tgt.z - h.z) - tgt.r : 1e9, want = Math.max(1.4, reach * (0.35 + 0.45 * skill));
    if (tgt) { const a = Math.atan2(tgt.x - h.x, tgt.z - h.z), s = d > want ? 1 : d < want * 0.55 ? -1 : 0; mx = Math.sin(a) * s + Math.cos(a) * 0.5 * strafe; mz = Math.cos(a) * s - Math.sin(a) * 0.5 * strafe; this.aim = a; }
    else { const p = G.world.landmarks.find((q) => q.alive && q.def.tier <= G.sword.tier), a = Math.atan2((p?.x ?? 0) - h.x, (p?.z ?? 0) - h.z); mx = Math.sin(a); mz = Math.cos(a); this.aim = a; }
    // 躲预警：每个预警只掷一次骰子决定看没看见
    for (const w of G.fx.decals.live) {
      if (!['circle', 'sector', 'line'].includes(w.kind) || w.t / w.life < 0.35 || seen.has(w)) continue;
      const m = w.mesh, ox = h.x - m.position.x, oz = h.z - m.position.z, s = Math.sin(m.rotation.y), c = Math.cos(m.rotation.y), lz = ox * s + oz * c, lx = ox * c - oz * s; let hit = false, ax = ox, az = oz;
      if (w.kind === 'line') { hit = Math.abs(lx) < m.scale.x + 0.7 && Math.abs(lz) < m.scale.z + 0.5; const k = lx >= 0 ? 1 : -1; ax = c * k; az = -s * k; }
      else if (w.kind === 'circle') hit = Math.hypot(ox, oz) < m.scale.x + 0.6;
      else { hit = Math.hypot(ox, oz) < m.scale.x + 0.5 && Math.abs(Math.atan2(lx, lz)) < w.u.uP.value.x + 0.2; }
      if (hit) { seen.add(w); if (Math.random() < 0.25 + 0.7 * skill) { const l = Math.hypot(ax, az) || 1; dx = ax / l; dz = az / l; dodgeT = 16; if (Math.random() < 0.3 + 0.6 * skill) this.edges.add('dash'); } }
    }
    for (const s of G.shots.list) if (!s.friendly && !seen.has(s) && Math.hypot(s.x - h.x, s.z - h.z) < 3) { seen.add(s); if (Math.random() < skill * 0.6) { dx = Math.cos(s.ang); dz = -Math.sin(s.ang); dodgeT = 10; } }
    if (dodgeT-- > 0) { mx = dx; mz = dz; }
    const l = Math.hypot(mx, mz); this.move.x = l > 1 ? mx / l : mx; this.move.z = l > 1 ? mz / l : mz;
    this.attack = d < reach + 1.5 && (f % 60 < 40 + 20 * skill);
    if (G.sword.ult >= 1 && T.length > 5 && Math.random() < 0.02 + skill * 0.05) this.edges.add('ult');
    if (tgt && d < reach * 1.8 && d > reach * 0.9 && Math.random() < 0.02 * skill + 0.004) this.edges.add('thrust');
    if (G.game.state === 'finisher' && Math.random() < 0.08 + 0.06 * skill) this.taps++;
    if (G.game.state === 'levelup' && ++pickT > 5) { pickT = 0; const c = G.game.choices[Math.floor(Math.random() * G.game.choices.length)]; G.game.pickPerk(c.perk.id); }
  };
}, skill);
