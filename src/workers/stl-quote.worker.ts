// Trích hình học STL trong Web Worker để không khóa giao diện; worker không upload file.
import { DEFAULT_PRINTER_CONFIG, analyzeStl, type MeshFeatures } from '../lib/quote';

type StlQuoteWorkerResponse =
  | { status: 'success'; features: MeshFeatures }
  | { status: 'error'; message: string };

interface StlQuoteWorkerScope {
  onmessage: ((event: MessageEvent<ArrayBuffer>) => void) | null;
  postMessage: (message: StlQuoteWorkerResponse) => void;
}

const workerScope = self as unknown as StlQuoteWorkerScope;

workerScope.onmessage = (event) => {
  try {
    // Nhận bytes từ giao diện, trả MeshFeatures để quote core dự đoán gram/thời gian.
    const features = analyzeStl(new Uint8Array(event.data), {
      buildVolumeMm: DEFAULT_PRINTER_CONFIG.buildVolumeMm,
    });
    workerScope.postMessage({ status: 'success', features });
  } catch (error) {
    workerScope.postMessage({
      status: 'error',
      message: error instanceof Error ? error.message : 'Không phân tích được tệp STL.',
    });
  }
};
