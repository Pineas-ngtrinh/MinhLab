/**
 * Chỗ nối các bước dự đoán cho một file STL.
 * originalFeatures là hình học đã đọc từ file; params là vật liệu, scale và infill khách chọn.
 * config chứa model đã train và cấu hình máy in; hàm không tự học thêm từ file khách gửi.
 */
import { scaleMeshFeatures, type BuildVolumeMm, type MeshFeatures, type QuoteFlag } from '../stl/analyze';
import type { ModelParams, PrinterConfig, PrintEstimate, QuoteParams } from '../types';
import { modelFeatures } from './model-features';
import { predictRegression } from './regression';

export interface EstimateConfig {
  readonly model: ModelParams;
  readonly printer: PrinterConfig;
}

export function estimatePrint(
  originalFeatures: MeshFeatures,
  params: QuoteParams,
  config: EstimateConfig,
  buildVolumeMm: BuildVolumeMm = config.printer.buildVolumeMm,
): PrintEstimate & { readonly flags: readonly QuoteFlag[] } {
  const model = config.model;

  // Brim là vành bám bàn ở quanh mẫu. Trừ chỗ cho brim ở hai phía trước khi kiểm tra khổ in.
  // Kích thước chỉ thay đổi theo scale khách chọn; hàm không tự xoay hoặc ép nhỏ để vừa máy.
  const brim = model.assumedBrimWidthMm * 2;
  const scaledFeatures = scaleMeshFeatures(originalFeatures, params.scale, {
    w: Math.min(buildVolumeMm.w, model.usableXyMm[0] - brim),
    d: Math.min(buildVolumeMm.d, model.usableXyMm[1] - brim),
    h: Math.min(buildVolumeMm.h, model.maxHeightMm ?? buildVolumeMm.h),
  });
  const flags = new Set<QuoteFlag>(scaledFeatures.flags);

  // Flag là dấu nhắc xưởng kiểm tra, không phải dữ liệu dùng để train.
  // MODEL_PROVISIONAL nghĩa là kết quả còn tạm tính, chưa thay thế báo giá xưởng duyệt.
  // Những cấu hình khác profile đã train được đánh dấu OUT_OF_TRAINING_RANGE.
  if (model.provisional) flags.add('MODEL_PROVISIONAL');
  if (config.printer.slicingProfileId !== model.slicingProfileId ||
    !model.supportedMaterials.includes(params.material) ||
    params.scale < model.trainedScaleRange[0] || params.scale > model.trainedScaleRange[1] ||
    ![0.15, 0.4, 0.8].includes(params.infill)) flags.add('OUT_OF_TRAINING_RANGE');
  if (model.requiredProfile && (config.printer.nozzleDiameterMm !== model.requiredProfile.nozzleDiameterMm ||
    config.printer.layerHeightMm !== model.requiredProfile.layerHeightMm || config.printer.supports !== model.requiredProfile.supports ||
    config.printer.slicerVersion !== model.requiredProfile.slicerVersion)) flags.add('OUT_OF_TRAINING_RANGE');

  const geometry = originalFeatures.modelGeometry;
  if (!geometry) {
    flags.add('MISSING_MODEL_GEOMETRY');
    // Các số 0 chỉ giữ đúng dạng kết quả khi thiếu hình học; có flag nên không dùng để báo giá.
    return {
      materialVolumeMm3: 0,
      massG: 0,
      timeS: 0,
      massRangeG: [0, 0],
      timeRangeS: [0, 0],
      scaledFeatures,
      flags: Array.from(flags)
    };
  }

  // Tính một bảng đặc trưng từ hình học và lựa chọn in của khách.
  const features = modelFeatures(geometry, params.scale, params.material, params.infill);

  // Cùng đầu vào nhưng hai bộ hệ số khác nhau: targets.grams tính g, targets.time_min tính phút.
  // Hai lời gọi này chỉ dự đoán; không gọi Python, slicer hay dịch vụ AI bên ngoài.
  const massG = predictRegression(model.targets.grams, features);

  // Phần tính giá nhận giây nên phải nhân 60. Ví dụ minh họa: 90 phút thành 5.400 giây.
  const timeS = predictRegression(model.targets.time_min, features) * 60;

  // relativeErrorP90 được tính từ sai số kiểm định, dùng để mở rộng khoảng tham khảo.
  // Ví dụ minh họa: dự đoán 100 g, tỷ lệ lỗi 0.15 thì khoảng là 85–115 g.
  // Khoảng này không đảm bảo 90% số lần in thật sẽ nằm trong đó.
  const massP90 = model.relativeErrorP90.grams, timeP90 = model.relativeErrorP90.time;
  return {
    // Suy ngược thể tích nhựa từ gram và khối lượng riêng, không dùng để dự đoán lại gram.
    materialVolumeMm3: massG / model.densityGPerCm3[params.material] * 1000,
    massG,
    timeS,
    massRangeG: [Math.max(0, massG * (1 - massP90)), massG * (1 + massP90)],
    timeRangeS: [Math.max(0, timeS * (1 - timeP90)), timeS * (1 + timeP90)],
    scaledFeatures,
    flags: Array.from(flags),
  };
}
