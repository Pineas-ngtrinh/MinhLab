// Quản lý tệp STL, thông số in và nội dung gửi cho xưởng.
'use client';

import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';

import { useStlPartsAnalysis } from './useStlPartsAnalysis';
import { resolvePrintFileDimensions, type PrintFileDimensions } from './print-file-dimensions';
import { estimatePrintQuantity, parsePrintQuantity, PRINT_QUANTITY_MIN, PRINT_QUANTITY_MAX } from './print-request-quantity';
import { formatPrintDuration } from './print-request-settings';
import { SITE_CONFIG } from '../../config/site.config';
import { PRINT_COLOR_OPTIONS } from '../../config/printing.config';
import { computeQuote, DEFAULT_QUOTE_CONFIG, toReferenceQuoteView, type ReferenceQuoteView, type InfillFraction, type Material } from '../../lib/quote';

import { formatVND } from '../../lib/format';
import { copyTextToClipboard } from '../../lib/clipboard';
import { PRINT_FILE_RIGHTS_REQUIRED } from '../../contracts/print-requests';

// Chia sẻ trạng thái giữa các phần của biểu mẫu in.
export function usePrintRequest() {
  // Lưu tệp đang xem và số lượng riêng của từng linh kiện.
  const [selectedFile, setSelectedFile] = useState<{ name: string; size: string } | null>(null);
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [partQuantities, setPartQuantities] = useState<Map<File, string>>(() => new Map());
  const [wireframe, setWireframe] = useState(false);
  const [previewDimensions, setDetectedDims] = useState<PrintFileDimensions | null>(null);
  // Lưu các thông số dùng khi ước tính bản in.
  const [scalePercent, setScalePercent] = useState('100');
  const [infillPercent, setInfillPercent] = useState('15');
  const [material, setMaterial] = useState('PLA Basic');
  const [color, setColor] = useState('Mặc định / Studio tư vấn');
  const filamentColor = PRINT_COLOR_OPTIONS.find(option => option.label === color)?.previewHex ?? '#EB4037';
  const [layerHeight, setLayerHeight] = useState('0.20mm · mặc định');
  const [purpose, setPurpose] = useState('Trưng bày sưu tầm');
  const [technology, setTechnology] = useState<'FDM' | 'RESIN'>('FDM');
  const quantity = rawFile ? partQuantities.get(rawFile) ?? '1' : '1';
  // Cập nhật số bản cho đúng linh kiện đang chọn.
  const setQuantity = (value: string) => { if (rawFile) setPartQuantities(previous => new Map(previous).set(rawFile, value)); };
  const setPartQuantity = (file: File, value: string) => setPartQuantities(previous => new Map(previous).set(file, value));
  // Lưu lời nhắn, liên hệ và cam kết quyền sử dụng tệp.
  const [notes, setNotes] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [confirmedRights, setConfirmedRights] = useState(false);

  // Lưu lỗi biểu mẫu và trạng thái gửi bản tóm tắt.
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showSummary, setShowSummary] = useState(false);
  const [zaloReady, setZaloReady] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const copyFeedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyRevision = useRef(0);

  // Hủy phản hồi sao chép đang chờ khi rời trang.
  useEffect(() => () => {
    copyRevision.current += 1;
    if (copyFeedbackTimer.current !== null) clearTimeout(copyFeedbackTimer.current);
  }, []);

  const analyses = useStlPartsAnalysis(files);
  const meshFeatures = rawFile ? analyses.get(rawFile)?.features ?? null : null;
  const isAnalyzingQuote = rawFile !== null && !analyses.has(rawFile);
  const quoteAnalysisError = rawFile ? analyses.get(rawFile)?.error ?? null : null;
  const detectedDims = resolvePrintFileDimensions(previewDimensions, meshFeatures);
  const MATERIALS = [
    { label: 'PLA Basic', desc: 'Vật liệu phổ thông, phù hợp mô hình trang trí và chi tiết nhẹ' },
    { label: 'PETG HF', desc: 'Độ bền cơ học tốt, phù hợp chi tiết sử dụng thường ngày' },
    { label: 'TPU 95A HF', desc: 'Vật liệu đàn hồi dẻo; cần kiểm tra khả năng in theo hình học' },
    { label: 'Cần MinhLab tư vấn', desc: 'Kỹ sư xưởng sẽ kiểm tra file và xác nhận vật liệu tương thích' },
  ];

  // Độ mịn layer
  const LAYER_HEIGHTS = [
    { label: '0.20mm · mặc định', desc: 'Độ mịn tham khảo; kỹ sư xưởng sẽ xác nhận cấu hình phù hợp sau khi kiểm tra file.' },
  ];

  // Mục đích in
  const PURPOSES = [
    'Trưng bày sưu tầm',
    'Lắp ráp cơ khí',
    'Phụ kiện bàn làm việc',
    'Mô hình kiến trúc / Diorama',
  ];

  const INFILL_OPTIONS = [
    { value: '15', label: '15% · Nhẹ', desc: 'Móc khóa, đồ trưng bày, mô hình trang trí.' },
    { value: '40', label: '40% · Dùng thường', desc: 'Khay, hộp, phụ kiện bàn làm việc.' },
    { value: '80', label: '80% · Dự kiến chịu lực', desc: 'Mẫu thử tay nắm, gá đỡ; xưởng cần kiểm tra thêm vách và hướng in.' },
  ];

  const DEFAULT_INFILL_BY_PURPOSE: Record<string, string> = {
    'Trưng bày sưu tầm': '15',
    'Lắp ráp cơ khí': '80',
    'Phụ kiện bàn làm việc': '40',
    'Mô hình kiến trúc / Diorama': '15',
  };

  // Cho vùng chọn tệp nhận thao tác kéo thả.
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  // Bỏ dấu hiệu kéo tệp khi con trỏ rời vùng nhận.
  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  // Lấy các tệp được thả để kiểm tra cùng lúc.
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    processFiles(Array.from(e.dataTransfer.files));
  };

  // Đọc các tệp khách chọn qua hộp thoại.
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    processFiles(Array.from(e.target.files ?? []));
    e.target.value = '';
  };
  // Đổi linh kiện đang xem và yêu cầu xác nhận lại quyền dùng tệp.
  function selectPart(file: File | null) {
    if (file !== rawFile) setConfirmedRights(false);
    setRawFile(file);
    setSelectedFile(file ? { name: file.name, size: `${(file.size / (1024 * 1024)).toFixed(1)} MB` } : null);
    setDetectedDims(null);
  }
  // Xóa linh kiện cùng số lượng đã nhập cho nó.
  function removePart(file: File) {
    const remaining = files.filter(value => value !== file);
    setFiles(remaining);
    setPartQuantities(previous => { const next = new Map(previous); next.delete(file); return next; });
    if (rawFile === file) selectPart(remaining[0] ?? null);
  }
  // Lọc tệp trùng rồi kiểm tra định dạng, số lượng và dung lượng.
  function processFiles(incoming: File[]) {
    if (!incoming.length) return;
    const added = incoming.filter(file => !files.some(old => old.name === file.name && old.size === file.size && old.lastModified === file.lastModified));
    let message = '';
    if (incoming.some(file => !/\.stl$/i.test(file.name))) message = 'Chỉ nhận tệp .STL để dự đoán. Hãy xuất mô hình sang STL rồi chọn lại.';
    else if (incoming.some(file => file.size <= 0 || file.size > 100 * 1024 * 1024)) message = 'Mỗi tệp STL phải lớn hơn 0 và không vượt 100 MB.';
    else if (files.length + added.length > 10) message = 'Mỗi lượt xem tối đa 10 linh kiện.';
    else if ([...files, ...added].reduce((sum, file) => sum + file.size, 0) > 100 * 1024 * 1024) message = 'Tổng tệp xem trước tối đa 100 MB để tránh quá tải thiết bị. Hãy chia thành nhiều lượt.';
    if (message) { setErrors(previous => ({ ...previous, file: message })); return; }
    if (!added.length) return;
    setErrors(previous => { const next = { ...previous }; delete next.file; return next; });
    setFiles(previous => [...previous, ...added]);
    selectPart(added[0]);
  }

  // Ghi nhận kích thước mô hình mà bộ xem trước đo được.
  const handleDimensionsDetected = useCallback((dims: { x: number; y: number; z: number }) => {
    setDetectedDims(dims);
  }, []);

  const scaleValue = Number(scalePercent);
  const hasValidScale = Number.isFinite(scaleValue) && scaleValue >= 1 && scaleValue <= 5000;
  const scaledDimensionsCm = detectedDims && hasValidScale
    ? {
        x: (detectedDims.x * scaleValue) / 1000,
        y: (detectedDims.y * scaleValue) / 1000,
        z: (detectedDims.z * scaleValue) / 1000,
      }
    : null;
  const exceedsBuildVolume = Boolean(
    scaledDimensionsCm && (
      scaledDimensionsCm.x * 10 + 2 * DEFAULT_QUOTE_CONFIG.model.assumedBrimWidthMm > DEFAULT_QUOTE_CONFIG.model.usableXyMm[0] ||
      scaledDimensionsCm.y * 10 + 2 * DEFAULT_QUOTE_CONFIG.model.assumedBrimWidthMm > DEFAULT_QUOTE_CONFIG.model.usableXyMm[1] ||
      scaledDimensionsCm.z * 10 > DEFAULT_QUOTE_CONFIG.printer.buildVolumeMm.h
    ),
  );
  const formatDimension = (value: number) => Number(value.toFixed(1)).toString();

  // Dùng kết quả đọc STL, vật liệu, tỷ lệ và độ đặc để ước tính nhựa, giờ in và giá FDM.
  const referenceQuote = useMemo<ReferenceQuoteView | null>(() => {
    if (technology === 'RESIN') return null;
    if (!meshFeatures || !hasValidScale) return null;
    const materials: Record<string, Material> = { 'PLA Basic': 'PLA', 'PETG HF': 'PETG', 'TPU 95A HF': 'TPU' };
    const selectedMaterial = materials[material];
    if (!selectedMaterial) return { status: 'review', message: 'Xưởng sẽ tư vấn vật liệu và xác nhận báo giá sau khi kiểm tra tệp.' };
    const infill: InfillFraction = infillPercent === '40' ? 0.4 : infillPercent === '80' ? 0.8 : 0.15;
    try {
      const quote = computeQuote(meshFeatures,
        { material: selectedMaterial, scale: scaleValue / 100, infill }, DEFAULT_QUOTE_CONFIG);
      return toReferenceQuoteView(quote, selectedMaterial, DEFAULT_QUOTE_CONFIG.rateCard);
    } catch {
      return { status: 'review', message: 'Chưa thể ước tính tự động với tệp này. Xưởng sẽ kiểm tra và xác nhận báo giá.' };
    }
  }, [hasValidScale, infillPercent, material, meshFeatures, scaleValue, technology]);

  // Tính riêng cho từng linh kiện theo số bản khách cần.
  const partEstimates = files.map(file => {
    const result = analyses.get(file);
    const count = partQuantities.get(file) ?? '1';
    let quote: ReferenceQuoteView | null = null;
    const selectedMaterial: Material | undefined = ({ 'PLA Basic': 'PLA', 'PETG HF': 'PETG', 'TPU 95A HF': 'TPU' } as Record<string, Material>)[material];
    if (technology === 'FDM' && result?.features && hasValidScale && selectedMaterial) {
      try {
        quote = toReferenceQuoteView(computeQuote(result.features, { material: selectedMaterial, scale: scaleValue / 100, infill: infillPercent === '80' ? 0.8 : infillPercent === '40' ? 0.4 : 0.15 }, DEFAULT_QUOTE_CONFIG), selectedMaterial, DEFAULT_QUOTE_CONFIG.rateCard);
      } catch { quote = { status: 'review', message: 'Xưởng cần kiểm tra file.' }; }
    }
    return { file, quantity: count, quote, estimate: estimatePrintQuantity(quote, count), analyzing: !result, error: result?.error };
  });

  const hasValidQuantity = parsePrintQuantity(quantity) !== null;
  const quantityEstimate = technology === 'FDM' && !isAnalyzingQuote && !quoteAnalysisError
    ? estimatePrintQuantity(referenceQuote, quantity)
    : null;

  // Ghép thông số và liên hệ thành nội dung gửi cho xưởng.
  const generateSummaryText = () => {
    return [
      'Chào MinhLab, mình muốn nhờ xưởng kiểm tra file và báo giá in 3D.',
      '',
      `Người gửi: ${fullName || 'Chưa cung cấp'}`,
      `Điện thoại / Zalo: ${phone || 'Chưa cung cấp'}`,
      `Tệp STL: ${selectedFile ? `${selectedFile.name} (${selectedFile.size})` : 'Chưa chọn tệp'}`,
      `Kích thước trong file: ${detectedDims ? `${formatDimension(detectedDims.x)} × ${formatDimension(detectedDims.y)} × ${formatDimension(detectedDims.z)} mm (X × Y × Z)` : 'Chưa đọc được'}`,
      `Tỷ lệ mong muốn: ${hasValidScale ? `${scaleValue}%` : 'Chưa xác định'}`,
      `Kích thước sau chỉnh tỷ lệ: ${scaledDimensionsCm ? `${formatDimension(scaledDimensionsCm.x)} × ${formatDimension(scaledDimensionsCm.y)} × ${formatDimension(scaledDimensionsCm.z)} cm (X × Y × Z)` : 'Chưa xác định'}`,
      '',
      'Thông số mình đang cân nhắc:',
      `Công nghệ: ${technology === 'RESIN' ? 'Resin (SLA) · cần shop tư vấn thủ công' : 'FDM'}`,
      `Vật liệu: ${material}`,
      `Màu: ${color}`,
      technology === 'FDM' ? `Chiều cao lớp: ${layerHeight}` : undefined,
      technology === 'FDM' ? `Mật độ ruột: ${infillPercent}% (${INFILL_OPTIONS.find((option) => option.value === infillPercent)?.label || 'Tư vấn tại xưởng'})` : undefined,
      `Số lượng: ${quantity}`,
      `Mục đích: ${purpose}`,
      referenceQuote?.status === 'ready'
        ? `Ước tính hiện tại: ${formatVND(referenceQuote.referencePriceVnd)} / sản phẩm; khoảng ${formatVND(referenceQuote.lowPriceVnd)}–${formatVND(referenceQuote.highPriceVnd)}. Nhờ xưởng xác nhận lại sau khi xem file.`
        : undefined,
      referenceQuote?.status === 'ready'
        ? 'Lưu ý: giá tham khảo FDM này chỉ áp dụng cho in một màu. Phối nhiều màu trên cùng sản phẩm cần xưởng tư vấn trực tiếp và báo giá riêng.'
        : undefined,
      referenceQuote?.status === 'ready'
        ? `Tài nguyên tham khảo cho một sản phẩm: ${referenceQuote.massG.toFixed(2)} g nhựa (gồm support/brim); thời gian in ${formatPrintDuration(referenceQuote.modelTimeHours)}, chưa gồm chuẩn bị máy và hậu xử lý.`
        : undefined,
      quantityEstimate
        ? `Ước tính cho ${quantityEstimate.quantity} sản phẩm: ${formatVND(quantityEstimate.referencePriceVnd)}; khoảng ${formatVND(quantityEstimate.lowPriceVnd)}–${formatVND(quantityEstimate.highPriceVnd)} (chưa gồm giao hàng và hậu xử lý).`
        : undefined,
      notes.trim() ? `Ghi chú: ${notes}` : undefined,
      `Quyền sử dụng tệp: ${confirmedRights ? 'Mình xác nhận có quyền gửi tệp này.' : 'Chưa xác nhận.'}`,
      '',
      technology === 'RESIN'
        ? 'Nhờ shop kiểm tra khả năng in Resin, tư vấn màu/hoàn thiện và báo giá. Nếu gửi yêu cầu chính thức trên website, shop sẽ nhận thông báo và chủ động nhắn Zalo theo số điện thoại mình cung cấp.'
        : referenceQuote?.status !== 'ready'
          ? 'Website chưa ước tính được giá tự động. Mình vẫn gửi yêu cầu chính thức để shop kiểm tra file, tư vấn và báo giá; shop sẽ chủ động nhắn Zalo theo số người đặt cung cấp.'
          : 'Mình sẽ đính kèm file STL khi gửi yêu cầu này để xưởng kiểm tra. Nhờ MinhLab xác nhận khả năng in và báo giá cuối trước khi thực hiện. Cảm ơn xưởng.',
    ]
      .filter((line): line is string => line !== undefined)
      .join('\n');
  };

  // Kiểm tra dữ liệu trước khi mở bản tóm tắt.
  const handleValidate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const errs: Record<string, string> = {};

    if (!phone.trim()) {
      errs.phone = 'Vui lòng nhập số điện thoại để xưởng liên hệ về file và báo giá.';
    }

    if (rawFile && !confirmedRights) {
      errs.confirmedRights = PRINT_FILE_RIGHTS_REQUIRED;
    }

    // Yêu cầu chọn tệp và đợi đọc xong kích thước.
    if (!rawFile) {
      errs.file = 'Chọn tệp STL để thợ có thể mở và kiểm tra khả năng in.';
    } else if (!detectedDims && !quoteAnalysisError) {
      errs.file = errors.file || 'Đang đọc STL hoặc tệp không có lưới hợp lệ. Hãy chờ phân tích xong hoặc xuất lại STL.';
    }

    // Giữ bước tăng 1% của ô số khi tự kiểm tra cả biểu mẫu.
    if (hasValidScale && !Number.isInteger(scaleValue)) {
      errs.scalePercent = 'Vui lòng nhập tỷ lệ in theo phần trăm nguyên.';
    } else if (!hasValidScale) {
      errs.scalePercent = 'Tỷ lệ in phải nằm trong khoảng 1% đến 5000%.';
    }

    if (!hasValidQuantity) {
      errs.quantity = `Số lượng phải là số nguyên từ ${PRINT_QUANTITY_MIN} đến ${PRINT_QUANTITY_MAX}.`;
    }

    if (Object.keys(errs).length > 0) {
      const form = e.currentTarget;
      setErrors(errs);
      // Đợi biểu mẫu hiện lỗi, rồi đưa con trỏ đến ô sai đầu tiên theo thứ tự trên trang.
      window.requestAnimationFrame(() => {
        if (!form.isConnected) return;
        const field = form.querySelector<HTMLElement>('button[data-file-error], input[aria-invalid="true"]:not([type="file"]):not([disabled])');
        if (!field) return;
        field.focus({ preventScroll: true });
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        field.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'center' });
      });
      return;
    }

    setErrors({});
    setZaloReady(false);
    setShowSummary(true);
  };

  // Mở Zalo sau khi đã chuẩn bị nội dung gửi.
  const handleSendZalo = () => {
    if (!zaloReady && !copyError) return;
    const url = SITE_CONFIG.contact.socials.zalo ?? `https://zalo.me/${SITE_CONFIG.contact.zaloPhone.replace(/\s+/g, '')}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Mở ứng dụng thư với nội dung đã điền sẵn.
  const handleSendEmail = () => {
    const text = generateSummaryText();
    const subject = encodeURIComponent(`[MinhLab 3D] Yêu cầu in theo file từ ${fullName || phone}`);
    const body = encodeURIComponent(text);
    window.location.assign(`mailto:${SITE_CONFIG.contact.email}?subject=${subject}&body=${body}`);
  };

  // Sao chép bản tóm tắt và báo kết quả cho khách.
  const handleCopy = async (): Promise<boolean> => {
    const revision = ++copyRevision.current;
    if (copyFeedbackTimer.current !== null) clearTimeout(copyFeedbackTimer.current);
    setCopied(false);
    setCopyError('');
    setZaloReady(false);
    try {
      const success = await copyTextToClipboard(generateSummaryText(), navigator.clipboard);
      // Bỏ phản hồi từ lần sao chép cũ.
      if (copyRevision.current !== revision) return false;
      if (!success) {
        setCopyError('Không thể sao chép. Hãy thử lại hoặc sao chép thủ công nội dung bên dưới rồi mở Zalo.');
        return false;
      }
      setCopied(true);
      setZaloReady(true);
      copyFeedbackTimer.current = setTimeout(() => {
        setCopied(false);
        copyFeedbackTimer.current = null;
      }, 2000);
      return true;
    } catch {
      if (copyRevision.current === revision) {
        setCopyError('Không thể sao chép. Hãy thử lại hoặc sao chép thủ công nội dung bên dưới rồi mở Zalo.');
      }
      return false;
    }
  };
  return {
    files,
    partEstimates,
    selectPart,
    removePart,
    setPartQuantity,
    filamentColor,
    MATERIALS,
    material,
    setMaterial,
    color,
    handleValidate,
    rawFile,
    wireframe,
    hasValidScale,
    scaleValue,
    handleDimensionsDetected,
    setWireframe,
    detectedDims,
    formatDimension,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    isDragOver,
    selectedFile,
    fileInputRef,
    handleFileChange,
    setSelectedFile,
    setRawFile,
    setDetectedDims,
    setScalePercent,
    setErrors,
    errors,
    LAYER_HEIGHTS,
    layerHeight,
    setLayerHeight,
    purpose,
    setPurpose,
    technology,
    setTechnology,
    setInfillPercent,
    DEFAULT_INFILL_BY_PURPOSE,
    PURPOSES,
    infillPercent,
    INFILL_OPTIONS,
    scalePercent,
    scaledDimensionsCm,
    exceedsBuildVolume,
    setColor,
    quantity,
    setQuantity,
    hasValidQuantity,
    quantityEstimate,
    isAnalyzingQuote,
    quoteAnalysisError,
    referenceQuote,
    fullName,
    setFullName,
    phone,
    setPhone,
    notes,
    setNotes,
    confirmedRights,
    setConfirmedRights,
    showSummary,
    setShowSummary,
    zaloReady,
    generateSummaryText,
    handleCopy,
    copied,
    copyError,
    handleSendZalo,
    handleSendEmail,
  };
}
