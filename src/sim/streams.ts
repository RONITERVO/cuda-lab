export interface StreamSegment {
  streamId: number;
  kind: 'H2D' | 'KERNEL' | 'D2H';
  startMs: number;
  endMs: number;
}

export interface StreamSimResult {
  numStreams: number;
  pinnedMemory: boolean;
  segments: StreamSegment[];
  totalWallClockMs: number;
  serialBaselineMs: number;
  speedup: number;
  overlapAchieved: boolean;
  diagnosis: string;
}

/**
 * Deterministic CUDA multi-stream execution timeline simulator.
 * - Pageable host memory forces implicit synchronization on H2D/D2H, preventing DMA-compute overlap!
 * - Pinned memory (cudaMallocHost) + K non-default streams overlaps Copy Engine (H2D), SM Compute, and Copy Engine (D2H).
 */
export function simulateAsyncStreams(
  numStreams: number,
  pinnedMemory: boolean,
  totalH2dMs = 12,
  totalKernelMs = 12,
  totalD2hMs = 12
): StreamSimResult {
  const K = Math.max(1, Math.min(4, numStreams));
  const serialBaselineMs = totalH2dMs + totalKernelMs + totalD2hMs;
  const chunkH2d = totalH2dMs / K;
  const chunkKernel = totalKernelMs / K;
  const chunkD2h = totalD2hMs / K;

  const segments: StreamSegment[] = [];

  if (!pinnedMemory || K === 1) {
    // Strictly serialized execution on the default stream / pageable host memory
    let t = 0;
    for (let s = 0; s < K; s++) {
      segments.push({ streamId: s, kind: 'H2D', startMs: t, endMs: t + chunkH2d });
      t += chunkH2d;
      segments.push({ streamId: s, kind: 'KERNEL', startMs: t, endMs: t + chunkKernel });
      t += chunkKernel;
      segments.push({ streamId: s, kind: 'D2H', startMs: t, endMs: t + chunkD2h });
      t += chunkD2h;
    }
    return {
      numStreams: K,
      pinnedMemory,
      segments,
      totalWallClockMs: Number(t.toFixed(1)),
      serialBaselineMs,
      speedup: 1.0,
      overlapAchieved: false,
      diagnosis:
        K === 1
          ? 'Single stream executes H2D -> Kernel -> D2H strictly end-to-end with zero overlap.'
          : 'Pageable host memory! The CUDA driver silently synchronizes DMA transfers — switch to Pinned Memory (cudaMallocHost) to unlock true overlap!',
    };
  }

  // Separate hardware queues: H2D DMA engine, SM Compute engine, D2H DMA engine
  let h2dFree = 0;
  let kernelFree = 0;
  let d2hFree = 0;

  for (let s = 0; s < K; s++) {
    const hStart = h2dFree;
    const hEnd = hStart + chunkH2d;
    h2dFree = hEnd;

    const kStart = Math.max(hEnd, kernelFree);
    const kEnd = kStart + chunkKernel;
    kernelFree = kEnd;

    const dStart = Math.max(kEnd, d2hFree);
    const dEnd = dStart + chunkD2h;
    d2hFree = dEnd;

    segments.push({ streamId: s, kind: 'H2D', startMs: hStart, endMs: hEnd });
    segments.push({ streamId: s, kind: 'KERNEL', startMs: kStart, endMs: kEnd });
    segments.push({ streamId: s, kind: 'D2H', startMs: dStart, endMs: dEnd });
  }

  const totalWallClockMs = Number(d2hFree.toFixed(1));
  const speedup = Number((serialBaselineMs / totalWallClockMs).toFixed(2));

  return {
    numStreams: K,
    pinnedMemory,
    segments,
    totalWallClockMs,
    serialBaselineMs,
    speedup,
    overlapAchieved: speedup > 1.1,
    diagnosis: `${K} streams + pinned memory overlap DMA copies behind SM compute — ${speedup}x faster wall-clock time!`,
  };
}
