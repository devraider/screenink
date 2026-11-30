# ScreenInk

Draw on your screen with no toolbar. Everything works through keyboard shortcuts, and they are the same on macOS, Windows and Linux.

- Freehand pen, highlighter, freehand arrow (it follows your stroke and gets an arrowhead at the end), line, rectangle, ellipse and text
- Flashlight / spotlight that follows the cursor
- Click highlighting (a ripple on every mouse click)
- Whiteboard and blackboard, each with its own drawings
- On-screen countdown timer / stopwatch
- Screenshot of the screen with your drawings (saved as PNG and copied to the clipboard)
- Multi-monitor support
- No Dock or taskbar icon. It runs quietly in the background

## Install

Download the latest build from [Releases](https://github.com/devraider/screenink/releases):
the `.dmg` for macOS (arm64 = Apple Silicon, x64 = Intel) or the `.exe` installer for Windows.

The builds are not signed with an Apple or Microsoft certificate yet:

- **macOS:** drag ScreenInk to Applications, then run `xattr -dr com.apple.quarantine /Applications/ScreenInk.app` once (or right-click → Open).
- **Windows:** if SmartScreen appears, click *More info* → *Run anyway*.

## Releasing

Push a tag such as `v1.0.0` (or `v1.0.0-rc.2` for a pre-release). GitHub Actions builds the macOS and Windows installers and attaches them to a GitHub release.

## Run / build

```sh
npm install
npm start            # run from source
npm run dist:mac     # macOS .dmg
npm run dist:win     # Windows installer (.exe)
npm run dist:linux   # Linux AppImage
```

Build each platform on that platform for best results.

## Global shortcuts

⌥ is Option on macOS and Alt on Windows/Linux.

| Shortcut | Action |
|---|---|
| ⌥⇧D | Toggle draw mode (drawings stay on screen) |
| ⌥⇧F | Toggle flashlight |
| ⌥⇧↑ / ⌥⇧↓ | Flashlight bigger / smaller (only while the flashlight is on) |
| ⌥⇧C | Toggle click highlighting |
| ⌥⇧X | Clear everything |
| ⌥⇧T | Timer: start / pause / resume |
| ⌥⇧→ / ⌥⇧← | Timer +1 / −1 minute (only while the timer is visible; 0 = stopwatch) |
| ⌥⇧Y | Hide and reset the timer |
| ⌥⇧S | Screenshot of the current screen, drawings included. Saved to the Desktop and copied to the clipboard |
| ⌥⇧Q | Quit |

You can change these in `config.json`:

- macOS: `~/Library/Application Support/ScreenInk/config.json`
- Windows: `%APPDATA%\ScreenInk\config.json`
- Linux: `~/.config/ScreenInk/config.json`

`timerMinutes` sets the default countdown length (`0` gives a stopwatch). `screenshotDir` sets where screenshots are saved (default: Desktop). Shortcut values use [Electron accelerator syntax](https://www.electronjs.org/docs/latest/api/accelerator), e.g. `"toggleDraw": "Alt+Shift+D"`. Restart the app after editing. A bare modifier, such as Option alone, can't be used as a shortcut.

## In draw mode

| Key | Action |
|---|---|
| P | Pen |
| H | Highlighter |
| A | Arrow: draw freely and the arrowhead appears at the end (hold Shift for a straight arrow) |
| L | Line |
| R | Rectangle |
| O | Ellipse |
| T | Text: click to place, Enter to finish, Shift+Enter for a new line |
| W / K | Whiteboard / blackboard (press again to return to the screen; each keeps its own drawings) |
| 1–7 | Red, Yellow, Green, Blue, Purple, White, Black |
| `[` `]` | Stroke width / text size |
| Shift + drag | Straight at 45° / square / circle |
| ⌘Z / Ctrl+Z | Undo (add Shift to redo) |
| Backspace | Clear everything |
| Esc | Exit draw mode and clear |
| ? | Show / hide the shortcut cheat sheet |

## Platform notes

- **macOS:** screenshots need the *Screen Recording* permission. Click highlighting needs the *Accessibility* permission (System Settings → Privacy & Security → Accessibility → add ScreenInk). Grant it again after installing a new build.
- **Windows:** works out of the box.
- **Linux:** a compositing window manager is required for transparency. On Wayland the app runs through XWayland. Set `SCREENINK_WAYLAND=1` to try native Wayland, but global shortcuts may not work there.
