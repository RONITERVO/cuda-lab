import { REF_GPU } from './hardware';

export interface BankQueueInfo {
  bankId: number;
  lanes: number[];
  uniqueWords: number[];
  conflictDepth: number; // distinct word addresses colliding on this bank (broadcasts collapse to 1!)
  isBroadcast: boolean;
}

export interface SharedBankResult {
  wordIndices: number[];
  banks: BankQueueInfo[];
  maxConflictWay: number; // 1 = conflict-free, 2..32 = N-way conflict
  totalCycles: number;
  broadcastBankCount: number;
  isConflictFree: boolean;
}

/**
 * Exact 32-bank NVIDIA Shared Memory bank conflict simulator.
 * - 32 banks, 4-byte word width: bank = wordIndex % 32.
 * - Broadcast Rule: multiple warp lanes reading the EXACT SAME word address
 *   in the same bank do NOT conflict (they are served in 1 broadcast cycle).
 * - Distinct word addresses mapping to the same bank serialize (N-way conflict).
 */
export function simulateSharedBankAccess(
  wordIndices: number[]
): SharedBankResult {
  const bankLanes: number[][] = Array.from(
    { length: REF_GPU.sharedBanks },
    () => []
  );
  const bankWords: Set<number>[] = Array.from(
    { length: REF_GPU.sharedBanks },
    () => new Set<number>()
  );

  wordIndices.forEach((wordIdx, lane) => {
    const normalizedWord = ((wordIdx % 1048576) + 1048576) % 1048576;
    const bank = normalizedWord % REF_GPU.sharedBanks;
    bankLanes[bank].push(lane);
    bankWords[bank].add(wordIdx);
  });

  let maxConflictWay = 1;
  let broadcastBankCount = 0;

  const banks: BankQueueInfo[] = bankLanes.map((lanes, bankId) => {
    const uniqueWords = Array.from(bankWords[bankId]);
    const conflictDepth = uniqueWords.length;
    const isBroadcast = lanes.length > 1 && uniqueWords.length === 1;
    if (isBroadcast) broadcastBankCount++;
    if (conflictDepth > maxConflictWay) {
      maxConflictWay = conflictDepth;
    }
    return {
      bankId,
      lanes,
      uniqueWords,
      conflictDepth,
      isBroadcast,
    };
  });

  return {
    wordIndices,
    banks,
    maxConflictWay,
    totalCycles: maxConflictWay,
    broadcastBankCount,
    isConflictFree: maxConflictWay === 1,
  };
}

/**
 * Simulates Warp 0 accessing 32 floats with a configurable stride,
 * OR broadcast mode (all 32 threads reading word 0).
 */
export function simulateStridedSharedAccess(
  stride: number,
  broadcastMode = false
): SharedBankResult {
  const words = Array.from({ length: REF_GPU.warpSize }, (_, lane) =>
    broadcastMode ? 0 : lane * stride
  );
  return simulateSharedBankAccess(words);
}

/**
 * Simulates Warp 0 reading column `col` of `float tile[32][32 + padding]`.
 * - padding = 0 -> stride 32 -> 32-way conflict (32 cycles)
 * - padding = 1 -> stride 33 -> gcd(33, 32) = 1 -> 1-way (conflict-free!)
 */
export function simulateSharedTileColumnRead(
  padding: number,
  col = 0
): SharedBankResult {
  const rowStride = REF_GPU.sharedBanks + Math.max(0, padding);
  const words = Array.from(
    { length: REF_GPU.warpSize },
    (_, row) => row * rowStride + col
  );
  return simulateSharedBankAccess(words);
}
