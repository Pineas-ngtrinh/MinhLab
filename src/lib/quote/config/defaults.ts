// Nạp cấu hình mặc định của máy in, bảng giá rate_card.json và hệ số model_resource.json.
import modelSource from './model_v3.json';
import resourceModel from './model_resource.json';
import metadata from './model_v3_metadata.json';
import printerSource from './printer.json';
import rateCardSource from './rate_card.json';
import type { QuoteConfig } from '../quote';
import type { ModelParams, PrinterConfig, RateCard } from '../types';

export const DEFAULT_PRINTER_CONFIG: PrinterConfig = {
  version: printerSource.version,
  slicingProfileId: printerSource.slicingProfileId,
  buildVolumeMm: printerSource.buildVolumeMm,
  nozzleDiameterMm: printerSource.nozzleDiameterMm,
  layerHeightMm: printerSource.layerHeightMm,
  supports: 'auto',
  slicerVersion: printerSource.slicerVersion,
};

// Model cũ chỉ dùng đối chiếu/quay lại; không phải model mặc định của website.
export const V3_MODEL_PARAMS: ModelParams = {
  version: `minhlab-stl-v${modelSource.version}`,
  slicingProfileId: 'bambu_a1mini_04_020_auto_pei_02.08.02.61',
  provisional: true,
  supportedMaterials: ['PLA', 'PETG', 'TPU'],
  densityGPerCm3: { PLA: 1.26, PETG: 1.28, TPU: 1.22 },
  targets: modelSource.targets,
  usableXyMm: modelSource.usable_xy_mm,
  assumedBrimWidthMm: modelSource.assumed_brim_width_mm,
  trainedScaleRange: modelSource.trained_scale_range,
  relativeErrorP90: metadata.relativeErrorP90,
};

// Model đang dùng: model_resource.json, chứa hệ số và thang đo đã xuất từ Python.
// Trong JSON, targets.grams và targets.time_min là hai bộ hệ số cho hai đầu ra khác nhau.
// Model học từ kết quả slicer, không học giá bán và chưa chứng minh sai số trên máy in thật.
export const DEFAULT_MODEL_PARAMS: ModelParams = {
  version: resourceModel.version,
  slicingProfileId: 'bambu_a1mini_04_020_auto_pei_02.08.02.61',
  provisional: true,
  supportedMaterials: ['PLA', 'PETG', 'TPU'],
  densityGPerCm3: { PLA: 1.26, PETG: 1.28, TPU: 1.22 },
  // Đây là hai bộ hệ số được estimate.ts truyền vào predictRegression().
  targets: {
    grams: { ...resourceModel.targets.grams, engine: 'nonnegative_resource_ridge' },
    time_min: { ...resourceModel.targets.time_min, engine: 'nonnegative_resource_ridge' },
  },
  usableXyMm: resourceModel.usable_xy_mm,
  assumedBrimWidthMm: resourceModel.brim_mm,
  trainedScaleRange: resourceModel.scale_range,
  maxHeightMm: resourceModel.max_height_mm,
  requiredProfile: { nozzleDiameterMm: 0.4, layerHeightMm: 0.2, supports: 'auto', slicerVersion: '02.08.02.61' },
  relativeErrorP90: resourceModel.relativeErrorP90,
};

// Đơn giá do xưởng cấu hình độc lập; sửa giá không làm đổi dự đoán gram/phút.
export const DEFAULT_RATE_CARD: RateCard = {
  version: rateCardSource.version,
  currency: 'VND',
  pricePerGramVnd: rateCardSource.pricePerGramVnd,
  profitIncludedInMaterialPrice: rateCardSource.profitIncludedInMaterialPrice,
  electricityVndPerHour: rateCardSource.electricityVndPerHour,
  laborVnd: rateCardSource.laborVnd,
  shippingFeeVnd: rateCardSource.shippingFeeVnd,
  freeShippingAboveProductVnd: rateCardSource.freeShippingAboveProductVnd,
  rounding: 'half_up_vnd',
};

// Muốn biết website đang dùng model nào, bắt đầu từ đây: mặc định trỏ tới DEFAULT_MODEL_PARAMS.
// V3_QUOTE_CONFIG bên dưới chỉ giữ bản cũ để đối chiếu/quay lại.
export const DEFAULT_QUOTE_CONFIG: QuoteConfig = {
  model: DEFAULT_MODEL_PARAMS, printer: DEFAULT_PRINTER_CONFIG, rateCard: DEFAULT_RATE_CARD,
};

export const V3_QUOTE_CONFIG: QuoteConfig = {
  model: V3_MODEL_PARAMS, printer: DEFAULT_PRINTER_CONFIG, rateCard: DEFAULT_RATE_CARD,
};
