import { REF_GPU } from './hardware';
import type { GpuHardwareSpec, RooflinePoint } from './types';

export function evaluateRooflineOnGpu(
  label: string,
  flops: number,
  bytes: number,
  useTensorCores = false,
  achievedEfficiency = 1.0,
  gpu: GpuHardwareSpec = REF_GPU
): RooflinePoint {
  const safeBytes = Math.max(1e-6, bytes);
  const ai = flops / safeBytes;
  const peakGflops = useTensorCores
    ? gpu.peakTensorFp16Gflops
    : gpu.peakFp32Gflops;
  const ridgePoint = Number((peakGflops / gpu.peakBandwidthGBs).toFixed(1));

  const memBoundCap = gpu.peakBandwidthGBs * ai;
  const attainableGflops = Math.min(peakGflops, memBoundCap);
  const achievedGflops = attainableGflops * Math.min(1, Math.max(0, achievedEfficiency));

  let regime: RooflinePoint['regime'] = 'memory-bound';
  if (Math.abs(ai - ridgePoint) / Math.max(1e-3, ridgePoint) < 0.12) {
    regime = 'ridge';
  } else if (ai > ridgePoint) {
    regime = 'compute-bound';
  }

  return {
    label,
    arithmeticIntensity: Number(ai.toFixed(3)),
    achievedGflops: Number(achievedGflops.toFixed(1)),
    attainableGflops: Number(attainableGflops.toFixed(1)),
    peakGflops,
    ridgePoint,
    regime,
    utilizationPct: Number(((achievedGflops / peakGflops) * 100).toFixed(2)),
    useTensorCores,
  };
}

export function evaluateRoofline(
  label: string,
  flops: number,
  bytes: number,
  useTensorCores = false,
  achievedEfficiency = 1.0
): RooflinePoint {
  return evaluateRooflineOnGpu(label, flops, bytes, useTensorCores, achievedEfficiency, REF_GPU);
}
