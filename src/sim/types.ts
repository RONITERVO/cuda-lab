export type DepthLevel = 'intuition' | 'mechanism' | 'silicon';

export interface GpuHardwareSpec {
  name: string;
  smCount: number;
  warpSize: number;
  maxWarpsPerSm: number;
  maxThreadsPerSm: number;
  maxBlocksPerSm: number;
  maxThreadsPerBlock: number;
  registersPerSm: number;
  maxRegistersPerThread: number;
  sharedMemBytesPerSm: number;
  maxSharedMemPerBlock: number;
  sharedBanks: number;
  sharedBankWidthBytes: number;
  l1CacheLineBytes: number;
  l2SectorBytes: number;
  peakBandwidthGBs: number;
  peakFp32Gflops: number;
  peakTensorFp16Gflops: number;
  pcieBandwidthGBs: number;
  pcieLatencyUs: number;
  latencies: {
    register: number;
    shared: number;
    l2: number;
    global: number;
  };
}

export interface RooflinePoint {
  label: string;
  arithmeticIntensity: number; // FLOPs / Byte
  achievedGflops: number;
  attainableGflops: number;
  peakGflops: number;
  ridgePoint: number;
  regime: 'memory-bound' | 'ridge' | 'compute-bound';
  utilizationPct: number;
  useTensorCores?: boolean;
}
