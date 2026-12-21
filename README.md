# ScreenInk

Draw on your screen with no toolbar. Everything works through keyboard shortcuts, and they are the same on macOS, Windows and Linux.

- Move anything you drew by dragging it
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

| macOS | Windows / Linux | Action |
|---|---|---|
| ⌃⌥D | Alt+Shift+D | Toggle draw mode (drawings stay on screen) |
| ⌃⌥F | Alt+Shift+F | Toggle flashlight |
| ⌃⌥↑ / ⌃⌥↓ | Alt+Shift+Up / Down | Flashlight bigger / smaller (only while the flashlight is on) |
| ⌃⌥C | Alt+Shift+C | Toggle click highlighting |
| ⌃⌥X | Alt+Shift+X | Clear everything |
| ⌃⌥T | Alt+Shift+T | Timer: start / pause / resume |
| ⌃⌥→ / ⌃⌥← | Alt+Shift+Right / Left | Timer +1 / −1 minute of remaining time (only while the timer is visible; −1 stops at 0:00, and before starting it goes down to a stopwatch) |
| ⌃⌥Y | Alt+Shift+Y | Hide and reset the timer |
| Esc | Esc | Stop and hide the timer (only while the timer is visible) |
| ⌃⌥S | Alt+Shift+S | Screenshot of the current screen, drawings included. Saved to the Desktop and copied to the clipboard |
| ⌃⌥Q | Alt+Shift+Q | Quit |

On macOS the shortcuts use Control+Option because macOS 15 and later ignore global shortcuts whose only modifiers are Option or Option+Shift, and Control+Option does not clash with macOS or common app shortcuts. While ScreenInk runs, its shortcuts are taken over system-wide, so remap any that clash with apps you use in `config.json`.

You can override any of these in `config.json` under `"shortcuts"`, using the action names `toggleDraw`, `flashlight`, `flashlightBigger`, `flashlightSmaller`, `clickHighlight`, `clear`, `timer`, `timerPlus`, `timerMinus`, `timerReset`, `timerStop`, `screenshot` and `quit`. The file is at:

- macOS: `~/Library/Application Support/ScreenInk/config.json`
- Windows: `%APPDATA%\ScreenInk\config.json`
- Linux: `~/.config/ScreenInk/config.json`

`timerMinutes` sets the default countdown length (`0` gives a stopwatch). `screenshotDir` sets where screenshots are saved (default: Desktop). Shortcut values use [Electron accelerator syntax](https://www.electronjs.org/docs/latest/api/accelerator), e.g. `"toggleDraw": "Control+Alt+D"`. Restart the app after editing. A bare modifier, such as Option alone, can't be used as a shortcut.

## In draw mode

| Key | Action |
|---|---|
| P | Pen |
| H | Highlighter |
| A | Arrow: draw freely and the arrowhead appears at the end (hold Shift for a straight arrow) |
| L | Line |
| R | Rectangle |
| O | Ellipse |
| V | Move: hover a drawing (the cursor turns into a hand) and drag it somewhere else. Moves can be undone too |
| T | Text: click to place (click inside a rectangle or ellipse to write in it), Enter or Esc to finish, Shift+Enter for a new line. While typing, letter keys go into the text, so finish it before switching tools |
| W / K | Whiteboard / blackboard (press again to return to the screen; each keeps its own drawings) |
| 1–7 | Red, Yellow, Green, Blue, Purple, White, Black |
| `[` `]` | Stroke width / text size |
| Shift + drag | Straight at 45° / square / circle |
| Double-click | Write inside a rectangle or ellipse (centred, moves with the shape; double-click again to edit) |
| ⌘Z / Ctrl+Z | Undo (add Shift to redo) |
| Backspace | Clear everything (can be undone) |
| Esc | Exit draw mode, clear and stop the timer |
| ? | Show / hide the shortcut cheat sheet |

## Platform notes

- **macOS:** screenshots need the *Screen Recording* permission. Click highlighting needs the *Accessibility* permission (System Settings → Privacy & Security → Accessibility → add ScreenInk). Grant it again after installing a new build.
- **Windows:** works out of the box.
- **Linux:** a compositing window manager is required for transparency. On Wayland the app runs through XWayland. Set `SCREENINK_WAYLAND=1` to try native Wayland, but global shortcuts may not work there.

## Code signing policy

Windows builds are being set up for free code signing (not signed yet). Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- Committers and reviewers: [members of this repository](https://github.com/devraider/screenink/graphs/contributors)
- Approvers: [owners](https://github.com/devraider)

Every release is built from this repository's source by GitHub Actions, and each signing request is approved by hand.

## Privacy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. Screenshots are only saved to your own computer and copied to the clipboard.

## License

[MIT](LICENSE)
