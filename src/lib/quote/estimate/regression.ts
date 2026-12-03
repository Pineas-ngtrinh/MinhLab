/**
 * Đây là bước DỰ ĐOÁN, không phải bước huấn luyện model.
 * Khi train bằng Python, model học hệ số từ hình học STL và nhãn gram/phút của slicer.
 * Hệ số được lưu sẵn trong JSON; website đọc lại để tính cho file mới.
 *
 * estimate.ts gọi hàm này hai lần: một lần tính gram, một lần tính phút.
 * Model hiện tại dùng Ridge không âm; hàm log-Ridge bên dưới dành cho model cũ.
 */
import type { LogRidgeTarget, RegressionTarget } from '../types';

export { modelFeatures } from './model-features';

/**
 * target: bộ hệ số cho MỘT đầu ra, lấy từ targets.grams hoặc targets.time_min.
 * features: bảng tên → giá trị do model-features.ts tính từ file và cấu hình in.
 *
 * Các trường trong target:
 * - feature_names: danh sách đặc trưng cần dùng, theo đúng thứ tự lúc train.
 * - coefficients: hệ số đã học cho từng đặc trưng ở cùng vị trí.
 * - feature_scales: số dùng để đưa mỗi đặc trưng về thang đo như lúc train.
 * - target_scale: số dùng để đưa tổng cuối về đơn vị gram hoặc phút.
 * - alpha: mức hạn chế hệ số quá lớn khi train Ridge, không dùng lại ở bước dự đoán.
 *
 * Phần "học máy" nằm ở cách học coefficients từ dữ liệu, không nằm ở vòng for.
 */
export function predictRegression(target: RegressionTarget, features: Readonly<Record<string, number>>): number {
  // model_resource.json có feature_scales nên đi tiếp ở hàm này, không sang model cũ.
  if (!('feature_scales' in target)) return predictLogRidge(target, features);

  // Mỗi tên đặc trưng phải có đúng một hệ số và một thang đo đi kèm.
  // Thiếu hoặc lệch số lượng thì dừng, vì ghép nhầm hệ số sẽ ra dự đoán sai.
  if (target.engine !== 'nonnegative_resource_ridge' || target.feature_names.length !== target.coefficients.length ||
    target.feature_names.length !== target.feature_scales.length || !target.feature_names.length ||
    !Number.isFinite(target.target_scale) || target.target_scale <= 0) throw new Error('Schema hồi quy tài nguyên không hợp lệ.');

  // Chưa ra gram/phút ngay: trước hết cộng các đóng góp trên thang đo của model.
  let prediction = 0;
  target.feature_names.forEach((name, index) => {
    // name tìm giá trị đầu vào; index tìm đúng hệ số và thang đo tương ứng trong JSON.
    const value = features[name], coefficient = target.coefficients[index], scale = target.feature_scales[index];

    // Model hiện tại chỉ nhận số không âm; các khối vật liệu không được chọn sẽ bằng 0.
    if (!Number.isFinite(value) || value < 0 || !Number.isFinite(coefficient) || coefficient < 0 ||
      !Number.isFinite(scale) || scale <= 0) throw new RangeError('Đặc trưng hoặc hệ số tài nguyên không hợp lệ.');

    // Một đóng góp = giá trị đầu vào / thang đo lúc train × hệ số đã học.
    // Ví dụ minh họa: value=20, scale=10, coefficient=0.5 thì đóng góp là 1.
    // Các số ví dụ này không phải hệ số thật của model.
    prediction += value / scale * coefficient;
  });

  // Cộng xong mới đổi về gram hoặc phút bằng target_scale của đầu ra đang tính.
  // Ví dụ minh họa: tổng=1.5 và target_scale=10 thì kết quả là 15 gram hoặc 15 phút.
  prediction *= target.target_scale;
  if (!Number.isFinite(prediction) || prediction <= 0) throw new RangeError('Dự đoán tài nguyên không hợp lệ.');
  return prediction;
}

// Model cũ: giữ để đối chiếu/quay lại; cấu hình mặc định hiện tại không dùng nhánh này.
export function predictLogRidge(target: LogRidgeTarget, features: Readonly<Record<string, number>>): number {
  // Hai bản log-Ridge cũ lưu hệ số chặn ở vị trí khác nhau.
  const frozen = target.engine === 'frozen_v2_log_ridge';
  if (!frozen && (target.engine !== 'v3_log_ridge' || target.family !== 'physical')) {
    throw new Error('Engine hoặc họ đặc trưng của model chưa được hỗ trợ.');
  }
  const offset = frozen ? 1 : 0;
  if (target.mu.length !== target.feature_names.length || target.sd.length !== target.mu.length ||
    target.beta.length !== target.mu.length + offset) throw new Error('Schema hệ số model không hợp lệ.');
  const intercept = frozen ? target.beta[0] : target.intercept;
  if (intercept === undefined || !Number.isFinite(intercept)) throw new Error('Thiếu intercept model.');

  // mu là trung bình, sd là độ lệch chuẩn đã lưu lúc train; beta là hệ số đã học.
  // intercept là phần bù ban đầu. Model cũ cộng trong miền log nên cuối hàm phải lấy exp.
  let value = intercept;
  target.feature_names.forEach((name, index) => {
    const x = features[name], sd = target.sd[index], mu = target.mu[index], beta = target.beta[index + offset];
    if (!Number.isFinite(x) || !Number.isFinite(mu) || !Number.isFinite(sd) || sd <= 0 || !Number.isFinite(beta)) {
      throw new RangeError('Đặc trưng hoặc hệ số model không hữu hạn.');
    }
    value += (x - mu) / sd * beta;
  });

  if (!Number.isFinite(value)) throw new RangeError('Dự đoán model vượt giới hạn số học.');
  // Giới hạn giá trị trước exp để tránh kết quả quá lớn hoặc quá nhỏ.
  return Math.exp(Math.max(-25, Math.min(25, value)));
}
