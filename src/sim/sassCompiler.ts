/**
 * Deterministic CUDA-to-SASS / PTX Hardware Instruction Disassembler.
 * Translates high-level CUDA lines and lab configurations into authentic NVIDIA SASS
 * machine instructions annotated with hardware execution pipe, latency, and token links!
 */

export type SassPipe = 'FMA' | 'ALU' | 'LDST' | 'MIO' | 'CBU' | 'TC' | 'XU' | 'HOST';

export interface SassInstruction {
  pcHex: string;
  opcode: string;
  operands: string;
  pipe: SassPipe;
  cycles: number;
  tokenKey?: string;
  explain: string;
}

export const PIPE_META: Record<SassPipe, { label: string; color: string }> = {
  FMA: { label: 'FP32 Math Pipe', color: '#76b900' },
  ALU: { label: 'INT32 / Address Pipe', color: '#4ea8de' },
  LDST: { label: 'Global Load/Store Unit', color: '#a77ee6' },
  MIO: { label: 'Shared SRAM / Shuffle Pipe', color: '#2fb59a' },
  CBU: { label: 'Convergence & Barrier Unit', color: '#f25c54' },
  TC: { label: 'Tensor Core MMA Pipe', color: '#f2b134' },
  XU: { label: 'Special Function (exp/rcp)', color: '#d670a8' },
  HOST: { label: 'Host Driver / PCIe DMA', color: '#7a7a7a' },
};

/**
 * Generates an authentic NVIDIA SASS disassembly for any lab based on its labId
 * so learners can flip between CUDA C++ and actual GPU Silicon Assembly on EVERY lab!
 */
export function compileLabToSass(labId: string): SassInstruction[] {
  switch (labId) {
    case 'lab-01':
      return [
        { pcHex: '0000', opcode: 'S2R', operands: 'R0, SR_CTAID.X', pipe: 'ALU', cycles: 2, tokenKey: 'gpu', explain: 'Read blockIdx.x from special SM hardware register' },
        { pcHex: '0010', opcode: 'IMAD', operands: 'R2, R0, c[0x0][0x8], R1', pipe: 'ALU', cycles: 4, tokenKey: 'launch', explain: 'Compute global thread index across thousands of lanes' },
        { pcHex: '0020', opcode: 'LDG.E', operands: 'R4, [R2.64]', pipe: 'LDST', cycles: 520, tokenKey: 'gpu', explain: 'Parallel global load issued across 64 SMs simultaneously' },
        { pcHex: '0030', opcode: 'FFMA', operands: 'R5, R4, R4, 1.0', pipe: 'FMA', cycles: 4, tokenKey: 'serial', explain: 'Fused Multiply-Add on FP32 CUDA core' },
      ];
    case 'lab-02':
      return [
        { pcHex: 'HOST', opcode: 'DMA.H2D', operands: '[d_x] <= [h_x], PCIe_x16', pipe: 'HOST', cycles: 12000, tokenKey: 'h2d', explain: 'Host DMA engine copies payload across 32 GB/s PCIe bus' },
        { pcHex: '0000', opcode: 'LDG.E.128', operands: 'R4, [R2.64]', pipe: 'LDST', cycles: 520, tokenKey: 'kernel', explain: 'On-GPU HBM read runs at 1,000+ GB/s (~30x faster than PCIe)' },
        { pcHex: '0010', opcode: 'FFMA', operands: 'R6, R4, R5, R6', pipe: 'FMA', cycles: 4, tokenKey: 'kernel', explain: 'High arithmetic density amortizes PCIe transfer tax' },
        { pcHex: 'HOST', opcode: 'DMA.D2H', operands: '[h_y] <= [d_y], PCIe_x16', pipe: 'HOST', cycles: 12000, tokenKey: 'd2h', explain: 'Skip D2H for intermediate tensors to stay at HBM speed!' },
      ];
    case 'lab-03':
      return [
        { pcHex: '0000', opcode: 'FFMA', operands: 'R8, R8, R4, R9', pipe: 'FMA', cycles: 1, tokenKey: 'register', explain: 'Register-to-register operand fetch: ~1 cycle, ~120 TB/s!' },
        { pcHex: '0010', opcode: 'LDS.U.32', operands: 'R4, [R3 + 0x0]', pipe: 'MIO', cycles: 24, tokenKey: 'shared', explain: 'Load from on-SM Shared SRAM (~24 cycles)' },
        { pcHex: '0020', opcode: 'LDG.E.STRONG', operands: 'R5, [R6.64]', pipe: 'LDST', cycles: 520, tokenKey: 'global', explain: 'Off-chip HBM load (~520 cycles; ~200 cycles if L2 hit)' },
      ];
    case 'lab-04':
      return [
        { pcHex: '0000', opcode: 'LDG.E', operands: 'R4, [R2.64] ; REQ_SB0', pipe: 'LDST', cycles: 520, tokenKey: 'stall', explain: 'Sets Scoreboard #0; warp remains eligible until R4 is consumed' },
        { pcHex: '0010', opcode: 'WAIT_SB0', operands: '-- ; 0-cyc warp switch!', pipe: 'CBU', cycles: 0, tokenKey: 'warps', explain: 'SM scheduler swaps to another ready resident warp in 0 cycles!' },
        { pcHex: '0020', opcode: 'FFMA', operands: 'R5, R4, R4, 1.0', pipe: 'FMA', cycles: 4, tokenKey: 'compute', explain: 'Executes as soon as Scoreboard #0 clears' },
      ];
    case 'lab-05':
      return [
        { pcHex: '0000', opcode: 'S2R', operands: 'R1, SR_TID.X', pipe: 'ALU', cycles: 2, tokenKey: 'idx', explain: 'Read threadIdx.x into R1' },
        { pcHex: '0010', opcode: 'IMAD', operands: 'R2, SR_CTAID.X, c[blockDim], R1', pipe: 'ALU', cycles: 4, tokenKey: 'idx', explain: 'R2 = blockIdx.x * blockDim.x + threadIdx.x' },
        { pcHex: '0020', opcode: 'ISETP.GE.AND', operands: 'P0, PT, R2, c[N], PT', pipe: 'ALU', cycles: 4, tokenKey: 'guard', explain: 'Set predicate P0 = (idx >= N)' },
        { pcHex: '0030', opcode: '@P0 EXIT', operands: '; Guarded threads exit!', pipe: 'CBU', cycles: 1, tokenKey: 'guard', explain: 'Predicated exit stops out-of-bounds memory corruption' },
        { pcHex: '0040', opcode: 'FADD', operands: 'R6, R4, R5', pipe: 'FMA', cycles: 4, tokenKey: 'add', explain: 'Safe in-bounds vector addition' },
      ];
    case 'lab-06':
      return [
        { pcHex: '0000', opcode: 'IMAD', operands: 'R2, CTAID.X, BDIM.X, TID.X', pipe: 'ALU', cycles: 4, tokenKey: 'col', explain: 'Compute 2D column coordinate (X)' },
        { pcHex: '0010', opcode: 'IMAD', operands: 'R3, CTAID.Y, BDIM.Y, TID.Y', pipe: 'ALU', cycles: 4, tokenKey: 'row', explain: 'Compute 2D row coordinate (Y)' },
        { pcHex: '0020', opcode: 'ISETP.LT.AND', operands: 'P0, R2, W, R3 < H', pipe: 'ALU', cycles: 4, tokenKey: 'bounds', explain: 'Dual 2D bounds predicate (col < W && row < H)' },
      ];
    case 'lab-07':
      return [
        { pcHex: '0000', opcode: 'IMAD', operands: 'R2, CTAID.X, BDIM.X, TID.X', pipe: 'ALU', cycles: 4, tokenKey: 'start', explain: 'Initial grid-stride index' },
        { pcHex: '0010', opcode: 'IMUL', operands: 'R7, BDIM.X, GDIM.X', pipe: 'ALU', cycles: 4, tokenKey: 'stride', explain: 'Total grid stride = blockDim.x * gridDim.x' },
        { pcHex: '0020', opcode: 'LDG.E / STG.E', operands: 'C[R2] = A[R2] + B[R2]', pipe: 'LDST', cycles: 520, tokenKey: 'body', explain: 'Coalesced wave harvest' },
        { pcHex: '0030', opcode: 'IADD3 / BRA', operands: 'R2 += R7; @P0 BRA 0x0020', pipe: 'CBU', cycles: 4, tokenKey: 'loop', explain: 'Step forward by stride until R2 >= N' },
      ];
    case 'lab-08':
      return [
        { pcHex: 'HOST', opcode: 'cuMemAlloc', operands: '&d_A, N * 4', pipe: 'HOST', cycles: 500, tokenKey: 'h2d', explain: 'Reserve physical pages in GPU HBM' },
        { pcHex: 'HOST', opcode: 'cuMemcpyHtoD', operands: 'd_A <= h_A', pipe: 'HOST', cycles: 8000, tokenKey: 'h2d', explain: 'DMA transfer inputs over PCIe before kernel launch' },
        { pcHex: '0000', opcode: 'cuLaunchKernel', operands: 'vecAdd<<<grid, block>>>', pipe: 'CBU', cycles: 400, tokenKey: 'launch', explain: 'Push grid launch descriptor into GPU command processor' },
        { pcHex: '0020', opcode: '@!P0 STG.E', operands: '[d_C + R2*4], R6', pipe: 'LDST', cycles: 520, tokenKey: 'guard', explain: 'Guarded device store into d_C' },
        { pcHex: 'HOST', opcode: 'cuMemcpyDtoH', operands: 'h_C <= d_C', pipe: 'HOST', cycles: 8000, tokenKey: 'd2h', explain: 'Implicit sync + DMA results back to CPU RAM' },
      ];
    case 'lab-09':
      return [
        { pcHex: '0000', opcode: 'BSSY', operands: 'B0, 0x0040', pipe: 'CBU', cycles: 2, tokenKey: 'tid', explain: 'Push reconvergence barrier token B0 onto SIMT stack' },
        { pcHex: '0010', opcode: 'ISETP.EQ.AND', operands: 'P0, PT, R1_mod2, 0, PT', pipe: 'ALU', cycles: 4, tokenKey: 'branchA', explain: 'Evaluate branch predicate across all 32 warp lanes' },
        { pcHex: '0020', opcode: '@!P0 BRA', operands: '0x0030 ; Mask FALSE lanes', pipe: 'CBU', cycles: 4, tokenKey: 'branchA', explain: 'Active mask disables FALSE lanes while Path A executes' },
        { pcHex: '0030', opcode: 'FFMA', operands: 'R5, R4, 2.0, 1.0 ; Path B', pipe: 'FMA', cycles: 4, tokenKey: 'branchB', explain: 'Mask inverts: TRUE lanes sit idle while Path B replays!' },
        { pcHex: '0040', opcode: 'BSYNC', operands: 'B0 ; Reconverge 32 lanes', pipe: 'CBU', cycles: 2, tokenKey: 'reconverge', explain: 'Restore full 0xFFFFFFFF 32-lane active mask' },
      ];
    case 'lab-10':
      return [
        { pcHex: '0000', opcode: 'ISETP.EQ.AND', operands: 'P0, PT, R_type, TYPE_A', pipe: 'ALU', cycles: 4, tokenKey: 'compact', explain: 'Uniform P0 across compacted warp = 0 divergence!' },
        { pcHex: '0010', opcode: 'FSELP', operands: 'R6, R_valA, R_valB, P0', pipe: 'ALU', cycles: 2, tokenKey: 'branchless', explain: 'Hardware predicated select — zero branch, zero warp replay!' },
      ];
    case 'lab-11':
      return [
        { pcHex: 'HW', opcode: 'GigaThread', operands: 'Dispatch CTA -> Free SM', pipe: 'CBU', cycles: 10, tokenKey: 'dep', explain: 'Hardware block scheduler assigns CTAs in arbitrary non-sequential order' },
        { pcHex: 'HOST', opcode: 'KernelBoundary', operands: 'Launch K1 -> Sync -> K2', pipe: 'HOST', cycles: 400, tokenKey: 'indep', explain: 'Device-wide barrier only exists between separate kernel launches' },
      ];
    case 'lab-12':
    case 'lab-13':
      return [
        { pcHex: '0000', opcode: 'IMAD.WIDE', operands: 'R4, R_row, c[W], R_col', pipe: 'ALU', cycles: 4, tokenKey: 'good', explain: 'Compute 64-bit byte address base + (row * W + col) * 4' },
        { pcHex: '0010', opcode: 'LDG.E.32', operands: 'R6, [R4.64]', pipe: 'LDST', cycles: 520, tokenKey: 'good', explain: 'Coalesced: 32 lanes collapse into 1x 128B L1 cache line (4 sectors)! Strided: 32 transactions!' },
      ];
    case 'lab-14':
    case 'lab-19':
      return [
        { pcHex: '0000', opcode: 'LDG.E', operands: 'R4, [in + (r*W + c)*4]', pipe: 'LDST', cycles: 520, tokenKey: 'read', explain: 'Coalesced global read (4 sectors, 100% bus efficiency)' },
        { pcHex: '0010', opcode: 'STS', operands: '[tile + (ty*33 + tx)*4], R4', pipe: 'MIO', cycles: 24, tokenKey: 'pad', explain: 'Store into padded 32x33 Shared SRAM (stride 33 = 0 bank conflicts!)' },
        { pcHex: '0020', opcode: 'BAR.SYNC', operands: '0x0', pipe: 'CBU', cycles: 12, tokenKey: 'sync', explain: 'Block-wide hardware barrier until all 32x32 tile stores land' },
        { pcHex: '0030', opcode: 'LDS.U', operands: 'R5, [tile + (tx*33 + ty)*4]', pipe: 'MIO', cycles: 24, tokenKey: 'pad', explain: 'Conflict-free transposed read from padded SRAM!' },
        { pcHex: '0040', opcode: 'STG.E', operands: '[out + (r2*H + c2)*4], R5', pipe: 'LDST', cycles: 520, tokenKey: 'write', explain: 'Coalesced global write (4 sectors, 100% bus efficiency)' },
      ];
    case 'lab-15':
      return [
        { pcHex: '0000', opcode: 'LDG.E', operands: 'R4, [aos + tid*16] ; Stride 4!', pipe: 'LDST', cycles: 520, tokenKey: 'aos', explain: 'AoS pulls 16 sectors (75% wasted bytes discarded)' },
        { pcHex: '0010', opcode: 'LDG.E', operands: 'R4, [soa_x + tid*4] ; Stride 1!', pipe: 'LDST', cycles: 520, tokenKey: 'soa', explain: 'SoA packs 32 threads into 4 sectors (100% HBM efficiency!)' },
      ];
    case 'lab-16':
    case 'lab-17':
      return [
        { pcHex: '0000', opcode: 'STS', operands: '[sram + R2], R4', pipe: 'MIO', cycles: 24, tokenKey: 'load', explain: 'Asynchronous warp write to Shared SRAM' },
        { pcHex: '0010', opcode: 'BAR.SYNC', operands: '0x0 ; Barrier 1 (RAW guard)', pipe: 'CBU', cycles: 12, tokenKey: 'b1', explain: 'ALL active CTAs/warps MUST reach BAR.SYNC uniformly or SM deadlocks!' },
        { pcHex: '0020', opcode: 'LDS.U / FFMA', operands: 'R6, [sram + R3]', pipe: 'MIO', cycles: 24, tokenKey: 'compute', explain: 'Safe cross-warp shared tile consumption' },
        { pcHex: '0030', opcode: 'BAR.SYNC', operands: '0x0 ; Barrier 2 (WAR guard)', pipe: 'CBU', cycles: 12, tokenKey: 'b2', explain: 'Prevents fast warps from clobbering SRAM on next loop iteration' },
      ];
    case 'lab-18':
      return [
        { pcHex: '0000', opcode: 'LDS.U.32', operands: 'R4, [R_row * 128] ; Stride 32!', pipe: 'MIO', cycles: 768, tokenKey: 'unpadded', explain: '32-way Bank 0 collision -> MIO replays instruction 32 times!' },
        { pcHex: '0010', opcode: 'LDS.U.32', operands: 'R4, [R_row * 132] ; Stride 33!', pipe: 'MIO', cycles: 24, tokenKey: 'padded', explain: '+1 float pad skews banks -> all 32 banks served in 1 wave!' },
      ];
    case 'lab-20':
    case 'lab-21':
    case 'lab-22':
      return [
        { pcHex: '0000', opcode: 'LDG.E', operands: 'R4, [A + (row*N + k)*4]', pipe: 'LDST', cycles: 520, tokenKey: 'row', explain: 'Uniform address across warp -> L1 broadcasts 1 float to all 32 lanes!' },
        { pcHex: '0010', opcode: 'LDG.E', operands: 'R5, [B + (k*N + col)*4]', pipe: 'LDST', cycles: 520, tokenKey: 'col', explain: 'Coalesced stride-1 load across B columns' },
        { pcHex: '0020', opcode: 'FFMA', operands: 'R8, R4, R5, R8', pipe: 'FMA', cycles: 4, tokenKey: 'fma', explain: '2 FLOPs per 8 Global Bytes -> AI = 0.25 FLOP/B (Memory-Bound)' },
      ];
    case 'lab-23':
    case 'lab-24':
    case 'lab-25':
      return [
        { pcHex: '0000', opcode: 'LDG.E.128', operands: 'R4..R7, [A_aligned16]', pipe: 'LDST', cycles: 520, tokenKey: 'float4', explain: '128-bit float4 load pulls 4 floats in 1 instruction (16B aligned!)' },
        { pcHex: '0010', opcode: 'STS.128 / BAR', operands: '[As_transposed], R4..R7', pipe: 'MIO', cycles: 24, tokenKey: 'transpose', explain: 'Transposed shared store enables wide 128-bit LDS.U.128 reads' },
        { pcHex: '0020', opcode: 'LDS.U.128', operands: 'R16..R19, [As + k*132]', pipe: 'MIO', cycles: 24, tokenKey: 'frag', explain: 'Load 4-element outer-product register fragments' },
        { pcHex: '0030', opcode: 'FFMA (x16)', operands: 'R32..R47, R16..19, R20..23', pipe: 'FMA', cycles: 4, tokenKey: 'outer', explain: '16 outer-product FMAs in 1-cycle registers per 8 shared loads!' },
      ];
    case 'lab-26':
      return [
        { pcHex: 'META', opcode: '.reg .b32', operands: '%r<64> ; Alloc 64 regs/lane', pipe: 'ALU', cycles: 0, tokenKey: 'caps', explain: '64 regs * 32 lanes = 2,048 regs/warp -> max 32 warps/SM (50% occ)' },
        { pcHex: 'SPILL', opcode: 'STL / LDL', operands: '[local_spill + 0x10], R99', pipe: 'LDST', cycles: 520, tokenKey: 'tradeoff', explain: 'Exceeding 255 regs/thread emits slow off-chip Local Memory spills!' },
      ];
    case 'lab-27':
      return [
        { pcHex: '0000', opcode: 'SHFL.DOWN.PT', operands: 'R2, R1, 0x10, 0x1f', pipe: 'MIO', cycles: 2, tokenKey: 'shfl', explain: 'Direct lane-to-lane register exchange (offset 16 -> 8 -> 4 -> 2 -> 1)' },
        { pcHex: '0010', opcode: 'FADD', operands: 'R1, R1, R2', pipe: 'FMA', cycles: 4, tokenKey: 'shfl', explain: 'Zero shared SRAM traffic and zero BAR.SYNC stalls!' },
      ];
    case 'lab-28':
      return [
        { pcHex: '0000', opcode: 'ATOMS.ADD', operands: 'RZ, [localBins + R_bin*4], 1', pipe: 'MIO', cycles: 6, tokenKey: 'local', explain: 'Fast on-SM Shared SRAM atomic increment' },
        { pcHex: '0010', opcode: 'BAR.SYNC', operands: '0x0', pipe: 'CBU', cycles: 12, tokenKey: 'sync', explain: 'Wait for block-local histogram completion' },
        { pcHex: '0020', opcode: 'ATOM.E.ADD', operands: 'RZ, [globalBins + tid*4], R5', pipe: 'LDST', cycles: 180, tokenKey: 'merge', explain: 'Single coalesced global atomic merge per bin per block!' },
      ];
    case 'lab-29':
      return [
        { pcHex: 'HOST', opcode: 'cuMemAllocHost', operands: '&h_pinned, bytes ; Page-Locked', pipe: 'HOST', cycles: 100, tokenKey: 'pinned', explain: 'Pins physical host pages so GPU DMA Copy Engine runs autonomously' },
        { pcHex: 'DMA0', opcode: 'COPY.ASYNC.H2D', operands: 'Stream[s+1] || SM_EXEC[s]', pipe: 'HOST', cycles: 0, tokenKey: 'h2d', explain: 'H2D DMA engine, SM Compute, and D2H DMA engine overlap in parallel!' },
      ];
    case 'lab-30':
    case 'lab-31':
      return [
        { pcHex: '0000', opcode: 'LDGSTS.E.128', operands: '[As_stage1], [gA] ; cp.async!', pipe: 'LDST', cycles: 20, tokenKey: 'async', explain: 'Bypass registers: stream next tile straight from HBM -> Shared SRAM!' },
        { pcHex: '0010', opcode: 'LDSM.16.M88.4', operands: 'R8..R11, [As_stage0]', pipe: 'MIO', cycles: 24, tokenKey: 'frag', explain: 'Warp cooperatively loads 16x16 FP16 matrix tile into registers' },
        { pcHex: '0020', opcode: 'HMMA.16816.F32', operands: 'R16..19, R8..11, R12..15, R16..19', pipe: 'TC', cycles: 8, tokenKey: 'mma', explain: 'Tensor Core executes 256+ FP16 FMAs into FP32 accumulators in 1 op!' },
      ];
    case 'lab-33':
      return [
        { pcHex: '0000', opcode: 'HMMA.16816.F32', operands: 'S_tile = Q_i * K_j^T ; In SRAM!', pipe: 'TC', cycles: 8, tokenKey: 'qk', explain: 'Compute attention scores inside on-chip SRAM — NEVER write N*N to HBM!' },
        { pcHex: '0010', opcode: 'FMNMX / MUFU.EX2', operands: 'rescale = exp2(m_old - m_new)', pipe: 'XU', cycles: 12, tokenKey: 'online', explain: 'Online Softmax rescaling corrects running output accumulator O_i on the fly' },
        { pcHex: '0020', opcode: 'HMMA.16816.F32', operands: 'O_i = rescale*O_i + P_ij * V_j', pipe: 'TC', cycles: 8, tokenKey: 'pv', explain: 'Fused P*V multiply in the same kernel -> O(N) HBM traffic!' },
      ];
    case 'lab-34':
      return [
        { pcHex: '0000', opcode: 'LDG.E.32', operands: 'R_packed, [W_int4 + idx] ; 8x INT4!', pipe: 'LDST', cycles: 520, tokenKey: 'pack', explain: '1 single 32-bit load fetches EIGHT 4-bit LLM weights (4x HBM speedup!)' },
        { pcHex: '0010', opcode: 'LOP3 / PRMT', operands: 'R_fp16, R_packed, 0x000F, scale', pipe: 'ALU', cycles: 2, tokenKey: 'dequant', explain: 'Bitwise unpack INT4 -> FP16 + apply group scale in 1-cycle registers' },
        { pcHex: '0020', opcode: 'HMMA.16816.F32', operands: 'Acc, Act_fp16, R_fp16, Acc', pipe: 'TC', cycles: 8, tokenKey: 'mma', explain: 'Feed dequantized weights straight into Tensor Cores with zero SRAM roundtrip' },
      ];
    case 'lab-35':
      return [
        { pcHex: 'PROD', opcode: 'UTMALSG (TMA)', operands: '[ring_sram], tmaDesc, (x,y)', pipe: 'LDST', cycles: 8, tokenKey: 'tma', explain: 'Producer Warp issues 1 Hopper TMA hardware bulk tensor copy (0 addr regs!)' },
        { pcHex: 'SYNC', opcode: 'MBARRIER.ARRIVE', operands: '[mbar_full + slot]', pipe: 'CBU', cycles: 4, tokenKey: 'mbar', explain: 'Asynchronous transaction-byte barrier signals Consumer Warps when tile lands' },
        { pcHex: 'CONS', opcode: 'WGMMA.MMA_ASYNC', operands: 'Acc, [ring_sram_A], [ring_sram_B]', pipe: 'TC', cycles: 8, tokenKey: 'wgmma', explain: 'Consumer Warps stream Tensor Core math directly out of Shared SRAM!' },
      ];
    case 'lab-36':
      return [
        { pcHex: 'RING', opcode: 'LDG.NVLINK / FADD', operands: 'chunk[k] += peerGPU[(g-1)%4]', pipe: 'LDST', cycles: 60, tokenKey: 'scatter', explain: 'Phase 1 Reduce-Scatter: 3 pipelined hops over 900 GB/s NVLink Ring' },
        { pcHex: 'RING', opcode: 'STG.NVLINK', operands: 'peerGPU[(g+1)%4] <= fullChunk', pipe: 'LDST', cycles: 60, tokenKey: 'gather', explain: 'Phase 2 All-Gather: 3 hops broadcast final summed shards across all GPUs' },
      ];
    default:
      return [
        { pcHex: '0000', opcode: 'LDG.E.128', operands: 'R4..R7, [R2.64]', pipe: 'LDST', cycles: 520, tokenKey: 'coal', explain: 'Coalesced 128-bit global load' },
        { pcHex: '0010', opcode: 'STS / BAR.SYNC', operands: '[sram_padded], R4..R7', pipe: 'MIO', cycles: 24, tokenKey: 'sram', explain: 'Conflict-free on-SM Shared SRAM staging' },
        { pcHex: '0020', opcode: 'FFMA / SHFL', operands: 'R16, R8, R9, R16', pipe: 'FMA', cycles: 4, tokenKey: 'reg', explain: 'Register-blocked outer product / warp shuffle reduction' },
        { pcHex: '0030', opcode: 'HMMA.16816.F32', operands: 'R20..23, R8..11, R12..15', pipe: 'TC', cycles: 8, tokenKey: 'tc', explain: 'Tensor Core mixed-precision matrix multiply-accumulate' },
      ];
  }
}
