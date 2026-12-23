// 在 2D 画布上按名剑定义（profile / round / colors / width / tipShape / hilt）画出整把剑，供兵器架等界面使用。
import * as THREE from 'three';
import { roundPlan } from '../content/swords.js';
import { TIERS } from '../content/tiers.js';

const INK = '#1d1238', hex = (c) => '#' + new THREE.Color(c).getHexString();
const C = new THREE.Color();
const cache = new Map();

/** 剑柄模型俯视投影成三角形列表 [{ y, p:[x1,z1,...], col }]，按高度排序 */
function hiltTris(skin) {
  if (cache.has(skin.id)) return cache.get(skin.id);
  const g = skin.hilt(), p = g.attributes.position, c = g.attributes.color, out = [];
  for (let i = 0; i < p.count; i += 3) {
    C.setRGB(c.getX(i), c.getY(i), c.getZ(i));
    out.push({ y: p.getY(i) + p.getY(i + 1) + p.getY(i + 2), p: [p.getZ(i), p.getX(i), p.getZ(i + 1), p.getX(i + 1), p.getZ(i + 2), p.getX(i + 2)], col: '#' + C.getHexString() });
  }
  g.dispose(); out.sort((a, b) => a.y - b.y); cache.set(skin.id, out); return out;
}

/** 各圆身剑的花纹，下标是 round.kind。w 半宽、step 花纹间距、cap 端头长，都是像素；画的时候已按剑身裁好 */
const DRESS = [
  // 竹：下半边压暗，每节一道深缝一道亮边
  (cx, { t, s, len, w, step, dn, mid, poly }) => {
    poly(mid.map((p) => [p[0], p[1] + w * 0.25]), dn); cx.fillStyle = hex(t.dark); cx.fill();
    for (let x = step; x < len * s; x += step) { cx.fillStyle = INK; cx.fillRect(x - 1.2, -w * 2, 2.4, w * 4); cx.fillStyle = hex(t.edge); cx.fillRect(x + 1.2, -w * 2, 3, w * 4); }
  },
  // 法棍：底下焦一圈，斜着割几刀露出白瓤
  (cx, { t, s, len, w, step, dn, mid, poly }) => {
    poly(mid.map((p) => [p[0], p[1] + w * 0.35]), dn); cx.fillStyle = hex(t.dark); cx.fill(); cx.fillStyle = hex(t.edge);
    for (let x = step * 0.8; x < len * s - step * 0.4; x += step) { cx.save(); cx.translate(x, -w * 0.12); cx.rotate(-0.95); cx.beginPath(); cx.ellipse(0, 0, w * 0.86, w * 0.2, 0, 0, 7); cx.fill(); cx.restore(); }
  },
  // 如意棒：两头金箍，中间一条高光
  (cx, { t, s, len, w, cap, dn, mid, poly }) => {
    poly(mid.map((p) => [p[0], p[1] + w * 0.25]), dn); cx.fillStyle = hex(t.dark); cx.fill(); cx.fillStyle = '#ffb3a0'; cx.fillRect(0, -w * 0.62, len * s, w * 0.24);
    for (const x of [0, len * s - cap]) { cx.fillStyle = '#ffc21f'; cx.fillRect(x, -w * 2, cap, w * 4); cx.fillStyle = '#d98a10'; cx.fillRect(x, w * 0.35, cap, w * 2); cx.fillStyle = INK; for (const q of [0, 0.3, 0.7, 1]) cx.fillRect(x + cap * q - 1.2, -w * 2, 2.4, w * 4); }
  },
  // 光剑：外圈是颜色，芯子发白
  (cx, { w, up, dn, mid, poly }) => { poly(up.map((p, i) => [p[0] - w * 0.3, mid[i][1] + (p[1] - mid[i][1]) * 0.5]), dn.map((p, i) => [p[0] - w * 0.3, mid[i][1] + (p[1] - mid[i][1]) * 0.5])); cx.fillStyle = '#fff'; cx.fill(); },
  // 鲨齿：刃口是白牙，中间一条鱼脊
  (cx, { t, s, len, w }) => { cx.fillStyle = '#fff'; cx.fillRect(0, -w * 2, len * s, w * 4); cx.beginPath(); cx.moveTo(0, -w * 0.52); cx.lineTo(len * s * 0.9, -w * 0.4); cx.lineTo(len * s * 0.97, 0); cx.lineTo(0, 0); cx.fillStyle = hex(t.face); cx.fill(); cx.beginPath(); cx.moveTo(0, w * 0.52); cx.lineTo(len * s * 0.9, w * 0.4); cx.lineTo(len * s * 0.97, 0); cx.lineTo(0, 0); cx.fillStyle = hex(t.dark); cx.fill(); },
];

/** 剑尖朝右横画。len 为模型剑长（米），fat 为视觉加粗；shade=true 只画剪影 */
export function drawSword(cv, skin, { w, h, len = 4.6, tier = 2, fat = 1.75, shade = false } = {}) {
  const dpr = Math.min(devicePixelRatio || 1, 2); cv.width = w * dpr; cv.height = h * dpr; cv.style.width = `${w}px`; cv.style.height = `${h}px`;
  const cx = cv.getContext('2d'), hk = 1.55, back = 0.8 * hk, sMax = (h - 8) / (0.74 * hk), t = { ...TIERS[tier], ...(skin.colors?.(tier) ?? {}) };
  len = Math.max(len, (w - 14) / sMax - back); const s = (w - 14) / (len + back); // 格子越扁长，画的剑就越长
  cx.scale(dpr, dpr); cx.translate(7 + back * s, h / 2); cx.lineJoin = cx.lineCap = 'round';
  const hw = (0.15 + len * 0.0155) * (skin.width ?? 1) * fat, up = [], dn = [], mid = [];
  let R = null;
  if (skin.round) { // 竹、面包、鲨齿、棍、光刃：和场上一样按截面画
    R = roundPlan(skin, len, hw * 0.82);
    for (let i = 0; i < R.n; i++) { const z = R.sec[i * 3] * s, r = R.sec[i * 3 + 1] * s, o = -R.sec[i * 3 + 2] * s; up.push([z, o - r]); dn.push([z, o + r]); mid.push([z, o]); }
  } else {
    const tipL = Math.min(len * 0.35, hw / fat * (skin.tip ?? 4.2) * 1.25), N = 46;
    for (let i = 0; i <= N; i++) {
      const z = len * (i / N), k = z > len - tipL ? (z - len + tipL) / tipL : 0, wd = k > 0 ? (skin.tipShape ? skin.tipShape(k) : 1 - k ** 1.35) : 1;
      const q = skin.profile ? skin.profile(z, len) : 1, m = typeof q === 'number' ? q : q.w, off = typeof q === 'number' ? 0 : q.x * hw, x = z * s, a = hw * wd * m * s, o = off * s;
      up.push([x, o - a]); dn.push([x, o + a]); mid.push([x, o]);
    }
  }
  const poly = (A, B) => { cx.beginPath(); A.forEach((p, i) => (i ? cx.lineTo(...p) : cx.moveTo(...p))); for (let i = B.length - 1; i >= 0; i--) cx.lineTo(...B[i]); cx.closePath(); };
  poly(up, dn); cx.lineWidth = 6.5; cx.strokeStyle = INK; cx.stroke(); cx.fillStyle = shade ? '#4a3d6e' : hex(R ? t.face : t.edge); cx.fill();
  if (R && !shade) { cx.save(); poly(up, dn); cx.clip(); DRESS[skin.round.kind](cx, { t, s, len, w: hw * 0.82 * s, step: R.step * s, cap: R.cap * s, up, dn, mid, poly }); cx.restore(); }
  else if (!shade) {
    const N = up.length - 1, inn = (A, k) => A.map((p, i) => [p[0], mid[i][1] + (p[1] - mid[i][1]) * k]);
    poly(inn(up, 0.66), mid); cx.fillStyle = hex(t.face); cx.fill(); poly(mid, inn(dn, 0.66)); cx.fillStyle = hex(t.dark); cx.fill();
    if (skin.ticks !== false) { cx.fillStyle = hex(t.glow); for (let z = 1; z < len - 0.6; z++) { const i = Math.round(z / len * N), hh = (dn[i][1] - up[i][1]) * 0.2; cx.fillRect(mid[i][0] - 1.5, mid[i][1] - hh, 3, hh * 2); } }
  }
  const T = hiltTris(skin); cx.scale(s * hk, s * hk);
  const tri = (p) => { cx.beginPath(); cx.moveTo(p[0], p[1]); cx.lineTo(p[2], p[3]); cx.lineTo(p[4], p[5]); cx.closePath(); };
  cx.lineWidth = 6.5 / (s * hk); cx.strokeStyle = INK; for (const q of T) { tri(q.p); cx.stroke(); }
  cx.lineWidth = 0.8 / (s * hk); for (const q of T) { tri(q.p); cx.fillStyle = cx.strokeStyle = shade ? '#4a3d6e' : q.col; cx.fill(); cx.stroke(); }
}
