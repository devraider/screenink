'use strict';

const COLORS = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#bf5af2', '#ffffff', '#111111'];
const COLOR_NAMES = ['Red', 'Yellow', 'Green', 'Blue', 'Purple', 'White', 'Black'];
const SIZES = [2, 3, 5, 8, 12, 18];
const TOOL_KEYS = { p: 'pen', h: 'highlighter', a: 'arrow', l: 'line', r: 'rect', o: 'ellipse', t: 'text' };
const TOOL_NAMES = {
  pen: 'Pen', highlighter: 'Highlighter', arrow: 'Arrow', line: 'Line',
  rect: 'Rectangle', ellipse: 'Ellipse', text: 'Text',
};

const $ = (id) => document.getElementById(id);
const layers = { ink: $('ink'), live: $('live'), fx: $('fx') };
const ctx = {
  ink: layers.ink.getContext('2d'),
  live: layers.live.getContext('2d'),
  fx: layers.fx.getContext('2d'),
};
const textBox = $('text');
const toastEl = $('toast');
const helpEl = $('help');

let mode = { drawing: false, flashlight: false, clicks: false, radius: 140, shortcuts: {}, platform: '' };
let tool = { tool: 'pen', color: 0, size: 2 };
let shapes = [];
let redoStack = [];
// Separate drawings for the screen and for each board, so switching back restores them.
const pages = { screen: { shapes: [], redo: [] }, white: { shapes: [], redo: [] }, black: { shapes: [], redo: [] } };
let page = 'screen';
let myDisplayId = null;
let current = null;
let editing = null; // { x, y } while typing text
let cursor = { x: -9999, y: -9999, inside: false };
const ripples = [];
let fxRunning = false;

// ---------- canvas ----------
function resize() {
  const dpr = window.devicePixelRatio || 1;
  for (const k of Object.keys(layers)) {
    layers[k].width = Math.round(innerWidth * dpr);
    layers[k].height = Math.round(innerHeight * dpr);
    ctx[k].setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  renderInk();
  renderLive();
  kickFx();
}
addEventListener('resize', resize);

const width = (s) => (s.type === 'highlighter' ? SIZES[s.size] * 4 : SIZES[s.size]);
const fontSize = (size) => 16 + size * 6;
const fontFor = (size) => `600 ${fontSize(size)}px system-ui, -apple-system, "Segoe UI", Ubuntu, sans-serif`;

function strokeSmooth(c, p) {
  if (!p.length) return;
  if (p.length === 1) {
    c.beginPath();
    c.arc(p[0].x, p[0].y, c.lineWidth / 2, 0, Math.PI * 2);
    c.fill();
    return;
  }
  c.beginPath();
  c.moveTo(p[0].x, p[0].y);
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i].x + p[i + 1].x) / 2;
    const my = (p[i].y + p[i + 1].y) / 2;
    c.quadraticCurveTo(p[i].x, p[i].y, mx, my);
  }
  c.lineTo(p[p.length - 1].x, p[p.length - 1].y);
  c.stroke();
}

const arrowPoints = (s) => (s.straight ? [s.points[0], s.b] : s.points);

function pathLength(p) {
  let len = 0;
  for (let i = 1; i < p.length; i++) len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  return len;
}

function drawShape(c, s) {
  c.save();
  c.strokeStyle = c.fillStyle = COLORS[s.color];
  c.lineWidth = width(s);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (s.type === 'highlighter') c.globalAlpha = 0.35;

  switch (s.type) {
    case 'pen':
    case 'highlighter':
      strokeSmooth(c, s.points);
      break;
    case 'line':
      c.beginPath();
      c.moveTo(s.a.x, s.a.y);
      c.lineTo(s.b.x, s.b.y);
      c.stroke();
      break;
    case 'arrow': {
      // Freehand arrow: follows the stroke, arrowhead at the end (Shift = straight).
      const pts = arrowPoints(s);
      if (pts.length < 2) break;
      const tip = pts[pts.length - 1];
      const head = Math.max(14, c.lineWidth * 4);
      // Aim the head along the last `head` pixels of the stroke, not the last jittery segment.
      let iBack = 0;
      for (let i = pts.length - 2; i >= 0; i--) {
        if (Math.hypot(tip.x - pts[i].x, tip.y - pts[i].y) >= head) {
          iBack = i;
          break;
        }
      }
      const back = pts[iBack];
      const ang = Math.atan2(tip.y - back.y, tip.x - back.x);
      const h = Math.min(head, Math.hypot(tip.x - back.x, tip.y - back.y));
      if (h < 1) break;
      const neck = { x: tip.x - Math.cos(ang) * h * 0.7, y: tip.y - Math.sin(ang) * h * 0.7 };
      strokeSmooth(c, [...pts.slice(0, iBack + 1), neck]);
      c.beginPath();
      c.moveTo(tip.x, tip.y);
      c.lineTo(tip.x - h * Math.cos(ang - Math.PI / 7), tip.y - h * Math.sin(ang - Math.PI / 7));
      c.lineTo(tip.x - h * Math.cos(ang + Math.PI / 7), tip.y - h * Math.sin(ang + Math.PI / 7));
      c.closePath();
      c.fill();
      break;
    }
    case 'rect':
      c.strokeRect(
        Math.min(s.a.x, s.b.x), Math.min(s.a.y, s.b.y),
        Math.abs(s.b.x - s.a.x), Math.abs(s.b.y - s.a.y),
      );
      break;
    case 'ellipse':
      c.beginPath();
      c.ellipse(
        (s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2,
        Math.abs(s.b.x - s.a.x) / 2, Math.abs(s.b.y - s.a.y) / 2,
        0, 0, Math.PI * 2,
      );
      c.stroke();
      break;
    case 'text': {
      c.font = fontFor(s.size);
      c.textBaseline = 'top';
      const lh = fontSize(s.size) * 1.2;
      s.text.split('\n').forEach((line, i) => c.fillText(line, s.x, s.y + i * lh));
      break;
    }
  }
  c.restore();
}

function renderInk() {
  ctx.ink.clearRect(0, 0, innerWidth, innerHeight);
  for (const s of shapes) drawShape(ctx.ink, s);
}

function renderLive() {
  ctx.live.clearRect(0, 0, innerWidth, innerHeight);
  if (current) drawShape(ctx.live, current);
}

// ---------- effects: flashlight + click ripples ----------
function kickFx() {
  if (!fxRunning) {
    fxRunning = true;
    requestAnimationFrame(fxFrame);
  }
}

function fxFrame(now) {
  const c = ctx.fx;
  c.clearRect(0, 0, innerWidth, innerHeight);

  if (mode.flashlight) {
    c.fillStyle = 'rgba(0,0,0,0.72)';
    c.fillRect(0, 0, innerWidth, innerHeight);
    if (cursor.inside) {
      const r = mode.radius;
      const g = c.createRadialGradient(cursor.x, cursor.y, r * 0.8, cursor.x, cursor.y, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalCompositeOperation = 'destination-out';
      c.fillStyle = g;
      c.beginPath();
      c.arc(cursor.x, cursor.y, r, 0, Math.PI * 2);
      c.fill();
      c.globalCompositeOperation = 'source-over';
    }
  }

  for (let i = ripples.length - 1; i >= 0; i--) {
    const rp = ripples[i];
    const t = (now - rp.start) / 500;
    if (t >= 1) {
      ripples.splice(i, 1);
      continue;
    }
    const color = rp.button === 2 ? '10,132,255' : '255,204,0';
    c.beginPath();
    c.arc(rp.x, rp.y, 10 + t * 34, 0, Math.PI * 2);
    c.strokeStyle = `rgba(${color},${1 - t})`;
    c.lineWidth = 3;
    c.stroke();
    c.beginPath();
    c.arc(rp.x, rp.y, 14, 0, Math.PI * 2);
    c.fillStyle = `rgba(${color},${0.35 * (1 - t)})`;
    c.fill();
  }

  if (mode.flashlight || ripples.length) requestAnimationFrame(fxFrame);
  else {
    c.clearRect(0, 0, innerWidth, innerHeight);
    fxRunning = false;
  }
}

// ---------- toast + help ----------
let toastTimer;
function toast(html) {
  toastEl.innerHTML = html;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1400);
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
}

function toolToast() {
  const extra = tool.tool === 'text' ? `text size ${tool.size + 1}` : `width ${tool.size + 1}`;
  toast(`${TOOL_NAMES[tool.tool]} · <span class="swatch"></span>${COLOR_NAMES[tool.color]} · ${extra}`);
  // color is set via CSSOM (the CSP blocks inline style attributes)
  toastEl.querySelector('.swatch').style.background = COLORS[tool.color];
}

function keyLabel(accel) {
  if (!accel) return '—';
  const mac = mode.platform === 'darwin';
  return accel
    .replace(/Alt|Option/g, mac ? '⌥' : 'Alt')
    .replace(/Shift/g, mac ? '⇧' : 'Shift')
    .replace(/CommandOrControl|CmdOrCtrl/g, mac ? '⌘' : 'Ctrl')
    .replace(/Control|Ctrl/g, mac ? '⌃' : 'Ctrl')
    .replace(/Up/g, '↑').replace(/Down/g, '↓')
    .split('+').join(mac ? '' : '+');
}

function renderHelp() {
  const s = mode.shortcuts;
  const mod = mode.platform === 'darwin' ? '⌘' : 'Ctrl';
  const row = (k, d) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(d)}</td></tr>`;
  helpEl.innerHTML = `
    <h3>Anywhere</h3><table>
      ${row(keyLabel(s.toggleDraw), 'Toggle draw mode (keeps drawings)')}
      ${row(keyLabel(s.flashlight), 'Flashlight')}
      ${row(`${keyLabel(s.flashlightBigger)} / ${keyLabel(s.flashlightSmaller)}`, 'Flashlight bigger / smaller')}
      ${row(keyLabel(s.clickHighlight), 'Highlight clicks')}
      ${row(keyLabel(s.clear), 'Clear everything')}
      ${row(keyLabel(s.timer), 'Timer: start / pause / resume')}
      ${row(`${keyLabel(s.timerPlus)} / ${keyLabel(s.timerMinus)}`, 'Timer +1 / −1 minute (0 = stopwatch)')}
      ${row(keyLabel(s.timerReset), 'Hide and reset the timer')}
      ${row(keyLabel(s.screenshot), 'Screenshot with drawings (Desktop + clipboard)')}
      ${row(keyLabel(s.quit), 'Quit')}
    </table>
    <h3>In draw mode</h3><table>
      ${row('P  H  A  L  R  O  T', 'Pen, Highlighter, Arrow (freehand), Line, Rectangle, Ellipse, Text')}
      ${row('1 – 7', COLOR_NAMES.join(', '))}
      ${row('[  ]', 'Stroke width / text size')}
      ${row('Shift + drag', 'Straight at 45° / square / circle')}
      ${row(`${mod}+Z  /  ${mod}+Shift+Z`, 'Undo / redo')}
      ${row('Backspace', 'Clear everything')}
      ${row('Esc', 'Exit draw mode and clear')}
      ${row('W  /  K', 'Whiteboard / blackboard (press again for the screen)')}
      ${row('?', 'Show / hide this help')}
    </table>`;
}

// ---------- state ----------
function setTool(patch, announce = true) {
  tool = { ...tool, ...patch };
  document.body.classList.toggle('tool-text', tool.tool === 'text');
  if (editing) styleTextBox();
  window.ink.send('tool', tool);
  if (announce) toolToast();
}

const PAGE_NAMES = { screen: 'Screen', white: 'Whiteboard', black: 'Blackboard' };

function switchPage(name) {
  if (name === page) name = 'screen';
  commitText();
  endStroke();
  pages[page] = { shapes, redo: redoStack };
  page = name;
  ({ shapes, redo: redoStack } = pages[page]);
  document.body.classList.toggle('board-white', page === 'white');
  document.body.classList.toggle('board-black', page === 'black');
  // Avoid drawing white on white / black on black.
  if (page === 'white' && tool.color === 5) setTool({ color: 6 }, false);
  if (page === 'black' && tool.color === 6) setTool({ color: 5 }, false);
  renderInk();
  toast(PAGE_NAMES[page]);
}

function clearAll() {
  commitText(false);
  shapes = [];
  redoStack = [];
  current = null;
  renderInk();
  renderLive();
}

function undo() {
  if (!shapes.length) return;
  redoStack.push(shapes.pop());
  renderInk();
}

function redo() {
  if (!redoStack.length) return;
  shapes.push(redoStack.pop());
  renderInk();
}

// ---------- text ----------
function styleTextBox() {
  textBox.style.color = COLORS[tool.color];
  textBox.style.caretColor = COLORS[tool.color];
  textBox.style.font = fontFor(tool.size);
  textBox.style.lineHeight = '1.2';
  autoSizeText();
}

function autoSizeText() {
  textBox.style.width = '0px';
  textBox.style.height = '0px';
  textBox.style.width = `${textBox.scrollWidth + 4}px`;
  textBox.style.height = `${textBox.scrollHeight}px`;
}

function startText(x, y) {
  editing = { x, y };
  textBox.value = '';
  textBox.style.left = `${x}px`;
  textBox.style.top = `${y}px`;
  textBox.hidden = false;
  styleTextBox();
  setTimeout(() => textBox.focus(), 0);
}

function commitText(keep = true) {
  if (!editing) return;
  const text = textBox.value.replace(/\s+$/, '');
  if (keep && text) {
    shapes.push({ type: 'text', x: editing.x, y: editing.y, text, color: tool.color, size: tool.size });
    redoStack = [];
    renderInk();
  }
  editing = null;
  textBox.hidden = true;
  textBox.value = '';
}

textBox.addEventListener('input', autoSizeText);
textBox.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    commitText();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    commitText(false);
  }
});
textBox.addEventListener('blur', () => commitText());

// ---------- mouse ----------
function snap(a, b, shapeType) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (shapeType === 'rect' || shapeType === 'ellipse') {
    const d = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: a.x + Math.sign(dx || 1) * d, y: a.y + Math.sign(dy || 1) * d };
  }
  const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const len = Math.hypot(dx, dy);
  return { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len };
}

layers.live.addEventListener('pointerdown', (e) => {
  if (!mode.drawing || e.button !== 0) return;
  helpEl.hidden = true;
  const p = { x: e.clientX, y: e.clientY };
  if (editing) {
    commitText();
    if (tool.tool === 'text') return;
  }
  if (tool.tool === 'text') {
    startText(p.x, p.y);
    return;
  }
  layers.live.setPointerCapture(e.pointerId);
  current = ['pen', 'highlighter', 'arrow'].includes(tool.tool)
    ? { type: tool.tool, color: tool.color, size: tool.size, points: [p] }
    : { type: tool.tool, color: tool.color, size: tool.size, a: p, b: p };
  renderLive();
});

layers.live.addEventListener('pointermove', (e) => {
  if (!current) return;
  const p = { x: e.clientX, y: e.clientY };
  if (current.type === 'arrow' && e.shiftKey) {
    current.straight = true;
    current.b = snap(current.points[0], p, 'arrow');
  } else if (current.points) {
    current.straight = false;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events) current.points.push({ x: ev.clientX, y: ev.clientY });
  } else {
    current.b = e.shiftKey ? snap(current.a, p, current.type) : p;
  }
  renderLive();
});

function endStroke() {
  if (!current) return;
  const s = current;
  current = null;
  const tiny = s.type === 'arrow'
    ? pathLength(arrowPoints(s)) < 6
    : s.a && Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) < 3;
  if (!tiny) {
    shapes.push(s);
    redoStack = [];
    renderInk();
  }
  renderLive();
}
layers.live.addEventListener('pointerup', endStroke);
layers.live.addEventListener('pointercancel', endStroke);
layers.live.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- keyboard (the window only gets keys in draw mode) ----------
addEventListener('keydown', (e) => {
  if (!mode.drawing || editing) return;
  const k = e.key.toLowerCase();
  const mod = e.metaKey || e.ctrlKey;

  if (e.key === 'Escape') {
    if (!helpEl.hidden) helpEl.hidden = true;
    else window.ink.send('exit-draw');
  } else if (mod && k === 'z') {
    e.shiftKey ? redo() : undo();
  } else if (mod && k === 'y') {
    redo();
  } else if (mod || e.altKey) {
    return;
  } else if (k === 'w') {
    switchPage('white');
  } else if (k === 'k') {
    switchPage('black');
  } else if (TOOL_KEYS[k]) {
    setTool({ tool: TOOL_KEYS[k] });
  } else if (/^[1-7]$/.test(e.key)) {
    setTool({ color: Number(e.key) - 1 });
  } else if (e.key === ']' || e.key === '=' || e.key === '+') {
    setTool({ size: Math.min(SIZES.length - 1, tool.size + 1) });
  } else if (e.key === '[' || e.key === '-') {
    setTool({ size: Math.max(0, tool.size - 1) });
  } else if (e.key === 'Backspace' || e.key === 'Delete') {
    window.ink.send('clear-all');
  } else if (e.key === '?' || e.key === '/') {
    renderHelp();
    helpEl.hidden = !helpEl.hidden;
  } else {
    return;
  }
  e.preventDefault();
});

// ---------- messages from the main process ----------
window.ink.on('state', (s) => {
  const wasFlash = mode.flashlight;
  mode = s;
  renderTimer();
  tool = s.tool || tool;
  document.body.classList.toggle('drawing', s.drawing);
  document.body.classList.toggle('tool-text', tool.tool === 'text');
  if (!s.drawing) {
    commitText();
    endStroke();
    helpEl.hidden = true;
  }
  if (s.flashlight !== wasFlash || s.flashlight) kickFx();
});

window.ink.on('cursor', (c) => {
  cursor = c;
});

window.ink.on('click', (c) => {
  ripples.push({ ...c, start: performance.now() });
  kickFx();
});

window.ink.on('tool', (t) => {
  tool = t;
  document.body.classList.toggle('tool-text', tool.tool === 'text');
});

window.ink.on('clear', (d) => {
  clearAll();
  if (d && d.all) {
    for (const p of Object.values(pages)) {
      p.shapes = [];
      p.redo = [];
    }
    if (page !== 'screen') switchPage('screen');
  }
});

window.ink.on('display', (id) => {
  myDisplayId = id;
  renderTimer();
});

// ---------- timer ----------
const timerEl = $('timer');
let timerTick = null;

function fmt(ms) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

function renderTimer() {
  const t = mode.timer;
  const show = !!(t && t.visible && t.displayId === myDisplayId);
  timerEl.hidden = !show;
  if (!show) {
    clearInterval(timerTick);
    timerTick = null;
    return;
  }
  if (!timerTick) timerTick = setInterval(renderTimer, 200);
  const elapsed = t.elapsedBefore + (t.running ? Date.now() - t.startedAt : 0);
  let text;
  let state = '';
  if (t.durationMs > 0) {
    const left = t.durationMs - elapsed;
    if (left > 0) {
      text = fmt(left + 999); // round up: shows 5:00 right after starting
      if (left <= 10000) state = 'warn';
    } else {
      text = `+${fmt(-left)}`;
      state = 'over';
    }
  } else {
    text = fmt(elapsed);
  }
  timerEl.textContent = text;
  timerEl.className = [state, t.running ? '' : 'paused'].filter(Boolean).join(' ');
}
window.ink.on('toast', (t) => toast(esc(t)));

window.ink.on('capture', (phase) => {
  if (phase === 'before') {
    // hide instantly (skip the fade) so they don't end up in the screenshot
    toastEl.style.transition = 'none';
    toastEl.classList.remove('show');
    void toastEl.offsetWidth;
    toastEl.style.transition = '';
    helpEl.hidden = true;
  } else if (phase === 'flash') {
    const f = $('flash');
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
  }
});

resize();
