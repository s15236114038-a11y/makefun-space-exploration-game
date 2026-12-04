// art.js — Canvas 2D 画面: 星野、星云、星体、飞船与回波的画法。
// 全部程序化生成, 不加载任何外部图片或字体。
(function () {
  'use strict';

  // 小型确定性随机数, 让同一片星区每次打开长得一样。
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 预生成星野: 位置、亮度、大小与颜色, 按画布尺寸缩放。
  function buildStars(count, seed) {
    const rnd = mulberry32(seed);
    const stars = [];
    for (let i = 0; i < count; i++) {
      stars.push({
        x: rnd(), y: rnd(),
        r: 0.4 + rnd() * 1.3,
        a: 0.25 + rnd() * 0.65,
        tint: rnd() < 0.72 ? '#dfe9ee' : (rnd() < 0.5 ? '#a8d8c9' : '#e8c9a8'),
      });
    }
    return stars;
  }

  // 预生成星云团: 位置、半径与颜色, 用径向渐变画成雾。
  function buildNebulae(seed) {
    const rnd = mulberry32(seed + 77);
    const blobs = [];
    const palette = ['#173a44', '#1d2f4a', '#2a2140', '#14333a', '#233a2e'];
    for (let i = 0; i < 7; i++) {
      blobs.push({
        x: rnd(), y: rnd(),
        r: 0.16 + rnd() * 0.22,
        color: palette[i % palette.length],
        a: 0.35 + rnd() * 0.3,
      });
    }
    return blobs;
  }

  const STARS = buildStars(260, 20261204);
  const NEBULAE = buildNebulae(20261204);

  function paintBackdrop(ctx, w, h, cam) {
    ctx.fillStyle = '#070e1e';
    ctx.fillRect(0, 0, w, h);
    // 星云先铺底, 随镜头轻微视差。
    for (const b of NEBULAE) {
      const bx = (((b.x * w * 1.4 - cam.x * 0.02) % (w * 1.4)) + w * 1.4) % (w * 1.4) - w * 0.2;
      const by = (((b.y * h * 1.4 - cam.y * 0.02) % (h * 1.4)) + h * 1.4) % (h * 1.4) - h * 0.2;
      const r = b.r * Math.max(w, h);
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, r);
      g.addColorStop(0, b.color + Math.round(b.a * 255).toString(16).padStart(2, '0'));
      g.addColorStop(1, '#070e1e00');
      ctx.fillStyle = g;
      ctx.fillRect(bx - r, by - r, r * 2, r * 2);
    }
    // 星点两层视差。
    for (const s of STARS) {
      const sx = (((s.x * w * 1.2 - cam.x * 0.05) % (w * 1.2)) + w * 1.2) % (w * 1.2) - w * 0.1;
      const sy = (((s.y * h * 1.2 - cam.y * 0.05) % (h * 1.2)) + h * 1.2) % (h * 1.2) - h * 0.1;
      ctx.globalAlpha = s.a;
      ctx.fillStyle = s.tint;
      ctx.fillRect(sx, sy, s.r, s.r);
    }
    ctx.globalAlpha = 1;
  }

  // 画一颗带环形山的冰月: 冷灰蓝底, 亮边朝向光源, 暗面压暗。
  function drawFrostMoon(ctx, x, y, r, lightAngle) {
    const g = ctx.createRadialGradient(
      x + Math.cos(lightAngle) * r * 0.4, y + Math.sin(lightAngle) * r * 0.4, r * 0.1,
      x, y, r);
    g.addColorStop(0, '#cfe0e6');
    g.addColorStop(0.55, '#9fb4c0');
    g.addColorStop(1, '#5d7482');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    // 环形山。
    const rnd = mulberry32(4102);
    ctx.fillStyle = '#7e96a3';
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2, d = rnd() * r * 0.62;
      const cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d, cr = r * (0.05 + rnd() * 0.09);
      ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#a9bfc9';
      ctx.beginPath(); ctx.arc(cx - cr * 0.25, cy - cr * 0.25, cr * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7e96a3';
    }
    // 亮边。
    ctx.strokeStyle = '#bfe8db';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, r, lightAngle - 1.1, lightAngle + 1.1); ctx.stroke();
  }

  // 画一颗铁锈红的荒漠行星: 暖色渐变加暗斑与亮边。
  function drawCinderPlanet(ctx, x, y, r, lightAngle) {
    const g = ctx.createRadialGradient(
      x + Math.cos(lightAngle) * r * 0.4, y + Math.sin(lightAngle) * r * 0.4, r * 0.1,
      x, y, r);
    g.addColorStop(0, '#e8a06a');
    g.addColorStop(0.5, '#b45a3a');
    g.addColorStop(1, '#5f2c1e');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    const rnd = mulberry32(7711);
    ctx.fillStyle = '#8a4527';
    for (let i = 0; i < 7; i++) {
      const a = rnd() * Math.PI * 2, d = rnd() * r * 0.6;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.12 + rnd() * 0.16), r * (0.05 + rnd() * 0.08), a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#f2c078';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, r, lightAngle - 1.0, lightAngle + 1.0); ctx.stroke();
  }

  // 画一颗带环的流浪行星: 苍白球体加倾斜细环。
  function drawRingedPlanet(ctx, x, y, r, lightAngle) {
    const g = ctx.createRadialGradient(
      x + Math.cos(lightAngle) * r * 0.35, y + Math.sin(lightAngle) * r * 0.35, r * 0.1,
      x, y, r);
    g.addColorStop(0, '#d8d2c2');
    g.addColorStop(0.6, '#8d8a7c');
    g.addColorStop(1, '#4a483e');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9c2ae';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.7, r * 0.42, -0.35, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#8d887a';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.45, r * 0.34, -0.35, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#e8e2cf';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x, y, r, lightAngle - 1.0, lightAngle + 1.0); ctx.stroke();
  }

  // 画勘探船: 细长三角船身, 朝向 heading, 推进时喷出橙色尾焰。
  function drawShip(ctx, x, y, heading, thrusting, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(heading);
    if (thrusting) {
      const flick = 10 + Math.sin(t * 40) * 4;
      const g = ctx.createLinearGradient(-10, 0, -10 - flick - 8, 0);
      g.addColorStop(0, '#ffb35c');
      g.addColorStop(1, '#ff7a3c00');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-9, -3.5); ctx.lineTo(-10 - flick - 8, 0); ctx.lineTo(-9, 3.5);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#dce8ea';
    ctx.strokeStyle = '#7ee4cb';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(13, 0); ctx.lineTo(-8, -7); ctx.lineTo(-4, 0); ctx.lineTo(-8, 7);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff9a52';
    ctx.beginPath(); ctx.arc(2, 0, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 画一道扫描脉冲环, 半径随时间扩大并淡出。
  function drawPulseRing(ctx, x, y, radius, maxRadius, color) {
    const a = Math.max(0, 1 - radius / maxRadius);
    ctx.strokeStyle = color;
    ctx.globalAlpha = a * 0.8;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = a * 0.25;
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // 画回波: 绕船收缩的圆环与一条指向星球的虚线航线。
  function drawEcho(ctx, sx, sy, px, py, dist, windowOpen, color) {
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(px, py); ctx.stroke();
    ctx.setLineDash([]);
    const ringR = Math.max(18, dist * 0.35);
    ctx.globalAlpha = windowOpen ? 0.95 : 0.5;
    ctx.lineWidth = windowOpen ? 2.5 : 1.5;
    ctx.beginPath(); ctx.arc(sx, sy, ringR, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // 画缩略星图: 整个星区的点位、航标与飞船。
  function drawMinimap(ctx, w, h, bodies, ship, waypoint, tri) {
    ctx.fillStyle = '#09111d';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1d2c3a';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath(); ctx.moveTo((w / 5) * i, 0); ctx.lineTo((w / 5) * i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (h / 5) * i); ctx.lineTo(w, (h / 5) * i); ctx.stroke();
    }
    const span = 2200; // 星区半宽(km), 与 world 坐标对应
    const px = (x) => ((x + span) / (span * 2)) * w;
    const py = (y) => ((y + span) / (span * 2)) * h;
    if (tri && tri.band) {
      ctx.strokeStyle = '#7ee4cb';
      ctx.globalAlpha = 0.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(px(tri.band.x1), py(tri.band.y1));
      ctx.lineTo(px(tri.band.x2), py(tri.band.y2));
      ctx.stroke();
      ctx.strokeStyle = '#f2c078';
      ctx.beginPath();
      ctx.moveTo(px(tri.bearing.x1), py(tri.bearing.y1));
      ctx.lineTo(px(tri.bearing.x2), py(tri.bearing.y2));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      if (tri.mark) {
        ctx.strokeStyle = '#e8e2cf';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px(tri.mark.x) - 4, py(tri.mark.y) - 4, 8, 8);
      }
    }
    for (const b of bodies) {
      if (!b.known) continue;
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.arc(px(b.x), py(b.y), b.id === 'echo' ? 2.5 : 3.5, 0, Math.PI * 2); ctx.fill();
      if (b.id === 'echo' && !b.verified) {
        ctx.strokeStyle = '#8d887a';
        ctx.strokeRect(px(b.x) - 5, py(b.y) - 5, 10, 10);
      }
    }
    if (waypoint) {
      ctx.strokeStyle = '#9ae7d5';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px(waypoint.x) - 5, py(waypoint.y)); ctx.lineTo(px(waypoint.x) + 5, py(waypoint.y)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px(waypoint.x), py(waypoint.y) - 5); ctx.lineTo(px(waypoint.x), py(waypoint.y) + 5); ctx.stroke();
    }
    ctx.fillStyle = '#e8f2ef';
    ctx.save();
    ctx.translate(px(ship.x), py(ship.y));
    ctx.rotate(ship.heading);
    ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-4, -3.5); ctx.lineTo(-4, 3.5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // 画声学波形: 平直基线加回波尖峰, 按最近一次发声事件取形。
  function drawWave(ctx, w, h, events, now) {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#5f7d76';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    ctx.strokeStyle = '#7ee4cb';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 3) {
      let y = h / 2 + Math.sin(x * 0.11 + now * 0.001) * 1.5;
      for (const ev of events) {
        const age = now - ev.t;
        if (age < 0 || age > 1600) continue;
        const cx = ((ev.x / 1400) * w + w / 2) % w;
        const d = Math.abs(x - cx);
        if (d < 26) y += Math.sin((1 - d / 26) * Math.PI) * 12 * (1 - age / 1600);
      }
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  window.EchoArt = {
    paintBackdrop, drawFrostMoon, drawCinderPlanet, drawRingedPlanet,
    drawShip, drawPulseRing, drawEcho, drawMinimap, drawWave,
  };
})();
