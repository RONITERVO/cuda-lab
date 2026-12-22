import { REF_GPU } from './hardware';

export interface CpuVsGpuResult {
  cpuTimeUs: number;
  gpuTimeUs: number;
  speedup: number;
  winner: 'cpu' | 'gpu' | 'tie';
  cpuCyclesNormalized: number;
  gpuCyclesNormalized: number;
  serialBottleneckPct: number;
  launchOverheadPct: number;
  diagnosis: string;
}

/**
 * Models a 4-core high-clock low-latency CPU vs a 64-SM massively parallel GPU.
 * - serialFraction (0..1): fraction of work that must execute strictly sequentially.
 * - elementCount (N): parallel workload size.
 * - opsPerElement: arithmetic work per item.
 */
export function simulateCpuVsGpu(
  elementCount: number,
  serialFraction: number,
  opsPerElement = 16
): CpuVsGpuResult {
  const N = Math.max(1, elementCount);
  const s = Math.min(1, Math.max(0, serialFraction));
  const totalOps = N * opsPerElement;

  // CPU: 4 fast cores, 4 GHz * 4 ops/cycle/core = 16 GOPS/core, 64 GOPS parallel peak, tiny launch overhead (0.2 us)
  const cpuSingleGops = 16;
  const cpuParallelGops = 64;
  const cpuSerialUs = (totalOps * s) / (cpuSingleGops * 1e3); // ops / (GOPS * 10^3) = microseconds
  const cpuParallelUs = (totalOps * (1 - s)) / (cpuParallelGops * 1e3);
  const cpuTimeUs = 0.2 + cpuSerialUs + cpuParallelUs;

  // GPU: slower per-thread serial clock (1.5 GHz -> ~1.5 GOPS single lane), massive parallel peak (4096 GOPS effective scalar),
  // plus kernel launch & dispatch overhead (18 us)
  const gpuLaunchUs = 18;
  const gpuSingleLaneGops = 1.5;
  const gpuParallelGops = 4096;
  const gpuSerialUs = (totalOps * s) / (gpuSingleLaneGops * 1e3);
  const gpuParallelUs = (totalOps * (1 - s)) / (gpuParallelGops * 1e3);
  const gpuTimeUs = gpuLaunchUs + gpuSerialUs + gpuParallelUs;

  const speedup = cpuTimeUs / gpuTimeUs;
  const winner =
    Math.abs(speedup - 1) < 0.08 ? 'tie' : speedup > 1 ? 'gpu' : 'cpu';

  const maxTime = Math.max(cpuTimeUs, gpuTimeUs);
  const serialBottleneckPct = (gpuSerialUs / gpuTimeUs) * 100;
  const launchOverheadPct = (gpuLaunchUs / gpuTimeUs) * 100;

  let diagnosis = 'GPU parallel floor dominates with massive lane concurrency.';
  if (winner === 'cpu') {
    if (serialBottleneckPct > 45) {
      diagnosis =
        'Serial dependency chain starves the GPU — slow single-lane execution loses to fast CPU cores.';
    } else {
      diagnosis =
        'Workload N is too small to amortize the ~18 us GPU kernel launch overhead.';
    }
  } else if (winner === 'tie') {
    diagnosis = 'Right at the CPU/GPU crossover ridge.';
  }

  return {
    cpuTimeUs,
    gpuTimeUs,
    speedup,
    winner,
    cpuCyclesNormalized: (cpuTimeUs / maxTime) * 100,
    gpuCyclesNormalized: (gpuTimeUs / maxTime) * 100,
    serialBottleneckPct,
    launchOverheadPct,
    diagnosis,
  };
}

export interface PcieBridgeResult {
  bytesTransferred: number;
  h2dUs: number;
  kernelUs: number;
  d2hUs: number;
  totalGpuUs: number;
  pcieTaxPct: number;
  computeSharePct: number;
  amortized: boolean;
  breakEvenFlopsPerElem: number;
}

export function simulatePcieBridge(
  numElements: number,
  flopsPerElement: number,
  bytesPerElement = 4,
  copyOutputBack = true
): PcieBridgeResult {
  const payloadBytes = numElements * bytesPerElement;
  // Transfer time in microseconds = latency + bytes / (GB/s * 1e3)
  const h2dUs =
    REF_GPU.pcieLatencyUs + payloadBytes / (REF_GPU.pcieBandwidthGBs * 1e3);
  const d2hUs = copyOutputBack
    ? REF_GPU.pcieLatencyUs + payloadBytes / (REF_GPU.pcieBandwidthGBs * 1e3)
    : 0;

  const totalFlops = numElements * flopsPerElement;
  // Kernel limited by either HBM read+write or peak FP32 compute
  const hbmBytes = payloadBytes * (copyOutputBack ? 2 : 1);
  const memTimeUs = hbmBytes / (REF_GPU.peakBandwidthGBs * 1e3);
  const computeTimeUs = totalFlops / (REF_GPU.peakFp32Gflops * 1e3);
  const kernelUs = 5 + Math.max(memTimeUs, computeTimeUs);

  const totalGpuUs = h2dUs + kernelUs + d2hUs;
  const pcieUs = h2dUs + d2hUs;
  const pcieTaxPct = (pcieUs / totalGpuUs) * 100;
  const computeSharePct = (kernelUs / totalGpuUs) * 100;

  // Approximate FLOPs/elem needed for kernel compute time to match PCIe transfer time
  const targetComputeUs = pcieUs;
  const breakEvenFlopsPerElem = Math.ceil(
    (targetComputeUs * REF_GPU.peakFp32Gflops * 1e3) / Math.max(1, numElements)
  );

  return {
    bytesTransferred: payloadBytes * (copyOutputBack ? 2 : 1),
    h2dUs,
    kernelUs,
    d2hUs,
    totalGpuUs,
    pcieTaxPct,
    computeSharePct,
    amortized: computeSharePct >= 50,
    breakEvenFlopsPerElem,
  };
}

export type MemoryTierId = 'register' | 'shared' | 'l2' | 'global';

export interface MemoryTierStats {
  id: MemoryTierId;
  label: string;
  latencyCycles: number;
  relativeBandwidth: number; // TB/s effective chip-wide
  scope: string;
  capacityLabel: string;
  aluUtilizationSingleWarpPct: number;
}

export const MEMORY_TIERS: Record<MemoryTierId, MemoryTierStats> = {
  register: {
    id: 'register',
    label: 'Registers',
    latencyCycles: REF_GPU.latencies.register,
    relativeBandwidth: 120,
    scope: 'Private to 1 Thread',
    capacityLabel: '256 KB / SM (65K x 32-bit)',
    aluUtilizationSingleWarpPct: 100,
  },
  shared: {
    id: 'shared',
    label: 'Shared Memory (SRAM)',
    latencyCycles: REF_GPU.latencies.shared,
    relativeBandwidth: 19,
    scope: 'Shared within 1 Thread Block',
    capacityLabel: 'Up to 100 KB / SM',
    aluUtilizationSingleWarpPct: Number(((1 / (1 + 24)) * 100).toFixed(1)),
  },
  l2: {
    id: 'l2',
    label: 'L2 Cache',
    latencyCycles: REF_GPU.latencies.l2,
    relativeBandwidth: 4.5,
    scope: 'Shared across all SMs',
    capacityLabel: '40–72 MB chip-wide',
    aluUtilizationSingleWarpPct: Number(((1 / (1 + 200)) * 100).toFixed(2)),
  },
  global: {
    id: 'global',
    label: 'Global Memory (HBM/VRAM)',
    latencyCycles: REF_GPU.latencies.global,
    relativeBandwidth: 1.0,
    scope: 'All SMs + Host via PCIe',
    capacityLabel: '16–80 GB off-chip',
    aluUtilizationSingleWarpPct: Number(((1 / (1 + 520)) * 100).toFixed(2)),
  },
};

export interface WarpSlot {
  cycle: number;
  ownerWarp: number | null; // null = STALL bubble
  action: 'compute' | 'issue-load' | 'stall';
}

export interface WarpLatencyHidingResult {
  slots: WarpSlot[];
  aluUtilizationPct: number;
  stallCycles: number;
  computeCycles: number;
  warpsNeededToHideLatency: number;
  latencyFullyHidden: boolean;
}

/**
 * Deterministic SM warp scheduler simulation.
 * Each warp issues a memory load (taking `memLatency` cycles to return),
 * then executes `computeBurst` ALU cycles once data arrives.
 * With enough warps, the scheduler swaps ready warps in with 0-cycle context switch!
 */
export function simulateWarpLatencyHiding(
  activeWarps: number,
  memLatency = 12,
  computeBurst = 3,
  totalCycles = 36
): WarpLatencyHidingResult {
  const warps = Math.max(1, Math.min(16, activeWarps));
  const cyclePerWarpWork = computeBurst + 1; // 1 issue + computeBurst ALU cycles
  // Steady-state staggered dispatch so learners immediately see true SM throughput without cold-start distortion
  const readyAt = Array.from({ length: warps }, (_, w) => w * cyclePerWarpWork);
  const phase: ('need-load' | 'ready-compute')[] = Array.from(
    { length: warps },
    (_, w) => (w === 0 ? 'need-load' : 'ready-compute')
  );
  const computeLeft = Array.from({ length: warps }, (_, w) =>
    w === 0 ? 0 : computeBurst
  );

  // For warps > 1, stagger initial compute readiness so cycles 0..totalCycles represent steady-state SM scheduling
  for (let w = 0; w < warps; w++) {
    if (w === 0) {
      phase[w] = 'need-load';
      readyAt[w] = 0;
      computeLeft[w] = 0;
    } else {
      phase[w] = 'ready-compute';
      readyAt[w] = Math.min(w * cyclePerWarpWork - computeBurst, totalCycles);
      if (readyAt[w] < 1) readyAt[w] = 1;
      computeLeft[w] = computeBurst;
    }
  }

  const slots: WarpSlot[] = [];
  let computeCycles = 0;
  let stallCycles = 0;
  let rrCursor = 0;

  for (let c = 0; c < totalCycles; c++) {
    let chosen: number | null = null;
    let action: WarpSlot['action'] = 'stall';

    for (let offset = 0; offset < warps; offset++) {
      const w = (rrCursor + offset) % warps;
      if (phase[w] === 'ready-compute' && readyAt[w] <= c) {
        chosen = w;
        action = 'compute';
        computeLeft[w] -= 1;
        if (computeLeft[w] <= 0) {
          phase[w] = 'need-load';
          readyAt[w] = c + 1;
        }
        rrCursor = (w + 1) % warps;
        break;
      }
    }

    if (chosen === null) {
      for (let offset = 0; offset < warps; offset++) {
        const w = (rrCursor + offset) % warps;
        if (phase[w] === 'need-load' && readyAt[w] <= c) {
          chosen = w;
          action = 'issue-load';
          phase[w] = 'ready-compute';
          computeLeft[w] = computeBurst;
          readyAt[w] = c + 1 + memLatency;
          rrCursor = (w + 1) % warps;
          break;
        }
      }
    }

    if (action === 'stall') {
      stallCycles++;
    } else {
      computeCycles++;
    }

    slots.push({ cycle: c, ownerWarp: chosen, action });
  }

  const warpsNeededToHideLatency = Math.ceil(memLatency / cyclePerWarpWork) + 1;
  const aluUtilizationPct = Number(((computeCycles / totalCycles) * 100).toFixed(1));

  return {
    slots,
    aluUtilizationPct,
    stallCycles,
    computeCycles,
    warpsNeededToHideLatency,
    latencyFullyHidden: warps >= warpsNeededToHideLatency && aluUtilizationPct >= 88,
  };
}
