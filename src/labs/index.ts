import type { ComponentType } from 'react';
import type { LabRuntimeProps } from '../curriculum/types';

// Module 1: Why GPUs Exist
import { Lab01SiliconFloor } from './m1/Lab01SiliconFloor';
import { Lab02PcieBridge } from './m1/Lab02PcieBridge';
import { Lab03SmCutaway } from './m1/Lab03SmCutaway';
import { Lab04WarpLatencyHiding } from './m1/Lab04WarpLatencyHiding';

// Module 2: Parallel Thinking
import { Lab05VectorSnapper } from './m2/Lab05VectorSnapper';
import { Lab06ImageTiler2D } from './m2/Lab06ImageTiler2D';
import { Lab07GridStrideHarvester } from './m2/Lab07GridStrideHarvester';
import { Lab08FirstKernelAssembler } from './m2/Lab08FirstKernelAssembler';

// Module 3: Warps & SIMT Lockstep
import { Lab09WarpLockstep } from './m3/Lab09WarpLockstep';
import { Lab10WarpCompaction } from './m3/Lab10WarpCompaction';
import { Lab11BlockOrderChaos } from './m3/Lab11BlockOrderChaos';

// Module 4: Memory Hierarchy & Global Coalescing
import { Lab12RowMajorAccordion } from './m4/Lab12RowMajorAccordion';
import { Lab13CoalescingBus } from './m4/Lab13CoalescingBus';
import { Lab14NaiveTranspose } from './m4/Lab14NaiveTranspose';
import { Lab15AosVsSoa } from './m4/Lab15AosVsSoa';

// Module 5: Shared Memory, Synchronization & Bank Conflicts
import { Lab16SyncRaceDetector } from './m5/Lab16SyncRaceDetector';
import { Lab17DeadlockTrap } from './m5/Lab17DeadlockTrap';
import { Lab18BankConflictHarp } from './m5/Lab18BankConflictHarp';
import { Lab19SharedTransposeForge } from './m5/Lab19SharedTransposeForge';

// Module 6: The Matmul Optimization Climb & Roofline Mastery
import { Lab20RooflineExplorer } from './m6/Lab20RooflineExplorer';
import { Lab21NaiveMatmulXray } from './m6/Lab21NaiveMatmulXray';
import { Lab22ClimbCoalesced } from './m6/Lab22ClimbCoalesced';
import { Lab23ClimbTiled } from './m6/Lab23ClimbTiled';
import { Lab24ClimbRegBlock } from './m6/Lab24ClimbRegBlock';
import { Lab25ClimbFloat4 } from './m6/Lab25ClimbFloat4';

// Module 7: Parallel Algorithms, Occupancy & Streams
import { Lab26OccupancyBalancer } from './m7/Lab26OccupancyBalancer';
import { Lab27ReductionTree } from './m7/Lab27ReductionTree';
import { Lab28AtomicHistogram } from './m7/Lab28AtomicHistogram';
import { Lab29AsyncStreams } from './m7/Lab29AsyncStreams';

// Module 8: Tensor Cores, Pipelining & Capstone Climb
import { Lab30TensorCores } from './m8/Lab30TensorCores';
import { Lab31DoubleBuffering } from './m8/Lab31DoubleBuffering';
import { Lab32CapstoneProfiler } from './m8/Lab32CapstoneProfiler';

// Module 9: Modern AI & Multi-GPU Systems
import { Lab33FlashAttention } from './m9/Lab33FlashAttention';
import { Lab34Int4Quantizer } from './m9/Lab34Int4Quantizer';
import { Lab35HopperTmaWarpSpec } from './m9/Lab35HopperTmaWarpSpec';
import { Lab36MultiGpuRing } from './m9/Lab36MultiGpuRing';

export const LAB_REGISTRY: Record<string, ComponentType<LabRuntimeProps>> = {
  'lab-01': Lab01SiliconFloor,
  'lab-02': Lab02PcieBridge,
  'lab-03': Lab03SmCutaway,
  'lab-04': Lab04WarpLatencyHiding,
  'lab-05': Lab05VectorSnapper,
  'lab-06': Lab06ImageTiler2D,
  'lab-07': Lab07GridStrideHarvester,
  'lab-08': Lab08FirstKernelAssembler,
  'lab-09': Lab09WarpLockstep,
  'lab-10': Lab10WarpCompaction,
  'lab-11': Lab11BlockOrderChaos,
  'lab-12': Lab12RowMajorAccordion,
  'lab-13': Lab13CoalescingBus,
  'lab-14': Lab14NaiveTranspose,
  'lab-15': Lab15AosVsSoa,
  'lab-16': Lab16SyncRaceDetector,
  'lab-17': Lab17DeadlockTrap,
  'lab-18': Lab18BankConflictHarp,
  'lab-19': Lab19SharedTransposeForge,
  'lab-20': Lab20RooflineExplorer,
  'lab-21': Lab21NaiveMatmulXray,
  'lab-22': Lab22ClimbCoalesced,
  'lab-23': Lab23ClimbTiled,
  'lab-24': Lab24ClimbRegBlock,
  'lab-25': Lab25ClimbFloat4,
  'lab-26': Lab26OccupancyBalancer,
  'lab-27': Lab27ReductionTree,
  'lab-28': Lab28AtomicHistogram,
  'lab-29': Lab29AsyncStreams,
  'lab-30': Lab30TensorCores,
  'lab-31': Lab31DoubleBuffering,
  'lab-32': Lab32CapstoneProfiler,
  'lab-33': Lab33FlashAttention,
  'lab-34': Lab34Int4Quantizer,
  'lab-35': Lab35HopperTmaWarpSpec,
  'lab-36': Lab36MultiGpuRing,
};
