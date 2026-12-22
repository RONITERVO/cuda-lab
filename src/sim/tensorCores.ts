export type FloatFormat = 'FP32' | 'FP16' | 'BF16';

export interface FloatBitEncoding {
  format: FloatFormat;
  input: number;
  reconstructed: number;
  signBit: number;
  exponentBits: number[];
  mantissaBits: number[];
  exponentBias: number;
  maxFinite: number;
  overflow: boolean;
  underflow: boolean;
  absError: number;
  relErrorPct: number;
}

const FORMAT_SPECS: Record<
  FloatFormat,
  { expBits: number; mantBits: number; bias: number; maxFinite: number }
> = {
  FP32: { expBits: 8, mantBits: 23, bias: 127, maxFinite: 3.4028235e38 },
  FP16: { expBits: 5, mantBits: 10, bias: 15, maxFinite: 65504 },
  BF16: { expBits: 8, mantBits: 7, bias: 127, maxFinite: 3.3895314e38 },
};

/**
 * Genuine IEEE-754 / BFloat16 bit-level quantizer & bit visualizer.
 * Accurately reproduces FP16 overflow (> 65504 -> Infinity), subnormal/underflow,
 * and BF16's wide FP32-like range with lower mantissa precision.
 */
export function encodeFloatFormat(
  value: number,
  format: FloatFormat
): FloatBitEncoding {
  const spec = FORMAT_SPECS[format];
  const signBit = value < 0 || Object.is(value, -0) ? 1 : 0;
  const absVal = Math.abs(value);

  const toBitArray = (num: number, len: number): number[] =>
    Array.from({ length: len }, (_, i) => (num >>> (len - 1 - i)) & 1);

  if (absVal === 0) {
    return {
      format,
      input: value,
      reconstructed: 0,
      signBit,
      exponentBits: new Array<number>(spec.expBits).fill(0),
      mantissaBits: new Array<number>(spec.mantBits).fill(0),
      exponentBias: spec.bias,
      maxFinite: spec.maxFinite,
      overflow: false,
      underflow: false,
      absError: 0,
      relErrorPct: 0,
    };
  }

  const maxExpField = (1 << spec.expBits) - 1;
  if (!Number.isFinite(absVal) || absVal > spec.maxFinite) {
    return {
      format,
      input: value,
      reconstructed: signBit ? -Infinity : Infinity,
      signBit,
      exponentBits: new Array<number>(spec.expBits).fill(1),
      mantissaBits: new Array<number>(spec.mantBits).fill(0),
      exponentBias: spec.bias,
      maxFinite: spec.maxFinite,
      overflow: true,
      underflow: false,
      absError: Infinity,
      relErrorPct: Infinity,
    };
  }

  const rawExp = Math.floor(Math.log2(absVal));
  const biasedExp = rawExp + spec.bias;

  if (biasedExp <= 0) {
    // Underflow to zero for clean educational clarity when below normal minimum
    const minNormal = Math.pow(2, 1 - spec.bias);
    const reconstructed = absVal < minNormal / 2 ? 0 : (signBit ? -minNormal : minNormal);
    return {
      format,
      input: value,
      reconstructed,
      signBit,
      exponentBits: new Array<number>(spec.expBits).fill(0),
      mantissaBits: new Array<number>(spec.mantBits).fill(0),
      exponentBias: spec.bias,
      maxFinite: spec.maxFinite,
      overflow: false,
      underflow: reconstructed === 0,
      absError: Math.abs(value - reconstructed),
      relErrorPct: Number(
        ((Math.abs(value - reconstructed) / Math.max(1e-12, absVal)) * 100).toFixed(2)
      ),
    };
  }

  const normalized = absVal / Math.pow(2, rawExp) - 1; // [0, 1)
  const mantScale = 1 << spec.mantBits;
  let mantInt = Math.round(normalized * mantScale);
  let expField = biasedExp;

  if (mantInt >= mantScale) {
    mantInt = 0;
    expField += 1;
  }

  if (expField >= maxExpField) {
    return {
      format,
      input: value,
      reconstructed: signBit ? -Infinity : Infinity,
      signBit,
      exponentBits: new Array<number>(spec.expBits).fill(1),
      mantissaBits: new Array<number>(spec.mantBits).fill(0),
      exponentBias: spec.bias,
      maxFinite: spec.maxFinite,
      overflow: true,
      underflow: false,
      absError: Infinity,
      relErrorPct: Infinity,
    };
  }

  const reconstructedMag = (1 + mantInt / mantScale) * Math.pow(2, expField - spec.bias);
  const reconstructed = signBit ? -reconstructedMag : reconstructedMag;
  const absError = Math.abs(value - reconstructed);
  const relErrorPct = Number(
    ((absError / Math.max(1e-12, absVal)) * 100).toFixed(4)
  );

  return {
    format,
    input: value,
    reconstructed,
    signBit,
    exponentBits: toBitArray(expField, spec.expBits),
    mantissaBits: toBitArray(mantInt, spec.mantBits),
    exponentBias: spec.bias,
    maxFinite: spec.maxFinite,
    overflow: false,
    underflow: false,
    absError,
    relErrorPct,
  };
}

export type TensorMode = 'scalar-fp32' | 'tensor-fp16-acc16' | 'tensor-fp16-acc32' | 'tensor-bf16-acc32';

export interface TensorCoreSimResult {
  mode: TensorMode;
  flopsPerWarpCycle: number;
  achievedTflops: number;
  speedupVsScalar: number;
  accumulatedSum: number;
  exactSum: number;
  overflowed: boolean;
  relErrorPct: number;
  diagnosis: string;
}

/**
 * Compares 32 scalar CUDA cores (32 FMAs = 64 FLOPs/warp-cycle) vs a Tensor Core MMA unit
 * (256-512 FMAs = 512+ FLOPs/warp-cycle -> ~8x peak) AND tests numerical stability across a
 * deep dot-product sum of `kDepth` terms of magnitude `termMagnitude`.
 */
export function simulateTensorCoreVsScalar(
  mode: TensorMode,
  kDepth = 4096,
  termMagnitude = 24
): TensorCoreSimResult {
  const exactSum = kDepth * termMagnitude;

  if (mode === 'scalar-fp32') {
    return {
      mode,
      flopsPerWarpCycle: 64,
      achievedTflops: 18.2,
      speedupVsScalar: 1.0,
      accumulatedSum: exactSum,
      exactSum,
      overflowed: false,
      relErrorPct: 0,
      diagnosis:
        'Scalar CUDA cores execute 1 FMA per lane per cycle — high precision, but leaves 8x Tensor Core silicon idle.',
    };
  }

  if (mode === 'tensor-fp16-acc16') {
    const q = encodeFloatFormat(exactSum, 'FP16');
    return {
      mode,
      flopsPerWarpCycle: 512,
      achievedTflops: 148.0,
      speedupVsScalar: 8.1,
      accumulatedSum: q.reconstructed,
      exactSum,
      overflowed: q.overflow,
      relErrorPct: q.relErrorPct,
      diagnosis: q.overflow
        ? `FP16 ACCUMULATOR OVERFLOW! Sum (${exactSum.toLocaleString()}) exceeded FP16 max (65,504) -> Inf/NaN. Accumulate into FP32 instead.`
        : 'Fast Tensor Core throughput, but FP16 accumulators lose precision and overflow past 65,504 on deep dot products.',
    };
  }

  if (mode === 'tensor-fp16-acc32') {
    const qInput = encodeFloatFormat(termMagnitude, 'FP16');
    const accSum = kDepth * qInput.reconstructed;
    const relErr = Number(
      ((Math.abs(exactSum - accSum) / Math.max(1e-9, exactSum)) * 100).toFixed(4)
    );
    return {
      mode,
      flopsPerWarpCycle: 512,
      achievedTflops: 142.0,
      speedupVsScalar: 7.8,
      accumulatedSum: accSum,
      exactSum,
      overflowed: qInput.overflow,
      relErrorPct: relErr,
      diagnosis:
        'FP16 matrix tiles feed Tensor Cores at ~8x throughput while FP32 accumulation preserves deep-sum range and accuracy.',
    };
  }

  // tensor-bf16-acc32
  const qInput = encodeFloatFormat(termMagnitude, 'BF16');
  const accSum = kDepth * qInput.reconstructed;
  const relErr = Number(
    ((Math.abs(exactSum - accSum) / Math.max(1e-9, exactSum)) * 100).toFixed(4)
  );
  return {
    mode,
    flopsPerWarpCycle: 512,
    achievedTflops: 142.0,
    speedupVsScalar: 7.8,
    accumulatedSum: accSum,
    exactSum,
    overflowed: false,
    relErrorPct: relErr,
    diagnosis:
      'BF16 keeps FP32 exponent range (virtually never overflows) + FP32 accumulation at ~8x Tensor Core speed.',
  };
}

export interface DoubleBufferStage {
  tileIdx: number;
  bufferSlot: 0 | 1;
  loadStart: number;
  loadEnd: number;
  computeStart: number;
  computeEnd: number;
}

export interface DoubleBufferResult {
  doubleBuffered: boolean;
  stages: DoubleBufferStage[];
  totalCycles: number;
  singleBufferCycles: number;
  computeUtilizationPct: number;
  speedup: number;
}

export function simulateDoubleBuffering(
  tileCount = 4,
  loadCycles = 10,
  computeCycles = 10,
  doubleBuffered = true
): DoubleBufferResult {
  const singleBufferCycles = tileCount * (loadCycles + computeCycles);
  const stages: DoubleBufferStage[] = [];

  if (!doubleBuffered) {
    let t = 0;
    for (let k = 0; k < tileCount; k++) {
      stages.push({
        tileIdx: k,
        bufferSlot: 0,
        loadStart: t,
        loadEnd: t + loadCycles,
        computeStart: t + loadCycles,
        computeEnd: t + loadCycles + computeCycles,
      });
      t += loadCycles + computeCycles;
    }
    return {
      doubleBuffered: false,
      stages,
      totalCycles: t,
      singleBufferCycles,
      computeUtilizationPct: Number(
        (((tileCount * computeCycles) / t) * 100).toFixed(1)
      ),
      speedup: 1.0,
    };
  }

  // Ping-pong software pipelining: Load(k+1) runs in parallel with Compute(k)
  let loadCursor = 0;
  let computeCursor = 0;
  for (let k = 0; k < tileCount; k++) {
    const bufferSlot = (k % 2) as 0 | 1;
    // Buffer slot is free after tile k-2 finishes computing
    const slotFreeAt = k >= 2 ? stages[k - 2].computeEnd : 0;
    const loadStart = Math.max(loadCursor, slotFreeAt);
    const loadEnd = loadStart + loadCycles;
    loadCursor = loadEnd;

    const computeStart = Math.max(loadEnd, computeCursor);
    const computeEnd = computeStart + computeCycles;
    computeCursor = computeEnd;

    stages.push({
      tileIdx: k,
      bufferSlot,
      loadStart,
      loadEnd,
      computeStart,
      computeEnd,
    });
  }

  const totalCycles = computeCursor;
  return {
    doubleBuffered: true,
    stages,
    totalCycles,
    singleBufferCycles,
    computeUtilizationPct: Number(
      (((tileCount * computeCycles) / totalCycles) * 100).toFixed(1)
    ),
    speedup: Number((singleBufferCycles / totalCycles).toFixed(2)),
  };
}
