import { PauseTriggerAnchor, TeleprompterEngine } from "./kinematics";
import { estimateTotalDurationSec } from "./script-parser";

const DEFAULT_BROADCAST_SCRIPT = `## [CUE: COLD OPEN — CAMERA A]
Welcome back. Today we are examining how deterministic software architecture eliminates production operational incidents before a single line hits deployment.

[PAUSE 2s]

## [CUE: ARCHITECTURE DIAGRAM — SLIDE 2]
When we decouple pure domain state machines from asynchronous network sockets and disk adapters, three things happen immediately.

First, an entire suite of concurrency edge cases can be verified in milliseconds without flaky sleep timers.

[PAUSE 1.5s]

Second, the exact same core kernel can run inside a high-throughput server binary or compile cleanly into a static browser bundle.

## [CUE: CLOSING CALL TO ACTION]
Keep your data structures explicit, measure tail latencies, and thank you for watching.
`;

function formatMmSs(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function bootstrap(): void {
  const playBtn = document.getElementById("play-btn");
  const resetBtn = document.getElementById("reset-btn");
  const wpmRange = document.getElementById("wpm-range") as HTMLInputElement | null;
  const wpmVal = document.getElementById("wpm-val");
  const sizeRange = document.getElementById("size-range") as HTMLInputElement | null;
  const sizeVal = document.getElementById("size-val");
  const mirrorXBtn = document.getElementById("mirror-x-btn");
  const mirrorYBtn = document.getElementById("mirror-y-btn");
  const editToggleBtn = document.getElementById("edit-toggle-btn");

  const editorDrawer = document.getElementById("editor-drawer");
  const scriptTextarea = document.getElementById("script-textarea") as HTMLTextAreaElement | null;
  const scriptMetrics = document.getElementById("script-metrics");

  const cueList = document.getElementById("cue-list");
  const stVal = document.getElementById("st-val");
  const remVal = document.getElementById("rem-val");
  const velVal = document.getElementById("vel-val");
  const progVal = document.getElementById("prog-val");

  const stage = document.getElementById("prompter-stage");
  const overlayBadge = document.getElementById("overlay-badge");
  const mirrorViewport = document.getElementById("mirror-viewport");
  const scrollTrack = document.getElementById("scroll-track");

  if (!scrollTrack || !stage || !scriptTextarea) {
    throw new Error("Missing teleprompter DOM elements");
  }

  scriptTextarea.value = DEFAULT_BROADCAST_SCRIPT;
  const engine = new TeleprompterEngine(DEFAULT_BROADCAST_SCRIPT);

  const measureAndSyncDom = (): void => {
    const parsed = engine.getScript();
    const cfg = engine.getConfig();

    scrollTrack.style.fontSize = `${cfg.fontSizePx}px`;
    scrollTrack.style.lineHeight = String(cfg.lineHeightMultiplier);

    scrollTrack.innerHTML = parsed.segments
      .map((seg) => {
        if (seg.kind === "cue") {
          return `<div class="seg-cue" data-seg-id="${seg.id}">CUE · ${seg.label.replace(/</g, "&lt;")}</div>`;
        }
        if (seg.kind === "pause") {
          return `<div class="seg-pause" data-pause-id="${seg.id}" data-dur="${seg.durationSec}">[AUTO-HOLD ${seg.durationSec}s]</div>`;
        }
        return `<p class="seg-dialogue" data-seg-id="${seg.id}">${seg.text.replace(/</g, "&lt;")}</p>`;
      })
      .join("");

    if (cueList) {
      const cues = parsed.segments.filter((s) => s.kind === "cue");
      cueList.innerHTML =
        cues.length === 0
          ? `<span style="font-family:var(--mono);font-size:0.72rem;color:var(--muted)">Add ## Heading cues</span>`
          : cues
              .map(
                (c) =>
                  `<button type="button" class="cue-btn" data-jump-seg="${c.id}">${c.label.replace(/</g, "&lt;")}</button>`
              )
              .join("");
    }

    if (scriptMetrics) {
      const est = estimateTotalDurationSec(parsed, cfg.wpm);
      scriptMetrics.textContent = `${parsed.totalWords} words · +${parsed.totalPauseSec}s holds · ${formatMmSs(est)} total`;
    }

    // Measure actual pixel offsets of `[PAUSE Ns]` markers relative to eye-line band
    const stageHeight = stage.clientHeight || 580;
    const eyeLineOffsetPx = stageHeight * cfg.eyeLineRatio;
    const maxScroll = Math.max(1, scrollTrack.scrollHeight - stageHeight);

    const anchors: PauseTriggerAnchor[] = [];
    scrollTrack.querySelectorAll<HTMLElement>("[data-pause-id]").forEach((el) => {
      const id = el.dataset.pauseId!;
      const dur = Number(el.dataset.dur ?? "1");
      const triggerPx = Math.max(0, el.offsetTop - eyeLineOffsetPx);
      anchors.push({ id, scrollTriggerPx: triggerPx, durationSec: dur });
    });

    engine.setViewportMetrics(maxScroll, anchors);
  };

  const applyVisualTransform = (): void => {
    const cfg = engine.getConfig();
    const snap = engine.getSnapshot();

    if (mirrorViewport) {
      const sx = cfg.mirrorX ? -1 : 1;
      const sy = cfg.mirrorY ? -1 : 1;
      mirrorViewport.style.transform = `scale(${sx}, ${sy})`;
    }
    scrollTrack.style.transform = `translate3d(0, ${-snap.scrollPx}px, 0)`;

    if (playBtn) {
      playBtn.textContent =
        snap.status === "SCROLLING" || snap.status === "BEAT_PAUSE" || snap.status === "COUNTDOWN"
          ? "Pause (Space)"
          : "Start (Space)";
    }

    if (overlayBadge) {
      if (snap.status === "COUNTDOWN") {
        overlayBadge.style.display = "block";
        overlayBadge.textContent = `COUNTDOWN ${snap.countdownRemainingSec}`;
      } else if (snap.status === "BEAT_PAUSE") {
        overlayBadge.style.display = "block";
        overlayBadge.textContent = `HOLD ${snap.activeBeatRemainingSec.toFixed(1)}s`;
      } else {
        overlayBadge.style.display = "none";
      }
    }

    if (stVal) stVal.textContent = snap.status;
    if (remVal) remVal.textContent = formatMmSs(snap.remainingSec);
    if (velVal) velVal.textContent = `${snap.pixelsPerSecond} px/s`;
    if (progVal) progVal.textContent = `${Math.round(snap.progressRatio * 100)}%`;
  };

  playBtn?.addEventListener("click", () => {
    engine.togglePlayPause();
    applyVisualTransform();
  });

  resetBtn?.addEventListener("click", () => {
    engine.reset();
    applyVisualTransform();
  });

  wpmRange?.addEventListener("input", () => {
    const cfg = engine.updateConfig({ wpm: Number(wpmRange.value) });
    if (wpmVal) wpmVal.textContent = String(cfg.wpm);
    if (scriptMetrics) {
      const est = estimateTotalDurationSec(engine.getScript(), cfg.wpm);
      scriptMetrics.textContent = `${engine.getScript().totalWords} words · +${engine.getScript().totalPauseSec}s holds · ${formatMmSs(est)} total`;
    }
    applyVisualTransform();
  });

  sizeRange?.addEventListener("input", () => {
    const cfg = engine.updateConfig({ fontSizePx: Number(sizeRange.value) });
    if (sizeVal) sizeVal.textContent = `${cfg.fontSizePx}px`;
    measureAndSyncDom();
    applyVisualTransform();
  });

  mirrorXBtn?.addEventListener("click", () => {
    const next = !engine.getConfig().mirrorX;
    engine.updateConfig({ mirrorX: next });
    mirrorXBtn.classList.toggle("btn-active", next);
    applyVisualTransform();
  });

  mirrorYBtn?.addEventListener("click", () => {
    const next = !engine.getConfig().mirrorY;
    engine.updateConfig({ mirrorY: next });
    mirrorYBtn.classList.toggle("btn-active", next);
    applyVisualTransform();
  });

  editToggleBtn?.addEventListener("click", () => {
    if (!editorDrawer) return;
    const show = editorDrawer.style.display === "none";
    editorDrawer.style.display = show ? "block" : "none";
  });

  scriptTextarea.addEventListener("input", () => {
    engine.setScript(scriptTextarea.value);
    measureAndSyncDom();
    applyVisualTransform();
  });

  cueList?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-jump-seg]");
    if (!btn || !btn.dataset.jumpSeg) return;
    const el = scrollTrack.querySelector<HTMLElement>(`[data-seg-id="${btn.dataset.jumpSeg}"]`);
    if (!el) return;
    const stageH = stage.clientHeight || 580;
    const eyePx = stageH * engine.getConfig().eyeLineRatio;
    engine.seekToScrollPx(Math.max(0, el.offsetTop - eyePx));
    applyVisualTransform();
  });

  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      engine.seekToScrollPx(engine.getSnapshot().scrollPx + e.deltaY * 0.65);
      applyVisualTransform();
    },
    { passive: false }
  );

  window.addEventListener("keydown", (e) => {
    if (document.activeElement === scriptTextarea) return;
    if (e.code === "Space") {
      e.preventDefault();
      engine.togglePlayPause();
      applyVisualTransform();
    } else if (e.code === "KeyR") {
      engine.reset();
      applyVisualTransform();
    } else if (e.code === "KeyM") {
      const next = !engine.getConfig().mirrorX;
      engine.updateConfig({ mirrorX: next });
      mirrorXBtn?.classList.toggle("btn-active", next);
      applyVisualTransform();
    } else if (e.code === "KeyE") {
      if (editorDrawer) {
        editorDrawer.style.display = editorDrawer.style.display === "none" ? "block" : "none";
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const cfg = engine.updateConfig({ wpm: engine.getConfig().wpm + 10 });
      if (wpmRange) wpmRange.value = String(cfg.wpm);
      if (wpmVal) wpmVal.textContent = String(cfg.wpm);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const cfg = engine.updateConfig({ wpm: engine.getConfig().wpm - 10 });
      if (wpmRange) wpmRange.value = String(cfg.wpm);
      if (wpmVal) wpmVal.textContent = String(cfg.wpm);
    }
  });

  window.addEventListener("resize", () => {
    measureAndSyncDom();
    applyVisualTransform();
  });

  measureAndSyncDom();
  applyVisualTransform();

  let prevPerf = performance.now();
  const loop = (now: number): void => {
    const dt = (now - prevPerf) / 1000;
    prevPerf = now;
    const stBefore = engine.getSnapshot().status;
    if (stBefore === "SCROLLING" || stBefore === "COUNTDOWN" || stBefore === "BEAT_PAUSE") {
      engine.stepTick(dt);
      applyVisualTransform();
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  bootstrap();
}
