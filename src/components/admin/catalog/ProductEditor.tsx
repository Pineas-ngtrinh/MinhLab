'use client';
// Biểu mẫu tạo và chỉnh sửa sản phẩm nháp, biến thể và tải ảnh sản phẩm.

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { CATALOG_IMAGE_MAX_BYTES } from '../../../contracts/catalog-admin';
import type {
  AdminProduct,
  ProductInput,
  CatalogCategoryOption,
  CatalogImageUploadResult,
  CatalogImagePlacement,
} from '../../../contracts/catalog-admin';
import type { ApiResponse } from '../../../contracts/api';
import type { ProductionWorkspace, Revision } from '../../../contracts/production';
import { publicationProblems } from '../../../domain/catalog/catalog-policy';
import { VariantEditor } from './VariantEditor';
import { INPUT, BUTTON, newProduct, parseProductDraft, productDraftFromInput, type ProductDraft } from './product-form';
import { RevisionForm } from '../production/ProductionForms';
import { ModalDialog } from '../../common/ModalDialog';
import ProductImage from '../../common/ProductImage';

interface ProductEditorProps {
  product: AdminProduct | null;
  categories: CatalogCategoryOption[];
  onSaved: (product: AdminProduct, options?: { keepOpen: boolean }) => void;
  onCancel: () => void;
  onRequestPublication?: (product: AdminProduct) => void;
}

interface SelectedImage {
  file: File;
  previewUrl: string;
}

function SelectedImageCard({ image, busy, onRemove }: { image: SelectedImage; busy: boolean; onRemove: () => void }) {
  const [previewFailed, setPreviewFailed] = useState(false);
  return (
    <li className="min-w-0 overflow-hidden rounded-lg border border-[#C8A261]/40 bg-[#111216]">
      {previewFailed ? (
        <p className="flex aspect-[3/2] items-center justify-center px-3 text-center text-xs text-admin-secondary">
          Trình duyệt chưa xem trước được tệp này. Bạn vẫn có thể tải ảnh lên.
        </p>
      ) : (
        <Image src={image.previewUrl} alt={`Xem trước ${image.file.name}`} width={480} height={320} unoptimized
          className="aspect-[3/2] w-full bg-[#0B0F14] object-contain" onError={() => setPreviewFailed(true)} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="min-w-0">
          <p className="break-all text-sm">{image.file.name}</p>
          <p className="text-xs text-admin-secondary">Chưa tải lên · sẽ tải khi lưu</p>
        </div>
        <button type="button" className={`${BUTTON} min-h-9 px-3 text-xs`} disabled={busy}
          aria-label={`Bỏ chọn ${image.file.name}`} onClick={onRemove}>Bỏ chọn</button>
      </div>
    </li>
  );
}

export function ProductEditor({ product, categories, onSaved, onCancel, onRequestPublication }: ProductEditorProps) {
  const [draft, setDraft] = useState<ProductDraft>(() =>
    product ? productDraftFromInput(product) : newProduct(categories[0]?.id ?? ''),
  );
  const [imageText, setImageText] = useState(draft.images.join('\n'));
  const [imageListNotice, setImageListNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [selectedImages, setSelectedImages] = useState<Record<CatalogImagePlacement, SelectedImage[]>>({ MAIN: [], GALLERY: [] });
  const previewUrls = useRef(new Set<string>());
  const [imageNotice, setImageNotice] = useState('');
  const [imageError, setImageError] = useState('');
  const [activeImageDrop, setActiveImageDrop] = useState<CatalogImagePlacement | null>(null);
  const imageDragDepth = useRef<Record<CatalogImagePlacement, number>>({ MAIN: 0, GALLERY: 0 });
  const mainImageInput = useRef<HTMLInputElement>(null);
  const galleryImageInput = useRef<HTMLInputElement>(null);
  const [savedProduct, setSavedProduct] = useState(product);
  const activeProduct = savedProduct ?? product;
  const [production, setProduction] = useState<ProductionWorkspace | null>(null);
  const [productionLoading, setProductionLoading] = useState(true);
  const [productionError, setProductionError] = useState('');
  const [productionBusy, setProductionBusy] = useState(false);
  const [revisionEditor, setRevisionEditor] = useState<{
    kind: Revision['kind'];
    variantId?: string;
  } | null>(null);
  const saving = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const patch = (value: Partial<ProductDraft>) => setDraft((current) => ({ ...current, ...value }));
  const imageUrls = imageText.split('\n').map((value) => value.trim()).filter(Boolean);
  const pendingImageCount = selectedImages.MAIN.length + selectedImages.GALLERY.length;

  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  function releasePreview(url: string) {
    if (previewUrls.current.delete(url)) URL.revokeObjectURL(url);
  }

  function removeSelectedImage(placement: CatalogImagePlacement, url: string) {
    releasePreview(url);
    setSelectedImages((current) => ({ ...current, [placement]: current[placement].filter((image) => image.previewUrl !== url) }));
  }

  function handleImageDragEnter(event: React.DragEvent<HTMLElement>, placement: CatalogImagePlacement) {
    event.preventDefault();
    imageDragDepth.current[placement] += 1;
    setActiveImageDrop(placement);
  }

  function handleImageDragLeave(event: React.DragEvent<HTMLElement>, placement: CatalogImagePlacement) {
    event.preventDefault();
    imageDragDepth.current[placement] = Math.max(0, imageDragDepth.current[placement] - 1);
    if (imageDragDepth.current[placement] === 0) setActiveImageDrop(null);
  }

  function handleImageDrop(event: React.DragEvent<HTMLElement>, placement: CatalogImagePlacement) {
    event.preventDefault();
    event.stopPropagation();
    imageDragDepth.current[placement] = 0;
    setActiveImageDrop(null);
    selectImages(Array.from(event.dataTransfer.files), placement);
  }

  function moveGalleryImage(index: number, offset: -1 | 1) {
    const nextIndex = index + offset;
    if (index < 1 || nextIndex < 1 || nextIndex >= imageUrls.length) return;
    const next = [...imageUrls];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    setImageText(next.join('\n'));
    setImageListNotice('Đã đổi thứ tự ảnh góc. Lưu bản nháp để áp dụng.');
  }

  function makeMainImage(index: number) {
    if (index < 1 || index >= imageUrls.length) return;
    const next = [...imageUrls];
    const [selected] = next.splice(index, 1);
    next.unshift(selected);
    setImageText(next.join('\n'));
    setImageListNotice('Đã chọn ảnh chính mới; ảnh chính cũ được giữ trong thư viện góc. Lưu bản nháp để áp dụng.');
  }

  function removeImage(index: number) {
    setImageText(imageUrls.filter((_, imageIndex) => imageIndex !== index).join('\n'));
    setImageListNotice(index === 0
      ? 'Đã gỡ ảnh chính. Ảnh góc đầu tiên sẽ thành ảnh chính; lưu bản nháp để áp dụng.'
      : 'Đã gỡ ảnh góc. Lưu bản nháp để áp dụng.');
  }

  async function loadProduction(signal?: AbortSignal) {
    try {
      const response = await fetch('/api/workshop/production', {
        cache: 'no-store',
        signal,
      });
      const body: ApiResponse<ProductionWorkspace> = await response.json();
      if (!response.ok || !body.success)
        throw new Error(body.success ? 'Không thể tải dữ liệu sản xuất.' : body.error);
      if (!signal?.aborted) {
        setProduction(body.data);
        setProductionError('');
      }
    } catch (cause) {
      if (!signal?.aborted)
        setProductionError(cause instanceof Error ? cause.message : 'Không thể tải dữ liệu sản xuất.');
    } finally {
      if (!signal?.aborted) setProductionLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const initialLoad = window.setTimeout(() => void loadProduction(controller.signal), 0);
    return () => {
      controller.abort();
      window.clearTimeout(initialLoad);
    };
  }, []);

  async function saveProductionRevision(input: unknown): Promise<boolean> {
    if (productionBusy) return false;
    setProductionBusy(true);
    setProductionError('');
    try {
      const response = await fetch('/api/workshop/production', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify(input),
      });
      const body: ApiResponse<{ id?: string }> = await response.json();
      if (!response.ok || !body.success)
        throw new Error(body.success ? 'Không thể lưu cấu hình sản xuất.' : body.error);
      await loadProduction();
      return true;
    } catch (cause) {
      setProductionError(cause instanceof Error ? cause.message : 'Không thể lưu cấu hình sản xuất.');
      return false;
    } finally {
      setProductionBusy(false);
    }
  }

  async function persistProduct(input: ProductInput): Promise<AdminProduct> {
    const currentProduct = activeProduct;
    const response = await fetch(
      currentProduct ? `/api/admin/products/${currentProduct.id}` : '/api/admin/products',
      {
        method: currentProduct ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...input,
          revision: currentProduct?.revision,
        }),
      },
    );
    const body: ApiResponse<AdminProduct> = await response.json().catch(() => {
      throw new Error(response.status === 413
        ? 'Thông tin sản phẩm vượt giới hạn của máy chủ. Hãy rút gọn nội dung và thử lại.'
        : `Máy chủ chưa thể lưu sản phẩm (HTTP ${response.status}). Hãy thử lại.`);
    });
    if (!response.ok || !body.success)
      throw new Error(body.success ? 'Không thể lưu sản phẩm.' : body.error);
    setSavedProduct(body.data);
    setDraft(productDraftFromInput(body.data));
    setImageText(body.data.images.join('\n'));
    onSaved(body.data, { keepOpen: true });
    return body.data;
  }

  function selectImages(files: File[], placement: CatalogImagePlacement) {
    if (files.length === 0) return;
    if (saving.current) return;
    setError('');
    setImageError('');
    setImageNotice('');
    if (placement === 'MAIN' && files.length !== 1) {
      setImageError('Ảnh chính chỉ nhận một ảnh mỗi lần.');
      return;
    }
    const retained = placement === 'MAIN' ? selectedImages.GALLERY.length : pendingImageCount;
    if (imageUrls.length + retained + files.length > 20) {
      setImageError('Mỗi sản phẩm tối đa 20 ảnh. Hãy chọn ít ảnh hơn hoặc gỡ ảnh cũ trước.');
      return;
    }
    if (files.some((file) => file.size <= 0 || file.size > CATALOG_IMAGE_MAX_BYTES)) {
      setImageError('Có ảnh rỗng hoặc vượt quá 5 MB; chưa tải ảnh nào lên.');
      return;
    }

    const uploadFiles = files.map((file) => {
      const type = file.type.toLowerCase();
      const extension = file.name.toLowerCase().split('.').pop();
      const heifFallbackType = (type === '' || type === 'application/octet-stream') && extension === 'heic'
        ? 'image/heic'
        : (type === '' || type === 'application/octet-stream') && extension === 'heif'
          ? 'image/heif'
          : null;
      const normalizedType = heifFallbackType ?? type;
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(normalizedType)) return null;
      return normalizedType === file.type ? file : new File([file], file.name, { type: normalizedType, lastModified: file.lastModified });
    });
    if (!uploadFiles.every((file) => file !== null)) {
      setImageError('Chỉ nhận ảnh JPEG, PNG, WebP, HEIC hoặc HEIF.');
      return;
    }

    const next = uploadFiles.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current.add(previewUrl);
      return { file, previewUrl };
    });
    if (placement === 'MAIN') selectedImages.MAIN.forEach(({ previewUrl }) => releasePreview(previewUrl));
    setSelectedImages((current) => ({
      ...current,
      [placement]: placement === 'MAIN' ? next : [...current.GALLERY, ...next],
    }));
  }

  async function uploadSelectedImages(product: AdminProduct) {
    let targetProduct = product;
    let completed = 0;
    for (const placement of ['MAIN', 'GALLERY'] as const) {
      for (const { file, previewUrl } of selectedImages[placement]) {
        const form = new FormData();
        form.append('image', file);
        form.append('placement', placement);
        const response = await fetch(`/api/admin/products/${targetProduct.id}/images`, {
          method: 'POST',
          body: form,
        }).catch(() => {
          throw new Error(`Chưa tải được ảnh “${file.name}”. Kiểm tra kết nối rồi lưu lại.`);
        });
        let body: ApiResponse<CatalogImageUploadResult>;
        try {
          body = await response.json();
        } catch {
          throw new Error(response.status === 413
            ? 'Máy chủ từ chối vì ảnh vượt giới hạn tải lên. Hãy chọn ảnh nhỏ hơn 5 MB.'
            : `Máy chủ chưa trả về kết quả tải ảnh hợp lệ (HTTP ${response.status}). Hãy thử lại hoặc kiểm tra log máy chủ.`);
        }
        if (!response.ok || !body.success) {
          throw new Error(`Ảnh “${file.name}”: ${body.success ? 'Không tải được ảnh.' : body.error}`);
        }
        const remaining: string[] = targetProduct.images.filter((url) => url !== body.data.url);
        targetProduct = {
          ...targetProduct,
          images: placement === 'MAIN' ? [body.data.url, ...remaining] : [...remaining, body.data.url],
        };
        setSavedProduct(targetProduct);
        setImageText(targetProduct.images.join('\n'));
        removeSelectedImage(placement, previewUrl);
        onSaved(targetProduct, { keepOpen: true });
        completed += 1;
        setImageNotice(`Đã tải ${completed}/${pendingImageCount} ảnh.`);
      }
    }
    return targetProduct;
  }

  async function saveDraft(requestPublication = false) {
    if (saving.current) return;
    setError('');
    setImageError('');
    setImageNotice('');
    const problems: string[] = [];
    if (!draft.name.trim()) problems.push('Nhập tên sản phẩm.');
    if (!draft.categoryId) problems.push('Chọn danh mục.');
    draft.variants.forEach((variant, index) => {
      if (!variant.name.trim()) problems.push(`Nhập tên cho biến thể ${index + 1}.`);
      if (!variant.price.trim()) problems.push(`Nhập giá bán cho biến thể ${index + 1}.`);
    });
    if (selectedImages.GALLERY.length && !selectedImages.MAIN.length && !imageUrls.length)
      problems.push('Chọn một ảnh chính trước khi lưu các ảnh góc.');
    if (imageUrls.length + pendingImageCount > 20) problems.push('Bỏ bớt ảnh để tổng số không vượt quá 20.');
    if (requestPublication) {
      problems.push(...publicationProblems({
        ...draft,
        shortDescription: draft.shortDescription.trim(),
        description: draft.description.trim(),
        material: draft.material.trim(),
      }, imageUrls.length + pendingImageCount));
    }
    if (problems.length) {
      setError(problems.join(' '));
      return;
    }

    let input: ProductInput;
    try {
      input = parseProductDraft({ ...draft, images: imageUrls });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Kiểm tra lại thông tin sản phẩm.');
      return;
    }
    if (!formRef.current?.checkValidity()) {
      setError('Kiểm tra các ô bắt buộc và giá bán trong phần biến thể.');
      return;
    }

    saving.current = true;
    setBusy(true);
    try {
      let saved = await persistProduct(input);
      if (pendingImageCount) {
        setUploadingImage(true);
        try {
          saved = await uploadSelectedImages(saved);
        } catch (cause) {
          setImageError(cause instanceof Error ? cause.message : 'Không thể tải ảnh sản phẩm.');
          setError('Đã lưu bản nháp. Một số ảnh chưa tải được và vẫn còn trong form. Bấm lưu lại để gửi các ảnh còn lại.');
          return;
        }
      }
      if (requestPublication) onRequestPublication?.(saved);
      else await loadProduction();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể lưu sản phẩm.');
    } finally {
      saving.current = false;
      setBusy(false);
      setUploadingImage(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    await saveDraft();
  }

  function renderSelectedImages(placement: CatalogImagePlacement) {
    const selected = selectedImages[placement];
    if (!selected.length) return null;
    const isMain = placement === 'MAIN';
    return (
      <div className="space-y-3" aria-label={isMain ? 'Ảnh chính đã chọn' : 'Ảnh góc đã chọn'}>
        <ul className={isMain ? '' : 'grid gap-3 sm:grid-cols-2'}>
          {selected.map((image) => (
            <SelectedImageCard key={image.previewUrl} image={image} busy={busy || uploadingImage}
              onRemove={() => removeSelectedImage(placement, image.previewUrl)} />
          ))}
        </ul>
      </div>
    );
  }

  return (
    <>
    <form
      ref={formRef}
      onSubmit={submit}
      noValidate
      className="space-y-6 rounded-xl border border-[#27313C] bg-[#111216] p-4 sm:p-6"
    >
      <div className="space-y-2">
        <h2 className="text-xl font-semibold">
          {activeProduct ? `Sửa sản phẩm ${activeProduct.code}` : 'Thêm sản phẩm'}
        </h2>
        <p className="text-sm leading-6 text-[#A5ADB8]">
          Lưu thành bản nháp. Kiểm tra nguồn gốc, ảnh và giá; quản trị viên sẽ duyệt trước khi sản phẩm xuất hiện ở cửa hàng.
        </p>
        <a href="#product-images-title" className="inline-block text-sm text-admin-accent underline underline-offset-4">Chọn ảnh trước</a>
      </div>
      <p role="status" className="rounded-lg border border-[#27313C] p-3 text-sm leading-6 text-[#A5ADB8]">
        {activeProduct?.publication === 'PUBLISHED' && activeProduct.compliance === 'APPROVED'
          ? 'Sản phẩm đã được duyệt và xuất bản. Lưu thay đổi hoặc tải ảnh mới sẽ đưa sản phẩm về bản nháp; cần duyệt xuất bản lại để tiếp tục hiển thị ở cửa hàng.'
          : onRequestPublication
            ? 'Sản phẩm chưa được mở bán. Lưu bản nháp chưa đưa sản phẩm lên cửa hàng; chọn “Lưu & duyệt xuất bản” để kiểm tra và xác nhận mở bán.'
            : 'Lưu bản nháp chưa đưa sản phẩm lên cửa hàng. Quản trị viên cần kiểm tra và duyệt xuất bản.'}
      </p>
      <fieldset disabled={busy || uploadingImage} className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          Tên sản phẩm *
          <input
            className={INPUT}
            value={draft.name}
            required
            maxLength={200}
            onChange={(event) => patch({ name: event.target.value })}
          />
        </label>
        <label className="space-y-1 text-sm">
          Danh mục *
          <select
            className={INPUT}
            required
            value={draft.categoryId}
            onChange={(event) => patch({ categoryId: event.target.value })}
          >
            <option value="" disabled>
              Chọn danh mục
            </option>
            {categories.map((category) => (
              <option value={category.id} key={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm sm:col-span-2">
          Mô tả ngắn
          <textarea
            className={INPUT}
            rows={2}
            maxLength={300}
            value={draft.shortDescription}
            onChange={(event) => patch({ shortDescription: event.target.value })}
          />
        </label>
        <label className="space-y-1 text-sm sm:col-span-2">
          Mô tả chi tiết
          <textarea
            className={INPUT}
            rows={6}
            maxLength={12000}
            value={draft.description}
            onChange={(event) => patch({ description: event.target.value })}
          />
        </label>
        <label className="space-y-1 text-sm">
          Vật liệu
          <input
            className={INPUT}
            maxLength={160}
            value={draft.material}
            onChange={(event) => patch({ material: event.target.value })}
          />
        </label>
        <label className="space-y-1 text-sm">
          Thời gian hoàn thiện
          <input
            className={INPUT}
            maxLength={160}
            value={draft.leadTime}
            onChange={(event) => patch({ leadTime: event.target.value })}
          />
        </label>
        <label className="space-y-1 text-sm">
          Độ phân giải / lớp in
          <input
            className={INPUT}
            maxLength={160}
            value={draft.layerHeight}
            onChange={(event) => patch({ layerHeight: event.target.value })}
          />
        </label>
        <label className="space-y-1 text-sm">
          Cách sản xuất
          <select
            className={INPUT}
            value={draft.productionMode}
            onChange={(event) =>
              patch({ productionMode: event.target.value as ProductInput['productionMode'] })
            }
          >
            <option value="MADE_TO_ORDER">Chế tác sau khi đặt</option>
            <option value="IN_STOCK">Có hàng tại xưởng</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          Nguồn gốc mẫu
          <select
            className={INPUT}
            value={draft.source}
            onChange={(event) => patch({ source: event.target.value as ProductInput['source'] })}
          >
            <option value="ORIGINAL">MinhLab tự thiết kế</option>
            <option value="LICENSED">Có giấy phép sử dụng</option>
            <option value="PUBLIC_DOMAIN">Thuộc phạm vi công cộng</option>
            <option value="FUNCTIONAL_REPLACEMENT">Mẫu phục dựng / linh kiện tương thích</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          Nhãn sản phẩm
          <select
            className={INPUT}
            value={draft.badge ?? ''}
            onChange={(event) =>
              patch({ badge: (event.target.value || null) as ProductInput['badge'] })
            }
          >
            <option value="">Không gắn nhãn</option>
            {['MỚI', 'TIÊU BIỂU', 'BÁN CHẠY', 'ĐỘC BẢN'].map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          Thứ tự hiển thị
          <input
            type="text"
            inputMode="numeric"
            className={INPUT}
            maxLength={10}
            placeholder="0"
            value={draft.sortOrder}
            onChange={(event) => patch({ sortOrder: event.target.value })}
          />
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[#EB4037]"
            checked={draft.featured}
            onChange={(event) => patch({ featured: event.target.checked })}
          />{' '}
          Sản phẩm nổi bật
        </label>
        <section className="space-y-4 sm:col-span-2" aria-labelledby="product-images-title">
          <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#27313C] pb-3">
            <div>
              <h3 id="product-images-title" className="font-semibold">Ảnh sản phẩm</h3>
              <p className="mt-1 text-xs leading-5 text-[#A5ADB8]">
                Bạn có thể chọn ảnh trước khi nhập thông tin. Ảnh được tải lên khi bấm lưu.
              </p>
            </div>
            <p className="font-mono text-xs text-[#A5ADB8]">{imageUrls.length}/20 ảnh đã lưu{pendingImageCount > 0 && ` · ${pendingImageCount} ảnh chờ tải`}</p>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section
              className={`space-y-3 rounded-lg border p-4 transition-colors ${activeImageDrop === 'MAIN' ? 'border-[#C8A261] bg-[#C8A261]/[0.07]' : 'border-[#27313C] bg-[#0B0F14]'}`}
              aria-labelledby="main-image-title"
              onDragEnter={(event) => handleImageDragEnter(event, 'MAIN')}
              onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }}
              onDragLeave={(event) => handleImageDragLeave(event, 'MAIN')}
              onDrop={(event) => handleImageDrop(event, 'MAIN')}
            >
              <div className="space-y-1">
                <h4 id="main-image-title" className="text-sm font-semibold">1. Ảnh chính</h4>
                <p className="text-xs leading-5 text-[#A5ADB8]">Kéo thả một ảnh vào khung này hoặc chọn ảnh từ thiết bị. Ảnh chính làm bìa trong cửa hàng.</p>
              </div>
              {imageUrls[0] ? (
                <div className="overflow-hidden rounded-lg border border-[#27313C]">
                  <ProductImage src={imageUrls[0]} alt={`${draft.name || 'Sản phẩm'} · ảnh chính`} width={640} height={420} className="aspect-[3/2] w-full object-cover" />
                  <div className="flex items-center justify-between gap-3 p-3">
                    <span className="text-xs text-admin-secondary">Ảnh chính hiện tại</span>
                    <button type="button" className={`${BUTTON} min-h-9 px-3 text-xs border-[#EB4037]/50 text-[#FFB0A7]`} disabled={busy || uploadingImage} onClick={() => removeImage(0)}>Gỡ ảnh chính</button>
                  </div>
                </div>
              ) : !selectedImages.MAIN.length && (
                <div className="flex aspect-[3/2] items-center justify-center rounded-lg border border-dashed border-[#27313C] px-4 text-center text-sm text-[#A5ADB8]">
                  Chưa có ảnh chính. Chọn một ảnh để làm bìa.
                </div>
              )}
              <div className="space-y-2">
                <button
                  type="button"
                  className={`${BUTTON} w-full border-[#C8A261]/50 text-[#D8BD8A] hover:border-[#C8A261] sm:w-auto`}
                  disabled={busy || uploadingImage || imageUrls.length >= 20}
                  onClick={() => mainImageInput.current?.click()}
                  aria-controls="main-image-input"
                  aria-describedby={imageError ? 'main-image-help product-image-error' : 'main-image-help'}
                >
                  {imageUrls[0] ? 'Chọn ảnh khác làm ảnh chính' : 'Chọn ảnh chính'}
                </button>
                <input
                  ref={mainImageInput}
                  id="main-image-input"
                  className="sr-only"
                  type="file"
                  aria-label="Chọn tệp ảnh chính"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
                  disabled={busy || uploadingImage || imageUrls.length >= 20}
                  tabIndex={-1}
                  onChange={(event) => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ''; selectImages(files, 'MAIN'); }}
                />
              </div>
              <p id="main-image-help" className="text-xs leading-5 text-[#A5ADB8]">
                JPEG, PNG, WebP, HEIC hoặc HEIF · tối đa 5 MB.
              </p>
              {renderSelectedImages('MAIN')}
            </section>

            <section
              className={`space-y-3 rounded-lg border p-4 transition-colors ${activeImageDrop === 'GALLERY' ? 'border-[#C8A261] bg-[#C8A261]/[0.07]' : 'border-[#27313C] bg-[#0B0F14]'}`}
              aria-labelledby="gallery-images-title"
              onDragEnter={(event) => handleImageDragEnter(event, 'GALLERY')}
              onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }}
              onDragLeave={(event) => handleImageDragLeave(event, 'GALLERY')}
              onDrop={(event) => handleImageDrop(event, 'GALLERY')}
            >
              <div className="space-y-1">
                <h4 id="gallery-images-title" className="text-sm font-semibold">2. Ảnh các góc sản phẩm</h4>
                <p className="text-xs leading-5 text-[#A5ADB8]">Kéo thả hoặc chọn nhiều ảnh cùng lúc; ảnh sẽ được thêm sau ảnh chính.</p>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  className={`${BUTTON} w-full border-[#C8A261]/50 text-[#D8BD8A] hover:border-[#C8A261] sm:w-auto`}
                  disabled={busy || uploadingImage || imageUrls.length + pendingImageCount >= 20}
                  onClick={() => galleryImageInput.current?.click()}
                  aria-controls="gallery-image-input"
                  aria-describedby={imageError ? 'gallery-image-help product-image-error' : 'gallery-image-help'}
                >
                  Thêm ảnh góc
                </button>
                <input
                  ref={galleryImageInput}
                  id="gallery-image-input"
                  className="sr-only"
                  type="file"
                  aria-label="Chọn tệp ảnh các góc sản phẩm"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
                  multiple
                  disabled={busy || uploadingImage || imageUrls.length + pendingImageCount >= 20}
                  tabIndex={-1}
                  onChange={(event) => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ''; selectImages(files, 'GALLERY'); }}
                />
              </div>
              <p id="gallery-image-help" className="text-xs leading-5 text-[#A5ADB8]">
                JPEG, PNG, WebP, HEIC hoặc HEIF · tối đa 5 MB mỗi ảnh · tổng cộng tối đa 20 ảnh.
              </p>
              {renderSelectedImages('GALLERY')}
              {imageUrls.length > 1 ? (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {imageUrls.slice(1).map((url, galleryIndex) => {
                    const index = galleryIndex + 1;
                    return (
                      <li key={`${url}:${index}`} className="overflow-hidden rounded-lg border border-[#27313C] bg-[#111216]">
                        <ProductImage src={url} alt={`${draft.name || 'Sản phẩm'} · góc ${index}`} width={480} height={320} className="aspect-[3/2] w-full object-cover" />
                        <div className="space-y-2 p-3">
                          <p className="text-sm font-medium text-admin-secondary">Góc {index}</p>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" className={BUTTON} disabled={busy || uploadingImage} onClick={() => makeMainImage(index)}>Đặt làm ảnh chính</button>
                            <button type="button" className={BUTTON} disabled={busy || uploadingImage || index === 1} onClick={() => moveGalleryImage(index, -1)} aria-label={`Đưa góc ${index} lên trước`}>Lên trước</button>
                            <button type="button" className={BUTTON} disabled={busy || uploadingImage || index === imageUrls.length - 1} onClick={() => moveGalleryImage(index, 1)} aria-label={`Đưa góc ${index} xuống sau`}>Xuống sau</button>
                            <button type="button" className={`${BUTTON} border-[#EB4037]/50 text-[#FFB0A7]`} disabled={busy || uploadingImage} onClick={() => removeImage(index)}>Gỡ ảnh</button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : !selectedImages.GALLERY.length && (
                <p className="rounded-lg border border-dashed border-[#27313C] p-4 text-sm text-[#A5ADB8]">
                  Chưa có ảnh góc. Bạn có thể chọn một hoặc nhiều ảnh chi tiết.
                </p>
              )}
            </section>
          </div>

          {imageError && <p id="product-image-error" role="alert" className="rounded-lg border border-[#EB4037]/40 p-3 text-sm text-[#FF8179]">{imageError}</p>}
          {imageNotice && <p role="status" className="text-sm text-admin-success">{imageNotice}</p>}
          {imageListNotice && <p role="status" className="text-xs text-admin-secondary">{imageListNotice}</p>}
          {(busy || uploadingImage) && <p role="status" className="text-xs text-[#A5ADB8]">{uploadingImage ? 'Đang tải ảnh lên Cloudinary…' : 'Đang lưu sản phẩm…'}</p>}
        </section>
      </fieldset>
      <VariantEditor
        variants={draft.variants}
        disabled={busy || uploadingImage}
        onChange={(variants) => patch({ variants })}
      />
      {activeProduct && (
        <section className="space-y-4 border-t border-[#27313C] pt-5" aria-labelledby="production-setup-title">
          <div className="space-y-1">
            <h3 id="production-setup-title" className="font-semibold">Chuẩn bị sản xuất cho từng biến thể</h3>
            <p className="text-sm leading-6 text-[#A5ADB8]">
              Gắn định mức linh kiện cho từng biến thể ngay khi tạo sản phẩm. Đơn mới sẽ tự dùng định mức đã công bố;
              kỹ thuật xác nhận phiên bản trước khi quản trị viên công bố.
            </p>
          </div>
          {productionError && <p role="alert" className="text-sm text-[#FF8179]">{productionError}</p>}
          {productionLoading ? <p role="status" className="text-sm text-[#A5ADB8]">Đang kiểm tra cấu hình xưởng…</p> : (
            <div className="divide-y divide-[#27313C]">
              {activeProduct.variants.filter((variant) => variant.status !== 'INACTIVE').map((variant) => {
                const boms = production?.revisions.filter((revision) => revision.kind === 'BOM' && revision.variantId === variant.id) ?? [];
                const publishedBom = boms.filter((revision) => revision.status === 'PUBLISHED').sort((a, b) => b.revision - a.revision)[0];
                const draftBom = boms.filter((revision) => revision.status === 'DRAFT').sort((a, b) => b.revision - a.revision)[0];
                return <div key={variant.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-mono text-sm">{variant.sku} · {variant.name}</p>
                    <p className="mt-1 text-xs text-[#A5ADB8]">{publishedBom ? `Đã nối định mức r${publishedBom.revision}; đơn mới tự nhận cấu hình này.` : draftBom ? 'Định mức đang chờ nhân viên kỹ thuật xác nhận và quản trị viên công bố.' : 'Chưa có định mức linh kiện; đơn vẫn được nhận nhưng chưa thể xếp mẻ in.'}</p>
                  </div>
                  <button type="button" className={BUTTON} onClick={() => setRevisionEditor({ kind: 'BOM', variantId: variant.id })}>
                    {publishedBom ? 'Tạo phiên bản định mức mới' : 'Thiết lập định mức linh kiện'}
                  </button>
                </div>;
              })}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#27313C] py-3">
                <p className="text-sm text-[#A5ADB8]">Có thể dùng lại linh kiện đã công bố hoặc bổ sung linh kiện mới.</p>
                <button type="button" className={BUTTON} onClick={() => setRevisionEditor({ kind: 'COMPONENT' })}>Thêm linh kiện</button>
              </div>
            </div>
          )}
        </section>
      )}
      {error && <p id="product-save-error" role="alert" className="rounded-lg border border-[#EB4037]/40 p-3 text-sm text-[#FF8179]">{error}</p>}
      <div className="flex flex-wrap items-center gap-3 border-t border-[#27313C] pt-5">
        <button
          type="submit"
          disabled={busy || uploadingImage}
          aria-describedby={error ? 'product-save-error' : undefined}
          className={`${BUTTON} bg-[#EB4037] hover:bg-[#FF5147]`}
        >
          {uploadingImage ? 'Đang tải ảnh…' : busy ? 'Đang lưu…' : 'Lưu bản nháp'}
        </button>
        {onRequestPublication && <button type="button" className={`${BUTTON} border-admin-accent text-admin-accent`} disabled={busy || uploadingImage} aria-describedby={error ? 'product-save-error' : undefined} onClick={() => void saveDraft(true)}>Lưu &amp; duyệt xuất bản</button>}
        <button type="button" className={BUTTON} disabled={busy || uploadingImage} onClick={onCancel}>
          Quay lại danh sách
        </button>
        {!activeProduct && (
          <p className="text-xs text-[#A5ADB8]">Mã sản phẩm và mã biến thể được cấp tự động khi lưu.</p>
        )}
      </div>
    </form>
    {revisionEditor && production && (
      <ModalDialog title="Dữ liệu sản xuất của sản phẩm" onDismiss={() => { if (!productionBusy) setRevisionEditor(null); }} className="items-start p-4 sm:p-8">
        <section className="my-auto w-full max-w-2xl min-w-0 rounded-xl border border-[#27313C] bg-[#08090C] p-5 sm:p-8">
          <button type="button" className={`${BUTTON} mb-5`} disabled={productionBusy} onClick={() => setRevisionEditor(null)}>Đóng</button>
          <RevisionForm
            key={`${revisionEditor.kind}-${revisionEditor.variantId ?? 'shared'}`}
            data={production}
            send={saveProductionRevision}
            busy={productionBusy}
            initialKind={revisionEditor.kind}
            initialVariantId={revisionEditor.variantId}
          />
          <p className="mt-4 text-xs leading-5 text-[#A5ADB8]">Phiên bản mới được lưu dạng nháp. Người vận hành xác nhận kỹ thuật; quản trị công bố để các đơn mới tự sử dụng.</p>
        </section>
      </ModalDialog>
    )}
    </>
  );
}
