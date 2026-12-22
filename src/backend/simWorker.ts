import {
  executeSimtImageFilter,
  generateProceduralImage,
  type ConvFilterId,
} from '../sim/virtualSimtExecutor';

export interface SimWorkerRequest {
  id: number;
  type: 'filter-image';
  width: number;
  height: number;
  filterId: ConvFilterId;
}

export interface SimWorkerResponse {
  id: number;
  inputPixels: number[];
  outputPixels: number[];
}

self.onmessage = (ev: MessageEvent<SimWorkerRequest>) => {
  const req = ev.data;
  if (req.type === 'filter-image') {
    const inputPixels = generateProceduralImage(req.width, req.height);
    const outputPixels = executeSimtImageFilter(
      inputPixels,
      req.width,
      req.height,
      req.filterId
    );
    const resp: SimWorkerResponse = {
      id: req.id,
      inputPixels,
      outputPixels,
    };
    self.postMessage(resp);
  }
};
