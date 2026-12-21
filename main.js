// ScreenInk — on-screen drawing overlay with no toolbar, shortcuts only.
// Same shortcuts on macOS (⌥ = Option), Windows and Linux (Alt).
const {
  app, BrowserWindow, globalShortcut, screen, ipcMain,
  desktopCapturer, clipboard, systemPreferences, shell,
} = require('electron');
const path = require('path');
const fs = require('fs');

if (process.platform === 'linux') {
  // Transparent windows and global shortcuts only work reliably on X11/XWayland.
  app.commandLine.appendSwitch('enable-transparent-visuals');
  if (!process.env.SCREENINK_WAYLAND) app.commandLine.appendSwitch('ozone-platform', 'x11');
}

// macOS 15+ ignores global hotkeys whose only modifiers are Option / Option+Shift,
// so the Mac uses Control+Option (⌃⌥), which no system or common app shortcut uses.
// Windows/Linux use Alt+Shift. Any of these can be overridden in config.json.
const MOD = process.platform === 'darwin' ? 'Control+Alt' : 'Alt+Shift';
const DEFAULT_SHORTCUTS = {
  toggleDraw: `${MOD}+D`,
  flashlight: `${MOD}+F`,
  clickHighlight: `${MOD}+C`,
  clear: `${MOD}+X`,
  flashlightBigger: `${MOD}+Up`,
  flashlightSmaller: `${MOD}+Down`,
  timer: `${MOD}+T`,
  timerPlus: `${MOD}+Right`,
  timerMinus: `${MOD}+Left`,
  timerReset: `${MOD}+Y`,
  timerStop: 'Escape',
  screenshot: `${MOD}+S`,
  quit: `${MOD}+Q`,
};

function loadConfig() {
  const file = path.join(app.getPath('userData'), 'config.json');
  let user = {};
  try {
    user = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        // Only overrides go in here; defaults stay in code so they can change between versions.
        fs.writeFileSync(file, JSON.stringify({ shortcuts: {}, timerMinutes: 5 }, null, 2));
      } catch {}
    } else {
      console.error(`config.json invalid (${file}): ${e.message}`);
    }
  }
  const minutes = Number(user.timerMinutes);
  return {
    file,
    shortcuts: { ...DEFAULT_SHORTCUTS, ...(user.shortcuts || {}) },
    timerMinutes: Number.isFinite(minutes) && minutes >= 0 ? minutes : 5,
    screenshotDir: typeof user.screenshotDir === 'string' && user.screenshotDir ? user.screenshotDir : null,
  };
}

const DEBUG = !!process.env.SCREENINK_DEBUG;
let config;
const state = {
  drawing: false,
  flashlight: false,
  clicks: false,
  radius: 140,
  tool: { tool: 'pen', color: 0, size: 2 },
  // Countdown (durationMs > 0) or stopwatch (durationMs = 0). Times are wall-clock ms.
  timer: { visible: false, running: false, durationMs: 0, startedAt: 0, elapsedBefore: 0, displayId: null },
};
const overlays = new Map(); // display.id -> { win, display }
let cursorTimer = null;
let lastCursor = null;
let uIOhook = null;

const inside = (p, b) => p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;

function overlayAt(p) {
  for (const o of overlays.values()) if (inside(p, o.display.bounds)) return o;
  return null;
}

function publicState() {
  return {
    drawing: state.drawing,
    flashlight: state.flashlight,
    clicks: state.clicks,
    radius: state.radius,
    tool: state.tool,
    timer: state.timer,
    shortcuts: config.shortcuts,
    platform: process.platform,
  };
}

function send(win, channel, data) {
  if (!win.isDestroyed()) win.webContents.send(channel, data);
}

function broadcast(channel, data, except) {
  for (const { win } of overlays.values()) if (win !== except) send(win, channel, data);
  if (channel === 'state') refreshContextualShortcuts();
}

function toast(text) {
  const p = screen.getCursorScreenPoint();
  const o = overlayAt(p) || overlays.values().next().value;
  if (o) send(o.win, 'toast', text);
}

function createOverlay(display) {
  const win = new BrowserWindow({
    ...display.bounds,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: false,
    show: false,
    alwaysOnTop: true,
    enableLargerThanScreen: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true);
  win.loadFile(path.join(__dirname, 'overlay.html'));
  win.once('ready-to-show', () => {
    win.setBounds(display.bounds);
    win.showInactive();
    send(win, 'display', display.id);
    send(win, 'state', publicState());
  });
  overlays.set(display.id, { win, display });
}

function syncDisplays() {
  const displays = screen.getAllDisplays();
  const ids = new Set(displays.map((d) => d.id));
  for (const [id, o] of overlays) {
    if (!ids.has(id)) {
      o.win.destroy();
      overlays.delete(id);
    }
  }
  for (const d of displays) {
    const o = overlays.get(d.id);
    if (!o) createOverlay(d);
    else {
      o.display = d;
      o.win.setBounds(d.bounds);
    }
  }
}

function setDrawing(on) {
  state.drawing = on;
  for (const { win } of overlays.values()) {
    win.setFocusable(on);
    win.setIgnoreMouseEvents(!on);
    win.setAlwaysOnTop(true, 'screen-saver');
    if (!on) win.blur();
  }
  if (on) {
    const o = overlayAt(screen.getCursorScreenPoint());
    if (process.platform === 'darwin') app.focus({ steal: true });
    o?.win.focus();
  }
  if (DEBUG) {
    for (const { win, display } of overlays.values()) {
      console.log(`[draw=${on}] display ${display.id} visible=${win.isVisible()} focused=${win.isFocused()} bounds=${JSON.stringify(win.getBounds())}`);
    }
  }
  broadcast('state', publicState());
  if (on) toast('Draw mode — ? for help · Esc to exit');
}

function sendCursor() {
  const p = screen.getCursorScreenPoint();
  if (lastCursor && p.x === lastCursor.x && p.y === lastCursor.y) return;
  lastCursor = p;
  for (const { win, display } of overlays.values()) {
    const b = display.bounds;
    send(win, 'cursor', { x: p.x - b.x, y: p.y - b.y, inside: inside(p, b) });
  }
}

function updateCursorPolling() {
  if (state.flashlight && !cursorTimer) {
    lastCursor = null;
    sendCursor();
    cursorTimer = setInterval(sendCursor, 16);
  } else if (!state.flashlight && cursorTimer) {
    clearInterval(cursorTimer);
    cursorTimer = null;
  }
}

function startClickHook() {
  try {
    ({ uIOhook } = require('uiohook-napi'));
    uIOhook.on('mousedown', (e) => {
      if (!state.clicks || state.drawing) return;
      // Electron's cursor position uses the same units as windows (DIP) on every OS.
      const p = screen.getCursorScreenPoint();
      const o = overlayAt(p);
      if (o) {
        const b = o.display.bounds;
        send(o.win, 'click', { x: p.x - b.x, y: p.y - b.y, button: e.button });
      }
    });
    uIOhook.start();
    return true;
  } catch (e) {
    console.warn('Click highlighting unavailable:', e.message);
    uIOhook = null;
    return false;
  }
}

const actions = {
  toggleDraw: () => setDrawing(!state.drawing),
  flashlight: () => {
    state.flashlight = !state.flashlight;
    updateCursorPolling();
    broadcast('state', publicState());
  },
  clickHighlight: () => {
    if (!uIOhook && !startClickHook()) {
      toast('Click highlight unavailable — grant Accessibility permission');
      return;
    }
    state.clicks = !state.clicks;
    broadcast('state', publicState());
    toast(state.clicks ? 'Click highlight: on' : 'Click highlight: off');
  },
  clear: () => broadcast('clear'),
  flashlightBigger: () => {
    state.radius = Math.min(600, state.radius + 20);
    broadcast('state', publicState());
  },
  flashlightSmaller: () => {
    state.radius = Math.max(40, state.radius - 20);
    broadcast('state', publicState());
  },
  timer: () => {
    const t = state.timer;
    if (!t.visible) {
      showTimer();
      t.running = true;
      t.startedAt = Date.now();
    } else if (t.running) {
      t.elapsedBefore += Date.now() - t.startedAt;
      t.running = false;
    } else {
      t.running = true;
      t.startedAt = Date.now();
    }
    broadcast('state', publicState());
  },
  timerPlus: () => adjustTimer(+60000),
  timerMinus: () => adjustTimer(-60000),
  timerReset: () => {
    resetTimer();
    broadcast('state', publicState());
  },
  timerStop: () => actions.timerReset(),
  screenshot: () => takeScreenshot(),
  quit: () => app.quit(),
};

const pad = (n) => String(n).padStart(2, '0');
function stamp(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} at ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;
}

let capturing = false;
// Captures the display under the cursor, overlay included (drawings, board, timer),
// saves a PNG and copies it to the clipboard.
async function takeScreenshot() {
  if (capturing) return;
  if (process.platform === 'darwin') {
    const status = systemPreferences.getMediaAccessStatus('screen');
    if (status === 'denied' || status === 'restricted') {
      toast('Screenshot needs Screen Recording permission — add ScreenInk in System Settings');
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
      return;
    }
  }
  const o = overlayAt(screen.getCursorScreenPoint()) || overlays.values().next().value;
  if (!o) return;
  capturing = true;
  const d = o.display;
  try {
    broadcast('capture', 'before'); // hide toast / help so they are not in the picture
    await new Promise((r) => setTimeout(r, 150));
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: {
        width: Math.round(d.size.width * d.scaleFactor),
        height: Math.round(d.size.height * d.scaleFactor),
      },
    });
    const index = screen.getAllDisplays().findIndex((x) => x.id === d.id);
    const src = sources.find((s) => s.display_id === String(d.id)) || sources[index] || sources[0];
    if (!src || src.thumbnail.isEmpty()) throw new Error('no image returned for this screen');
    const dir = config.screenshotDir || app.getPath('desktop');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `ScreenInk ${stamp()}.png`);
    fs.writeFileSync(file, src.thumbnail.toPNG());
    clipboard.writeImage(src.thumbnail);
    send(o.win, 'capture', 'flash');
    toast(`Screenshot saved (${path.basename(dir)}) and copied`);
  } catch (e) {
    console.error('Screenshot failed:', e);
    toast(`Screenshot failed: ${e.message}`);
  } finally {
    capturing = false;
  }
}

function resetTimer() {
  Object.assign(state.timer, { visible: false, running: false, elapsedBefore: 0 });
  state.timer.durationMs = config.timerMinutes * 60000;
}

function showTimer() {
  const t = state.timer;
  const o = overlayAt(screen.getCursorScreenPoint()) || overlays.values().next().value;
  Object.assign(t, { visible: true, running: false, elapsedBefore: 0, displayId: o?.display.id ?? null });
}

// Timer +/- one minute of *remaining* time (shows the timer paused if it was hidden).
// Minus stops at 0:00 (time's up); before the timer has started, going below one minute gives a stopwatch.
// Plus on a stopwatch, or once time is up, starts a fresh minute from now.
function adjustTimer(deltaMs) {
  const t = state.timer;
  if (!t.visible) showTimer();
  const elapsed = t.elapsedBefore + (t.running ? Date.now() - t.startedAt : 0);
  const remaining = t.durationMs - elapsed;
  if (deltaMs > 0) {
    t.durationMs = (t.durationMs === 0 || remaining < 0 ? elapsed : t.durationMs) + deltaMs;
  } else if (t.durationMs > 0) {
    if (remaining > -deltaMs) t.durationMs += deltaMs;
    else t.durationMs = elapsed === 0 ? 0 : elapsed;
  }
  t.durationMs = Math.min(elapsed + 180 * 60000, t.durationMs);
  broadcast('state', publicState());
}

// Modifier + arrows can clash with text selection in other apps, so these are only grabbed while the
// flashlight / timer they adjust is actually on screen.
const CONTEXTUAL = {
  flashlightBigger: () => state.flashlight,
  flashlightSmaller: () => state.flashlight,
  timerPlus: () => state.timer.visible,
  timerMinus: () => state.timer.visible,
  // Esc is only grabbed while the timer is on screen outside draw mode (in draw mode the overlay handles it).
  timerStop: () => state.timer.visible && !state.drawing,
};

function refreshContextualShortcuts() {
  for (const [name, active] of Object.entries(CONTEXTUAL)) {
    const accel = config.shortcuts[name];
    if (!accel) continue;
    try {
      const has = globalShortcut.isRegistered(accel);
      if (active() && !has) globalShortcut.register(accel, actions[name]);
      else if (!active() && has) globalShortcut.unregister(accel);
    } catch {}
  }
}

function registerShortcuts() {
  const failed = [];
  for (const [name, accel] of Object.entries(config.shortcuts)) {
    if (!actions[name] || !accel || CONTEXTUAL[name]) continue;
    let ok = false;
    try {
      ok = globalShortcut.register(accel, () => {
        if (DEBUG) console.log(`[shortcut] ${accel} -> ${name}`);
        actions[name]();
      });
    } catch {}
    if (!ok) failed.push(accel);
  }
  if (failed.length) {
    console.warn('Shortcuts taken by other apps:', failed.join(', '));
    setTimeout(() => toast(`Shortcuts unavailable: ${failed.join(', ')}`), 800);
  }
}

ipcMain.on('exit-draw', () => {
  resetTimer();
  setDrawing(false);
  broadcast('clear', { all: true });
});
ipcMain.on('clear-all', () => broadcast('clear'));
ipcMain.on('tool', (e, tool) => {
  state.tool = tool;
  const sender = BrowserWindow.fromWebContents(e.sender);
  broadcast('tool', tool, sender);
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(() => {
    if (process.platform === 'darwin') app.dock?.hide();
    config = loadConfig();
    state.timer.durationMs = config.timerMinutes * 60000;
    syncDisplays();
    screen.on('display-added', syncDisplays);
    screen.on('display-removed', syncDisplays);
    screen.on('display-metrics-changed', syncDisplays);
    registerShortcuts();
    console.log(`ScreenInk running. Config: ${config.file}`);
    setTimeout(() => toast(`ScreenInk running — ${config.shortcuts.toggleDraw} to draw`), 600);
  });

  app.on('window-all-closed', () => {}); // keep running in the background
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    try { uIOhook?.stop(); } catch {}
  });
}
