import { describe, expect, test } from "bun:test";
import { TeleprompterEngine } from "../src/kinematics";
import { estimateTotalDurationSec, parseTeleprompterScript } from "../src/script-parser";

describe("Teleprompter Script Parser & Duration Estimator", () => {
  test("extracts spoken word counts, [CUE] headings, and timed [PAUSE Ns] directives", () => {
    const script = `## [CUE: INTRO]
One two three four five.
[PAUSE 2.5s]
Six seven eight nine ten.
[PAUSE 1.5s]`;

    const parsed = parseTeleprompterScript(script);
    expect(parsed.totalWords).toBe(10);
    expect(parsed.totalPauseSec).toBe(4.0);
    expect(parsed.cueIndices).toEqual([0]);

    // At 120 WPM, 10 words take (10 / 120) * 60 = 5.0s + 4.0s pauses = 9.0s total!
    expect(estimateTotalDurationSec(parsed, 120)).toBe(9.0);
  });
});

describe("TeleprompterEngine WPM Scroll Calibration & Timed Beat Holds", () => {
  test("calibrates px/sec scroll velocity to exact WPM duration and executes countdown + [PAUSE] holds", () => {
    const raw = `## Opening
Alpha beta gamma delta epsilon zeta eta theta iota kappa.
[PAUSE 2s]
Lambda mu nu xi omicron pi rho sigma tau upsilon.`;
    // 20 spoken words total. At 120 WPM -> 10.0s total speaking time.
    // Over maxScrollPx = 1000px -> velocity MUST equal exactly 100.0 px/s!
    const engine = new TeleprompterEngine(raw, { wpm: 120, countdownSec: 1 });
    engine.setViewportMetrics(1000, [
      { id: "pause_mid", scrollTriggerPx: 500, durationSec: 2.0 },
    ]);

    expect(engine.getPixelsPerSecond()).toBeCloseTo(100.0, 4);

    // 1. Start triggers 1.0s COUNTDOWN
    expect(engine.togglePlayPause()).toBe("COUNTDOWN");
    engine.stepTick(0.2);
    expect(engine.getSnapshot().status).toBe("COUNTDOWN");
    expect(engine.getSnapshot().scrollPx).toBe(0);

    // Finish countdown -> transitions to SCROLLING
    for (let i = 0; i < 5; i++) engine.stepTick(0.2);
    expect(engine.getSnapshot().status).toBe("SCROLLING");

    // 2. Advance 5.0s (25 steps of 0.2s at 100 px/s) -> hits 500px anchor and enters BEAT_PAUSE for 2.0s!
    for (let i = 0; i < 25; i++) {
      engine.stepTick(0.2);
      if (engine.getSnapshot().status === "BEAT_PAUSE") break;
    }
    expect(engine.getSnapshot().status).toBe("BEAT_PAUSE");
    expect(engine.getSnapshot().scrollPx).toBe(500);

    // Scroll position stays frozen at 500px during the 2.0s beat hold
    for (let i = 0; i < 9; i++) engine.stepTick(0.2);
    expect(engine.getSnapshot().scrollPx).toBe(500);

    // Completing beat hold resumes SCROLLING and reaches FINISHED at 1000px after remaining 5.0s
    for (let i = 0; i < 30; i++) engine.stepTick(0.2);
    expect(engine.getSnapshot().status).toBe("FINISHED");
    expect(engine.getSnapshot().scrollPx).toBe(1000);
    expect(engine.getSnapshot().progressRatio).toBe(1);

    // Seeking backward re-arms future pause anchors
    engine.seekToScrollPx(200);
    expect(engine.getSnapshot().status).toBe("IDLE");
  });
});
