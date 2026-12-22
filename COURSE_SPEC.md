# CUDA Lab v2 — Course Specification & Interaction Uniqueness Matrix

## 1. Mission & Audience
**CUDA Lab** is an ~11-hour, mobile-first, zero-typing interactive visual course designed for school and self-paced learners (from complete beginners with zero C++/GPU exposure to CS/AI students seeking silicon-level SASS & multi-GPU rigor). It runs 100% statically in any browser (ready for GitHub Pages hosting + offline PWA install).

## 2. Backend & Pedagogical Architecture (v2)
- **Multi-GPU Hardware Profiles (`src/sim/gpuProfiles.ts`):** Live comparison across 5 distinct GPUs (`Ref GPU`, `Laptop RTX 4060M`, `RTX 4090`, `NVIDIA A100`, `NVIDIA H100`) shifting bandwidth slopes, ridge points, SRAM caps, and VRAM capacities in real time.
- **CUDA-to-SASS Hardware Disassembler (`src/sim/sassCompiler.ts`):** Every lab features a dual-mode `CUDA C++` <-> `GPU SASS` assembly mirror annotated with SM execution pipes (`LDST`, `MIO`, `FMA`, `TC`, `CBU`, `ALU`, `XU`, `HOST`) and cycle latencies.
- **Off-Main-Thread Virtual SIMT & AI Tensor Executor (`src/sim/virtualSimtExecutor.ts`, `src/backend/simWorker.ts`):** Web Worker runtime executing procedural 2D image convolution filters, numerical Online Softmax FlashAttention proofs (`diff < 1e-12`), 32-bit `INT4` 8-nibble packing/dequantization, Hopper TMA circular `mbarrier` rings, and Multi-GPU NVLink Ring AllReduce.
- **Adaptive Mastery & Stateless Teacher Receipts (`src/backend/adaptiveEngine.ts`, `src/backend/storageEngine.ts`):** 8-axis GPU Skill Radar, misconception-driven Ramp recommendations, dual `localStorage` + `IndexedDB` persistence, offline PWA Service Worker (`public/sw.js`), and signed stateless `#/verify/<token>` URL receipts (`CLAB-XXXX-XXXX`).

## 3. Interaction Uniqueness Matrix (36 Bespoke Labs + 6 Micro-Ramps)

| ID | Module | Lab | Bespoke Visual Primitive | Unique Direct-Manipulation Mechanic |
|---|---|---|---|---|
| 01 | M1 | The Silicon Floor | Dual CPU 4-core vs GPU 64-lane silicon floor | Drag workload size `N` & serial dependency chain depth; dispatch live race |
| 02 | M1 | The PCIe Bridge Tax | Host RAM <-> PCIe Bridge <-> GPU HBM conveyor | Tune payload size & FLOPs/element; toggle GPU residency vs D2H copy |
| 03 | M1 | Inside an SM | Interactive SM silicon die cutaway | Route operands across HBM/L2/Shared/Regs; inspect cycle latency pulses |
| 04 | M1 | Zero-Cost Warp Switching | SM warp-scheduler cycle lane timeline | Assign 1..8 warps & scrub cycle slots to fill red HBM bubbles |
| 05 | M2 | 1D Vector Add Snapper | Odd-length 1D array with block frames | Resize blocks across `N=29..37`, inspect stray threads, snap `idx < N` guard |
| 06 | M2 | 2D Image Canvas Tiler | Live Web Worker SIMT pixel filter + block stencil | Run Sobel/Sharpen/Blur filters on 2D pixels & reshape block geometry |
| 07 | M2 | Grid-Stride Harvester | Oversized data ribbon + sweeping fixed grid | Scrub wave stepper watching fixed threads leap by `gridDim * blockDim` |
| 08 | M2 | First Kernel Assembler | Split Host/GPU schematic + structural CUDA slots | Tap/snap CUDA tokens (`__global__`, `cudaMalloc`, `<<<g,b>>>`, guard) into slots |
| 09 | M3 | 32-Lane Lockstep March | 32-lane SIMT fork track with active bitmask | Switch branch predicates (`tid%2`, `tid!=0`, `tid<32`) & step serialized passes |
| 10 | M3 | Warp Compaction Puzzle | Mixed A/B 64-lane conveyor belt | Flip/sort scattered lane items or enable branchless `FSELP` predication |
| 11 | M3 | Block Order Chaos | Multi-SM random block dispatcher | Shuffle hardware block dispatch order to expose broken cross-block dependency |
| 12 | M4 | 2D-to-1D Row-Major Accordion | Foldable 2D matrix <-> 1D address tape | Fold/unfold dimension slider & tap cells to map `(row,col) -> row*W+col` |
| 13 | M4 | 128-Byte Coalescing Bus | 32-lane request bus -> 128B DRAM cache trucks | Swap `threadIdx.x`/`y` axis binding to collapse 32 red trucks into 1 green burst |
| 14 | M4 | Naive Transpose Dilemma | Dual Input/Output matrix + dual bus meters | Flip read-coalesced vs write-coalesced mapping & activate SRAM bridge |
| 15 | M4 | AoS vs SoA Layout Transformer | Interleaved vs planar particle memory strip | Switch struct packing & select field (`.x/.y/.z`) to eliminate strided waste |
| 16 | M5 | Shared Tile & Race Detector | Shared SRAM tile + dual warp speed sliders | Toggle Barrier 1 & Barrier 2 independently to witness RAW & WAR corruption |
| 17 | M5 | Branch-Barrier Deadlock Trap | Divergent control-flow gate around `__syncthreads` | Move barrier inside/outside `if (tid < T)` branch to trigger/clear SM freeze |
| 18 | M5 | 32-Bank SRAM Harp | 32-column physical SRAM bank visualizer | Drag access stride, test broadcast, toggle `+1` padding (`[32][33]`) |
| 19 | M5 | Shared Transpose Forge | 3-stage pipeline: Read -> Padded SRAM -> Write | Wire read orientation, tile padding, barrier, and write orientation |
| 20 | M6 | Live Roofline Explorer | Multi-GPU interactive log-log Roofline plot | Drag FLOPs & Bytes + swap GPUs (`4060M..H100`) across memory & compute roofs |
| 21 | M6 | Naive Matmul Redundancy X-Ray | Matrix `A x B = C` HBM fetch heatmap | Tap output cells & scrub `k`-loop counting redundant global loads per float |
| 22 | M6 | Climb 1: Coalesced Matmul | Live Matmul warp access mapper + L1 broadcast | Swap warp `row`/`col` indexing & inspect Matrix A L1 warp broadcast |
| 23 | M6 | Climb 2: Shared Tiling Choreographer | Sliding `T x T` tile windows over `A` and `B` | Choose tile size `T`, scrub tile phases, push `T` past 48 KB SRAM cap |
| 24 | M6 | Climb 3: Register Blocking | Per-thread `TM x TN` outer-product register grid | Expand micro-tile `1x1 -> 8x8 -> 16x16` to balance reuse vs register spilling |
| 25 | M6 | Climb 4: Vectorized `float4` | 128-bit lane packer + 16-byte alignment ruler | Toggle `LDG.32`/`LDG.128`, transpose shared store, drag base byte offset |
| 26 | M7 | Occupancy & SM Tank | Multi-GPU 4-tank SM resource balancer | Tune block size, regs/thread, SRAM/block & compare occupancy vs ILP throughput |
| 27 | M7 | Parallel Reduction Tree | Interactive 1024->1 morphing binary reduction tree | Morph 4 stages up to `__shfl_down_sync` register lane swaps |
| 28 | M7 | Atomic Contention Jam | Histogram bin queue simulator (Global vs Shared) | Trigger hot-bin serialization, then activate privatized shared-memory bins |
| 29 | M7 | Async Streams Waterfall | Multi-stream H2D / Compute / D2H Gantt canvas | Split batches across 1..4 streams & toggle Pageable vs Pinned host memory |
| 30 | M8 | Scalar vs Tensor Core Engine | Dual scalar ALU array vs `MMA` tile matrix unit | Switch Scalar/Tensor & FP32/FP16/BF16-acc modes inspecting range & throughput |
| 31 | M8 | Double-Buffering Conveyor | Single vs ping-pong dual shared-buffer pipeline | Toggle `cp.async` staging to overlap Load(`k+1`) behind Compute(`k`) |
| 32 | M8 | Capstone Profiler Climb | Nsight visual profiler + 4 kernels + Multi-GPU | Profile Matmul/Conv2D/Softmax/FlashAttn across 5 GPUs & export `.cu` |
| 33 | M9 | FlashAttention Tile Fusion | `N x N` HBM explosion meter + Online Softmax stepper | Scale `N` to 16K, fuse `QK^T -> Online Softmax -> PV` in SRAM with 0 numeric loss |
| 34 | M9 | INT4 LLM Weight Unpacker | 32-bit hex 8-nibble register unpacker | Inspect bitwise INT4 shift/mask, compare fused vs unfused HBM trap on 4060M |
| 35 | M9 | Hopper TMA & Warp Spec | Producer-Consumer circular `mbarrier` SRAM ring | Offload addr regs to TMA & tune 1..4 circular ring stages to >90% H100 SOL |
| 36 | M9 | Multi-GPU NVLink Ring | 4-GPU topology + 6-wave Reduce-Scatter/All-Gather | Switch PCIe Server -> Ring -> 900 GB/s NVLink Ring & scrub 6 shard waves |
| RA | Ramp | Bytes & Addresses | Interactive 32-bit float / 128B cache-line ruler | Tap bits/floats to feel byte offsets & cache-line boundaries |
| RB | Ramp | Pointers & Offsets | Base address ribbon + sliding offset caliper | Drag base pointer & index offset to compute `ptr[i]` visually |
| RC | Ramp | Matrix Multiply Geometry | Highlighted row-dot-column projector | Tap any output cell `C[r,c]` to step its exact row×col dot product |
| RD | Ramp | Floating-Point Precision | Interactive Sign/Exponent/Mantissa bit inspector | Flip presets across FP32/FP16/BF16 to observe overflow, underflow & rounding |
| RE | Ramp | Binary & Warp Bitmasks | Interactive 8-bit thread ID bit-flipper | Flip bits `2^0..2^7` seeing `tid >> 5` (Warp) and `tid & 31` (Lane/Bank) |
| RF | Ramp | Latency vs. Bandwidth Pipe | Dynamic length-vs-width packet pipe simulator | Adjust pipe length (latency), width (bandwidth) & in-flight packet count |
