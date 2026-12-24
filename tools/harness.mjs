// 自动化试玩/截图工具。用法见 docs/DESIGN.md。
//   import { open } from './harness.mjs'
//   const t = await open({ w: 1280, h: 720 });  // 手动步进模式
//   await jump(t, { land: 's3', depth: 2, len: 12, seats: [['slime', 3], ['frost', 9]] }); await t.step(60); await t.shot('/path/a.png'); await t.close();
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { serve } from './serve.mjs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }

export async function open({ w = 1280, h = 720, dpr = 1, port = 0, touch = false, query = '', save = null } = {}) {
  const srv = await serve(port), p = srv.address().port;
  const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch });
  if (save) await ctx.addInitScript((s) => localStorage.setItem('pop-sword-save-v3', JSON.stringify(s)), save);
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
 * 直接跳到某一站：land 岛 id（s1..s5）、depth 第几站（0..4）、len 剑长、seats 剑上住着谁 [[种, 几只]…]、seg 从第几段打起、
 * boss 直接打老大、pick 直接停住划线（'big' 带大家伙）、bigs 已经拔到手的、press 剑压、hp 血。不给 len 时用这一站刚上岛该有的剑长
 */
export const jump = (t, o = {}) => t.page.evaluate(async (o) => {
  const { STAGES } = await import(new URL('src/content/stages/index.js', location.href).href), { DEPTH } = await import(new URL('src/content/islands.js', location.href).href), S = G.sword, d = o.depth ?? 0;
  G.save.data.press = Math.max(G.save.data.press, o.press ?? 0); G.ui.show(null); G.game.begin({ carry: null, press: o.press ?? 0 }); G.run.depth = d; G.run.lands.length = 0; G.run.bigs.push(...(o.bigs ?? [])); S.len = S.shown = S.peak = o.len ?? DEPTH[d].len[0]; S.vel = 0; S.checkTier();
  G.game.enter(STAGES.find((s) => s.id === (o.land ?? 's1')), { lead: o.lead, seg: o.boss ? 3 : o.seg ?? 0 });
  if (o.seats) { const { FOOD } = await import(new URL('src/content/kinds.js', location.href).href), { FILL, empty } = await import(new URL('src/play/stack.js', location.href).href), L = empty(); o.seats.forEach(([k, n], i) => { L[FILL[i]] = { k, n, id: FOOD[k] }; }); G.crew.set(L); G.crew.sync(true); }
  if (o.hp) G.hero.hp = o.hp; if (o.boss) G.step(230, 1 / 60, false); if (o.pick) { G.enemies.popAll(false); G.director.phase = 'pick'; G.pick.start({ big: o.pick === 'big' }); G.step(60, 1 / 60, false); }
}, o);

/**
 * 注入机器人，会打完整局：走、闪、停住时划线、渡口选岛、死后带一只再开。
 * skill 0..1：反应、躲避、站位、找线的本事都随之变化。0.3 ≈ 新手，0.6 ≈ 普通玩家，0.9 ≈ 高手。
 * o.line 停住时怎么挑：best 试一堆挑最值的（默认）、long 压到最多的、def 直接用默认那条；o.idle 只站着不躲；o.auto 自动过渡口和死亡面板（默认开）
 */
export const installBot = (page, skill = 0.6, o = {}) => page.evaluate(async ([skill, o]) => {
  const { value } = await import(new URL('src/play/stack.js', location.href).href), { skewer } = await import(new URL('src/play/stack.js', location.href).href);
  const G = window.G, I = G.input, R = Math.random, TAU = Math.PI * 2, seen = new WeakMap(); let think = 0, tgt = null, strafe = 1, dodgeT = 0, dx = 0, dz = 0, wait = 0, lineT = 0; I.setMode('pad'); I.bot = true; G.log = { picks: [], hurts: [] };
  G.bus.on('skewer', ({ res, n }) => G.log.picks.push({ n, len: +G.sword.len.toFixed(1), seats: res.seats.map((s) => s && s.k + s.n).join(' '), boss: !!G.pick.boss, depth: G.run.depth })); G.bus.on('hurt', () => G.log.hurts.push([G.run.depth, G.director.stage]));
  const dist = (e) => Math.hypot(e.x - G.hero.x, e.z - G.hero.z);
  /** (x,z) 在不在预警里，pad 往外放宽几米 */
  const inside = (w, x, z, pad) => { const m = w.mesh, ox = x - m.position.x, oz = z - m.position.z, s = Math.sin(m.rotation.y), c = Math.cos(m.rotation.y), lz = ox * s + oz * c, lx = ox * c - oz * s, r = Math.hypot(ox, oz); return w.kind === 'line' ? Math.abs(lx) < m.scale.x + pad && Math.abs(lz) < m.scale.z + pad : r < m.scale.x + pad && (w.kind === 'circle' || Math.abs(Math.atan2(lx, lz)) < w.u.uP.value.x + pad / Math.max(1, r)); };
  /** 魔王的冲击环和扫射光束没有地面预警：留着闪避，快碰到时迎着穿过去 */
  const pierce = (b, h, E) => {
    const know = (o, k) => ((o._saw ??= {})[k] ??= R() < 0.5 + 0.48 * skill), go = (x, z) => { dx = x; dz = z; dodgeT = 2; E.add('dash'); };
    for (const s of b.shocks) { if (!s.on || s.hit) { s._n = null; continue; } s._n ??= R(); const ox = s.x - h.x, oz = s.z - h.z, r = Math.hypot(ox, oz), t = (r - s.R) / (s.v + 6); if (t > -0.05 && t < 0.9) E.delete('dash'); if (t > 0 && t < 0.07 && know(s, s._n)) go(ox / r, oz / r); }
    if (b.state !== 'beam' || b.beamOn <= 0.3) return; const ox = h.x - b.x, oz = h.z - b.z, r = Math.hypot(ox, oz), a = Math.atan2(ox, oz);
    for (let i = 0; i < b.bn; i++) { const q = ((a - b.ba - i * TAU / b.bn) * b.bdir % TAU + TAU) % TAU, t = (q - 1.6 / r) / 1.05; if (t < 0.9) E.delete('dash'); if (t < 0.12 && know(b, 'b' + b.b0 + i)) go(-Math.cos(a) * b.bdir, Math.sin(a) * b.bdir); }
  };
  /** 停住：试若干条线，挑一条 */
  const choose = () => {
    const P = G.pick, how = o.line ?? 'best', D = { ...P.q }, tries = how === 'def' ? 0 : Math.round(8 + 260 * skill * skill), rate = () => { P.aim(); const n = P.hot.length; return (how === 'long' ? n : value(P.res) - value({ seats: G.crew.seats, spare: 0 })) + (P.big?.hot && P.big.ok ? 14 : 0) + (P.bossHit ? 4 + n * 2 : 0) + (n || P.bossHit ? 0 : -99); };
    let best = D, bs = rate(); for (let i = 0; i < tries; i++) { const a = R() * TAU, o1 = P.list[Math.floor(R() * P.list.length)], b = R() * P.L, off = (R() - 0.5) * 2 * P.r; P.q.x = o1.x - Math.sin(a) * b + Math.cos(a) * off; P.q.z = o1.z - Math.cos(a) * b - Math.sin(a) * off; P.q.a = a; P.keep(); const s = rate(); if (s > bs) { bs = s; best = { ...P.q }; } }
    Object.assign(P.q, best); P.aim(); P.go();
  };
  I.update = function () {
    const h = G.hero, T = G.enemies.targets, st = G.game.state, reach = G.sword.reach; let mx = 0, mz = 0; this.attack = false; this.move.x = this.move.z = 0; this.aim = null;
    if (st === 'finisher') { if (R() < 0.08 + 0.06 * skill) this.taps++; return; }
    if (st === 'pick') { if (G.pick.phase === 'aim') { if (++lineT > 32) { lineT = 0; choose(); } } return; }
    if (st === 'cross' && o.auto !== false) { if (++wait > 40) { wait = 0; const L = G.game.isles, ok = L.map((q, i) => i).filter((i) => L[i].ok), i = h.hp <= 2 && L[0].ok ? 0 : skill > 0.5 ? ok.at(-1) : ok[Math.floor(R() * ok.length)]; G.game.land(i); } return; }
    if (st !== 'play') return;
    if (--think <= 0 || !tgt?.alive) { think = Math.round(34 - 24 * skill + R() * 10); if (R() < 0.3) strafe = -strafe; let bd = 1e9; tgt = null; for (const e of T) { if (!e.alive) continue; const d = dist(e) - e.r + R() * 3 - (e.boss ? 1 : 0); if (d < bd) { bd = d; tgt = e; } } }
    if (o.idle) return;
    const d = tgt ? dist(tgt) - tgt.r : 1e9, want = Math.max(1.4, reach * (0.35 + 0.45 * skill)); if (tgt) { const a = Math.atan2(tgt.x - h.x, tgt.z - h.z), s = d > want ? 1 : d < want * 0.5 ? -1 : 0; mx = Math.sin(a) * s + Math.cos(a) * 0.5 * strafe; mz = Math.cos(a) * s - Math.sin(a) * 0.5 * strafe; } else { const a = Math.atan2(-h.x, -h.z); mx = Math.sin(a); mz = Math.cos(a); }
    // 躲预警：每个预警只掷一次骰子决定看没看见；看见了的，站在里面就往最近的边上跑，来不及就闪，没站进去的也不往里走
    for (const w of G.fx.decals.live) {
      if (!['circle', 'sector', 'line'].includes(w.kind) || w.t < 0.24 - 0.14 * skill) continue; if (!seen.has(w)) seen.set(w, R() < 0.3 + 0.66 * skill); if (!seen.get(w)) continue;
      if (!inside(w, h.x, h.z, 0.6)) { if (inside(w, h.x + mx * 1.2, h.z + mz * 1.2, 0.6)) mx = mz = 0; continue; }
      let best = null, bs = 1e9; for (let i = 0; i < 16; i++) { const q = i / 16 * TAU, sx = Math.sin(q), sz = Math.cos(q); let d = 0.5; while (d < 16 && inside(w, h.x + sx * d, h.z + sz * d, 0.7)) d += 0.5; const s = d + (G.world.outside(h.x + sx * d, h.z + sz * d, 1) ? 30 : 0); if (s < bs) { bs = s; best = [sx, sz, d]; } }
      [dx, dz] = best; dodgeT = 2; if (best[2] / (7 * h.girth) > w.life - w.t - 0.05 && R() < 0.3 + 0.6 * skill) this.edges.add('dash'); break;
    }
    for (const s of G.shots.list) if (!s.friendly && !seen.has(s) && Math.hypot(s.x - h.x, s.z - h.z) < 3) { seen.set(s, true); if (R() < skill * 0.6) { dx = Math.cos(s.ang); dz = -Math.sin(s.ang); dodgeT = 10; } }
    const boss = G.director.boss?.alive ? G.director.boss : null; if (boss?.shocks) pierce(boss, h, this.edges);
    if (dodgeT-- > 0) { mx = dx; mz = dz; } const l = Math.hypot(mx, mz); this.move.x = l > 1 ? mx / l : mx; this.move.z = l > 1 ? mz / l : mz;
  };
}, [skill, o]);
