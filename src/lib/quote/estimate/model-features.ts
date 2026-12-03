/**
 * Tính các đặc trưng đầu vào từ hình học STL, vật liệu và infill.
 * "Đặc trưng" là những con số mô tả mẫu, ví dụ thể tích phần ruột hoặc số lớp in.
 * Hàm này chưa dự đoán gram/phút; regression.ts mới nhân các con số này với hệ số đã học.
 *
 * Đầu vào: scale=1 là 100%, scale=0.5 là 50%; infill=0.15 là ruột đặc 15%.
 * Hàm giữ cả đặc trưng model cũ và mới. Mỗi model chỉ đọc tên có trong feature_names.
 */
import type { ModelGeometry } from "../stl/model-geometry";
import type { Material } from "../types";

export function modelFeatures(
  geometry: ModelGeometry,
  scale: number,
  material: Material,
  infill: number,
): Record<string, number> {
  // Scale s: chiều dài × s, diện tích × s², thể tích × s³; không cần đọc lại STL.
  const volume = geometry.volume_mm3 * scale ** 3;
  const surface = geometry.surface_mm2 * scale ** 2;
  const boundingVolume = geometry.bbox_mm3 * scale ** 3;
  const dimensions = [geometry.x_mm, geometry.y_mm, geometry.z_mm].map(
    (value) => value * scale,
  );
  const log = (value: number) => Math.log(Math.max(value, 1e-9));
  const log1 = (value: number) => Math.log1p(Math.max(value, 0));
  const petg = Number(material === "PETG"),
    tpu = Number(material === "TPU");
  const shell = Math.min(volume, surface * 0.4);

  // Nhóm log_* bên dưới dành cho model cũ, giữ lại để đối chiếu kết quả Python.
  // Model mặc định hiện tại đọc nhóm physics_* được tạo từ const resources ở phía dưới.
  const features: Record<string, number> = {
    log_volume: log(volume),
    log_surface: log(surface),
    log_bbox: log(boundingVolume),
    solid_fraction: volume / boundingVolume,
    log_aspect: log(Math.max(...dimensions) / Math.min(...dimensions)),
    infill,
    PETG: petg,
    TPU: tpu,
    log_triangles: log1(geometry.triangles),
    log_height: log(dimensions[2]),
    log_xy_area: log(dimensions[0] * dimensions[1]),
    log_xy_aspect: log(
      Math.max(...dimensions.slice(0, 2)) / Math.min(...dimensions.slice(0, 2)),
    ),
    log_vertical_area: log1(geometry.vertical_area_mm2 * scale ** 2),
    log_horizontal_area: log1(geometry.horizontal_area_mm2 * scale ** 2),
    log_mean_perimeter: log1(geometry.section_perimeter_mean_mm * scale),
    perimeter_cv: geometry.section_perimeter_cv,
    section_area_cv: geometry.section_area_cv,
    log_support_envelope: log1(geometry.support_envelope_mm3 * scale ** 3),
    log_overhang_area: log1(geometry.overhang_projected_mm2 * scale ** 2),
    log_section_complexity: log1(geometry.section_complexity),
    log_max_section_area: log1(geometry.section_area_max_mm2 * scale ** 2),
    log_filled_volume: log(shell + (volume - shell) * infill),
    log_perimeter_layer_work: log1(
      (geometry.vertical_area_mm2 * scale ** 2) / 0.2,
    ),
    log_layer_count: log(dimensions[2] / 0.2),
    log_top_bottom_work: log1(geometry.horizontal_area_mm2 * scale ** 2 * 0.8),
  };

  for (const name of ["log_volume", "log_surface", "log_bbox"])
    features[name + "_x_infill"] = features[name] * infill;
  features.log_volume_squared = features.log_volume ** 2;
  features.log_surface_squared = features.log_surface ** 2;
  for (const name of ["log_volume", "log_surface"]) {
    features[name + "_x_PETG"] = features[name] * petg;
    features[name + "_x_TPU"] = features[name] * tpu;
  }

  Object.assign(features, {
    log_mesh_volume_mm3_scaled: features.log_volume,
    log_surface_area_mm2_scaled: features.log_surface,
    log_bbox_volume_mm3_scaled: features.log_bbox,
    log_triangle_count: features.log_triangles,
    mesh_solid_fraction: features.solid_fraction,
    log_aspect_ratio: features.log_aspect,
    infill_fraction: infill,
    material_PETG_HF: petg,
    material_TPU_95A_HF: tpu,
    log_mesh_volume_squared: features.log_volume_squared,
    log_surface_area_squared: features.log_surface_squared,
    log_volume_x_infill: features.log_volume * infill,
    log_surface_x_infill: features.log_surface * infill,
    log_bbox_x_infill: features.log_bbox * infill,
    log_volume_x_PETG: features.log_volume * petg,
    log_volume_x_TPU: features.log_volume * tpu,
    log_surface_x_PETG: features.log_surface * petg,
    log_surface_x_TPU: features.log_surface * tpu,
  });

  // Từ đây là 8 đặc trưng dùng cho model hiện tại.
  // Công thức ở đây phải khớp cách tính đầu vào đã dùng để train model.
  // 0.8 là mức xấp xỉ phần vỏ trong công thức, không phải độ dày đo được từ STL.
  // Lấy min để thể tích vỏ ước lượng không lớn hơn thể tích cả mẫu.
  const shellVolume = Math.min(volume, surface * 0.8);
  const resources = {
    // Bằng 1 để model học phần bù riêng cho từng vật liệu.
    constant: 1,
    // Vỏ tính đủ, phần ruột nhân infill; chia 1000 để đổi mm³ sang cm³.
    filled_cm3: (shellVolume + (volume - shellVolume) * infill) / 1000,
    // Diện tích theo hướng đứng/ngang giúp mô tả lượng đường in ở các mặt.
    vertical_area: geometry.vertical_area_mm2 * scale ** 2,
    horizontal_area: geometry.horizontal_area_mm2 * scale ** 2,
    // Vùng có thể cần support, chỉ là xấp xỉ hình học, chưa phải lượng nhựa support thật.
    support_cm3: (geometry.support_envelope_mm3 * scale ** 3) / 1000,
    // Số lớp xấp xỉ = chiều cao / 0.2 mm; 0.2 phải khớp cấu hình đã dùng để train.
    layers: dimensions[2] / 0.2,
    // Chu vi mặt cắt trung bình × số lớp, dùng để mô tả lượng đường in phần viền.
    perimeter_work:
      (geometry.section_perimeter_mean_mm * scale * dimensions[2]) / 0.2,
    // Diện tích chiếu của phần nhô ra cần xét đỡ khi in.
    overhang_area: geometry.overhang_projected_mm2 * scale ** 2,
  };

  // 8 đặc trưng × 3 vật liệu = 24 đầu vào của model hiện tại.
  // Ví dụ chọn PLA: physics_PLA_* nhận giá trị, physics_PETG_* và physics_TPU_* bằng 0.
  // Nhờ vậy cùng hình học nhưng khác vật liệu sẽ dùng phần hệ số riêng của vật liệu đó.
  for (const selected of ["PLA", "PETG", "TPU"] as const) {
    for (const [name, value] of Object.entries(resources)) {
      features[`physics_${selected}_${name}`] =
        selected === material ? value : 0;
    }
  }

  return features;
}
