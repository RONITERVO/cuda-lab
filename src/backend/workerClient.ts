import {
  executeSimtImageFilter,
  generateProceduralImage,
  type ConvFilterId,
} from '../sim/virtualSimtExecutor';
import type { SimWorkerResponse } from './simWorker';

let sharedWorker: Worker | null = null;
let seqId = 1;
const pending = new Map<number, (res: SimWorkerResponse) => void>();

function getWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') return null;
  if (!sharedWorker) {
    try {
      sharedWorker = new Worker(new URL('./simWorker.ts', import.meta.url), {
        type: 'module',
      });
      sharedWorker.onmessage = (ev: MessageEvent<SimWorkerResponse>) => {
        const cb = pending.get(ev.data.id);
        if (cb) {
          pending.delete(ev.data.id);
          cb(ev.data);
        }
      };
    } catch {
      return null;
    }
  }
  return sharedWorker;
}

/**
 * Executes procedural SIMT 2D image filtering off the main thread in a Web Worker,
 * falling back cleanly to deterministic synchronous execution if Workers are unavailable.
 */
export function runImageKernelAsync(
  width: number,
  height: number,
  filterId: ConvFilterId
): Promise<{ inputPixels: number[]; outputPixels: number[] }> {
  const worker = getWorker();
  if (!worker) {
    const inputPixels = generateProceduralImage(width, height);
    const outputPixels = executeSimtImageFilter(inputPixels, width, height, filterId);
    return Promise.resolve({ inputPixels, outputPixels });
  }
  return new Promise((resolve) => {
    const id = seqId++;
    pending.set(id, (res) =>
      resolve({ inputPixels: res.inputPixels, outputPixels: res.outputPixels })
    );
    worker.postMessage({ id, type: 'filter-image', width, height, filterId });
  });
}
