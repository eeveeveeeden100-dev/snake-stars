/* ============================================================
   小蛇吃星星 · Snake & Stars — game engine
   Canvas + requestAnimationFrame, no dependencies.
   ============================================================ */
(() => {
  "use strict";

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const stage = document.getElementById('stage');
  const overlay = document.getElementById('overlay');
  const ovTitle = document.getElementById('ovTitle');
  const ovText = document.getElementById('ovText');
  const startBtn = document.getElementById('startBtn');
  const bestLine = document.getElementById('bestLine');
  const scoreEl = document.getElementById('score');
  const lenEl = document.getElementById('len');
  const bestEl = document.getElementById('best');
  const heroBest = document.getElementById('heroBest');
  const soundBtn = document.getElementById('soundBtn');
  const diffRow = document.getElementById('diffRow');
  const diffLabel = document.getElementById('diffLabel');

  if (!canvas || !ctx) return;

  // ---------- 棋盤設定 ----------
  const COLS = 21, ROWS = 21;

  // 三種難度：初始速度、最低速度、每吃一顆的加速幅度
  const DIFFICULTIES = {
    easy:   { name: '簡單', start: 200, min: 110, step: 3, key: 'snakeStarsBest_easy' },
    normal: { name: '普通', start: 165, min: 78,  step: 4, key: 'snakeStarsBest_normal' },
    hard:   { name: '困難', start: 130, min: 58,  step: 6, key: 'snakeStarsBest_hard' }
  };
  const DIFF_KEY = 'snakeStarsDiff';
  const SOUND_KEY = 'snakeStarsSound';

  let difficulty = 'normal';
  let cfg = DIFFICULTIES.normal;

  let cell = 24;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  let snake, dir, nextDirs, food, score, best;
  let running = false, paused = false, dead = false;
  let acc = 0, lastTs = 0, stepMs = 165, tick = 0;
  let particles = [];
  let headPop = 0;

  // ---------- 音效（Web Audio 合成，無外部檔案） ----------
  const Sfx = (() => {
    let actx = null;
    let enabled = localStorage.getItem(SOUND_KEY) !== '0';

    function ac() {
      if (!actx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        actx = new AC();
      }
      if (actx.state === 'suspended') actx.resume();
      return actx;
    }

    // 單一音符：頻率滑動 + 指數衰減
    function tone(freq, dur, type = 'sine', gain = 0.16, slideTo = null, delay = 0) {
      if (!enabled) return;
      const a = ac();
      if (!a) return;
      const t0 = a.currentTime + delay;
      const osc = a.createOscillator();
      const g = a.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(a.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    return {
      get enabled() { return enabled; },
      set enabled(v) {
        enabled = v;
        localStorage.setItem(SOUND_KEY, v ? '1' : '0');
        if (v) { ac(); this.toggle(); }
      },
      // 吃星星：清脆上升兩音
      eat(n) {
        const base = 660 + Math.min(n, 12) * 22;
        tone(base, 0.1, 'triangle', 0.14);
        tone(base * 1.5, 0.14, 'sine', 0.1, null, 0.055);
      },
      // 轉向：極輕微的短促聲
      turn() { tone(340, 0.035, 'square', 0.028); },
      // 撞牆：下降的低音
      die() {
        tone(220, 0.16, 'sawtooth', 0.13, 90);
        tone(150, 0.34, 'sine', 0.11, 55, 0.1);
      },
      // 開始：上行三音
      start() {
        [523, 659, 784].forEach((f, i) => tone(f, 0.12, 'triangle', 0.1, null, i * 0.075));
      },
      // 開關確認音
      toggle() { tone(880, 0.07, 'sine', 0.08); },
      // 新紀錄
      record() {
        [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.16, 'triangle', 0.1, null, i * 0.09));
      }
    };
  })();

  // ---------- 難度 / 最高分 ----------
  function bestFor(d) {
    return Number(localStorage.getItem(DIFFICULTIES[d].key) || 0) || 0;
  }

  function loadDifficulty() {
    const saved = localStorage.getItem(DIFF_KEY);
    if (saved && DIFFICULTIES[saved]) difficulty = saved;
    cfg = DIFFICULTIES[difficulty];
    best = bestFor(difficulty);
    stepMs = cfg.start;
    paintBest();
    paintDiff();
  }

  function setDifficulty(d) {
    if (!DIFFICULTIES[d]) return;
    difficulty = d;
    cfg = DIFFICULTIES[d];
    best = bestFor(d);
    localStorage.setItem(DIFF_KEY, d);
    stepMs = cfg.start;
    paintBest();
    paintDiff();
    Sfx.toggle();
    // 若在遊戲中切換，直接重開
    if (running && !dead) start();
  }

  function paintDiff() {
    if (diffRow) {
      diffRow.querySelectorAll('[data-diff]').forEach(btn => {
        const on = btn.dataset.diff === difficulty;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-checked', on ? 'true' : 'false');
      });
    }
    if (diffLabel) diffLabel.textContent = cfg.name;
  }

  function paintBest() {
    bestEl.textContent = best;
    if (heroBest) heroBest.innerHTML = `${best} <small>分</small>`;
    bestLine.innerHTML = best > 0
      ? `${cfg.name}難度最高分：<b>${best}</b>`
      : '';
  }

  function paintSound() {
    if (!soundBtn) return;
    const on = Sfx.enabled;
    soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    soundBtn.classList.toggle('muted', !on);
    soundBtn.title = on ? '關閉音效' : '開啟音效';
    const lbl = soundBtn.querySelector('.sound-label');
    if (lbl) lbl.textContent = on ? '音效開' : '音效關';
  }

  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      Sfx.enabled = !Sfx.enabled;
      paintSound();
    });
  }

  if (diffRow) {
    diffRow.addEventListener('click', e => {
      const btn = e.target.closest('[data-diff]');
      if (btn) setDifficulty(btn.dataset.diff);
    });
  }

  loadDifficulty();
  paintSound();

  // ---------- 尺寸 ----------
  function resize() {
    // 以實際容器寬度為上限，避免在窄螢幕上溢出
    const panel = stage.parentElement;
    const avail = (panel && panel.clientWidth ? panel.clientWidth : window.innerWidth - 48);
    const vw = Math.min(avail, 520);
    const vh = Math.max(window.innerHeight - 240, 252);
    const size = Math.max(252, Math.min(vw, Math.max(vh, 252)));
    cell = Math.floor(size / COLS);
    const px = cell * COLS;

    canvas.style.width = px + 'px';
    canvas.style.height = px + 'px';
    canvas.width = Math.round(px * dpr);
    canvas.height = Math.round(px * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stage.style.width = px + 'px';

    draw();
  }

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 80);
  });

  // ---------- 狀態 ----------
  function reset() {
    const cy = Math.floor(ROWS / 2);
    snake = [{ x: 6, y: cy }, { x: 5, y: cy }, { x: 4, y: cy }];
    dir = { x: 1, y: 0 };
    nextDirs = [];
    score = 0;
    stepMs = cfg.start;
    dead = false;
    paused = false;
    particles = [];
    headPop = 0;
    acc = 0;
    placeFood();
    updateHud();
  }

  function updateHud() {
    scoreEl.textContent = score;
    lenEl.textContent = snake.length;
    bestEl.textContent = best;
  }

  function isOccupied(x, y) {
    return snake.some(s => s.x === x && s.y === y);
  }

  function placeFood() {
    const free = [];
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++)
        if (!isOccupied(x, y)) free.push({ x, y });

    if (!free.length) { food = null; return; }
    food = free[Math.floor(Math.random() * free.length)];
  }

  // ---------- 迴圈 ----------
  function loop(ts) {
    requestAnimationFrame(loop);
    const dt = Math.min(ts - (lastTs || ts), 100);
    lastTs = ts;
    tick += dt;

    if (running && !paused && !dead) {
      acc += dt;
      while (acc >= stepMs) { acc -= stepMs; step(); }
    }
    updateParticles(dt);
    draw();
  }

  function step() {
    // 依序取出轉向，忽略 180 度回頭
    while (nextDirs.length) {
      const d = nextDirs.shift();
      if (d.x !== -dir.x || d.y !== -dir.y) {
        if (d.x !== dir.x || d.y !== dir.y) Sfx.turn();
        dir = d;
        break;
      }
    }

    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

    // 撞牆
    if (head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS) return gameOver();

    const willGrow = !!food && head.x === food.x && head.y === food.y;
    // 不吃星星時尾巴會移開，那一格不算撞到
    const body = willGrow ? snake : snake.slice(0, -1);
    if (body.some(s => s.x === head.x && s.y === head.y)) return gameOver();

    snake.unshift(head);

    if (willGrow) {
      score += 10;
      headPop = 1;
      burst(food.x, food.y);
      Sfx.eat(snake.length);
      stepMs = Math.max(cfg.min, stepMs - cfg.step);
      placeFood();
      updateHud();
      const chip = scoreEl.parentElement;
      chip.classList.remove('pop');
      void chip.offsetWidth;
      chip.classList.add('pop');
    } else {
      snake.pop();
    }
  }

  function gameOver() {
    dead = true;
    running = false;

    const isRecord = score > best;
    if (isRecord) {
      best = score;
      try { localStorage.setItem(cfg.key, String(best)); } catch (_) {}
      updateHud();
    }

    if (isRecord) Sfx.record(); else Sfx.die();

    ovTitle.textContent = isRecord ? '新紀錄！' : '哎呀，小蛇撞到了！';
    ovText.innerHTML = isRecord
      ? `刷新了<b style="color:#ffd85e">${cfg.name}</b>難度的紀錄：<b style="color:#ffd85e">${score}</b> 分，蛇長 <b style="color:#7df9c5">${snake.length}</b> 節。`
      : `這一局吃到 <b style="color:#ffd85e">${score}</b> 分，蛇長 <b style="color:#7df9c5">${snake.length}</b> 節。`;
    startBtn.textContent = '再玩一次';
    paintBest();
    overlay.classList.remove('hide');

    snake.forEach((s, i) => { if (i % 2 === 0) burst(s.x, s.y, '#7df9c5', 5); });
  }

  // ---------- 粒子 ----------
  function burst(gx, gy, color = '#ffd85e', count = 14) {
    const cx = (gx + .5) * cell, cy = (gy + .5) * cell;
    const scale = cell / 24;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.6 + Math.random() * 1.9) * scale;
      particles.push({
        x: cx, y: cy,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 1, decay: 0.018 + Math.random() * 0.022,
        r: (1.1 + Math.random() * 2.2) * scale,
        color
      });
    }
  }

  function updateParticles(dt) {
    const k = dt / 16.67;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * k;
      p.y += p.vy * k;
      p.vx *= 0.965;
      p.vy *= 0.965;
      p.vy += 0.02 * k;
      p.life -= p.decay * k;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  // ---------- 繪圖 ----------
  function draw() {
    const W = cell * COLS, H = cell * ROWS;
    ctx.clearRect(0, 0, W, H);

    // 棋盤格
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if ((x + y) % 2 === 0) {
          ctx.fillStyle = 'rgba(255,255,255,.017)';
          ctx.fillRect(x * cell, y * cell, cell, cell);
        }
      }
    }

    // 背景微星
    ctx.save();
    for (let i = 0; i < 26; i++) {
      const sx = ((i * 97) % COLS + 0.5) * cell;
      const sy = ((i * 53) % ROWS + 0.5) * cell;
      ctx.globalAlpha = 0.25 + 0.25 * Math.sin(tick / 700 + i);
      ctx.fillStyle = '#9fb0ff';
      ctx.beginPath();
      ctx.arc(sx, sy, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (!snake) return;

    drawFood();
    drawSnake();
    drawParticles();
  }

  function drawSnake() {
    const baseR = cell * 0.34;

    for (let i = snake.length - 1; i >= 0; i--) {
      const s = snake[i];
      const cx = (s.x + .5) * cell, cy = (s.y + .5) * cell;
      const t = i / Math.max(snake.length - 1, 1);
      const shrink = i === 0 ? 1 + headPop * 0.12 : 1 - t * 0.18;
      const rad = baseR * shrink;

      ctx.save();
      ctx.shadowColor = i === 0 ? 'rgba(125,249,197,.95)' : 'rgba(53,214,164,.55)';
      ctx.shadowBlur = i === 0 ? cell * 0.9 : cell * 0.45;

      const g = ctx.createRadialGradient(
        cx - rad * .35, cy - rad * .4, rad * .15,
        cx, cy, rad
      );

      if (i === 0) {
        g.addColorStop(0, '#d6fff0');
        g.addColorStop(.55, '#7df9c5');
        g.addColorStop(1, '#2bbd8d');
      } else {
        const l = 1 - t * 0.35;
        g.addColorStop(0, `rgba(150,255,215,${0.98 * l})`);
        g.addColorStop(.6, `rgba(53,214,164,${0.95 * l})`);
        g.addColorStop(1, `rgba(24,150,112,${0.92 * l})`);
      }

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (i === 0) {
        const ex = dir.x, ey = dir.y;
        const off = rad * 0.42;
        const perpX = -ey, perpY = ex;
        const eyeR = Math.max(1.6, rad * 0.2);

        for (const sgn of [1, -1]) {
          const px = cx + ex * off * 0.75 + perpX * off * sgn;
          const py = cy + ey * off * 0.75 + perpY * off * sgn;

          ctx.fillStyle = '#08251d';
          ctx.beginPath();
          ctx.arc(px, py, eyeR, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(px - eyeR * .3, py - eyeR * .35, eyeR * .38, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    headPop *= 0.86;
  }

  function starPath(cx, cy, outer, inner, points = 5, rot = -Math.PI / 2) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const rad = i % 2 === 0 ? outer : inner;
      const a = rot + (i * Math.PI) / points;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawFood() {
    if (!food) return;
    const cx = (food.x + .5) * cell, cy = (food.y + .5) * cell;
    const pulse = 1 + Math.sin(tick / 260) * 0.09;
    const outer = cell * 0.42 * pulse;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.sin(tick / 900) * 0.35);
    ctx.shadowColor = 'rgba(255,216,94,1)';
    ctx.shadowBlur = cell * 1.15;

    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, outer);
    g.addColorStop(0, '#fffdf0');
    g.addColorStop(.45, '#ffe27a');
    g.addColorStop(1, '#ffab1f');

    ctx.fillStyle = g;
    starPath(0, 0, outer, outer * 0.44);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath();
    ctx.arc(-outer * .18, -outer * .22, outer * .13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ---------- 輸入 ----------
  const DIRS = {
    ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
    up: { x: 0, y: -1 }, down: { x: 0, y: 1 },
    left: { x: -1, y: 0 }, right: { x: 1, y: 0 }
  };
  const LETTERS = { w: 'up', s: 'down', a: 'left', d: 'right' };

  function queueDir(name) {
    const d = DIRS[name];
    if (!d) return false;
    if (running && !dead && nextDirs.length < 3) nextDirs.push(d);
    return true;
  }

  window.addEventListener('keydown', e => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;

    let name = DIRS[e.key] ? e.key : null;
    if (!name && e.key.length === 1) name = LETTERS[e.key.toLowerCase()] || null;

    if (name) {
      e.preventDefault();
      queueDir(name);
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (running && !dead) { paused = !paused; showPause(paused); }
      else if (!running) start();
      return;
    }
    if (e.key === 'r' || e.key === 'R') { e.preventDefault(); start(); return; }
    if (e.key === 'Enter' && !running) { e.preventDefault(); start(); }
  }, { passive: false });

  document.querySelectorAll('.dpad button').forEach(btn => {
    const fire = e => { e.preventDefault(); queueDir(btn.dataset.dir); };
    btn.addEventListener('touchstart', fire, { passive: false });
    btn.addEventListener('mousedown', fire);
  });

  // 手機滑動
  let touchStart = null;
  canvas.addEventListener('touchstart', e => {
    touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });

  canvas.addEventListener('touchend', e => {
    if (!touchStart) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.x;
    const dy = t.clientY - touchStart.y;
    if (Math.hypot(dx, dy) > 24) {
      if (Math.abs(dx) > Math.abs(dy)) queueDir(dx > 0 ? 'right' : 'left');
      else queueDir(dy > 0 ? 'down' : 'up');
    }
    touchStart = null;
  }, { passive: true });

  function showPause(on) {
    if (on) {
      ovTitle.textContent = '暫停中';
      ovText.innerHTML = '按 <kbd>Space</kbd> 繼續遊戲';
      startBtn.textContent = '繼續';
      overlay.classList.remove('hide');
    } else {
      overlay.classList.add('hide');
    }
  }

  startBtn.addEventListener('click', () => {
    if (running && paused) { paused = false; overlay.classList.add('hide'); return; }
    start();
  });

  function start() {
    reset();
    running = true;
    paused = false;
    acc = 0;
    lastTs = 0;
    overlay.classList.add('hide');
    Sfx.start();
    canvas.focus?.();
  }

  // 點畫面也能開始
  stage.addEventListener('click', () => { if (!running) start(); });

  // ---------- 背景星塵 ----------
  (function makeSky() {
    const sky = document.getElementById('sky');
    if (!sky) return;
    let html = '';
    for (let i = 0; i < 70; i++) {
      const size = Math.random() < .85 ? 1 : 2;
      html += `<i style="left:${(Math.random() * 100).toFixed(2)}%;top:${(Math.random() * 100).toFixed(2)}%;`
        + `width:${size}px;height:${size}px;`
        + `animation-duration:${(2.5 + Math.random() * 4).toFixed(2)}s;`
        + `animation-delay:-${(Math.random() * 5).toFixed(2)}s"></i>`;
    }
    sky.innerHTML = html;
  })();

  // ---------- 啟動 ----------
  resize();
  reset();
  running = false;
  requestAnimationFrame(loop);
})();
