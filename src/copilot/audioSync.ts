import type { SyncVoiceTranscriptPayload, TimedCharCue } from './types';

function safeAssetId(externalId: string): string {
  return externalId
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 90);
}

export function getAudioUrlForNode(nodeId: string): string {
  return `./assets/syncvoice/audio/${safeAssetId(nodeId)}.mp3`;
}

export function getTranscriptUrlForNode(nodeId: string): string {
  return `./assets/syncvoice/transcripts/${safeAssetId(nodeId)}.json`;
}

/**
 * Generates instant proportional fallback word cues before or without network fetch,
 * ensuring the live clickable word transcript renders on frame 0 with zero delay.
 */
export function buildFallbackCues(text: string, durationMs = 10000): TimedCharCue[] {
  const matches = [...text.matchAll(/\S+/g)];
  if (!matches.length) {
    return [{ startMs: 0, endMs: durationMs, startChar: 0, endChar: text.length }];
  }
  const totalChars = Math.max(1, text.length);
  return matches.map((m, idx) => {
    const startChar = idx === 0 ? 0 : m.index!;
    const endChar = idx + 1 < matches.length ? matches[idx + 1].index! : text.length;
    const startMs = Math.round((startChar / totalChars) * durationMs);
    const endMs = Math.round((endChar / totalChars) * durationMs);
    return { startMs, endMs: Math.max(startMs + 40, endMs), startChar, endChar };
  });
}

const transcriptCache = new Map<string, SyncVoiceTranscriptPayload>();

export async function loadNodeTranscript(
  nodeId: string,
  fallbackText: string
): Promise<SyncVoiceTranscriptPayload> {
  const cached = transcriptCache.get(nodeId);
  if (cached) return cached;

  try {
    const res = await fetch(getTranscriptUrlForNode(nodeId));
    if (res.ok) {
      const data = (await res.json()) as SyncVoiceTranscriptPayload;
      if (data && Array.isArray(data.cues) && data.cues.length > 0) {
        transcriptCache.set(nodeId, data);
        return data;
      }
    }
  } catch {
    // Graceful fallback to proportional cues if offline/uncached
  }

  const fallback: SyncVoiceTranscriptPayload = {
    version: 1,
    externalId: nodeId,
    text: fallbackText,
    durationMs: Math.max(3000, fallbackText.split(/\s+/).length * 360),
    cues: buildFallbackCues(fallbackText, Math.max(3000, fallbackText.split(/\s+/).length * 360)),
  };
  return fallback;
}
