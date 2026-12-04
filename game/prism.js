// prism.js — 测向与反射: 两个同频月影的辨认, 以及冰晶反射线。
// 月影 A 是霜汐本体, 月影 B 是镜像; 只有横移拉开基线再扫一次,
// 才能从两色测距落点的移动分出真假。冰晶现身后, 飞船位置决定
// 反射线的方向, 对准赤砾背阴天线发射脉冲, 即可点亮中继站。
(function () {
  'use strict';

  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  // 月影: A 为真(霜汐本体), B 为镜像。镜像的测距落点每次扫描都会跳。
  const SHADOWS = [
    { id: 'A', label: '月影 A', x: -820, y: -560, r: 70, color: '#7ee4cb', echoText: '双峰冰鸣' },
    { id: 'B', label: '月影 B', x: -1020, y: -280, r: 70, color: '#f2c078', echoText: '回声迟了半秒' },
  ];
  const CRYSTAL = { x: -640, y: -420 };
  const ANTENNA = { x: 790, y: 560 };
  const RELAY = { x: 950, y: 700 };
  const BASELINE_MIN = 150;   // 两次扫描之间至少横移这么多 km 才算有基线
  const ALIGN_TOL = 45;       // 反射线与天线的对准容差(km): 屏幕上约 30px, 仍需肉眼对准

  const S = {
    scans: [],        // {x, y} 每次扫描时飞船的位置
    baselineOk: false,
    solved: false,
    relayLit: false,
    pulseAnim: null,  // {seg: 0|1, t: 0..1} 反射脉冲动画
    hintShown: false,
  };

  function init() {
    S.scans = [];
    S.baselineOk = false;
    S.solved = false;
    S.relayLit = false;
    S.pulseAnim = null;
  }

  function shadowBodies() {
    return SHADOWS.map((s) => ({ ...s }));
  }

  // 每次扫描记录船位; 第二次起若与首次横移足够, 基线成立。
  // 返回给主循环的提示(没有则返回空串)。
  function onScan(G) {
    S.scans.push({ x: G.ship.x, y: G.ship.y });
    if (S.scans.length >= 2 && !S.baselineOk) {
      const first = S.scans[0];
      const moved = dist(G.ship.x, G.ship.y, first.x, first.y);
      if (moved >= BASELINE_MIN) {
        S.baselineOk = true;
        return '基线已够。看两色测距落点: 青色几乎不动, 琥珀色跳开了。点击你认为是镜像的那枚月影。';
      }
      return '测向基线不足。再横移一些, 再扫一次。';
    }
    if (S.scans.length === 1) return '两个同频月影。按住 W 或 S 横移, 拉开基线后再扫一次。';
    return '';
  }

  // 两色测距落点(供缩略星图与星图显示): 真影的落点稳定, 镜像的落点每次跳。
  function rangingDots() {
    const n = S.scans.length;
    if (!n) return [];
    const jump = (n - 1) * (Math.PI / 2); // 镜像落点每次扫描转 90°
    const jx = Math.cos(jump) * 160, jy = Math.sin(jump) * 160;
    return [
      { id: 'A', color: '#7ee4cb', x: SHADOWS[0].x, y: SHADOWS[0].y },
      { id: 'B', color: '#f2c078', x: SHADOWS[1].x + jx, y: SHADOWS[1].y + jy },
    ];
  }

  function pickShadow(wx, wy) {
    let best = null, bestD = 170;
    for (const s of SHADOWS) {
      const d = dist(wx, wy, s.x, s.y);
      if (d < bestD) { bestD = d; best = s.id; }
    }
    return best;
  }

  function judge(G, id) {
    if (S.solved) return 'done';
    if (!S.baselineOk) {
      return 'not-ready';
    }
    if (id === 'B') {
      S.solved = true;
      G.bearingSolved = true;
      return 'correct';
    }
    return 'wrong';
  }

  // 反射线: 船 -> 冰晶, 再向外延伸。返回是否对准天线。
  function reflection(G) {
    if (!S.solved) return { revealed: false, aligned: false };
    const sx = G.ship.x, sy = G.ship.y;
    const dx = CRYSTAL.x - sx, dy = CRYSTAL.y - sy;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    // 天线到(船-冰晶)直线的距离, 以及天线是否在冰晶之外。
    const ax = ANTENNA.x - sx, ay = ANTENNA.y - sy;
    const along = ax * ux + ay * uy;
    const perp = Math.abs(ax * uy - ay * ux);
    const beyond = along > len + 50;
    const aligned = beyond && perp < ALIGN_TOL;
    const ex = CRYSTAL.x + ux * 900, ey = CRYSTAL.y + uy * 900;
    return { revealed: true, aligned, from: { x: sx, y: sy }, via: CRYSTAL, to: { x: ex, y: ey }, perp };
  }

  // 对准时发射反射脉冲: 沿 船->冰晶->天线 两段行进。
  function firePulse(G) {
    S.pulseAnim = { seg: 0, t: 0 };
    return true;
  }

  function update(G, dt) {
    if (!S.pulseAnim) return;
    const speed = 600; // km/s
    const a = S.pulseAnim;
    const p0 = { x: G.ship.x, y: G.ship.y };
    const p1 = CRYSTAL, p2 = ANTENNA;
    const segLen = a.seg === 0 ? dist(p0.x, p0.y, p1.x, p1.y) : dist(p1.x, p1.y, p2.x, p2.y);
    a.t += (speed * dt) / Math.max(segLen, 1);
    if (a.t >= 1) {
      if (a.seg === 0) { a.seg = 1; a.t = 0; }
      else {
        S.pulseAnim = null;
        if (!S.relayLit) {
          S.relayLit = true;
          G.relayFound = true;
          if (typeof G.onRelay === 'function') G.onRelay();
        }
      }
    }
  }

  function pulsePos(G) {
    if (!S.pulseAnim) return null;
    const a = S.pulseAnim;
    const p0 = { x: G.ship.x, y: G.ship.y };
    const lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    return a.seg === 0 ? lerp(p0, CRYSTAL, a.t) : lerp(CRYSTAL, ANTENNA, a.t);
  }

  function draw(ctx, toScreen, G) {
    if (!S.solved) return;
    // 冰晶: 青色菱形。
    const c = toScreen(CRYSTAL.x, CRYSTAL.y);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#9ae7d5';
    ctx.globalAlpha = 0.9;
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeStyle = '#e0faf3';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-7, -7, 14, 14);
    ctx.restore();
    ctx.fillStyle = '#9ae7d5';
    ctx.font = '11px Consolas, monospace';
    ctx.fillText('冰晶', c.x + 12, c.y - 8);
    // 背阴天线: 赤砾表面的小碟。
    const an = toScreen(ANTENNA.x, ANTENNA.y);
    ctx.strokeStyle = '#f2c078';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(an.x, an.y, 7, -0.4, Math.PI - 0.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(an.x, an.y); ctx.lineTo(an.x + 9, an.y - 9); ctx.stroke();
    ctx.fillStyle = '#f2c078';
    ctx.font = '11px Consolas, monospace';
    ctx.fillText('背阴天线', an.x + 12, an.y + 4);
    // 中继站: 未亮时暗淡, 点亮后明亮。
    const r = toScreen(RELAY.x, RELAY.y);
    ctx.fillStyle = S.relayLit ? '#9ae7d5' : '#5a6b74';
    ctx.globalAlpha = S.relayLit ? 1 : 0.6;
    ctx.beginPath(); ctx.arc(r.x, r.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = S.relayLit ? '#9ae7d5' : '#5a6b74';
    ctx.strokeRect(r.x - 9, r.y - 9, 18, 18);
    ctx.globalAlpha = 1;
    ctx.fillStyle = S.relayLit ? '#9ae7d5' : '#8da3ad';
    ctx.font = '11px Consolas, monospace';
    ctx.fillText(S.relayLit ? '中继站 · 已点亮' : '中继站', r.x + 12, r.y + 4);
    // 反射线: 船 -> 冰晶 -> 延伸虚线。
    const ref = reflection(G);
    if (ref.revealed) {
      const f = toScreen(ref.from.x, ref.from.y);
      const v = toScreen(ref.via.x, ref.via.y);
      const t = toScreen(ref.to.x, ref.to.y);
      ctx.save();
      ctx.strokeStyle = ref.aligned ? '#7ee4cb' : '#5f7d76';
      ctx.lineWidth = ref.aligned ? 2 : 1.2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(v.x, v.y); ctx.lineTo(t.x, t.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      if (ref.aligned && !S.pulseAnim) {
        ctx.fillStyle = '#7ee4cb';
        ctx.font = '12px Consolas, monospace';
        ctx.fillText('反射线已对准 — 按空格发射脉冲', v.x - 90, v.y - 20);
      }
    }
    // 反射脉冲动画。
    const pp = pulsePos(G);
    if (pp) {
      const q = toScreen(pp.x, pp.y);
      ctx.fillStyle = '#e0faf3';
      ctx.beginPath(); ctx.arc(q.x, q.y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7ee4cb';
      ctx.globalAlpha = 0.6;
      ctx.beginPath(); ctx.arc(q.x, q.y, 10, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawAtlas(ctx, px, py) {
    if (S.solved) return;
    for (const s of SHADOWS) {
      ctx.fillStyle = s.color;
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(px(s.x), py(s.y), 5, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#dfe9ee';
      ctx.font = '11px Consolas, monospace';
      ctx.fillText(s.label, px(s.x) + 8, py(s.y) - 6);
    }
    if (S.baselineOk) {
      for (const d of rangingDots()) {
        ctx.fillStyle = d.color;
        ctx.beginPath(); ctx.arc(px(d.x), py(d.y), 3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  window.Prism = {
    init, onScan, shadowBodies, rangingDots, pickShadow, judge,
    reflection, firePulse, update, draw, drawAtlas,
    state: S, crystal: CRYSTAL, antenna: ANTENNA, relay: RELAY, shadows: SHADOWS,
  };
})();
