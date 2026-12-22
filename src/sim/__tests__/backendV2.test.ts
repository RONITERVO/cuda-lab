import { describe, expect, it } from 'vitest';
import {
  GPU_PROFILES,
  GPU_PROFILE_LIST,
  compileLabToSass,
  PIPE_META,
  generateProceduralImage,
  executeSimtImageFilter,
  simulateFlashAttention,
  simulateInt4WeightDequant,
  simulateWarpSpecialization,
  simulateMultiGpuAllReduce,
  evaluateRooflineOnGpu,
  computeSmOccupancy,
  simulateMatmul,
  NAIVE_MATMUL_CONFIG,
  profileCapstoneKernel,
  INITIAL_CAPSTONE_OPTS,
} from '../index';
import {
  computeSkillRadar,
  computeMasteryRank,
  getAdaptiveRecommendation,
  createMasteryReceipt,
  verifyMasteryReceipt,
  encodeReceiptToUrlToken,
  decodeReceiptFromUrlToken,
} from '../../backend/adaptiveEngine';

describe('Multi-GPU Hardware Profiles & Architecture Scaling', () => {
  it('exposes 5 distinct GPU profiles with distinct ridge points and SRAM budgets', () => {
    expect(GPU_PROFILE_LIST.length).toBe(5);

    const laptop = evaluateRooflineOnGpu('Test', 100, 10, false, 1.0, GPU_PROFILES.rtx4060m);
    const desktop = evaluateRooflineOnGpu('Test', 100, 10, false, 1.0, GPU_PROFILES.rtx4090);
    const a100 = evaluateRooflineOnGpu('Test', 100, 10, true, 1.0, GPU_PROFILES.a100);
    const h100 = evaluateRooflineOnGpu('Test', 100, 10, true, 1.0, GPU_PROFILES.h100);

    expect(desktop.ridgePoint).toBeGreaterThan(laptop.ridgePoint);
    expect(h100.peakGflops).toBeGreaterThan(a100.peakGflops * 2.5);
    expect(GPU_PROFILES.h100.hasTmaAndWarpSpec).toBe(true);
    expect(GPU_PROFILES.rtx4060m.hasTmaAndWarpSpec).toBe(false);

    // H100 228KB SRAM/SM fits more 48KB blocks per SM than a 100KB Ada SM!
    const occAda = computeSmOccupancy(256, 32, 48 * 1024, 1.0, GPU_PROFILES.rtx4090);
    const occHopper = computeSmOccupancy(256, 32, 48 * 1024, 1.0, GPU_PROFILES.h100);
    expect(occHopper.activeBlocksPerSm).toBeGreaterThan(occAda.activeBlocksPerSm);

    // Matmul scales higher on H100 than Laptop 4060M
    const optCfg = {
      ...NAIVE_MATMUL_CONFIG,
      coalesced: true,
      useSharedTiling: true,
      tileSize: 32,
      sharedPadding: true,
      regTileM: 4,
      regTileN: 4,
      useFloat4: true,
      doubleBuffered: true,
      useTensorCores: true,
    };
    expect(simulateMatmul(optCfg, GPU_PROFILES.h100).achievedGflops).toBeGreaterThan(
      simulateMatmul(optCfg, GPU_PROFILES.rtx4060m).achievedGflops * 5
    );
  });
});

describe('CUDA-to-SASS Hardware Disassembler', () => {
  it('disassembles all 36 labs into valid NVIDIA SASS instructions with valid hardware pipes', () => {
    for (let n = 1; n <= 36; n++) {
      const labId = `lab-${String(n).padStart(2, '0')}`;
      const sass = compileLabToSass(labId);
      expect(sass.length).toBeGreaterThanOrEqual(2);
      for (const inst of sass) {
        expect(inst.opcode.length).toBeGreaterThan(1);
        expect(PIPE_META[inst.pipe]).toBeDefined();
        expect(inst.explain.length).toBeGreaterThan(10);
      }
    }
  });
});

describe('Virtual SIMT Numerical Executor & Modern AI Kernels (Module 9)', () => {
  it('executes procedural 2D image convolution filters numerically', () => {
    const img = generateProceduralImage(18, 12);
    expect(img.length).toBe(216);

    const idOut = executeSimtImageFilter(img, 18, 12, 'identity');
    expect(idOut[50]).toBeCloseTo(img[50], 5);

    const edgeOut = executeSimtImageFilter(img, 18, 12, 'edge-sobel');
    const blurOut = executeSimtImageFilter(img, 18, 12, 'gaussian-blur');
    expect(edgeOut).not.toEqual(blurOut);
  });

  it('proves FlashAttention online tiled Softmax matches exact 3-pass Softmax while eliminating O(N^2) HBM matrix', () => {
    const std = simulateFlashAttention(16384, 64, 64, false, 'rtx4060m');
    const flash = simulateFlashAttention(16384, 64, 64, true, 'rtx4060m');

    expect(std.attentionMatrixHbmMB).toBeGreaterThan(500);
    expect(std.fitsInVram).toBe(false); // 32 heads * 1 GB blows past 8 GB laptop VRAM!

    expect(flash.attentionMatrixHbmMB).toBe(0);
    expect(flash.fitsInVram).toBe(true);
    expect(flash.totalHbmTrafficMB).toBeLessThan(std.totalHbmTrafficMB / 10);
    expect(flash.maxNumericalDiff).toBeLessThan(1e-12);
    expect(flash.onlineSteps.length).toBe(4);
  });

  it('packs 8 INT4 weights per 32-bit register and penalizes unfused HBM dequantization', () => {
    const fp16 = simulateInt4WeightDequant('FP16', true);
    const int4Unfused = simulateInt4WeightDequant('INT4', false);
    const int4Fused = simulateInt4WeightDequant('INT4', true);

    expect(int4Fused.weightsPer32BitReg).toBe(8);
    expect(int4Fused.packedHex32).toMatch(/^0x[0-9A-F]{8}$/);
    expect(int4Fused.speedupVsFp16).toBeGreaterThan(3.0);
    expect(int4Unfused.tokensPerSec).toBeLessThan(fp16.tokensPerSec); // Unfused HBM roundtrip is slower than FP16!
  });

  it('models Hopper TMA address-register offload and 3-stage Warp Specialization', () => {
    const legacy = simulateWarpSpecialization('symmetric-legacy', 1);
    const tmaOnly = simulateWarpSpecialization('tma-only', 2);
    const warpSpec = simulateWarpSpecialization('warp-specialized-tma', 3);

    expect(tmaOnly.addrRegsPerThread).toBeLessThan(legacy.addrRegsPerThread);
    expect(warpSpec.achievedTflops).toBeGreaterThan(tmaOnly.achievedTflops);
    expect(warpSpec.mathPipeUtilizationPct).toBeGreaterThanOrEqual(90);
  });

  it('models 4-GPU NVLink Ring AllReduce 2*(G-1) waves beating PCIe Parameter Server', () => {
    const ps = simulateMultiGpuAllReduce('pcie-parameter-server', 4, 512);
    const pcieRing = simulateMultiGpuAllReduce('pcie-ring', 4, 512);
    const nvlinkRing = simulateMultiGpuAllReduce('nvlink-ring', 4, 512);

    expect(nvlinkRing.stepFrames.length).toBe(6); // 3 Reduce-Scatter + 3 All-Gather
    expect(pcieRing.allReduceTimeMs).toBeLessThan(ps.allReduceTimeMs);
    expect(nvlinkRing.speedupVsServer).toBeGreaterThan(40);
  });

  it('profiles the 4th Capstone workload (Fused FlashAttention) cleanly', () => {
    const naive = profileCapstoneKernel('flash_attn', INITIAL_CAPSTONE_OPTS, 'a100');
    const opt = profileCapstoneKernel(
      'flash_attn',
      {
        coalescedIndexing: true,
        sharedCaching: true,
        bankPadding: true,
        registerOrWarpOpt: true,
        vectorizedFloat4: true,
        asyncOrTensorBoost: true,
      },
      'a100'
    );
    expect(naive.targetReached).toBe(false);
    expect(opt.targetReached).toBe(true);
    expect(opt.generatedCudaCode).toContain('flash_attention_fwd');
  });
});

describe('Adaptive Mastery Engine & Signed Classroom Receipts', () => {
  it('computes 8-axis skill radar, rank progression, and misconception-driven ramp suggestions', () => {
    const progress = {
      'lab-01': { stagesCompleted: [0, 1, 2], misconceptionsEncountered: [], fastTracked: false, timeSpentSec: 600, lastStageIndex: 2 },
      'lab-18': { stagesCompleted: [0], misconceptionsEncountered: ['bank-32-way'], fastTracked: false, timeSpentSec: 200, lastStageIndex: 0 },
    };
    const radar = computeSkillRadar(progress);
    expect(radar.length).toBe(8);
    expect(radar[0].scorePct).toBe(25);

    const rank = computeMasteryRank(1, 36);
    expect(rank.title).toBe('Silicon Explorer');
    expect(computeMasteryRank(36, 36).title).toBe('CUDA Systems Architect');

    const rec = getAdaptiveRecommendation(progress, [], ['lab-01', 'lab-18'], 'lab-18');
    expect(rec.kind).toBe('ramp');
    expect(rec.targetId).toBe('ramp-bits');
  });

  it('signs, encodes, decodes, verifies authentic receipts, and rejects tampered receipts', () => {
    const receipt = createMasteryReceipt({
      masteredLabs: 24,
      totalLabs: 36,
      stagesSolved: 78,
      totalStages: 108,
      rampsDone: 5,
      bugsCaught: 19,
      activeMinutes: 420,
      gpusTested: 4,
      axisScores: [100, 100, 100, 75, 75, 50, 50, 33],
      issuedDate: '2026-12-22',
    });

    expect(receipt.sig).toMatch(/^CLAB-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(verifyMasteryReceipt(receipt).valid).toBe(true);

    const token = encodeReceiptToUrlToken(receipt);
    const decoded = decodeReceiptFromUrlToken(token);
    expect(decoded).not.toBeNull();
    expect(verifyMasteryReceipt(decoded!).valid).toBe(true);

    // Tamper with masteredLabs (+1) -> signature MUST fail!
    const tampered = { ...decoded!, masteredLabs: 36 };
    expect(verifyMasteryReceipt(tampered).valid).toBe(false);
  });
});
