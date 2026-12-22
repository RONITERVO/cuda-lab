import { REF_GPU } from './hardware';

export interface Thread1DCell {
  blockIdx: number;
  threadIdx: number;
  globalIdx: number;
  status: 'valid' | 'oob-crash' | 'oob-guarded';
}

export interface Grid1DResult {
  cells: Thread1DCell[];
  totalThreads: number;
  coveredElements: number;
  uncoveredElements: number;
  oobCrashCount: number;
  oobGuardedCount: number;
  recommendedGridDim: number;
  isSafeAndComplete: boolean;
}

export function simulate1DVectorGrid(
  arrayLength: number,
  blockDim: number,
  gridDim: number,
  hasBoundsGuard: boolean
): Grid1DResult {
  const N = Math.max(1, arrayLength);
  const bDim = Math.max(1, blockDim);
  const gDim = Math.max(1, gridDim);
  const totalThreads = bDim * gDim;
  const cells: Thread1DCell[] = [];

  let oobCrashCount = 0;
  let oobGuardedCount = 0;

  for (let b = 0; b < gDim; b++) {
    for (let t = 0; t < bDim; t++) {
      const globalIdx = b * bDim + t;
      let status: Thread1DCell['status'] = 'valid';
      if (globalIdx >= N) {
        if (hasBoundsGuard) {
          status = 'oob-guarded';
          oobGuardedCount++;
        } else {
          status = 'oob-crash';
          oobCrashCount++;
        }
      }
      cells.push({ blockIdx: b, threadIdx: t, globalIdx, status });
    }
  }

  const coveredElements = Math.min(N, totalThreads);
  const uncoveredElements = Math.max(0, N - totalThreads);
  const recommendedGridDim = Math.ceil(N / bDim);

  return {
    cells,
    totalThreads,
    coveredElements,
    uncoveredElements,
    oobCrashCount,
    oobGuardedCount,
    recommendedGridDim,
    isSafeAndComplete: uncoveredElements === 0 && oobCrashCount === 0,
  };
}

export interface Grid2DResult {
  width: number;
  height: number;
  blockX: number;
  blockY: number;
  gridX: number;
  gridY: number;
  threadsPerBlock: number;
  totalBlocks: number;
  totalThreads: number;
  validPixels: number;
  wastedThreads: number;
  efficiencyPct: number;
  isWarpMultiple: boolean;
}

export function simulate2DImageGrid(
  width: number,
  height: number,
  blockX: number,
  blockY: number
): Grid2DResult {
  const gridX = Math.ceil(width / blockX);
  const gridY = Math.ceil(height / blockY);
  const threadsPerBlock = blockX * blockY;
  const totalBlocks = gridX * gridY;
  const totalThreads = totalBlocks * threadsPerBlock;
  const validPixels = width * height;
  const wastedThreads = totalThreads - validPixels;
  const efficiencyPct = Number(((validPixels / totalThreads) * 100).toFixed(1));
  const isWarpMultiple = threadsPerBlock % REF_GPU.warpSize === 0;

  return {
    width,
    height,
    blockX,
    blockY,
    gridX,
    gridY,
    threadsPerBlock,
    totalBlocks,
    totalThreads,
    validPixels,
    wastedThreads,
    efficiencyPct,
    isWarpMultiple,
  };
}

export interface GridStrideWave {
  wave: number;
  assignments: { threadId: number; elementIdx: number }[];
}

export function simulateGridStride(
  arrayLength: number,
  totalThreads: number
): { stride: number; waveCount: number; waves: GridStrideWave[] } {
  const N = Math.max(1, arrayLength);
  const stride = Math.max(1, totalThreads);
  const waveCount = Math.ceil(N / stride);
  const waves: GridStrideWave[] = [];

  for (let w = 0; w < waveCount; w++) {
    const assignments: { threadId: number; elementIdx: number }[] = [];
    for (let tid = 0; tid < stride; tid++) {
      const idx = w * stride + tid;
      if (idx < N) {
        assignments.push({ threadId: tid, elementIdx: idx });
      }
    }
    waves.push({ wave: w, assignments });
  }

  return { stride, waveCount, waves };
}

export interface RowMajorAddressInfo {
  row: number;
  col: number;
  width: number;
  linearIndex: number;
  byteOffset: number;
  sectorIndex: number;
  cacheLineIndex: number;
  hexAddress: string;
}

export function rowMajorAddress(
  row: number,
  col: number,
  width: number,
  bytesPerElem = 4
): RowMajorAddressInfo {
  const linearIndex = row * width + col;
  const byteOffset = linearIndex * bytesPerElem;
  const sectorIndex = Math.floor(byteOffset / REF_GPU.l2SectorBytes);
  const cacheLineIndex = Math.floor(byteOffset / REF_GPU.l1CacheLineBytes);
  const hexAddress = '0x' + byteOffset.toString(16).toUpperCase().padStart(4, '0');
  return {
    row,
    col,
    width,
    linearIndex,
    byteOffset,
    sectorIndex,
    cacheLineIndex,
    hexAddress,
  };
}
