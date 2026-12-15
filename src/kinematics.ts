import { estimateTotalDurationSec, parseTeleprompterScript } from "./script-parser";
import type { KinematicsSnapshot, ParsedScript, PrompterConfig, PrompterStatus } from "./types";

export const DEFAULT_PROMPTER_CONFIG: PrompterConfig = {
  wpm: 145,
  fontSizePx: 44,
  lineHeightMultiplier: 1.5,
  mirrorX: false,
  mirrorY: false,
  eyeLineRatio: 0.36,
  countdownSec: 3,
};

export interface PauseTriggerAnchor {
  id: string;
  scrollTriggerPx: number;
  durationSec: number;
}

/**
 * Deterministic sub-pixel teleprompter scroll engine calibrating `px/sec` velocity
 * directly from measured `maxScrollPx`, `totalWords`, and target `wpm` so the script
 * finishes scrolling at the exact WPM-predicted timestamp.
 */
export class TeleprompterEngine {
  private config: PrompterConfig;
  private script: ParsedScript;
  private status: PrompterStatus = "IDLE";

  private scrollPx = 0;
  private maxScrollPx = 1000;
  private countdownRemSec = 0;
  private beatPauseRemSec = 0;

  private pauseAnchors: PauseTriggerAnchor[] = [];
  private readonly triggeredPauses = new Set<string>();

  constructor(initialText: string, overrides: Partial<PrompterConfig> = {}) {
    this.config = { ...DEFAULT_PROMPTER_CONFIG, ...overrides };
    this.script = parseTeleprompterScript(initialText);
  }

  public setScript(rawText: string): ParsedScript {
    this.script = parseTeleprompterScript(rawText);
    this.reset();
    return this.script;
  }

  public getScript(): ParsedScript {
    return this.script;
  }

  public getConfig(): Readonly<PrompterConfig> {
    return this.config;
  }

  public updateConfig(patch: Partial<PrompterConfig>): PrompterConfig {
    if (patch.wpm !== undefined) {
      this.config.wpm = Math.max(60, Math.min(360, Math.round(patch.wpm)));
    }
    if (patch.fontSizePx !== undefined) {
      this.config.fontSizePx = Math.max(24, Math.min(96, Math.round(patch.fontSizePx)));
    }
    if (patch.lineHeightMultiplier !== undefined) {
      this.config.lineHeightMultiplier = Math.max(1.25, Math.min(2.2, patch.lineHeightMultiplier));
    }
    if (patch.mirrorX !== undefined) this.config.mirrorX = patch.mirrorX;
    if (patch.mirrorY !== undefined) this.config.mirrorY = patch.mirrorY;
    if (patch.eyeLineRatio !== undefined) {
      this.config.eyeLineRatio = Math.max(0.2, Math.min(0.65, patch.eyeLineRatio));
    }
    if (patch.countdownSec !== undefined) {
      this.config.countdownSec = Math.max(0, Math.min(10, patch.countdownSec));
    }
    return { ...this.config };
  }

  public setViewportMetrics(maxScrollPx: number, pauseAnchors: PauseTriggerAnchor[] = []): void {
    this.maxScrollPx = Math.max(1, maxScrollPx);
    this.pauseAnchors = [...pauseAnchors].sort((a, b) => a.scrollTriggerPx - b.scrollTriggerPx);
    this.scrollPx = Math.min(this.scrollPx, this.maxScrollPx);
  }

  /**
   * Calibrates vertical scroll velocity (`px/s`) so covering `maxScrollPx` takes
   * `(totalWords / wpm) * 60` speaking seconds.
   */
  public getPixelsPerSecond(): number {
    if (this.script.totalWords <= 0) {
      return (this.config.wpm / 140) * 55;
    }
    const speakDurationSec = (this.script.totalWords / this.config.wpm) * 60;
    return this.maxScrollPx / Math.max(1, speakDurationSec);
  }

  public togglePlayPause(): PrompterStatus {
    if (this.status === "IDLE" || this.status === "FINISHED") {
      if (this.status === "FINISHED") {
        this.scrollPx = 0;
        this.triggeredPauses.clear();
      }
      if (this.config.countdownSec > 0 && this.scrollPx === 0) {
        this.countdownRemSec = this.config.countdownSec;
        this.status = "COUNTDOWN";
      } else {
        this.status = "SCROLLING";
      }
      return this.status;
    }

    if (this.status === "SCROLLING" || this.status === "BEAT_PAUSE" || this.status === "COUNTDOWN") {
      this.status = "IDLE";
    }
    return this.status;
  }

  public reset(): void {
    this.status = "IDLE";
    this.scrollPx = 0;
    this.countdownRemSec = 0;
    this.beatPauseRemSec = 0;
    this.triggeredPauses.clear();
  }

  public seekToScrollPx(px: number): void {
    this.scrollPx = Math.max(0, Math.min(this.maxScrollPx, px));
    // Re-arm any pause anchors strictly ahead of the new scroll position
    for (const anchor of this.pauseAnchors) {
      if (anchor.scrollTriggerPx > this.scrollPx) {
        this.triggeredPauses.delete(anchor.id);
      } else {
        this.triggeredPauses.add(anchor.id);
      }
    }
    if (this.status === "FINISHED" && this.scrollPx < this.maxScrollPx) {
      this.status = "IDLE";
    }
  }

  public stepTick(dtSec: number): KinematicsSnapshot {
    const dt = Math.max(0, Math.min(0.25, dtSec));

    if (this.status === "COUNTDOWN") {
      this.countdownRemSec -= dt;
      if (this.countdownRemSec <= 0) {
        this.countdownRemSec = 0;
        this.status = "SCROLLING";
      }
      return this.getSnapshot();
    }

    if (this.status === "BEAT_PAUSE") {
      this.beatPauseRemSec -= dt;
      if (this.beatPauseRemSec <= 0) {
        this.beatPauseRemSec = 0;
        this.status = "SCROLLING";
      }
      return this.getSnapshot();
    }

    if (this.status === "SCROLLING") {
      const speed = this.getPixelsPerSecond();
      const nextPx = this.scrollPx + speed * dt;

      // Check if we crossed an untriggered `[PAUSE Ns]` marker on this tick
      for (const anchor of this.pauseAnchors) {
        if (
          !this.triggeredPauses.has(anchor.id) &&
          anchor.scrollTriggerPx >= this.scrollPx &&
          anchor.scrollTriggerPx <= nextPx
        ) {
          this.triggeredPauses.add(anchor.id);
          this.scrollPx = anchor.scrollTriggerPx;
          this.beatPauseRemSec = anchor.durationSec;
          this.status = "BEAT_PAUSE";
          return this.getSnapshot();
        }
      }

      if (nextPx >= this.maxScrollPx) {
        this.scrollPx = this.maxScrollPx;
        this.status = "FINISHED";
      } else {
        this.scrollPx = nextPx;
      }
    }

    return this.getSnapshot();
  }

  public getSnapshot(): KinematicsSnapshot {
    const progress = this.maxScrollPx > 0 ? this.scrollPx / this.maxScrollPx : 0;
    const totalEst = estimateTotalDurationSec(this.script, this.config.wpm);
    const remainingSec = Math.max(0, Number((totalEst * (1 - progress)).toFixed(1)));

    return {
      status: this.status,
      scrollPx: Number(this.scrollPx.toFixed(2)),
      maxScrollPx: this.maxScrollPx,
      progressRatio: Number(Math.min(1, Math.max(0, progress)).toFixed(4)),
      remainingSec,
      activeBeatRemainingSec: Number(this.beatPauseRemSec.toFixed(1)),
      countdownRemainingSec: Math.ceil(this.countdownRemSec),
      wpm: this.config.wpm,
      pixelsPerSecond: Number(this.getPixelsPerSecond().toFixed(2)),
    };
  }
}
