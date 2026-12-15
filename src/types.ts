export type PrompterStatus = "IDLE" | "COUNTDOWN" | "SCROLLING" | "BEAT_PAUSE" | "FINISHED";

export type ScriptSegment =
  | {
      id: string;
      kind: "dialogue";
      text: string;
      wordCount: number;
      cumulativeWordsBefore: number;
    }
  | {
      id: string;
      kind: "cue";
      label: string;
      cumulativeWordsBefore: number;
    }
  | {
      id: string;
      kind: "pause";
      durationSec: number;
      cumulativeWordsBefore: number;
    };

export interface ParsedScript {
  segments: ScriptSegment[];
  totalWords: number;
  totalPauseSec: number;
  cueIndices: number[];
}

export interface PrompterConfig {
  wpm: number; // 60 .. 360
  fontSizePx: number; // 24 .. 96
  lineHeightMultiplier: number; // 1.3 .. 2.0
  mirrorX: boolean;
  mirrorY: boolean;
  eyeLineRatio: number; // 0.2 .. 0.65
  countdownSec: number; // 0 .. 5
}

export interface KinematicsSnapshot {
  status: PrompterStatus;
  scrollPx: number;
  maxScrollPx: number;
  progressRatio: number;
  remainingSec: number;
  activeBeatRemainingSec: number;
  countdownRemainingSec: number;
  wpm: number;
  pixelsPerSecond: number;
}
