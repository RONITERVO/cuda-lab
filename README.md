# CUDA Lab — Interactive Visual GPU, CUDA & SASS Course (~11 Hours)

**CUDA Lab** is a standalone, open-source, **mobile-first, zero-typing** interactive visual course designed to make GPU architecture, CUDA C++, NVIDIA SASS assembly, and modern AI kernel optimization click from first principles—without needing an NVIDIA GPU, backend server, or external API keys.

Inspired by the visual intuition and optimization climb of Zachary Huang's *"Give Me 1 Hour, I'll Make CUDA Click Forever"*, CUDA Lab expands that journey into **~11 hours of hands-on direct manipulation** across **9 modules, 36 completely bespoke hardware labs, 5 switchable GPU silicon profiles, a live CUDA-to-SASS disassembler, and 6 adaptive prerequisite micro-ramps**.

---

## Core Architecture & Features

- **Zero Narrative Lectures & Zero Typing:** Every lab puts a live simulated GPU instrument directly in your hands (`Explore -> Break -> Diagnose -> Fix -> Feel the Speedup`) using 100% touch/mouse manipulation.
- **No Flashcards or Generic Quizzes:** Every single concept has its own unique hardware machine backed by a deterministic Virtual GPU, Memory Transaction & SIMT Tensor Engine (`src/sim/`, `src/backend/`).
- **Live Multi-GPU Silicon Switcher:** Swap mid-lab between **Reference GPU**, **Laptop RTX 4060M**, **Desktop RTX 4090**, **NVIDIA A100**, and **NVIDIA H100** to watch HBM bandwidth roofs, ridge points, SRAM capacities, and VRAM limits shift in real time.
- **Movable Overscreen ELI5 Voice Copilot ("Core"):** An always-present, freely draggable Silicon Pet companion (`src/copilot/`) with an adaptive speech bubble, live observer telemetry status (`Observing`, `Spotted it`, `Quick tip`, `Speaking`, `Cheering`), word-by-word synchronized transcripts, and **max-3 zero-typing clickable choices** backed by **235 pre-scripted, pre-recorded Gemini native-audio MP3 clips** (`public/assets/syncvoice/`).
- **Dual CUDA C++ ↔ NVIDIA SASS Disassembler:** Every lab includes a synchronized code inspector that toggles between high-level CUDA C++ and compiled GPU SASS machine instructions (`LDG.E.128`, `LDS.U`, `BAR.SYNC`, `SHFL.DOWN.PT`, `HMMA.16816.F32`, `UTMALSG`) with SM execution pipe & cycle latency tags.
- **8-Axis Skill Radar & Signed Classroom Receipts:**
  - Resilient dual `localStorage` + `IndexedDB` persistence + installable **Offline Mobile PWA** (`manifest.webmanifest` + `sw.js`).
  - **Stateless Verifiable Teacher Links (`#/verify/<token>`):** Students can copy a cryptographically signed completion receipt (`CLAB-XXXX-XXXX`) verifiable directly on GitHub Pages with zero backend server or student accounts.

---

## Curriculum Overview (9 Modules • 36 Labs • 6 Ramps)

| Module | Topic | Labs | Est. Time |
|---|---|---|---|
| **M1** | Why GPUs Exist — Latency vs. Throughput, PCIe Tax, SM Cutaway & Warp Switching | Labs 1–4 | ~60 min |
| **M2** | Parallel Thinking — 1D/2D Grids, Web Worker Pixel Filters, Grid-Stride & Kernel Pipeline | Labs 5–8 | ~75 min |
| **M3** | Warps & SIMT Lockstep — 32-Lane Divergence, Compaction & Block Independence | Labs 9–11 | ~70 min |
| **M4** | Memory & Coalescing — Row-Major Accordion, 128B Bus Trucks, Transpose & AoS/SoA | Labs 12–15 | ~85 min |
| **M5** | Shared Memory & Banks — `__syncthreads()` RAW/WAR Races, Deadlocks & 32-Bank Harp | Labs 16–19 | ~90 min |
| **M6** | The Matmul Climb — Multi-GPU Roofline, Naive X-Ray, Coalescing, Tiling, Reg Blocking & `float4` | Labs 20–25 | ~110 min |
| **M7** | Parallel Patterns & Streams — SM Occupancy Tank, Warp Shuffles, Privatized Atomics & Streams | Labs 26–29 | ~90 min |
| **M8** | Tensor Cores & Capstone — Mixed Precision MMA, Double Buffering & 4-Kernel Visual Profiler | Labs 30–32 | ~100 min |
| **M9** | Modern AI & Multi-GPU — FlashAttention Fusion, INT4 LLMs, Hopper TMA & NVLink AllReduce Ring | Labs 33–36 | ~95 min |

**+ 6 On-Demand Visual Prerequisite Micro-Ramps:** *Bytes & Cache Lines*, *Pointers & Offsets*, *Matrix Multiply Geometry*, *FP32/FP16/BF16 Bits*, *Binary & Warp Bitmasks*, and *Latency vs. Bandwidth Pipe*.

---

## Local Development & Verification

```bash
npm install
npm test          # Run all 35 Virtual GPU, SIMT Tensor, SASS & Signed Receipt unit tests
npm run dev           # Start local dev server
npm run voice:extract # Deterministically extract .syncvoice/project.json (235 spoken lines)
npm run build         # Type-check and build static GitHub Pages bundle into ./dist
npm run preview       # Preview the production static build locally
npm run audit:e2e     # Headless Chromium verification of all 36 labs, 6 ramps & movable Voice Copilot
```

---

## Deploying to GitHub Pages

1. Push this directory to a GitHub repository (`main` branch).
2. In GitHub **Settings -> Pages**, set **Source** to **GitHub Actions**.
3. `.github/workflows/deploy.yml` runs unit tests, builds `./dist` with relative paths (`base: './'`), and publishes automatically.

## License

MIT License — see [LICENSE](./LICENSE).
