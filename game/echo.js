// echo.js — 双时航行: 与过去的自己合作的时间回路。
// 每关分两程: 第一程记录航迹与发声时刻, 第二程由紫色回声船重演
// 第一程, 本船在重演中完成配合。三关分别是霜汐的双核同应、
// 赤砾的踏板闸门与归声的半秒提前发声。
(function () {
  'use strict';

  const lab = document.getElementById('labDialog');
  const board = document.getElementById('labBoard');
  const bctx = board.getContext('2d');
  const W = 720, H = 314;
  const DOT_SPEED = 180;      // 实验船在板上的速度(px/s)
  const RUN_MAX = 6;          // 每程最长 6 秒
  const START = { x: 360, y: 157 };

  const STAGES = [
    {
      name: '霜汐 · 双核',
      goal: '第一程: 飞到左核, 按空格把它交给过去的自己, 再按「封存」。第二程: 左核会在记录的时刻自己应答, 你要在同一窗口内赶到右核按空格。',
      nodes: [{ id: 'A', label: '左核', x: 130, y: 130 }, { id: 'B', label: '右核', x: 590, y: 130 }],
    },
    {
      name: '赤砾 · 闸门',
      goal: '第一程: 站在西侧踏板上, 停留越久, 第二程东面的闸门开得越久(至少 4 秒), 再按「封存」。第二程: 趁闸门开着, 穿过东面的缺口。',
      nodes: [{ id: 'pedal', label: '西侧踏板', x: 110, y: 157 }, { id: 'gate', label: '东面闸门', x: 610, y: 157 }],
    },
    {
      name: '归声 · 半秒',
      goal: '第一程: 在任意时刻按空格发声, 记下旧船的发声时刻, 再按「封存」。第二程: 你必须比旧船提前半秒发声, 且发声时已抵达另一座钟。也可以点下方「本船」时间轨预约发射。',
      nodes: [{ id: 'west', label: '西发钟', x: 150, y: 157 }, { id: 'east', label: '东发钟', x: 570, y: 157 }],
    },
  ];

  const S = {
    isOpen: false,
    stage: 0,
    done: [false, false, false],
    phase: 'record',       // 'record' | 'replay'
    clock: 0,
    clockStarted: false,
    recording: null,       // {samples: [{t,x,y}], sounds: [{t,x,y,node}]}
    replay: null,          // {samples, sounds, fired: Set}
    player: { x: START.x, y: START.y, tx: null, ty: null },
    keys: {},
    dwell: 0,              // 踏板停留时长(第一程)
    gateOpenUntil: 0,      // 第二程闸门关闭时刻
    scheduled: null,       // 预约的发声时刻(归声关)
    fired: false,          // 本程是否已发声判定过
    hint: '',
    onDone: null,
    G: null,
    advanceTimer: 0,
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
    document.getElementById('labHint').textContent = t;
  }
  function setGoal() {
    const st = STAGES[S.stage];
    document.getElementById('labTitle').textContent = '双时航行 · ' + st.name;
    document.getElementById('labGoal').textContent = st.goal;
  }
  function renderActions() {
    const box = document.getElementById('labActions');
    box.innerHTML = '';
    const mk = (label, fn, primary) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.addEventListener('click', fn);
      box.appendChild(b);
      return b;
    };
    if (S.phase === 'record') {
      mk('封存第一程', sealRun, true);
      mk('重录第一程', () => startRecord());
    } else {
      mk('重演第二程 [R]', () => startReplay());
      mk('重录第一程', () => startRecord());
    }
    mk('离开装置', close);
    document.getElementById('labControls').textContent =
      '方向键或点击棋盘移动实验船 · 空格发声 · R 重演第二程 · Esc 离开';
  }

  function open(G, onDone) {
    S.G = G;
    S.onDone = onDone || null;
    S.isOpen = true;
    if (!lab.open) lab.showModal();
    setGoal();
    if (!S.recording && S.phase === 'record') startRecord();
    renderActions();
    if (!S.hint) setHint('第一程: 先动起来, 时钟从你首次移动时开始走。');
    board.focus();
  }
  function close() {
    S.isOpen = false;
    S.keys = {};
    if (lab.open) lab.close();
  }

  function startRecord() {
    S.phase = 'record';
    S.clock = 0;
    S.clockStarted = false;
    S.recording = { samples: [], sounds: [] };
    S.replay = null;
    S.player = { x: START.x, y: START.y, tx: null, ty: null };
    S.dwell = 0;
    S.scheduled = null;
    S.fired = false;
    setGoal();
    renderActions();
    setHint('第一程: ' + STAGES[S.stage].name + ' —— 按目标行动, 再按「封存」。');
  }

  function sealRun() {
    if (S.phase !== 'record') return;
    if (!S.recording.samples.length) {
      setHint('先动一动, 留下一段航迹再封存。');
      return;
    }
    S.phase = 'replay';
    renderActions();
    startReplay();
  }

  function startReplay() {
    S.phase = 'replay';
    S.clock = 0;
    S.clockStarted = false;
    S.player = { x: START.x, y: START.y, tx: null, ty: null };
    S.replay = {
      samples: S.recording.samples,
      sounds: S.recording.sounds.map((s) => ({ ...s, fired: false })),
    };
    S.fired = false;
    if (S.stage === 1) S.gateOpenUntil = Math.max(4, S.dwell);
    setHint('第二程: 紫色回声船正在重演你的第一程。按目标行动。');
  }

  function nearestNode(x, y, maxD) {
    let best = null, bestD = maxD || 70;
    for (const n of STAGES[S.stage].nodes) {
      const d = Math.hypot(x - n.x, y - n.y);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  function pressSpace() {
    if (S.phase === 'record') {
      const node = nearestNode(S.player.x, S.player.y, 70);
      const t = S.clock;
      S.recording.sounds.push({ t, x: S.player.x, y: S.player.y, node: node ? node.id : null });
      beep(node ? 740 : 520, 0.15);
      setHint(node
        ? '已记录: ' + node.label + '在 ' + t.toFixed(2) + 's 发声。按「封存」结束第一程。'
        : '已记录一次发声(' + t.toFixed(2) + 's)。按「封存」结束第一程。');
      return;
    }
    // 第二程: 按关卡判定。
    judgeSound(S.clock);
  }

  function judgeSound(t) {
    if (S.stage === 0) {
      const rec = S.recording.sounds.find((s) => s.node === 'A');
      if (!rec) { setHint('第一程没有把左核交给过去的自己。按「重录第一程」。'); return; }
      const nearB = nearestNode(S.player.x, S.player.y, 70);
      if (!nearB || nearB.id !== 'B') { setHint('要站在右核旁边发声。'); return; }
      if (Math.abs(t - rec.t) <= 0.9) {
        stageDone('双核同应! 两枚冰芯在同一窗口内应答。');
      } else {
        setHint('不在窗口内(目标 ' + rec.t.toFixed(2) + 's ±0.9s)。按 R 重演第二程。');
      }
    } else if (S.stage === 2) {
      const rec = S.recording.sounds[0];
      if (!rec) { setHint('第一程没有发声。按「重录第一程」。'); return; }
      const nearEast = nearestNode(S.player.x, S.player.y, 70);
      if (!nearEast || nearEast.id !== 'east') { setHint('发声时必须已抵达东发钟。'); return; }
      const target = rec.t - 0.5;
      if (Math.abs(t - target) <= 0.4) {
        stageDone('提前半秒! 你的呼叫比旧船早到了, 回路闭合。');
      } else {
        setHint('要比旧船提前半秒(目标 ' + target.toFixed(2) + 's ±0.4s, 旧船 ' + rec.t.toFixed(2) + 's)。按 R 重演。');
      }
    }
  }

  function stageDone(msg) {
    S.done[S.stage] = true;
    beep(660, 0.15);
    setTimeout(() => beep(880, 0.3), 130);
    setHint(msg);
    S.advanceTimer = 1.4;
  }

  function advanceStage() {
    if (S.stage < 2) {
      S.stage++;
      startRecord();
    } else {
      setHint('三关全部完成, 半秒回路接通。');
      const done = S.onDone;
      close();
      if (done) done();
    }
  }

  function onKey(code, down) {
    if (!S.isOpen) return;
    S.keys[code] = down;
    if (!down) return;
    if (code === 'Space') pressSpace();
    else if (code === 'KeyR' && S.phase === 'replay') startReplay();
    else if (code === 'Escape') close();
  }

  function onClick(x, y) {
    if (!S.isOpen) return;
    const rect = board.getBoundingClientRect();
    const bx = ((x - rect.left) / rect.width) * W;
    const by = ((y - rect.top) / rect.height) * H;
    // 点时间轨预约(归声关第二程)。
    if (S.stage === 2 && S.phase === 'replay' && by > 268) {
      const t = Math.max(0, Math.min(RUN_MAX, (bx / W) * RUN_MAX));
      S.scheduled = t;
      setHint('已预约 ' + t.toFixed(2) + 's 发声。到时你必须已在东发钟旁。');
      return;
    }
    S.player.tx = bx;
    S.player.ty = by;
  }

  function sampleAt(samples, t) {
    if (!samples.length) return { x: START.x, y: START.y };
    let prev = samples[0], next = samples[samples.length - 1];
    for (const s of samples) {
      if (s.t <= t) prev = s;
      if (s.t >= t) { next = s; break; }
    }
    if (next.t === prev.t) return { x: prev.x, y: prev.y };
    const k = (t - prev.t) / (next.t - prev.t);
    return { x: prev.x + (next.x - prev.x) * k, y: prev.y + (next.y - prev.y) * k };
  }

  function movePlayer(dt) {
    const p = S.player;
    let ax = 0, ay = 0;
    if (S.keys.ArrowLeft || S.keys.KeyA) ax -= 1;
    if (S.keys.ArrowRight || S.keys.KeyD) ax += 1;
    if (S.keys.ArrowUp || S.keys.KeyW) ay -= 1;
    if (S.keys.ArrowDown || S.keys.KeyS) ay += 1;
    if (ax || ay) {
      p.tx = null; p.ty = null;
      const l = Math.hypot(ax, ay);
      p.x = Math.max(20, Math.min(W - 20, p.x + (ax / l) * DOT_SPEED * dt));
      p.y = Math.max(20, Math.min(250, p.y + (ay / l) * DOT_SPEED * dt));
      if (!S.clockStarted) S.clockStarted = true;
    } else if (p.tx !== null && p.ty !== null) {
      const d = Math.hypot(p.tx - p.x, p.ty - p.y);
      if (d < 6) { p.tx = null; p.ty = null; }
      else {
        p.x += ((p.tx - p.x) / d) * DOT_SPEED * dt;
        p.y += ((p.ty - p.y) / d) * DOT_SPEED * dt;
        if (!S.clockStarted) S.clockStarted = true;
      }
    }
  }

  function update(dt) {
    if (!S.isOpen) return;
    if (S.advanceTimer > 0) {
      S.advanceTimer -= dt;
      if (S.advanceTimer <= 0) advanceStage();
      return;
    }
    movePlayer(dt);
    if (S.clockStarted) {
      S.clock += dt;
      if (S.clock > RUN_MAX) {
        if (S.phase === 'record') sealRun();
        else { setHint('时间到。按 R 重演第二程。'); S.clockStarted = false; }
      }
    }
    if (S.phase === 'record' && S.clockStarted) {
      const rec = S.recording;
      if (!rec.samples.length || S.clock - rec.samples[rec.samples.length - 1].t >= 0.05) {
        rec.samples.push({ t: S.clock, x: S.player.x, y: S.player.y });
      }
      // 赤砾关: 踏板停留计时。
      if (S.stage === 1) {
        const pedal = STAGES[1].nodes[0];
        if (Math.hypot(S.player.x - pedal.x, S.player.y - pedal.y) < 40) {
          S.dwell = Math.min(RUN_MAX, S.dwell + dt);
        }
      }
    }
    if (S.phase === 'replay' && S.clockStarted && S.replay) {
      // 旧船按记录发声。
      for (const s of S.replay.sounds) {
        if (!s.fired && S.clock >= s.t) {
          s.fired = true;
          beep(590, 0.2);
        }
      }
      // 归声关: 预约发声。
      if (S.stage === 2 && S.scheduled !== null && !S.fired && S.clock >= S.scheduled) {
        S.fired = true;
        judgeSound(S.scheduled);
      }
    }
    // 赤砾关: 趁闸门开着穿过东面缺口。
    if (S.phase === 'replay' && S.stage === 1 && S.clockStarted && !S.done[1]) {
      const gate = STAGES[1].nodes[1];
      if (S.player.x >= gate.x && Math.abs(S.player.y - gate.y) < 37 && S.clock <= S.gateOpenUntil) {
        stageDone('穿过闸门! 第一程在踏板上的时间, 变成了第二程的开门时间。');
      } else if (S.clock > S.gateOpenUntil) {
        setHint('闸门已关闭。按 R 重演第二程, 或重录第一程(站久一点)。');
        S.clockStarted = false;
      }
    }
  }

  function draw() {
    if (!S.isOpen) return;
    bctx.fillStyle = '#0a1420';
    bctx.fillRect(0, 0, W, H);
    bctx.strokeStyle = '#1d2c3a';
    bctx.lineWidth = 1;
    for (let i = 1; i < 9; i++) {
      bctx.beginPath(); bctx.moveTo((W / 9) * i, 0); bctx.lineTo((W / 9) * i, 260); bctx.stroke();
    }
    for (let i = 1; i < 4; i++) {
      bctx.beginPath(); bctx.moveTo(0, (260 / 4) * i); bctx.lineTo(W, (260 / 4) * i); bctx.stroke();
    }
    const st = STAGES[S.stage];
    // 关卡节点。
    for (const n of st.nodes) {
      if (S.stage === 1 && n.id === 'gate') {
        const open = S.phase === 'replay' && S.clockStarted && S.clock <= S.gateOpenUntil;
        bctx.strokeStyle = open ? '#7ee4cb' : '#f2c078';
        bctx.lineWidth = 2;
        bctx.beginPath(); bctx.moveTo(n.x, 60); bctx.lineTo(n.x, 120); bctx.stroke();
        bctx.beginPath(); bctx.moveTo(n.x, 194); bctx.lineTo(n.x, 254); bctx.stroke();
        bctx.fillStyle = open ? '#7ee4cb' : '#f2c078';
        bctx.font = '11px Consolas, monospace';
        bctx.fillText(open ? '闸门开启' : '闸门', n.x - 24, 50);
        continue;
      }
      bctx.fillStyle = S.stage === 1 && n.id === 'pedal' ? '#f2c078' : '#7ee4cb';
      bctx.beginPath(); bctx.arc(n.x, n.y, n.id === 'pedal' ? 30 : 16, 0, Math.PI * 2); bctx.fill();
      bctx.fillStyle = '#0a1420';
      bctx.font = 'bold 11px Consolas, monospace';
      bctx.textAlign = 'center';
      bctx.fillText(n.id === 'pedal' ? '踏板' : n.label, n.x, n.y + 4);
      bctx.textAlign = 'left';
      bctx.fillStyle = '#dfe9ee';
      bctx.font = '11px Consolas, monospace';
      bctx.fillText(n.label, n.x - 20, n.y - 26);
    }
    // 第一程航迹(淡紫)。
    if (S.recording && S.recording.samples.length > 1) {
      bctx.strokeStyle = '#b9a5f5';
      bctx.globalAlpha = 0.4;
      bctx.lineWidth = 1.5;
      bctx.beginPath();
      S.recording.samples.forEach((s, i) => (i ? bctx.lineTo(s.x, s.y) : bctx.moveTo(s.x, s.y)));
      bctx.stroke();
      bctx.globalAlpha = 1;
    }
    // 回声船(紫色, 第二程重演)。
    if (S.phase === 'replay' && S.replay) {
      const e = sampleAt(S.replay.samples, S.clock);
      bctx.fillStyle = '#b9a5f5';
      bctx.beginPath(); bctx.arc(e.x, e.y, 8, 0, Math.PI * 2); bctx.fill();
      bctx.strokeStyle = '#b9a5f5';
      bctx.beginPath(); bctx.arc(e.x, e.y, 13, 0, Math.PI * 2); bctx.stroke();
      bctx.fillStyle = '#b9a5f5';
      bctx.font = '11px Consolas, monospace';
      bctx.fillText('旧船', e.x + 16, e.y - 10);
    }
    // 本船(薄荷色)。
    bctx.fillStyle = '#7ee4cb';
    bctx.beginPath(); bctx.arc(S.player.x, S.player.y, 8, 0, Math.PI * 2); bctx.fill();
    bctx.strokeStyle = '#e0faf3';
    bctx.lineWidth = 1.5;
    bctx.beginPath(); bctx.arc(S.player.x, S.player.y, 12, 0, Math.PI * 2); bctx.stroke();
    bctx.fillStyle = '#7ee4cb';
    bctx.font = '11px Consolas, monospace';
    bctx.fillText('本船', S.player.x + 16, S.player.y + 14);
    // 踏板停留读数。
    if (S.stage === 1) {
      bctx.fillStyle = '#f2c078';
      bctx.font = '12px Consolas, monospace';
      bctx.fillText('踏板停留 ' + S.dwell.toFixed(1) + 's → 闸门开启 ' + Math.max(4, S.dwell).toFixed(1) + 's', 20, 24);
      if (S.phase === 'replay') {
        bctx.fillStyle = S.clock <= S.gateOpenUntil ? '#7ee4cb' : '#f2c078';
        bctx.fillText('闸门 ' + (S.clock <= S.gateOpenUntil ? '开启 ' + Math.max(0, S.gateOpenUntil - S.clock).toFixed(1) + 's' : '已关闭'), 20, 44);
      }
    }
    // 时间轨(底部两条)。
    const ty0 = 282, ty1 = 298;
    bctx.strokeStyle = '#395661';
    bctx.lineWidth = 1;
    bctx.beginPath(); bctx.moveTo(20, ty0); bctx.lineTo(W - 20, ty0); bctx.stroke();
    bctx.beginPath(); bctx.moveTo(20, ty1); bctx.lineTo(W - 20, ty1); bctx.stroke();
    bctx.fillStyle = '#b9a5f5';
    bctx.font = '10px Consolas, monospace';
    bctx.fillText('旧船', 2, ty0 + 3);
    bctx.fillStyle = '#7ee4cb';
    bctx.fillText('本船', 2, ty1 + 3);
    const tx = (t) => 20 + (t / RUN_MAX) * (W - 40);
    // 已录发声(紫菱形)。
    if (S.recording) {
      for (const s of S.recording.sounds) {
        bctx.fillStyle = '#b9a5f5';
        bctx.beginPath();
        bctx.moveTo(tx(s.t), ty0 - 5); bctx.lineTo(tx(s.t) + 4, ty0); bctx.lineTo(tx(s.t), ty0 + 5); bctx.lineTo(tx(s.t) - 4, ty0);
        bctx.closePath(); bctx.fill();
      }
    }
    // 目标窗口(霜汐/归声)。
    if (S.phase === 'replay') {
      if (S.stage === 0) {
        const rec = S.recording.sounds.find((s) => s.node === 'A');
        if (rec) {
          bctx.fillStyle = '#7ee4cb22';
          bctx.fillRect(tx(Math.max(0, rec.t - 0.9)), 268, tx(Math.min(RUN_MAX, rec.t + 0.9)) - tx(Math.max(0, rec.t - 0.9)), 34);
        }
      } else if (S.stage === 2 && S.recording.sounds[0]) {
        const target = S.recording.sounds[0].t - 0.5;
        bctx.fillStyle = '#7ee4cb22';
        bctx.fillRect(tx(Math.max(0, target - 0.4)), 268, tx(Math.min(RUN_MAX, target + 0.4)) - tx(Math.max(0, target - 0.4)), 34);
        bctx.fillStyle = '#b9a5f5';
        bctx.beginPath();
        bctx.moveTo(tx(S.recording.sounds[0].t), ty0 - 5); bctx.lineTo(tx(S.recording.sounds[0].t) + 4, ty0); bctx.lineTo(tx(S.recording.sounds[0].t), ty0 + 5); bctx.lineTo(tx(S.recording.sounds[0].t) - 4, ty0);
        bctx.closePath(); bctx.fill();
      }
    }
    // 预约标记(薄荷三角)。
    if (S.scheduled !== null) {
      bctx.fillStyle = '#7ee4cb';
      bctx.beginPath();
      bctx.moveTo(tx(S.scheduled), ty1 - 7); bctx.lineTo(tx(S.scheduled) + 5, ty1 + 2); bctx.lineTo(tx(S.scheduled) - 5, ty1 + 2);
      bctx.closePath(); bctx.fill();
    }
    // 当前时钟线。
    if (S.clockStarted) {
      bctx.strokeStyle = '#e8e2cf';
      bctx.beginPath(); bctx.moveTo(tx(Math.min(S.clock, RUN_MAX)), 268); bctx.lineTo(tx(Math.min(S.clock, RUN_MAX)), 306); bctx.stroke();
      bctx.fillStyle = '#e8e2cf';
      bctx.font = '11px Consolas, monospace';
      bctx.fillText(S.clock.toFixed(2) + 's', tx(Math.min(S.clock, RUN_MAX)) + 4, 278);
    }
    // 阶段进度。
    bctx.fillStyle = '#8da3ad';
    bctx.font = '11px Consolas, monospace';
    bctx.fillText('第 ' + (S.stage + 1) + ' / 3 关 · ' + (S.phase === 'record' ? '第一程(记录)' : '第二程(重演)'), W - 190, 24);
  }

  // 棋盘点击: 换算到画布坐标后处理。
  board.addEventListener('click', (ev) => onClick(ev.clientX, ev.clientY));

  // 原生 Esc 会直接关掉 <dialog>, 必须拦下来走自己的 close(), 否则 isOpen 状态会失同步。
  lab.addEventListener('cancel', (ev) => { ev.preventDefault(); close(); });

  window.EchoLab = {
    open, close, update, draw, onKey, onClick,
    get isOpen() { return S.isOpen; },
    state: S, stages: STAGES,
  };
})();
