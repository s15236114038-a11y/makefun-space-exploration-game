// game.js — 回声航线 · Echo Atlas 的核心: 飞行、扫描、回波乘行、着陆、
// 测绘推断、救援与航程总结。星图之外的三个谜题分别由 prism.js
// (测向与反射)、echo.js (双时航行)、bridge.js (最后一座桥) 实现,
// 这里只负责飞行主循环与各模块之间的衔接。
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const fmt = (n) => (n < 0 ? '−' : '+') + String(Math.abs(Math.round(n))).padStart(4, '0');

  // ---- 世界: 单位 km, 原点为出发坐标 ----
  const WORLD = {
    start: { x: 0, y: 0 },
    frost: { id: 'frost', name: '霜汐', en: 'FROST', num: 'I', x: -820, y: -560, r: 95, color: '#bfe8db' },
    cinder: { id: 'cinder', name: '赤砾', en: 'CINDER', num: 'II', x: 700, y: 480, r: 115, color: '#f2c078' },
    echo: { id: 'echo', name: '归声', en: 'ECHO', num: 'III', x: 180, y: -780, r: 105, color: '#d8d2c2' },
  };

  const G = {
    ship: { x: 0, y: 0, vx: 0, vy: 0, heading: -Math.PI / 2, thrust: false },
    energy: 100,
    time: 0,
    flown: 0,
    scans: 0,
    rides: 0,
    rescues: 0,
    log: [],          // 主日志(3 条): {id, title, text}
    relayFound: false,
    bearingSolved: false,
    triRevealed: false,   // 已拿到两条测绘线
    echoVerified: false,  // 已在交点附近扫描确认归声
    labDone: false,
    bridgeDone: false,
    finished: false,
    pulses: [],       // {x, y, r}
    echoes: [],       // {body, from:{x,y}, d, window, arrived, ridden}
    ride: null,       // {body, tx, ty, left}
    rideUsed: false,
    waypoint: null,   // {x, y, name}
    moveTarget: null, // {x, y}
    keys: {},
    muted: false,
    view: { scale: 1 },
    waveEvents: [],
    noticeTimer: 0,
    labStage: 0,
  };

  // ---- 声音: 全部 Web Audio 合成, 不加载任何音频文件 ----
  let audioCtx = null;
  function ac() {
    if (G.muted) return null;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (e) { return null; }
  }
  function tone(freq, dur, type, gain, slideTo) {
    const ctx = ac();
    if (!ctx) return;
    try {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      g.gain.setValueAtTime(gain || 0.05, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + dur + 0.02);
    } catch (e) { /* 静默失败: 声音只是点缀 */ }
  }
  const sfx = {
    pulse() { tone(220, 0.5, 'sine', 0.06, 70); },
    echoTick(step) { tone(520 + step * 60, 0.12, 'sine', 0.045); },
    windowOpen() { tone(660, 0.1, 'sine', 0.06); setTimeout(() => tone(880, 0.16, 'sine', 0.06), 90); },
    ride() { tone(330, 0.7, 'triangle', 0.05, 990); },
    land() { tone(392, 0.25, 'sine', 0.05); setTimeout(() => tone(523, 0.4, 'sine', 0.05), 120); },
    discover() { tone(523, 0.2, 'sine', 0.05); setTimeout(() => tone(659, 0.2, 'sine', 0.05), 140); setTimeout(() => tone(784, 0.35, 'sine', 0.05), 280); },
    error() { tone(140, 0.25, 'square', 0.03); },
  };

  // ---- 画布尺寸 ----
  const sky = $('sky'), mini = $('mini'), wave = $('wave');
  const sctx = sky.getContext('2d'), mctx = mini.getContext('2d'), wctx = wave.getContext('2d');
  function fitCanvas(c) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
  }
  function fitAll() { fitCanvas(sky); fitCanvas(mini); fitCanvas(wave); }
  window.addEventListener('resize', fitAll);

  // 世界坐标 -> 屏幕坐标(飞行视窗)。
  function toScreen(wx, wy) {
    const s = G.view.scale;
    return {
      x: (wx - G.ship.x) * s + sky.width / 2,
      y: (wy - G.ship.y) * s + sky.height / 2,
    };
  }
  function fromScreen(sx, sy) {
    const s = G.view.scale;
    const rect = sky.getBoundingClientRect();
    return {
      x: ((sx - rect.left) / rect.width) * sky.width / s - sky.width / (2 * s) + G.ship.x,
      y: ((sy - rect.top) / rect.height) * sky.height / s - sky.height / (2 * s) + G.ship.y,
    };
  }

  // ---- 提示与日志 ----
  function notice(text, ms) {
    const el = $('notice');
    el.textContent = text;
    G.noticeTimer = ms || 3600;
  }
  function setFeed(text, code) {
    $('feed').textContent = text;
    $('wavecode').textContent = code || 'STBY';
  }
  function addLog(id, title, text) {
    if (G.log.some((e) => e.id === id)) return false;
    G.log.push({ id, title, text });
    renderJournal();
    sfx.discover();
    return true;
  }
  function renderJournal() {
    const main = G.log.filter((e) => ['frost', 'cinder', 'echo'].includes(e.id));
    $('count').textContent = String(main.length).padStart(2, '0') + ' / 03';
    const box = $('entries');
    box.innerHTML = '';
    if (!G.log.length) {
      box.textContent = '尚无地表记录';
      return;
    }
    for (const e of G.log) {
      const b = document.createElement('b');
      b.textContent = '◇ ' + e.title;
      const s = document.createElement('span');
      s.textContent = e.text;
      box.appendChild(b);
      box.appendChild(s);
      box.appendChild(document.createElement('br'));
    }
  }
  function renderEnergy() {
    $('energy').textContent = Math.round(G.energy);
    $('battery').style.setProperty('--charge', G.energy + '%');
  }
  function renderTarget() {
    $('targetName').textContent = G.waypoint ? G.waypoint.name : '未设定';
  }
  function renderGuide() {
    const el = $('surveyGuide');
    if (!G.bearingSolved) {
      el.textContent = '星图里有两个同频月影。横移拉开基线再扫一次, 比较两色测距落点, 点出镜像。';
    } else if (!G.triRevealed) {
      el.textContent = '着陆霜汐与赤砾, 各取一条测绘线, 交点就是归声。';
    } else if (!G.echoVerified) {
      el.textContent = '星图已标出交点。飞到交点 220 km 内再扫一次, 检验推断。';
    } else if (!G.labDone) {
      el.textContent = '着陆归声, 进入双时装置, 和过去的自己合作。';
    } else if (!G.bridgeDone) {
      el.textContent = '半秒回路已接通。裂隙另一侧还有一处泊位, 去铺最后一座桥。';
    } else {
      el.textContent = '航程完成。查看航程总结, 或重新出航。';
    }
  }

  // 中继站被反射脉冲点亮时调用(由 prism.js 触发)。
  G.onRelay = function () {
    addLog('relay', '中继站', '反射脉冲从晶面折回, 点亮了赤砾背阴面的中继站。普通扫描发现不了它。');
    setFeed('中继站 · 已点亮', 'RX');
    notice('反射脉冲点亮了中继站。');
  };

  // 测向判读的结果处理(主画面与星图共用)。
  function handleJudge(result) {
    if (result === 'correct') {
      sfx.discover();
      notice('镜像确认: 月影 B 是镜像, 月影 A 才是霜汐。');
      setFeed('霜汐 · 已确认', 'RX');
      renderGuide();
    } else if (result === 'wrong') {
      notice('那是实体月影, 不是镜像。再比较一次两色测距落点。');
      sfx.error();
    } else if (result === 'not-ready') {
      notice('测向基线不足: 先横移, 再扫一次。');
    }
  }

  // ---- 通用对话框 ----
  const dlg = $('dialog');
  function openDialog(kicker, title, bodyHTML, buttons) {
    $('dialKicker').textContent = kicker;
    $('dialTitle').textContent = title;
    $('dialogBody').innerHTML = bodyHTML;
    const box = $('actions');
    box.innerHTML = '';
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.textContent = b.label;
      btn.addEventListener('click', () => { if (b.onClick) b.onClick(); if (!b.keep) dlg.close(); });
      box.appendChild(btn);
    }
    if (!dlg.open) dlg.showModal();
  }
  $('close').addEventListener('click', () => dlg.close());

  // ---- 扫描 / 回波 / 乘波 ----
  function scan() {
    if (G.ride) return;
    if (G.energy < 8) {
      notice('电量不足, 无法扫描。着陆霜汐补能, 或按 R 呼叫救援。');
      sfx.error();
      return;
    }
    // 反射线已对准: 这次脉冲走冰晶, 去点天线。
    if (G.bearingSolved && Prism.reflection(G).aligned) {
      G.energy -= 8;
      G.scans++;
      Prism.firePulse(G);
      setFeed('反射脉冲 · 已发射', 'TX');
      sfx.pulse();
      renderEnergy();
      return;
    }
    G.energy -= 8;
    G.scans++;
    G.rideUsed = false;
    G.pulses.push({ x: G.ship.x, y: G.ship.y, r: 0 });
    G.echoes = [];
    setFeed('脉冲已发射', 'TX');
    G.waveEvents.push({ t: performance.now(), x: 0 });
    sfx.pulse();
    renderEnergy();
    const hint = Prism.onScan(G);
    if (hint) notice(hint);
    // 在测绘交点附近扫描, 即可验证归声。
    if (G.triRevealed && !G.echoVerified) {
      const mark = triangulationMark();
      if (mark && dist(G.ship.x, G.ship.y, mark.x, mark.y) < 220) {
        G.echoVerified = true;
        setFeed('归声 · 信号确认', 'RX');
        notice('推断成立: 交点处确有一颗带环行星, 是归声。');
        sfx.discover();
        renderGuide();
      }
    }
  }

  function spawnEcho(body) {
    G.echoes.push({ body, d: dist(G.ship.x, G.ship.y, body.x, body.y), window: false, arrived: false, ridden: false, tickStep: 0 });
  }

  // 测绘线: 霜汐的时差带(过霜汐与归声的直线)与赤砾的东天线方位(过赤砾与归声的射线)。
  function triangulationMark() {
    if (!G.triRevealed) return null;
    return { x: WORLD.echo.x, y: WORLD.echo.y };
  }
  function triangulationLines() {
    if (!G.triRevealed) return null;
    const f = WORLD.frost, c = WORLD.cinder, e = WORLD.echo;
    const bandLen = 1600;
    const bdx = e.x - f.x, bdy = e.y - f.y;
    const bl = Math.hypot(bdx, bdy);
    const rdx = e.x - c.x, rdy = e.y - c.y;
    const rl = Math.hypot(rdx, rdy);
    return {
      band: { x1: f.x - (bdx / bl) * bandLen, y1: f.y - (bdy / bl) * bandLen, x2: f.x + (bdx / bl) * bandLen, y2: f.y + (bdy / bl) * bandLen },
      bearing: { x1: c.x, y1: c.y, x2: c.x + (rdx / rl) * 1500, y2: c.y + (rdy / rl) * 1500 },
      mark: { x: e.x, y: e.y },
    };
  }

  function nearestEcho() {
    if (!G.echoes.length) return null;
    const wp = G.waypoint;
    const scored = G.echoes.filter((e) => !e.arrived).sort((a, b) => {
      const aw = wp && a.body.id === wp.bodyId ? -1 : 0;
      const bw = wp && b.body.id === wp.bodyId ? -1 : 0;
      return (aw - bw) || (a.d - b.d);
    });
    return scored[0] || null;
  }

  function startRide(echo) {
    if (G.rideUsed || !echo || !echo.window) return;
    G.rideUsed = true;
    echo.ridden = true;
    const body = echo.body;
    G.ride = { body, left: 1000 };
    G.rides++;
    setFeed('乘波 · 前往' + body.name, 'RX');
    sfx.ride();
    $('catchEcho').hidden = true;
  }

  // ---- 着陆 ----
  function landingTarget() {
    if (G.ride) return null;
    const cands = [];
    if (G.bearingSolved) cands.push(WORLD.frost);
    cands.push(WORLD.cinder);
    if (G.echoVerified) cands.push(WORLD.echo);
    for (const b of cands) {
      const d = dist(G.ship.x, G.ship.y, b.x, b.y);
      if (d < b.r + 100) return { body: b, d };
    }
    return null;
  }

  function land(body) {
    const speed = Math.hypot(G.ship.vx, G.ship.vy);
    if (speed > 40) {
      notice('速度太快, 无法着陆。先减速到 40 km/s 以下。');
      sfx.error();
      return;
    }
    G.ship.vx = 0; G.ship.vy = 0;
    sfx.land();
    openSurface(body);
  }

  function openSurface(body) {
    const first = !G.log.some((e) => e.id === body.id);
    let html = '';
    const buttons = [];
    if (body.id === 'frost') {
      html = '<p>冰原在脚下发出低鸣。冰芯的波形峰值比脉冲早了半秒——回声先到了, 脉冲才出发。</p>'
        + '<div class="readout">冰层下的回声, 总比我们的脉冲早半秒。</div>'
        + '<p>着陆补能完成, 电量回到 100%。测绘线已更新: 一条时差带穿过这片冰原。</p>';
      if (first) addLog('frost', '霜汐', '冰层下的回声, 总比我们的脉冲早半秒。');
      G.energy = 100;
      renderEnergy();
    } else if (body.id === 'cinder') {
      html = '<p>铁锈色的荒原上, 东侧天线正对着一片空无。它的指向被刻在基座上, 像一句没说完的话。</p>'
        + '<div class="readout">东侧天线的方位, 与霜汐的时差带交于一处。</div>'
        + '<p>测绘线已更新: 两条线有了交点, 星图里标出来了。</p>';
      if (first) addLog('cinder', '赤砾', '东侧天线的方位, 与霜汐的时差带交于一处。');
    } else {
      html = '<p>环带在头顶缓缓转动。归声站的控制台亮着, 屏幕上只有一行字: “接通半秒延迟回路”。</p>'
        + '<div class="readout">归声站接收了你半秒后的呼叫, 把它送回冰层。</div>'
        + '<p>站内有一台双时装置, 可以和过去的自己合作。裂隙另一侧的泊位, 也要等回路接通才出现。</p>';
      if (first) addLog('echo', '归声', '归声站接收了你半秒后的呼叫, 把它送回冰层。');
    }
    checkTriangulation();
    buttons.push({ label: '起飞 [E]', onClick: () => {} });
    if (body.id === 'echo' && !G.labDone) {
      buttons.push({ label: '进入双时装置', onClick: () => EchoLab.open(G, onLabDone), keep: false });
    }
    if (body.id === 'echo' && G.labDone && !G.bridgeDone) {
      buttons.push({ label: '去铺最后一座桥', onClick: () => Bridge.open(G, onBridgeDone), keep: false });
    }
    openDialog('地表调查 · ' + body.en, body.name, html, buttons);
  }

  function checkTriangulation() {
    const hasF = G.log.some((e) => e.id === 'frost');
    const hasC = G.log.some((e) => e.id === 'cinder');
    if (hasF && hasC && !G.triRevealed) {
      G.triRevealed = true;
      notice('两条测绘线已标在星图上。交点处可能就是归声。');
      renderGuide();
    }
  }

  function onLabDone() {
    G.labDone = true;
    renderGuide();
    notice('半秒回路接通。裂隙另一侧出现了一处泊位。');
  }
  function onBridgeDone() {
    G.bridgeDone = true;
    G.finished = true;
    renderGuide();
    openSummary();
  }

  function openSummary() {
    const mins = Math.floor(G.time / 60);
    const secs = Math.floor(G.time % 60);
    const main = G.log.filter((e) => ['frost', 'cinder', 'echo'].includes(e.id)).length;
    const html = '<p>飞船稳稳泊入归声泊位, 引擎熄火。这一程的回声, 终于全部落了地。</p>'
      + '<h4>航程</h4>'
      + '<p>用时 T+ ' + String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0')
      + ' · 航程 ' + Math.round(G.flown) + ' km · 扫描 ' + G.scans + ' 次 · 乘波 ' + G.rides + ' 次 · 救援 ' + G.rescues + ' 次</p>'
      + '<h4>发现日志 ' + main + ' / 03' + (G.relayFound ? ' · 另有中继站 1 处' : '') + '</h4>'
      + G.log.map((e) => '<p>◇ ' + e.title + ' — ' + e.text + '</p>').join('');
    openDialog('航程总结 · VOYAGE SUMMARY', '归声泊位', html, [
      { label: '重新出航', onClick: () => location.reload() },
      { label: '查看完整日志', onClick: () => openLog(), keep: true },
    ]);
  }

  function openLog() {
    const html = G.log.length
      ? G.log.map((e) => '<h4>' + e.title + '</h4><p>' + e.text + '</p>').join('')
      : '<p>尚无地表记录。先按空格扫描, 听听黑暗里有什么。</p>';
    openDialog('发现日志 · FIELD JOURNAL', '日志', html, [{ label: '关闭', onClick: () => {} }]);
  }

  // ---- 星图 ----
  const mapDlg = $('mapDialog');
  function openMap() {
    $('mapBody').innerHTML = '<canvas class="atlas" id="atlas" width="720" height="255"></canvas><p id="mapHint" style="color:#ceefe5"></p>';
    $('mapActions').innerHTML = '';
    const closeBtn = document.createElement('button');
    closeBtn.textContent = '关闭 [M]';
    closeBtn.addEventListener('click', () => mapDlg.close());
    $('mapActions').appendChild(closeBtn);
    if (!mapDlg.open) mapDlg.showModal();
    drawAtlas();
  }
  $('mapClose').addEventListener('click', () => mapDlg.close());
  $('mapOpen').addEventListener('click', openMap);
  $('surveyGuide').addEventListener('click', openMap);

  function drawAtlas() {
    const c = $('atlas');
    if (!c) return;
    const ctx = c.getContext('2d');
    const W = c.width, H = c.height;
    ctx.fillStyle = '#09111c';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#1d2c3a';
    for (let i = 1; i < 8; i++) {
      ctx.beginPath(); ctx.moveTo((W / 8) * i, 0); ctx.lineTo((W / 8) * i, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (H / 4) * i / 2); ctx.lineTo(W, (H / 4) * i / 2); ctx.stroke();
    }
    const span = 2200;
    const px = (x) => ((x + span) / (span * 2)) * W;
    const py = (y) => ((y + span) / (span * 2)) * H;
    const tri = triangulationLines();
    if (tri) {
      ctx.strokeStyle = '#7ee4cb'; ctx.globalAlpha = 0.6; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(px(tri.band.x1), py(tri.band.y1)); ctx.lineTo(px(tri.band.x2), py(tri.band.y2)); ctx.stroke();
      ctx.strokeStyle = '#f2c078';
      ctx.beginPath(); ctx.moveTo(px(tri.bearing.x1), py(tri.bearing.y1)); ctx.lineTo(px(tri.bearing.x2), py(tri.bearing.y2)); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
      ctx.strokeStyle = '#e8e2cf'; ctx.lineWidth = 1.5;
      ctx.strokeRect(px(tri.mark.x) - 6, py(tri.mark.y) - 6, 12, 12);
      ctx.fillStyle = '#e8e2cf'; ctx.font = '11px Consolas, monospace';
      ctx.fillText('推断交点', px(tri.mark.x) + 10, py(tri.mark.y) - 8);
    }
    // 月影(测向未解时)与星体。
    Prism.drawAtlas(ctx, px, py);
    const bodies = [];
    if (G.bearingSolved) bodies.push(WORLD.frost);
    bodies.push(WORLD.cinder);
    if (G.echoVerified) bodies.push(WORLD.echo);
    for (const b of bodies) {
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.arc(px(b.x), py(b.y), 6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#dfe9ee'; ctx.font = '12px Consolas, monospace';
      ctx.fillText(b.name + ' ' + b.num, px(b.x) + 10, py(b.y) - 8);
    }
    if (G.waypoint) {
      ctx.strokeStyle = '#9ae7d5'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px(G.waypoint.x) - 6, py(G.waypoint.y)); ctx.lineTo(px(G.waypoint.x) + 6, py(G.waypoint.y)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px(G.waypoint.x), py(G.waypoint.y) - 6); ctx.lineTo(px(G.waypoint.x), py(G.waypoint.y) + 6); ctx.stroke();
    }
    ctx.fillStyle = '#e8f2ef';
    ctx.save();
    ctx.translate(px(G.ship.x), py(G.ship.y));
    ctx.rotate(G.ship.heading);
    ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -4.5); ctx.lineTo(-5, 4.5); ctx.closePath(); ctx.fill();
    ctx.restore();
    const hint = $('mapHint');
    if (hint) {
      if (!G.bearingSolved) hint.textContent = '两个月影, 一个是真, 一个是镜像。比较两色测距落点, 点击你认为是镜像的那枚。';
      else if (!G.triRevealed) hint.textContent = '着陆霜汐与赤砾, 各取一条测绘线。';
      else if (!G.echoVerified) hint.textContent = '青色为时差带, 琥珀色为天线方位。方框处就是推断交点, 飞到 220 km 内再扫一次。';
      else hint.textContent = '归声已确认。点击星体可设航标。';
    }
    c.onclick = (ev) => {
      const rect = c.getBoundingClientRect();
      const wx = ((ev.clientX - rect.left) / rect.width) * (span * 2) - span;
      const wy = ((ev.clientY - rect.top) / rect.height) * (span * 2) - span;
      if (!G.bearingSolved) {
        const hit = Prism.pickShadow(wx, wy);
        if (hit) { handleJudge(Prism.judge(G, hit)); drawAtlas(); return; }
      }
      const all = [];
      if (G.bearingSolved) all.push(WORLD.frost);
      all.push(WORLD.cinder);
      if (G.echoVerified) all.push(WORLD.echo);
      let best = null, bestD = 130;
      for (const b of all) {
        const d = dist(wx, wy, b.x, b.y);
        if (d < bestD) { bestD = d; best = b; }
      }
      if (best) {
        G.waypoint = { x: best.x, y: best.y, name: best.name, bodyId: best.id };
        renderTarget();
        notice('航标已设: ' + best.name + '。');
      }
    };
  }

  // ---- 救援 ----
  function askRescue() {
    openDialog('救援 · RESCUE', '呼叫救援', '<p>飞船将返回出发坐标, 电量回到 60%。已发现的星球、航标与日志全部保留。</p>', [
      { label: '确认返回 [R]', onClick: doRescue },
      { label: '取消', onClick: () => {} },
    ]);
  }
  function doRescue() {
    G.ship.x = WORLD.start.x; G.ship.y = WORLD.start.y;
    G.ship.vx = 0; G.ship.vy = 0;
    G.energy = 60;
    G.rescues++;
    G.ride = null;
    G.echoes = [];
    renderEnergy();
    notice('已返回出发坐标。电量 60%。');
  }

  // ---- 输入 ----
  const KEYMAP = {
    KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  };
  window.addEventListener('keydown', (ev) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.code)) ev.preventDefault();
    if (ev.repeat) return;
    G.keys[ev.code] = true;
    if (EchoLab.isOpen) { EchoLab.onKey(ev.code, true); return; }
    if (Bridge.isOpen) { Bridge.onKey(ev.code, true); return; }
    if (mapDlg.open || dlg.open) {
      if (ev.code === 'Escape') { dlg.close(); mapDlg.close(); }
      return;
    }
    if (ev.code === 'Space') scan();
    else if (ev.code === 'KeyF') { const e = nearestEcho(); if (e && e.window) startRide(e); }
    else if (ev.code === 'KeyE') {
      const t = landingTarget();
      if (t) land(t.body);
    } else if (ev.code === 'KeyM') openMap();
    else if (ev.code === 'KeyJ') openLog();
    else if (ev.code === 'KeyR') askRescue();
    else if (ev.code === 'KeyH') notice('WASD/方向键飞行 · 空格扫描 · F 乘波 · E 着陆 · M 星图 · J 日志 · R 救援');
  });
  window.addEventListener('keyup', (ev) => {
    G.keys[ev.code] = false;
    if (EchoLab.isOpen) EchoLab.onKey(ev.code, false);
    if (Bridge.isOpen) Bridge.onKey(ev.code, false);
  });

  sky.addEventListener('click', (ev) => {
    const w = fromScreen(ev.clientX, ev.clientY);
    if (!G.bearingSolved) {
      const hit = Prism.pickShadow(w.x, w.y);
      if (hit) { handleJudge(Prism.judge(G, hit)); return; }
    }
    const all = [];
    if (G.bearingSolved) all.push(WORLD.frost);
    all.push(WORLD.cinder);
    if (G.echoVerified) all.push(WORLD.echo);
    let best = null, bestD = 160;
    for (const b of all) {
      const d = dist(w.x, w.y, b.x, b.y);
      if (d < bestD) { bestD = d; best = b; }
    }
    if (best) {
      G.waypoint = { x: best.x, y: best.y, name: best.name, bodyId: best.id };
      renderTarget();
      notice('航标已设: ' + best.name + '。');
    } else {
      G.moveTarget = { x: w.x, y: w.y };
    }
  });
  $('mute').addEventListener('click', () => {
    G.muted = !G.muted;
    $('mute').textContent = G.muted ? '声音 关' : '声音 开';
    $('mute').setAttribute('aria-pressed', String(G.muted));
  });
  $('logOpen').addEventListener('click', openLog);
  $('catchEcho').addEventListener('click', () => { const e = nearestEcho(); if (e && e.window) startRide(e); });
  $('near').addEventListener('click', () => { const t = landingTarget(); if (t) land(t.body); });
  mini.addEventListener('click', openMap);

  // ---- 主循环 ----
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    fitAll();
    if (EchoLab.isOpen) { EchoLab.update(dt); EchoLab.draw(); return; }
    if (Bridge.isOpen) { Bridge.update(dt); Bridge.draw(); return; }
    if (dlg.open || mapDlg.open) { renderFlight(now); return; }
    step(dt, now);
    renderFlight(now);
  }

  function step(dt, now) {
    G.time += dt;
    const s = G.ship;
    // 推进: 方向键/WASD, 或点按移动。
    let ax = 0, ay = 0;
    if (G.keys.KeyW || G.keys.ArrowUp) ay -= 1;
    if (G.keys.KeyS || G.keys.ArrowDown) ay += 1;
    if (G.keys.KeyA || G.keys.ArrowLeft) ax -= 1;
    if (G.keys.KeyD || G.keys.ArrowRight) ax += 1;
    if (ax || ay) {
      G.moveTarget = null;
      const l = Math.hypot(ax, ay);
      s.vx += (ax / l) * 55 * dt;
      s.vy += (ay / l) * 55 * dt;
      s.heading = Math.atan2(ay, ax);
      s.thrust = true;
    } else if (G.moveTarget) {
      const d = dist(s.x, s.y, G.moveTarget.x, G.moveTarget.y);
      if (d < 25) { G.moveTarget = null; s.thrust = false; }
      else {
        const dx = (G.moveTarget.x - s.x) / d, dy = (G.moveTarget.y - s.y) / d;
        s.vx += dx * 55 * dt;
        s.vy += dy * 55 * dt;
        s.heading = Math.atan2(dy, dx);
        s.thrust = true;
      }
    } else {
      s.thrust = false;
    }
    // 乘波: 沿航线滑行, 方向键可接管。
    if (G.ride) {
      const b = G.ride.body;
      const d = dist(s.x, s.y, b.x, b.y);
      const dx = (b.x - s.x) / d, dy = (b.y - s.y) / d;
      const sp = 420;
      s.vx = dx * sp; s.vy = dy * sp;
      s.heading = Math.atan2(dy, dx);
      G.ride.left -= sp * dt;
      if (G.ride.left <= 0 || d < b.r + 80 || ax || ay) {
        const arrived = d < b.r + 80;
        G.ride = null;
        // 抵达时把船稳住, 否则 420 km/s 的余速会把船甩出几千公里。
        if (arrived) { s.vx = 0; s.vy = 0; }
        else { s.vx *= 0.2; s.vy *= 0.2; }
        if (arrived) notice('已抵达' + b.name + '附近。减速后按 E 着陆。');
      }
    } else {
      // 惯性与阻力: 松手减速。
      const sp = Math.hypot(s.vx, s.vy);
      if (sp > 108) { s.vx *= 108 / sp; s.vy *= 108 / sp; }
      const drag = s.thrust ? 0.12 : 0.55;
      s.vx *= Math.max(0, 1 - drag * dt);
      s.vy *= Math.max(0, 1 - drag * dt);
    }
    const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
    G.flown += dist(s.x, s.y, nx, ny);
    s.x = nx; s.y = ny;

    // 脉冲环扩散: 扫过星体时产生回波。
    for (const p of G.pulses) p.r += 600 * dt;
    G.pulses = G.pulses.filter((p) => p.r < 1500);
    const checkBodies = [];
    if (!G.bearingSolved) checkBodies.push(...Prism.shadowBodies());
    else checkBodies.push(WORLD.frost);
    checkBodies.push(WORLD.cinder);
    if (G.echoVerified) checkBodies.push(WORLD.echo);
    for (const p of G.pulses) {
      for (const b of checkBodies) {
        const d = dist(p.x, p.y, b.x, b.y);
        if (Math.abs(p.r - d) < 600 * dt + 4 && !G.echoes.some((e) => e.body.id === b.id && e.pulse === p)) {
          const echo = { body: b, d, window: false, arrived: false, ridden: false, pulse: p, tickStep: 0 };
          G.echoes.push(echo);
        }
      }
    }
    // 回波回传: 200 km/s 回船, 600 km 内开窗约 3 秒。
    for (const e of G.echoes) {
      if (e.arrived || e.ridden) continue;
      e.d -= 200 * dt;
      const step = Math.floor((600 - e.d) / 128);
      if (step !== e.tickStep && e.d < 600 && e.d > 0) {
        e.tickStep = step;
        if (e.d < 600) sfx.echoTick(Math.max(0, step));
      }
      if (e.d <= 600 && !e.window) {
        e.window = true;
        if (e === nearestEcho() && !G.rideUsed) {
          sfx.windowOpen();
          setFeed(e.body.name + ' · 回波抵达', 'RX');
        }
      }
      if (e.d <= 30) {
        e.arrived = true;
        e.window = false;
        G.waveEvents.push({ t: performance.now(), x: e.body.x });
        setFeed(e.body.name + ' · ' + (e.body.echoText || '回声已收'), 'RX');
      }
    }
    // 反射脉冲(冰晶)动画由 Prism 推进。
    Prism.update(G, dt);
    // 提示计时。
    if (G.noticeTimer > 0) {
      G.noticeTimer -= dt * 1000;
      if (G.noticeTimer <= 0) $('notice').textContent = '';
    }
    // 着陆提示。
    const t = landingTarget();
    const nearBtn = $('near');
    if (t && !G.ride) {
      nearBtn.hidden = false;
      nearBtn.textContent = '着陆 ' + t.body.name + ' [E]';
    } else {
      nearBtn.hidden = true;
    }
    // 回波按钮。
    const echo = nearestEcho();
    const ce = $('catchEcho');
    if (echo && echo.window && !G.rideUsed && !G.ride) {
      ce.hidden = false;
      $('catchLabel').textContent = '乘上「' + echo.body.name + '」的回声';
      ce.style.setProperty('--remaining', Math.max(0, (echo.d / 600) * 100) + '%');
    } else {
      ce.hidden = true;
    }
    // 时钟与坐标。
    const mins = Math.floor(G.time / 60), secs = Math.floor(G.time % 60);
    $('clock').textContent = 'T+ ' + String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
    $('coords').textContent = 'X ' + fmt(G.ship.x) + ' / Y ' + fmt(G.ship.y);
  }

  function renderFlight(now) {
    fitAll();
    const cw = sky.width, ch = sky.height;
    if (!cw || !ch) return;
    G.view.scale = cw / 1400;
    EchoArt.paintBackdrop(sctx, cw, ch, { x: G.ship.x, y: G.ship.y });
    const light = -0.6;
    const drawBody = (b, draw) => {
      const p = toScreen(b.x, b.y);
      if (p.x < -200 || p.x > cw + 200 || p.y < -200 || p.y > ch + 200) return;
      draw(sctx, p.x, p.y, b.r * G.view.scale, light);
      sctx.fillStyle = '#dfe9ee';
      sctx.font = '12px Consolas, monospace';
      sctx.fillText(b.name + '  ' + b.num + ' / ' + b.en, p.x + 14, p.y - b.r * G.view.scale - 8);
    };
    // 月影(未解)或霜汐。
    if (!G.bearingSolved) {
      for (const sh of Prism.shadowBodies()) {
        const p = toScreen(sh.x, sh.y);
        EchoArt.drawFrostMoon(sctx, p.x, p.y, sh.r * G.view.scale, light);
        sctx.fillStyle = '#9fb4c0';
        sctx.font = '12px Consolas, monospace';
        sctx.fillText(sh.label, p.x + 14, p.y - sh.r * G.view.scale - 8);
      }
    } else {
      drawBody(WORLD.frost, EchoArt.drawFrostMoon);
    }
    drawBody(WORLD.cinder, EchoArt.drawCinderPlanet);
    if (G.echoVerified) drawBody(WORLD.echo, EchoArt.drawRingedPlanet);
    Prism.draw(sctx, toScreen, G);
    // 脉冲环。
    for (const p of G.pulses) {
      const sp = toScreen(p.x, p.y);
      EchoArt.drawPulseRing(sctx, sp.x, sp.y, p.r * G.view.scale, 1500 * G.view.scale, '#7ee4cb');
    }
    // 回波: 优先显示的那一道。
    const echo = nearestEcho();
    if (echo && !echo.arrived && !echo.ridden) {
      const bp = toScreen(echo.body.x, echo.body.y);
      const sp = toScreen(G.ship.x, G.ship.y);
      EchoArt.drawEcho(sctx, sp.x, sp.y, bp.x, bp.y, echo.d * G.view.scale, echo.window, echo.body.color);
    }
    // 航标。
    if (G.waypoint) {
      const wp = toScreen(G.waypoint.x, G.waypoint.y);
      sctx.strokeStyle = '#9ae7d5';
      sctx.lineWidth = 1.5;
      sctx.beginPath(); sctx.moveTo(wp.x - 7, wp.y); sctx.lineTo(wp.x + 7, wp.y); sctx.stroke();
      sctx.beginPath(); sctx.moveTo(wp.x, wp.y - 7); sctx.lineTo(wp.x, wp.y + 7); sctx.stroke();
      sctx.fillStyle = '#9ae7d5';
      sctx.font = '11px Consolas, monospace';
      sctx.fillText(G.waypoint.name + ' · ' + Math.round(dist(G.ship.x, G.ship.y, G.waypoint.x, G.waypoint.y)) + ' km', wp.x + 10, wp.y + 4);
    }
    // 测绘交点标记。
    if (G.triRevealed && !G.echoVerified) {
      const mark = triangulationMark();
      const mp = toScreen(mark.x, mark.y);
      sctx.strokeStyle = '#e8e2cf';
      sctx.setLineDash([4, 4]);
      sctx.lineWidth = 1.5;
      sctx.strokeRect(mp.x - 8, mp.y - 8, 16, 16);
      sctx.setLineDash([]);
      sctx.fillStyle = '#e8e2cf';
      sctx.font = '11px Consolas, monospace';
      sctx.fillText('推断交点', mp.x + 12, mp.y - 10);
    }
    // 飞船。
    const sp = toScreen(G.ship.x, G.ship.y);
    EchoArt.drawShip(sctx, sp.x, sp.y, G.ship.heading, G.ship.thrust, now / 1000);
    // 缩略星图与波形。
    const bodies = [];
    if (G.bearingSolved) bodies.push({ ...WORLD.frost, known: true });
    else bodies.push(...Prism.shadowBodies().map((sh) => ({ ...sh, known: true, color: '#8da3ad' })));
    bodies.push({ ...WORLD.cinder, known: true });
    if (G.echoVerified) bodies.push({ ...WORLD.echo, known: true });
    else if (G.triRevealed) bodies.push({ ...WORLD.echo, known: false });
    EchoArt.drawMinimap(mctx, mini.width, mini.height, bodies, G.ship, G.waypoint, triangulationLines());
    EchoArt.drawWave(wctx, wave.width, wave.height, G.waveEvents, now);
  }

  // ---- 启动 ----
  Prism.init(G);
  renderJournal();
  renderEnergy();
  renderTarget();
  renderGuide();
  notice('按空格发射脉冲。黑暗里有两个同频月影——先分清哪一个是真的。', 6000);
  requestAnimationFrame(frame);

  // 供实机验证脚本读取状态(不参与判定, 只是状态出口)。
  window.__echoAtlas = {
    state: G,
    world: WORLD,
    scan, land, openMap,
    triangulationMark, triangulationLines,
  };
})();
