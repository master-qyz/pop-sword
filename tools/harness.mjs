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

/** 注入一个会走位/攻击/闪避/放技能/选天赋的机器人。skill 0..1 控制闪避与甜区意识 */
export const installBot = (page, skill = 0.6) => page.evaluate((skill) => {
  const G = window.G, I = G.input; let t = 0, dodge = 0, pickT = 0;
  I.mode = 'pad'; I.bot = true;
  I.update = function () {
    t += 1 / 60; const h = G.hero, T = G.enemies.targets.filter((e) => e.alive);
    let mx = 0, mz = 0, best = null, bd = 1e9;
    for (const e of T) { const d = Math.hypot(e.x - h.x, e.z - h.z) - e.r; if (d < bd) { bd = d; best = e; } }
    const reach = G.sword.reach, want = Math.max(1.6, reach * (0.55 + 0.3 * skill));
    if (best) { const a = Math.atan2(best.x - h.x, best.z - h.z), s = bd > want ? 1 : bd < want * 0.6 ? -1 : 0; mx = Math.sin(a) * s + Math.cos(a) * 0.45; mz = Math.cos(a) * s - Math.sin(a) * 0.45; this.aim = a; }
    else { const p = G.world.landmarks.find((q) => q.alive && q.def.tier <= G.sword.tier); const gx = p ? p.x : 0, gz = p ? p.z : 0, a = Math.atan2(gx - h.x, gz - h.z); mx = Math.sin(a); mz = Math.cos(a); this.aim = a; }
    for (const s of G.shots.list) if (!s.friendly && Math.hypot(s.x - h.x, s.z - h.z) < 2.6 && Math.random() < skill * 0.25) dodge = 1;
    for (const w of G.fx.decals.live) if (w.kind === 'circle' && Math.hypot(w.mesh.position.x - h.x, w.mesh.position.z - h.z) < w.mesh.scale.x + 0.4 && w.t / w.life > 0.45 && Math.random() < skill * 0.2) { dodge = 1; const a = Math.atan2(h.x - w.mesh.position.x, h.z - w.mesh.position.z); mx = Math.sin(a); mz = Math.cos(a); }
    if (dodge) { this.edges.add('dash'); dodge = 0; }
    const l = Math.hypot(mx, mz) || 1; this.move.x = mx / Math.max(1, l); this.move.z = mz / Math.max(1, l);
    this.attack = !!best && bd < reach + 1.5;
    if (G.sword.ult >= 1 && T.length > 6) this.edges.add('ult');
    if (best && bd < reach * 1.8 && bd > reach && Math.random() < 0.03) this.edges.add('thrust');
    if (G.game.state === 'finisher' && Math.random() < 0.12) this.taps++;
    if (G.game.state === 'levelup' && ++pickT > 5) { pickT = 0; const c = G.game.choices[Math.floor(Math.random() * G.game.choices.length)]; G.game.pickPerk(c.perk.id); }
  };
}, skill);
