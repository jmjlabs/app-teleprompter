import type { ParsedScript, ScriptSegment } from "./types";

const PAUSE_REGEX = /^\[PAUSE\s+(\d+(?:\.\d+)?)s?\]$/i;
const CUE_REGEX = /^(?:#{1,3}\s+|\[CUE:\s*)(.+?)\]?$/i;

/**
 * Parses a broadcast teleprompter script into spoken dialogue blocks, clickable
 * chapter/camera `[CUE: ...]` / `## Section` markers, and timed `[PAUSE 2.5s]` holds.
 */
export function parseTeleprompterScript(rawScript: string): ParsedScript {
  const lines = rawScript.replace(/\r\n/g, "\n").split("\n");
  const segments: ScriptSegment[] = [];
  const cueIndices: number[] = [];

  let totalWords = 0;
  let totalPauseSec = 0;
  let seq = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const pauseMatch = PAUSE_REGEX.exec(trimmed);
    if (pauseMatch) {
      const sec = Math.max(0.5, Math.min(30, Number.parseFloat(pauseMatch[1]!)));
      totalPauseSec += sec;
      segments.push({
        id: `seg_${seq++}`,
        kind: "pause",
        durationSec: sec,
        cumulativeWordsBefore: totalWords,
      });
      continue;
    }

    if (trimmed.startsWith("#") || /^\[CUE:/i.test(trimmed)) {
      const cueMatch = CUE_REGEX.exec(trimmed);
      const label = (cueMatch ? cueMatch[1]! : trimmed.replace(/^#+\s*/, "")).trim();
      cueIndices.push(segments.length);
      segments.push({
        id: `seg_${seq++}`,
        kind: "cue",
        label,
        cumulativeWordsBefore: totalWords,
      });
      continue;
    }

    const words = trimmed.split(/\s+/).filter((w) => w.length > 0);
    segments.push({
      id: `seg_${seq++}`,
      kind: "dialogue",
      text: trimmed,
      wordCount: words.length,
      cumulativeWordsBefore: totalWords,
    });
    totalWords += words.length;
  }

  return {
    segments,
    totalWords,
    totalPauseSec: Number(totalPauseSec.toFixed(2)),
    cueIndices,
  };
}

/**
 * Computes exact estimated speaking + timed-pause duration in seconds at `wpm`.
 */
export function estimateTotalDurationSec(script: ParsedScript, wpm: number): number {
  const safeWpm = Math.max(40, wpm);
  const speakSec = (script.totalWords / safeWpm) * 60;
  return Number((speakSec + script.totalPauseSec).toFixed(1));
}
