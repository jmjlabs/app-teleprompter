# app-teleprompter

Studio broadcast teleprompter and WPM-calibrated script pacing engine built with strict TypeScript and Bun, featuring sub-pixel GPU `translate3d` scroll kinematics, physical beam-splitter X/Y mirroring, camera eye-line focus guides, `[CUE]` chapter jumping, and automated `[PAUSE Ns]` timed beat holds.

Live Demo: `https://jmjlabs.github.io/app-teleprompter/`

---

## System Intention & Functional Specification

The engineering goal of `app-teleprompter` is to replace arbitrary pixel-speed sliders with a **typographically calibrated WPM pacing engine** designed for both direct-to-camera desktop recording and physical 50/50 beam-splitter teleprompter glass:

1. **WPM-Calibrated Scroll Velocity (`px/s`):** Measures actual rendered DOM track height (`maxScrollPx`) and spoken word count (`totalWords`), computing $v = rac{	ext{maxScrollPx}}{(W / 	ext{WPM}) \cdot 60}$ dynamically whenever font size, viewport dimensions, or target WPM (`60–360 WPM`) changes.
2. **Stage Directives (`## [CUE: ...]` & `[PAUSE Ns]` Auto-Holds):** Parses non-spoken camera/slide cue headers (excluded from spoken word-count inflation) into a 1-click jump sidebar and automatically freezes scroll motion for exact timed countdown beats whenever a `[PAUSE 2s]` marker reaches the speaker's eye-line band.
3. **Physical Beam-Splitter Mirroring (`Mirror X` & `Mirror Y`):** Applies hardware-accelerated `scale(-1, 1)` / `scale(1, -1)` viewport transforms so text reflects legibly off angled 45° teleprompter hood glass.
4. **Locked Camera Eye-Line Focus Band:** Anchors a subtle horizontal reading reticle near the upper third (`36%`) of the frame so the presenter's gaze remains aligned with the camera lens rather than drifting top-to-bottom across the monitor.
5. **Pre-Roll Countdown & Wireless Presenter Remote Shortcuts:** Supports configurable `3..2..1` pre-roll countdowns, `Space` play/pause, `ArrowUp`/`ArrowDown` live $\pm 10	ext{ WPM}$ speed nudges, mouse-wheel manual scrubbing, `M` mirror toggle, and `R` instant reset.

---

## Architecture & Data Flow

```text
+-------------------------------------------------------------------------+
|       Broadcast Script (Dialogue + ## [CUE: ...] + [PAUSE 2.5s])        |
+------------------------------------+------------------------------------+
                                     |
                                     v
+-------------------------------------------------------------------------+
|                 Script Parser (src/script-parser.ts)                    |
|  - Separates spoken words from non-spoken cues & timed pause directives |
|  - Computes exact speaking + hold duration: (words / WPM) * 60 + pauses |
+------------------------------------+------------------------------------+
                                     |
                                     v
+-------------------------------------------------------------------------+
|              TeleprompterEngine FSM (src/kinematics.ts)                 |
|  [Status: IDLE -> COUNTDOWN -> SCROLLING <-> BEAT_PAUSE -> FINISHED]    |
|  - Calibrates px/sec velocity from measured DOM maxScrollPx             |
|  - Triggers & re-arms eye-line PauseTriggerAnchor checkpoints           |
+------------------------------------+------------------------------------+
                                     |
                                     v
+-------------------------------------------------------------------------+
|        GPU Sub-Pixel Stage (translate3d + Beam-Splitter scaleX/Y)       |
+-------------------------------------------------------------------------+
```

---

## Module Responsibilities

| Module | Path | Responsibility |
| :--- | :--- | :--- |
| **Types & Contracts** | `src/types.ts` | `PrompterStatus` FSM states, `ScriptSegment` discriminated union, `PrompterConfig`, and `KinematicsSnapshot`. |
| **Script Parser** | `src/script-parser.ts` | Spoken dialogue word tokenizer, `[CUE]` / Markdown heading extractor, `[PAUSE Ns]` parser, and duration estimator. |
| **Kinematics Engine** | `src/kinematics.ts` | WPM-to-pixel/sec calibration, pre-roll countdown timer, eye-line pause-anchor intersection & re-arming on backward seek. |
| **Broadcast Stage UI** | `src/main.ts`, `public/*` | DOM offset measurement, 60/120 Hz `translate3d` sub-pixel compositor, X/Y mirror transforms, and remote keyboard bindings. |

---

## Design Decisions & Trade-offs

1. **Sub-Pixel `translate3d(0, -scrollPx, 0)` vs. `element.scrollTop`**
   - *Decision:* Drive vertical motion via floating-point CSS `translate3d` transforms on a composited layer rather than mutating integer `scrollTop`.
   - *Trade-off:* Many browsers quantize `scrollTop` to whole CSS pixels, causing visible 1 px stair-stepping judder at slow reading speeds (`35–60 px/s` on 60 Hz displays); sub-pixel GPU translation renders silky-smooth continuous motion.
2. **Excluding `[CUE]` and `[PAUSE]` Tokens from Spoken Word Count**
   - *Decision:* Count words exclusively inside `dialogue` segments while modeling `[PAUSE Ns]` durations additively.
   - *Trade-off:* Prevents verbose stage directions (`## [CUE: SWITCH TO ARCHITECTURE DIAGRAM ON MONITOR 2]`) from skewing the calculated `px/sec` speaking velocity.

---

## Time & Space Complexity

| Operation | Time Complexity | Space Complexity | Notes |
| :--- | :---: | :---: | :--- |
| Script Tokenization & Parse | $O(N)$ | $O(S)$ | Single linear pass over $N$ script chars producing $S$ segments. |
| Per-Frame Kinematic Tick | $O(A)$ | $O(1)$ | $A =$ count of `[PAUSE]` anchors ($A \ll S$). |
| Cue Jump / Manual Scrub | $O(A)$ | $O(1)$ | Updates scroll offset and re-arms downstream pause anchors. |

---

## Edge Cases Handled

- **Backward Scrubbing Across Already-Triggered `[PAUSE]` Markers:** `seekToScrollPx` automatically removes pause IDs located ahead of the rewound playhead from `triggeredPauses` so re-takes faithfully execute upcoming timed holds again.
- **Font-Size Resizing Mid-Read:** Changing `fontSizePx` re-measures `scrollTrack.scrollHeight` and pause-element `offsetTop` anchors immediately so WPM calibration stays accurate across typography changes.
- **Background Tab Frame Spikes:** Clamps `dtSec` to `0.25s` maximum per tick so returning to the prompter tab never jumps past entire paragraphs.

---

## Usage & Verification Commands

```bash
# Install dependencies
bun install

# Typecheck & lint strict TypeScript
make lint

# Run WPM velocity calibration, countdown, and [PAUSE] hold tests
make test

# Build production static bundle into ./dist
make build

# Preview teleprompter studio locally
make serve
```

---

## Key Engineering Learnings

- **Calibrating Scroll Velocity to DOM Geometry Bridges Typography and Time:** Coupling `(totalWords / wpm) * 60` directly to `scrollHeight - clientHeight` means a 150 WPM setting delivers the exact same 150 WPM reading cadence whether the presenter selects `32 px` font on a laptop or `72 px` font on a studio monitor.
- **Eye-Line Trigger Offsets Must Match Reticle Geometry:** Triggering `[PAUSE Ns]` anchors when `el.offsetTop - eyeLineOffsetPx` crosses `scrollPx` ensures the timed pause begins right as the cue reaches the presenter's eye-line rather than when it enters the bottom of the screen.

---

## License

MIT License © 2026 Jinto Josan / jmjlabs
