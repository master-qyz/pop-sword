// 占位 UI（仅供核心调试，正式版由 UI 模块替换；接口见 docs/DESIGN.md）
import { fmtLen } from '../core/util.js';
export class UI {
  constructor(G) { this.G = G; this.el = document.getElementById('ui'); this.hudEl = document.createElement('div'); this.hudEl.style.cssText = 'position:fixed;left:16px;top:12px;font:20px PopHei,sans-serif;color:#fff;text-shadow:0 2px 0 #1d1238'; document.body.append(this.hudEl); }
  show(name, data) {
    const G = this.G; this.el.innerHTML = ''; if (!name) return;
    const b = (t, f) => { const x = document.createElement('button'); x.textContent = t; x.onclick = f; this.el.append(x); };
    if (name === 'title') b('开始', () => G.game.startStage(0));
    if (name === 'levelup') data.choices.forEach((c) => b(`${c.perk.name} ${c.perk.desc(c.lv)}`, () => G.game.pickPerk(c.perk.id)));
    if (name === 'pause') b('继续', () => G.game.resume());
    if (name === 'result') b('返回', () => G.game.toTitle());
  }
  hud(on) { this.hudEl.style.display = on ? '' : 'none'; }
  update() { const G = this.G; if (G.run) this.hudEl.textContent = `剑长 ${fmtLen(G.sword.shown)}米 HP ${G.hero.hp} 斩 ${Math.floor(G.run.kills)} 连击 ${G.sword.combo} 意 ${(G.sword.ult * 100) | 0}% fps ${G.view.fps | 0} 敌 ${G.enemies.count}`; }
  banner() {} toast() {} mash() {} cine() {} flash() {}
}
