// bridge.js — 最后一座桥: 在裂隙左岸飞出一条轨道, 以惯性滑入泊位。
// 轨道越长, 带入裂隙的动量越大。封存后按 F 上轨, 再按 F 可提前离轨,
// 滑出轨道末端则自动离轨。泊入即完成航程。
(function () {
  'use strict';

  const dlg = document.getElementById('bridgeDialog');
  const board = document.getElementById('bridgeBoard');
  const bctx = board.getContext('2d');
  const W = 720, H = 268;
  const DOT_SPEED = 180;      // 铺轨时实验船的速度(px/s)
  const SLIDE_SPEED = 260;    // 乘轨滑行的速度(px/s)
  const BANK_RIGHT = 250;     // 左岸右沿
  const RIFT = { x1: 300, x2: 430 };
  const BERTH = { x: 630, y: 134, r: 26 };
  const START = { x: 80, y: 134 };

  const S = {
    isOpen: false,
    phase: 'lay',      // 'lay' | 'sealed' | 'riding' | 'missed' | 'docked'
    track: [],         // [{x, y}] 铺出的轨道
    dot: { x: START.x, y: START.y, tx: null, ty: null },
    keys: {},
    slide: null,       // {path: [{x,y}], at: 0} 滑行路径与进度
    onDocked: null,
    G: null,
    hint: '',
  };

  let audioCtx = null;
  function beep(freq, dur) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, audioCtx.currentTime);
      g.gain.setValueAtTime(0.05, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      o.connect(g).connect(audioCtx.destination);
      o.start();
      o.stop(audioCtx.currentTime + dur + 0.02);
    } catch (e) { /* 无声也照常玩 */ }
  }

  function setHint(t) {
    S.hint = t;
    document.getElementById('bridgeHint').textContent = t;
  }
  function renderActions() {
    const box = document.getElementById('bridgeActions');
    box.innerHTML = '';
    const mk = (label, fn) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.addEventListener('click', fn);
      box.appendChild(b);
    };
    if (S.phase === 'lay' || S.phase === 'sealed') {
      if (S.phase === 'lay') mk('封存轨道 [空格]', sealTrack);
      else mk('上轨 [F]', boardSlide);
      mk('重新铺轨', resetLay);
    } else if (S.phase === 'missed') {
      mk('重乘旧轨', () => { S.phase = 'sealed'; S.dot = { x: S.track[0].x, y: S.track[0].y, tx: null, ty: null }; renderActions(); setHint('按 F 上轨。'); });
      mk('重新铺轨', resetLay);
    }
    mk('离开', close);
  }

  function open(G, onDocked) {
    S.G = G;
    S.onDocked = onDocked || null;
    S.isOpen = true;
    if (!dlg.open) dlg.showModal();
    resetLay();
    board.focus();
  }
  function close() {
    S.isOpen = false;
    S.keys = {};
    if (dlg.open) dlg.close();
  }
  function resetLay() {
    S.phase = 'lay';
    S.track = [{ x: START.x, y: START.y }];
    S.dot = { x: START.x, y: START.y, tx: null, ty: null };
    S.slide = null;
    renderActions();
    setHint('在左岸飞出一条轨道: 方向键或点击。轨道越长, 滑得越远。橙色虚线是离轨预报。');
  }

  function trackLength() {
    let L = 0;
    for (let i = 1; i < S.track.length; i++) {
      L += Math.hypot(S.track[i].x - S.track[i - 1].x, S.track[i].y - S.track[i - 1].y);
    }
    return L;
  }
  function endDirection() {
    const t = S.track;
    if (t.length < 2) return { x: 1, y: 0 };
    // 用距末端 30px 外的点定方向, 避免末端抖动带偏延长线。
    const last = t[t.length - 1];
    let ref = t[t.length - 2];
    for (let i = t.length - 2; i >= 0; i--) {
      if (Math.hypot(t[i].x - last.x, t[i].y - last.y) > 30) { ref = t[i]; break; }
    }
    const l = Math.hypot(last.x - ref.x, last.y - ref.y) || 1;
    return { x: (last.x - ref.x) / l, y: (last.y - ref.y) / l };
  }
  function predictedLanding() {
    const L = trackLength();
    const end = S.track[S.track.length - 1];
    const d = endDirection();
    const ext = L * 1.2;
    return { x: end.x + d.x * ext, y: end.y + d.y * ext, ext, L };
  }

  function sealTrack() {
    if (S.phase !== 'lay') return;
    if (trackLength() < 60) {
      setHint('轨道太短, 再飞一段。');
      return;
    }
    S.phase = 'sealed';
    S.dot = { x: S.track[0].x, y: S.track[0].y, tx: null, ty: null };
    renderActions();
    const p = predictedLanding();
    setHint('轨道已封存, 轨长 ' + Math.round(p.L) + ' · 预报滑距 ' + Math.round(p.ext) + '。按 F 上轨。');
    beep(660, 0.15);
  }

  function boardSlide() {
    if (S.phase !== 'sealed') return;
    const L = trackLength();
    const end = S.track[S.track.length - 1];
    const d = endDirection();
    // 滑行路径: 沿轨道走一遍, 再按末端方向延伸 1.2 倍轨长。
    const path = S.track.map((p) => ({ x: p.x, y: p.y }));
    const ext = L * 1.2;
    const steps = Math.max(2, Math.round(ext / 10));
    for (let i = 1; i <= steps; i++) {
      path.push({ x: end.x + d.x * (ext * i) / steps, y: end.y + d.y * (ext * i) / steps });
    }
    S.slide = { path, at: 0 };
    S.phase = 'riding';
    renderActions();
    setHint('惯性滑行中。按 F 可提前离轨。');
    beep(440, 0.2);
  }

  function leaveEarly() {
    if (S.phase !== 'riding') return;
    S.slide = null;
    S.phase = 'missed';
    renderActions();
    setHint('提前离轨, 未能泊入。可重乘旧轨, 或重新铺轨。');
  }

  function docked() {
    S.phase = 'docked';
    beep(523, 0.2);
    setTimeout(() => beep(659, 0.2), 140);
    setTimeout(() => beep(784, 0.4), 280);
    setHint('泊入归声泊位。航程完成。');
    const done = S.onDocked;
    setTimeout(() => {
      close();
      if (done) done();
    }, 900);
  }

  function onKey(code, down) {
    if (!S.isOpen) return;
    S.keys[code] = down;
    if (!down) return;
    if (code === 'Space' && S.phase === 'lay') sealTrack();
    else if (code === 'KeyF' && S.phase === 'sealed') boardSlide();
    else if (code === 'KeyF' && S.phase === 'riding') leaveEarly();
    else if (code === 'Escape') close();
  }

  function onClick(x, y) {
    if (!S.isOpen || S.phase !== 'lay') return;
    const rect = board.getBoundingClientRect();
    const bx = Math.max(16, Math.min(BANK_RIGHT - 8, ((x - rect.left) / rect.width) * W));
    const by = Math.max(16, Math.min(H - 16, ((y - rect.top) / rect.height) * H));
    S.dot.tx = bx;
    S.dot.ty = by;
  }

  function moveDot(dt) {
    const p = S.dot;
    let ax = 0, ay = 0;
    if (S.keys.ArrowLeft || S.keys.KeyA) ax -= 1;
    if (S.keys.ArrowRight || S.keys.KeyD) ax += 1;
    if (S.keys.ArrowUp || S.keys.KeyW) ay -= 1;
    if (S.keys.ArrowDown || S.keys.KeyS) ay += 1;
    if (ax || ay) {
      p.tx = null; p.ty = null;
      const l = Math.hypot(ax, ay);
      p.x = Math.max(16, Math.min(BANK_RIGHT - 8, p.x + (ax / l) * DOT_SPEED * dt));
      p.y = Math.max(16, Math.min(H - 16, p.y + (ay / l) * DOT_SPEED * dt));
    } else if (p.tx !== null && p.ty !== null) {
      const d = Math.hypot(p.tx - p.x, p.ty - p.y);
      if (d < 6) { p.tx = null; p.ty = null; }
      else {
        p.x += ((p.tx - p.x) / d) * DOT_SPEED * dt;
        p.y += ((p.ty - p.y) / d) * DOT_SPEED * dt;
        p.x = Math.max(16, Math.min(BANK_RIGHT - 8, p.x));
        p.y = Math.max(16, Math.min(H - 16, p.y));
      }
    }
    if (S.phase === 'lay') {
      const lastPt = S.track[S.track.length - 1];
      if (Math.hypot(p.x - lastPt.x, p.y - lastPt.y) > 8) {
        S.track.push({ x: p.x, y: p.y });
      }
    }
  }

  function update(dt) {
    if (!S.isOpen) return;
    if (S.phase === 'lay') moveDot(dt);
    if (S.phase === 'riding' && S.slide) {
      const path = S.slide.path;
      let remaining = SLIDE_SPEED * dt;
      while (remaining > 0 && S.slide.at < path.length - 1) {
        const a = path[S.slide.at], b = path[S.slide.at + 1];
        const seg = Math.hypot(b.x - a.x, b.y - a.y);
        if (seg <= remaining) {
          remaining -= seg;
          S.slide.at++;
          S.dot.x = b.x; S.dot.y = b.y;
        } else {
          const k = remaining / seg;
          S.dot.x = a.x + (b.x - a.x) * k;
          S.dot.y = a.y + (b.y - a.y) * k;
          // 把剩余进度折进 at 的小数部分: 用临时点代替。
          path[S.slide.at] = { x: S.dot.x, y: S.dot.y };
          remaining = 0;
        }
      }
      const dBerth = Math.hypot(S.dot.x - BERTH.x, S.dot.y - BERTH.y);
      if (dBerth < 40) { docked(); return; }
      if (S.slide.at >= path.length - 1) {
        S.slide = null;
        S.phase = 'missed';
        renderActions();
        setHint('滑距已尽, 未能泊入。可重乘旧轨, 或重新铺轨。');
      }
    }
  }

  function draw() {
    if (!S.isOpen) return;
    bctx.fillStyle = '#0a1420';
    bctx.fillRect(0, 0, W, H);
    bctx.strokeStyle = '#1d2c3a';
    for (let i = 1; i < 9; i++) {
      bctx.beginPath(); bctx.moveTo((W / 9) * i, 0); bctx.lineTo((W / 9) * i, H); bctx.stroke();
    }
    for (let i = 1; i < 3; i++) {
      bctx.beginPath(); bctx.moveTo(0, (H / 3) * i); bctx.lineTo(W, (H / 3) * i); bctx.stroke();
    }
    // 左岸。
    bctx.fillStyle = '#10202c';
    bctx.fillRect(0, 0, BANK_RIGHT, H);
    bctx.fillStyle = '#8da3ad';
    bctx.font = '11px Consolas, monospace';
    bctx.fillText('左岸', 16, 24);
    // 裂隙(紫色竖带)。
    const rg = bctx.createLinearGradient(RIFT.x1, 0, RIFT.x2, 0);
    rg.addColorStop(0, '#3a2a5e00');
    rg.addColorStop(0.5, '#5e4391');
    rg.addColorStop(1, '#3a2a5e00');
    bctx.fillStyle = rg;
    bctx.fillRect(RIFT.x1, 0, RIFT.x2 - RIFT.x1, H);
    bctx.fillStyle = '#b9a5f5';
    bctx.fillText('无推力裂隙', RIFT.x1 + 8, 24);
    // 泊位。
    bctx.strokeStyle = '#7ee4cb';
    bctx.lineWidth = 2;
    bctx.beginPath(); bctx.arc(BERTH.x, BERTH.y, BERTH.r, 0, Math.PI * 2); bctx.stroke();
    bctx.beginPath(); bctx.arc(BERTH.x, BERTH.y, 6, 0, Math.PI * 2); bctx.stroke();
    bctx.fillStyle = '#7ee4cb';
    bctx.font = '11px Consolas, monospace';
    bctx.fillText('归声泊位', BERTH.x - 28, BERTH.y - BERTH.r - 8);
    // 轨道(紫色)。
    if (S.track.length > 1) {
      bctx.strokeStyle = '#b9a5f5';
      bctx.lineWidth = 2.5;
      bctx.beginPath();
      S.track.forEach((p, i) => (i ? bctx.lineTo(p.x, p.y) : bctx.moveTo(p.x, p.y)));
      bctx.stroke();
      bctx.fillStyle = '#b9a5f5';
      bctx.font = '11px Consolas, monospace';
      bctx.fillText('起点', S.track[0].x - 8, S.track[0].y + 22);
    }
    // 离轨预报(橙色虚线)。
    if ((S.phase === 'lay' || S.phase === 'sealed') && S.track.length > 1) {
      const p = predictedLanding();
      const end = S.track[S.track.length - 1];
      bctx.strokeStyle = '#f2c078';
      bctx.setLineDash([6, 5]);
      bctx.lineWidth = 1.5;
      bctx.beginPath(); bctx.moveTo(end.x, end.y); bctx.lineTo(p.x, p.y); bctx.stroke();
      bctx.setLineDash([]);
      bctx.fillStyle = '#f2c078';
      bctx.beginPath(); bctx.arc(p.x, p.y, 4, 0, Math.PI * 2); bctx.fill();
      bctx.font = '11px Consolas, monospace';
      bctx.fillText('预报落点', Math.min(p.x + 8, W - 60), Math.max(p.y - 8, 14));
      bctx.fillStyle = '#c5d9db';
      bctx.fillText('轨长 ' + Math.round(p.L) + ' · 预报滑距 ' + Math.round(p.ext), 16, H - 12);
    }
    // 实验船。
    bctx.fillStyle = '#7ee4cb';
    bctx.beginPath(); bctx.arc(S.dot.x, S.dot.y, 8, 0, Math.PI * 2); bctx.fill();
    bctx.strokeStyle = '#e0faf3';
    bctx.lineWidth = 1.5;
    bctx.beginPath(); bctx.arc(S.dot.x, S.dot.y, 12, 0, Math.PI * 2); bctx.stroke();
  }

  board.addEventListener('click', (ev) => onClick(ev.clientX, ev.clientY));

  // 原生 Esc 会直接关掉 <dialog>, 必须拦下来走自己的 close(), 否则 isOpen 状态会失同步。
  dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); close(); });

  window.Bridge = {
    open, close, update, draw, onKey, onClick,
    get isOpen() { return S.isOpen; },
    state: S, berth: BERTH, rift: RIFT,
  };
})();
