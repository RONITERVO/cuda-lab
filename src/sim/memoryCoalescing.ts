import { REF_GPU } from './hardware';

export interface BusTransaction {
  cacheLineId: number;
  baseByte: number;
  endByte: number;
  lanesServed: number[];
  usefulBytes: number;
  wastedBytes: number;
}

export interface CoalescingResult {
  addressesBytes: number[];
  uniqueSectors32B: number;
  uniqueCacheLines128B: number;
  usefulBytes: number;
  transferredSectorBytes: number;
  transferredCacheLineBytes: number;
  sectorEfficiencyPct: number;
  cacheLineEfficiencyPct: number;
  transactions: BusTransaction[];
  isFullyCoalesced: boolean;
}

/**
 * Exact NVIDIA warp memory coalescing aggregator.
 * Given 32 byte addresses (4-byte floats) requested simultaneously by a warp:
 * - L2/Global memory services 32-byte sectors (8 floats each).
 * - L1 cache lines are 128 bytes (32 floats each).
 */
export function simulateCoalescing(
  addressesBytes: number[],
  bytesPerLane = 4
): CoalescingResult {
  const sectors = new Set<number>();
  const lineMap = new Map<number, number[]>();

  addressesBytes.forEach((addr, lane) => {
    const sectorId = Math.floor(addr / REF_GPU.l2SectorBytes);
    const lineId = Math.floor(addr / REF_GPU.l1CacheLineBytes);
    sectors.add(sectorId);
    const list = lineMap.get(lineId) ?? [];
    list.push(lane);
    lineMap.set(lineId, list);
  });

  const transactions: BusTransaction[] = Array.from(lineMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([cacheLineId, lanesServed]) => {
      const usefulBytes = Math.min(
        REF_GPU.l1CacheLineBytes,
        lanesServed.length * bytesPerLane
      );
      return {
        cacheLineId,
        baseByte: cacheLineId * REF_GPU.l1CacheLineBytes,
        endByte: (cacheLineId + 1) * REF_GPU.l1CacheLineBytes - 1,
        lanesServed,
        usefulBytes,
        wastedBytes: REF_GPU.l1CacheLineBytes - usefulBytes,
      };
    });

  const usefulBytes = addressesBytes.length * bytesPerLane;
  const uniqueSectors32B = sectors.size;
  const uniqueCacheLines128B = transactions.length;
  const transferredSectorBytes = uniqueSectors32B * REF_GPU.l2SectorBytes;
  const transferredCacheLineBytes =
    uniqueCacheLines128B * REF_GPU.l1CacheLineBytes;

  const sectorEfficiencyPct = Number(
    ((usefulBytes / Math.max(1, transferredSectorBytes)) * 100).toFixed(1)
  );
  const cacheLineEfficiencyPct = Number(
    ((usefulBytes / Math.max(1, transferredCacheLineBytes)) * 100).toFixed(1)
  );

  return {
    addressesBytes,
    uniqueSectors32B,
    uniqueCacheLines128B,
    usefulBytes,
    transferredSectorBytes,
    transferredCacheLineBytes,
    sectorEfficiencyPct,
    cacheLineEfficiencyPct,
    transactions,
    isFullyCoalesced: uniqueCacheLines128B === 1 && uniqueSectors32B <= 4,
  };
}

export type AxisMapping = 'tx-col' | 'tx-row';

export function simulate2DMatrixWarpLoad(
  matrixWidth: number,
  axisMapping: AxisMapping,
  fixedCoord = 0,
  baseOffsetBytes = 0
): CoalescingResult {
  const addrs: number[] = [];
  for (let lane = 0; lane < REF_GPU.warpSize; lane++) {
    const row = axisMapping === 'tx-col' ? fixedCoord : lane;
    const col = axisMapping === 'tx-col' ? lane : fixedCoord;
    const idx = row * matrixWidth + col;
    addrs.push(baseOffsetBytes + idx * 4);
  }
  return simulateCoalescing(addrs, 4);
}

export type TransposeMode =
  | 'naive-read-coalesced'
  | 'naive-write-coalesced'
  | 'shared-unpadded'
  | 'shared-padded';

export interface TransposeSimResult {
  mode: TransposeMode;
  readCoalescing: CoalescingResult;
  writeCoalescing: CoalescingResult;
  sharedBankConflictWay: number;
  effectiveBandwidthGBs: number;
  speedupVsNaive: number;
}

export function simulateTranspose(
  matrixWidth: number,
  mode: TransposeMode
): TransposeSimResult {
  const W = Math.max(32, matrixWidth);
  let readCoalescing: CoalescingResult;
  let writeCoalescing: CoalescingResult;
  let sharedBankConflictWay = 1;

  if (mode === 'naive-read-coalesced') {
    readCoalescing = simulate2DMatrixWarpLoad(W, 'tx-col');
    writeCoalescing = simulate2DMatrixWarpLoad(W, 'tx-row');
  } else if (mode === 'naive-write-coalesced') {
    readCoalescing = simulate2DMatrixWarpLoad(W, 'tx-row');
    writeCoalescing = simulate2DMatrixWarpLoad(W, 'tx-col');
  } else if (mode === 'shared-unpadded') {
    readCoalescing = simulate2DMatrixWarpLoad(W, 'tx-col');
    writeCoalescing = simulate2DMatrixWarpLoad(W, 'tx-col');
    sharedBankConflictWay = 32; // Reading column of 32x32 float shared tile -> 32-way bank conflict!
  } else {
    // shared-padded: tile[32][33]
    readCoalescing = simulate2DMatrixWarpLoad(W, 'tx-col');
    writeCoalescing = simulate2DMatrixWarpLoad(W, 'tx-col');
    sharedBankConflictWay = 1;
  }

  // Harmonic / bottleneck throughput estimate based on real sector waste + bank penalty
  const avgSectorWaste =
    (readCoalescing.uniqueSectors32B + writeCoalescing.uniqueSectors32B) / 8; // ideal = 4+4 = 8 sectors => ratio 1.0
  const bankPenalty = sharedBankConflictWay > 1 ? 1.45 : 1.0;
  const effectiveBandwidthGBs = Number(
    Math.min(
      REF_GPU.peakBandwidthGBs * 0.88,
      (REF_GPU.peakBandwidthGBs * 0.88) / (avgSectorWaste * bankPenalty)
    ).toFixed(1)
  );

  // Compute naive baseline for speedup
  const naiveWaste = (4 + 32) / 8;
  const naiveBw = (REF_GPU.peakBandwidthGBs * 0.88) / naiveWaste;
  const speedupVsNaive = Number((effectiveBandwidthGBs / naiveBw).toFixed(2));

  return {
    mode,
    readCoalescing,
    writeCoalescing,
    sharedBankConflictWay,
    effectiveBandwidthGBs,
    speedupVsNaive,
  };
}

export type StructLayout = 'aos' | 'soa';

export interface AosSoaResult {
  layout: StructLayout;
  fieldsPerStruct: number;
  coalescing: CoalescingResult;
  effectiveBandwidthPct: number;
  speedupVsAos: number;
}

export function simulateAosVsSoa(
  layout: StructLayout,
  fieldsPerStruct = 4, // e.g. struct Particle { float x, y, z, w; }
  fieldIndex = 0
): AosSoaResult {
  const F = Math.max(1, fieldsPerStruct);
  const addrs: number[] = [];

  for (let lane = 0; lane < REF_GPU.warpSize; lane++) {
    if (layout === 'aos') {
      // Interleaved: lane i's field is at (i * F + fieldIndex) * 4
      addrs.push((lane * F + fieldIndex) * 4);
    } else {
      // Planar: field array starts at aligned base, lane i is at lane * 4
      addrs.push(lane * 4);
    }
  }

  const coalescing = simulateCoalescing(addrs, 4);
  // Compare against AoS baseline
  const aosAddrs = Array.from(
    { length: REF_GPU.warpSize },
    (_, lane) => (lane * F + fieldIndex) * 4
  );
  const aosBase = simulateCoalescing(aosAddrs, 4);
  const speedupVsAos = Number(
    (aosBase.uniqueSectors32B / Math.max(1, coalescing.uniqueSectors32B)).toFixed(2)
  );

  return {
    layout,
    fieldsPerStruct: F,
    coalescing,
    effectiveBandwidthPct: coalescing.sectorEfficiencyPct,
    speedupVsAos,
  };
}
