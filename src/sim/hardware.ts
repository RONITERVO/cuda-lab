import type { GpuHardwareSpec } from './types';

/**
 * Reference modern NVIDIA Ampere/Ada-class virtual GPU spec.
 * Values are chosen to be both hardware-authentic and mentally transparent:
 * - FP32 ridge point = 20,000 GFLOP/s / 1,000 GB/s = 20 FLOP/Byte
 * - Tensor FP16 ridge point = 160,000 / 1,000 = 160 FLOP/Byte
 * - 128B L1 cache line = 32 x 4-byte floats = 1 warp
 * - 32B L2 sector = 8 x 4-byte floats = 1/4 warp
 * - 32 shared-memory banks x 4B = 1 bank per warp lane
 */
export const REF_GPU: GpuHardwareSpec = {
  name: 'CUDA Lab Virtual GPU (Ampere/Ada-Class)',
  smCount: 64,
  warpSize: 32,
  maxWarpsPerSm: 64,
  maxThreadsPerSm: 2048,
  maxBlocksPerSm: 32,
  maxThreadsPerBlock: 1024,
  registersPerSm: 65536,
  maxRegistersPerThread: 255,
  sharedMemBytesPerSm: 100 * 1024, // 100 KB configurable SRAM
  maxSharedMemPerBlock: 48 * 1024, // 48 KB default static shared cap
  sharedBanks: 32,
  sharedBankWidthBytes: 4,
  l1CacheLineBytes: 128,
  l2SectorBytes: 32,
  peakBandwidthGBs: 1000, // 1 TB/s HBM/GDDR
  peakFp32Gflops: 20000, // 20 TFLOP/s scalar FP32
  peakTensorFp16Gflops: 160000, // 160 TFLOP/s Tensor Core FP16->FP32
  pcieBandwidthGBs: 32, // PCIe 4.0 x16
  pcieLatencyUs: 25,
  latencies: {
    register: 1,
    shared: 24,
    l2: 200,
    global: 520,
  },
};
