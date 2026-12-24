// 入口：组装所有系统并启动主循环。
import { Bus } from './core/util.js';
import { Input } from './core/input.js';
import { Time } from './core/time.js';
import { Save } from './core/save.js';
import { cloudSave } from './core/cloud.js';
import { AudioSys } from './core/audio.js';
import { View } from './render/view.js';
import { Archetypes } from './render/batch.js';
import { FX } from './render/fx.js';
import { Debris } from './render/debris.js';
import { Splits } from './render/split.js';
import { World } from './play/world.js';
import { Hero } from './play/hero.js';
import { Sword } from './play/sword.js';
import { Combat } from './play/combat.js';
import { Enemies } from './play/enemies.js';
import { Shots } from './play/shots.js';
import { Pickups } from './play/pickups.js';
import { Director } from './play/director.js';
import { Finisher } from './play/finisher.js';
import { Powers } from './play/powers.js';
import { Beads } from './play/beads.js';
import { Omen } from './play/omen.js';
import { Ferry } from './play/ferry.js';
import { Game } from './play/game.js';
import { Kept } from './play/kept.js';
import { Full } from './core/full.js';
import { Guard } from './core/guard.js';
import { computeStats } from './play/stats.js';
import { registerEnemies } from './content/enemies/index.js';
import { registerProps } from './content/props.js';
import { UI } from './ui/ui.js';

const canvas = document.getElementById('game');
const G = { bus: new Bus(), save: new Save(), time: new Time(), run: null, stage: null };
G.view = new View(G, canvas);
G.audio = new AudioSys(G);
G.input = new Input(G, canvas);
G.arch = new Archetypes(G.view.scene);
registerEnemies(G.arch); registerProps(G.arch);
G.stats = computeStats(G);
G.fx = new FX(G);
G.debris = new Debris(G); G.splits = new Splits(G);
G.world = new World(G);
G.combat = new Combat(G);
G.enemies = new Enemies(G);
G.shots = new Shots(G); G.pickups = new Pickups(G);
G.hero = new Hero(G); G.sword = new Sword(G);
G.director = new Director(G); G.finisher = new Finisher(G); G.powers = new Powers(G); G.beads = new Beads(G);
G.full = new Full(G); G.game = new Game(G); G.kept = new Kept(G);
G.ui = new UI(G); G.omen = new Omen(G); G.ferry = new Ferry(G);
G.guard = new Guard(G);
window.G = G;

for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, () => G.audio.unlock(), { passive: true });
G.game.toTitle();
cloudSave(G);

let last = performance.now();
/** 手动步进（自动化测试用）：n 帧，每帧 dt 秒 */
G.step = (n = 1, dt = 1 / 60, render = true) => { for (let i = 0; i < n; i++) G.game.frame(dt); if (render) G.view.render(); };
G.manual = new URLSearchParams(location.search).has('manual');
function loop(now) {
  requestAnimationFrame(loop);
  if (G.manual) { last = now; return; }
  const raw = (now - last) / 1000, real = Math.min(0.05, Math.max(0.001, raw)); last = now;
  G.view.adapt(raw); G.game.frame(real); G.view.render(); // 换档会清空画布，要排在画之前
}
requestAnimationFrame(loop);
document.getElementById('boot')?.remove();
