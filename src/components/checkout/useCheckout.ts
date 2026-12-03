'use client';
import { useShippingPromotion } from '../../hooks/useShippingPromotion';
// Điều khiển các bước nhập đơn, chuyển khoản và theo dõi thanh toán.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiResponse } from '../../contracts/api';
import type { CreatedOrderData, CustomerOrderData, TrackedOrderData } from '../../contracts/orders';
import type { CreateCustomerAddressInput, CustomerAddressData } from '../../contracts/customer-addresses';
import type { BankDestination } from '../../contracts/payments';
import { usePaymentOptions } from '../../hooks/usePaymentOptions';
import { SITE_CONFIG } from '../../config/site.config';
import { paymentRejectionNotice } from '../../lib/order-presentation';

import { catalogShippingFee } from '../../domain/orders/checkout-pricing';

import { checkoutRequestKey, completeCheckoutRequest } from '../../lib/checkout-request';
import { CHECKOUT_CONTACT_FIELDS, validateCheckoutContact, type CheckoutContactField, type CheckoutContactErrors, type CheckoutContactValues } from '../../lib/checkout-validation';
import { useAuth } from '../../context/AuthContext';
import { useCart, CartItem } from '../../context/CartContext';


type CheckoutStep =
  | 'FORM'
  | 'VIETQR_PAYMENT'
  | 'PAYMENT_VERIFIED';

// Ghép thông tin tài khoản với giỏ hàng cho lần đặt này.
export function useCheckout() {
  const { user, isAuthReady } = useAuth();
  const isAuthenticated = Boolean(user);
  const customer = user?.role === 'CUSTOMER' ? user : null;
  const customerId = customer?.id;
  const {
    isCheckoutOpen,
    closeCheckout,
    items,
    directBuyProduct,
    clearCart,
    updateCheckoutQuantity,
  } = useCart();

  // Giữ lại các món đã gửi để vẫn hiển thị sau khi giỏ được xóa.
  const [submittedItems, setSubmittedItems] = useState<CartItem[] | null>(null);

  // Xác định danh sách sản phẩm cần thanh toán (Mua ngay hoặc từ giỏ)
  const checkoutItems: CartItem[] = submittedItems ?? (directBuyProduct ? [directBuyProduct] : items);

  // Nhận biết mặt hàng in riêng trong danh sách đặt mua.
  const isCustomPrintItem = (item: CartItem) => {
    const raw = item.product as { itemType?: string; categorySlug?: string };
    return raw.itemType === 'CUSTOM_PRINT' || raw.categorySlug === 'custom-print' || item.product.id.startsWith('custom-');
  };
  const hasCustomPrint = checkoutItems.some(isCustomPrintItem);

  // Tổng tiền hàng
  const subtotal = checkoutItems.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );
  const {
    promotion: shippingPromotion,
    active: shippingPromotionActive,
    now: promotionNow,
    error: shippingPromotionError,
  } = useShippingPromotion(isCheckoutOpen);
  const shippingFee = catalogShippingFee(subtotal, shippingPromotion, promotionNow);
  const totalAmount = subtotal + shippingFee;

  // Lưu bước hiện tại và các ô khách đã tự điền.
  const [currentStep, setCurrentStep] = useState<CheckoutStep>('FORM');

  const [contactState, setContactState] = useState<{ owner: string; values: Partial<CheckoutContactValues> }>({
    owner: '',
    values: {},
  });
  const contactOwner = customerId ?? 'guest';
  const contactEdits = contactState.owner === contactOwner ? contactState.values : {};
  const [recentAddress, setRecentAddress] = useState<{
    customerId: string;
    address: string;
    wardName?: string;
    provinceName?: string;
  } | null>(null);
  const [addressBookState, setAddressBookState] = useState<{ owner: string; addresses: CustomerAddressData[] }>({ owner: '', addresses: [] });
  const savedAddresses = addressBookState.owner === customerId ? addressBookState.addresses : [];
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const editedAddressOwner = useRef('');
  const recipientModeEditedOwner = useRef('');
  const [recipientIsCustomer, setRecipientIsCustomerState] = useState(true);
  // Ghi nhận việc khách tự chọn ai sẽ nhận hàng.
  const setRecipientIsCustomer = (value: boolean) => {
    recipientModeEditedOwner.current = contactOwner;
    setRecipientIsCustomerState(value);
  };
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [addressBookMessage, setAddressBookMessage] = useState('');
  const [addressBookError, setAddressBookError] = useState('');
  const suggestedRecent = recentAddress?.customerId === customerId ? recentAddress : undefined;
  const suggestedAddress = suggestedRecent?.address;
  const fullName = contactEdits.fullName ?? customer?.fullName ?? '';
  const email = contactEdits.email ?? customer?.email ?? '';
  const phone = contactEdits.phone ?? customer?.phone ?? '';
  const address = contactEdits.address ?? suggestedAddress ?? '';
  const wardName = contactEdits.wardName ?? suggestedRecent?.wardName ?? '';
  const provinceName = contactEdits.provinceName ?? suggestedRecent?.provinceName ?? '';
  const recipientName = recipientIsCustomer ? fullName : contactEdits.recipientName ?? '';
  const recipientPhone = recipientIsCustomer ? phone : contactEdits.recipientPhone ?? '';
  // Giữ giá trị khách sửa khi sổ địa chỉ tải xong sau đó.
  const setContactField = (field: CheckoutContactField, value: string) => {
    if (field === 'address' || field === 'wardName' || field === 'provinceName') {
      editedAddressOwner.current = contactOwner;
      setSelectedAddressId('');
    }
    setContactState((previous) => ({
      owner: contactOwner,
      values: { ...(previous.owner === contactOwner ? previous.values : {}), [field]: value },
    }));
  };
  const [note, setNote] = useState('');
  const [validatedFields, setValidatedFields] = useState<CheckoutContactField[]>([]);
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const paymentMethod = 'VIETQR' as const;

  // Tải địa chỉ và đơn gần nhất khi khách mở cửa sổ đặt hàng.
  useEffect(() => {
    if (!isCheckoutOpen || !customerId) return;
    const controller = new AbortController();
    fetch('/api/customer/addresses', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const result: ApiResponse<CustomerAddressData[]> = await response.json();
        if (controller.signal.aborted || !result.success) return;
        const addressList = result.data;
        setAddressBookState({ owner: customerId, addresses: addressList });
        const preferred = addressList.find(item => item.isDefault) ?? addressList[0];
        // Chỉ điền địa chỉ ưu tiên khi khách chưa sửa địa chỉ.
        if (preferred && editedAddressOwner.current !== contactOwner) {
          setSelectedAddressId(preferred.id);
          if (recipientModeEditedOwner.current !== contactOwner) {
            const accountMatchesRecipient = preferred.recipientName.trim() === (customer?.fullName ?? '').trim() &&
              preferred.recipientPhone.replace(/\D/g, '') === (customer?.phone ?? '').replace(/\D/g, '');
            setRecipientIsCustomerState(accountMatchesRecipient);
          }
          setContactState(previous => {
            const values = previous.owner === contactOwner ? previous.values : {};
            if (values.address !== undefined) return previous;
            return { owner: contactOwner, values: { ...values, address: preferred.addressLine, wardName: preferred.wardName,
              provinceName: preferred.provinceName, recipientName: values.recipientName ?? preferred.recipientName,
              recipientPhone: values.recipientPhone ?? preferred.recipientPhone } };
          });
        }
      })
      .catch(() => {
        // Khách vẫn có thể nhập tay hoặc dùng địa chỉ từ đơn gần nhất.
      });
    // Đọc đơn gần nhất để gợi ý địa chỉ nhận hàng.
    fetch('/api/customer/orders?pageSize=1', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const result: ApiResponse<CustomerOrderData[]> = await response.json();
        if (controller.signal.aborted || !result.success) return;
        const recent = result.data[0];
        if (recent?.shippingAddress) setRecentAddress({
          customerId, address: recent.shippingAddress,
          wardName: recent.shippingWardName, provinceName: recent.shippingProvinceName,
        });
      })
      .catch(() => {
        // Giữ địa chỉ đã lưu khi không đọc được lịch sử mua hàng.
      });
    return () => controller.abort();
  }, [contactOwner, customer?.fullName, customer?.phone, customerId, isCheckoutOpen]);

  // Điền thông tin từ mục khách chọn trong sổ địa chỉ.
  const selectSavedAddress = (addressId: string) => {
    setSelectedAddressId(addressId);
    setAddressBookMessage('');
    setAddressBookError('');
    const entry = savedAddresses.find(value => value.id === addressId);
    if (!entry) return;
    editedAddressOwner.current = contactOwner;
    setRecipientIsCustomer(entry.recipientName.trim() === fullName.trim() && entry.recipientPhone.replace(/\D/g, '') === phone.replace(/\D/g, ''));
    setContactState(previous => ({ owner: contactOwner, values: {
      ...(previous.owner === contactOwner ? previous.values : {}),
      address: entry.addressLine, wardName: entry.wardName, provinceName: entry.provinceName,
      recipientName: entry.recipientName, recipientPhone: entry.recipientPhone,
    } }));
  };

  // Lưu địa chỉ giao hàng để dùng cho những lần đặt sau.
  const saveAddress = async () => {
    if (!customerId) {
      setAddressBookError('Đăng nhập để lưu địa chỉ vào tài khoản.');
      return;
    }
    const name = recipientName.trim();
    const recipientNumber = recipientPhone.trim();
    if (!name || !recipientNumber || !address.trim() || !wardName.trim() || !provinceName.trim()) {
      setAddressBookError('Nhập đủ người nhận, địa chỉ chi tiết, phường/xã và tỉnh/thành trước khi lưu.');
      return;
    }
    const normalized = (value: string) => value.trim().toLocaleLowerCase('vi-VN');
    const duplicate = savedAddresses.find(entry =>
      normalized(entry.recipientName) === normalized(name) &&
      entry.recipientPhone.replace(/\D/g, '') === recipientNumber.replace(/\D/g, '') &&
      normalized(entry.addressLine) === normalized(address) &&
      normalized(entry.wardName) === normalized(wardName) &&
      normalized(entry.provinceName) === normalized(provinceName));
    // Dùng lại địa chỉ trùng để tránh thêm hai bản giống nhau.
    if (duplicate) {
      selectSavedAddress(duplicate.id);
      setAddressBookMessage('Địa chỉ này đã có trong sổ địa chỉ.');
      return;
    }
    setIsSavingAddress(true);
    setAddressBookMessage('');
    setAddressBookError('');
    try {
      const payload: CreateCustomerAddressInput = {
        label: savedAddresses.length ? undefined : 'Mặc định',
        recipientName: name, recipientPhone: recipientNumber,
        addressLine: address.trim(), wardName: wardName.trim(), provinceName: provinceName.trim(),
        isDefault: savedAddresses.length === 0,
      };
      // Gửi địa chỉ mới lên máy chủ.
      const response = await fetch('/api/customer/addresses', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const result: ApiResponse<CustomerAddressData> = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Không lưu được địa chỉ.');
      setAddressBookState(current => ({
        owner: customerId,
        addresses: [result.data, ...(current.owner === customerId ? current.addresses : [])
          .map(item => ({ ...item, isDefault: result.data.isDefault ? false : item.isDefault }))],
      }));
      setSelectedAddressId(result.data.id);
      setAddressBookMessage('Đã lưu địa chỉ vào tài khoản.');
    } catch (error: unknown) {
      setAddressBookError(error instanceof Error ? error.message : 'Không lưu được địa chỉ.');
    } finally {
      setIsSavingAddress(false);
    }
  };

  // Lưu mã theo dõi, số tiền và tài khoản nhận do máy chủ trả về.
  const [orderId, setOrderId] = useState('');
  const [trackingToken, setTrackingToken] = useState('');
  const [finalTotal, setFinalTotal] = useState(0);
  const [receivingBank,setReceivingBank]=useState<BankDestination | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionLock = useRef(false);
  const pendingRequest = useRef<{ payload: string; key: string } | null>(null);
  const checkoutRevision = useRef(0);
  const [optionsRevision,setOptionsRevision]=useState(0);
  const paymentOptions=usePaymentOptions(isCheckoutOpen,optionsRevision);
  const submittedFromCart = useRef(false);

  // Theo dõi riêng việc khai báo chuyển khoản và kiểm tra kết quả.
  const [isCheckingPayment, setIsCheckingPayment] = useState(false);
  const [isDeclaringPayment, setIsDeclaringPayment] = useState(false);
  const [hasDeclaredPayment, setHasDeclaredPayment] = useState(false);
  const [paymentNotice, setPaymentNotice] = useState('');
  const [isPaymentUnavailable, setIsPaymentUnavailable] = useState(false);
  const paymentCheck = useRef<AbortController | null>(null);
  const paymentDeclarationLock = useRef(false);

  // Trạng thái copy text
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const contactValidation = validateCheckoutContact({ fullName, email, phone, recipientName, recipientPhone, address, wardName, provinceName }, recipientIsCustomer);
  const fieldErrors: CheckoutContactErrors = {};
  // Chỉ hiện lỗi cho ô đã kiểm tra hoặc khi khách gửi đơn.
  for (const field of CHECKOUT_CONTACT_FIELDS) {
    if (contactSubmitted || validatedFields.includes(field)) fieldErrors[field] = contactValidation[field];
  }
  const showContactSummary = contactSubmitted && CHECKOUT_CONTACT_FIELDS.some(field => Boolean(contactValidation[field]));

  // Đánh dấu ô vừa rời để hiển thị lỗi của riêng ô đó.
  const handleFieldBlur = (field: CheckoutContactField) => {
    setValidatedFields(current => current.includes(field) ? current : [...current, field]);
  };

  // Dọn trạng thái và hủy yêu cầu đang chờ khi đóng cửa sổ.
  const handleClose = useCallback(() => {
    checkoutRevision.current += 1;
    setOptionsRevision(value=>value+1);
    paymentCheck.current?.abort();
    paymentCheck.current = null;
    closeCheckout();
    setCurrentStep('FORM');
    setSubmittedItems(null);
    setOrderId('');
    setTrackingToken('');
    setFinalTotal(0);
    setReceivingBank(null);
    setErrorMessage('');
    setPaymentNotice('');
    setHasDeclaredPayment(false);
    setIsDeclaringPayment(false);
    paymentDeclarationLock.current = false;
    setIsPaymentUnavailable(false);
    setIsCheckingPayment(false);
    setCopiedField(null);
    setValidatedFields([]);
    setContactSubmitted(false);
    submittedFromCart.current = false;
    setAddressBookMessage('');
    setAddressBookError('');
  }, [closeCheckout]);

  // Sao chép một mục chuyển khoản và báo mục vừa sao chép.
  const copyToClipboard = async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setErrorMessage('Không thể sao chép. Vui lòng chọn và sao chép nội dung trực tiếp.');
    }
  };

  // Kiểm tra biểu mẫu trước khi tạo đơn hàng.
  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submissionLock.current) return;
    setErrorMessage('');

    // Chờ kiểm tra phiên và chỉ gửi đơn từ tài khoản khách hàng.
    if (!isAuthReady) return;
    if (!customerId) {
      setErrorMessage('Vui lòng dùng tài khoản khách hàng để đặt đơn.');
      return;
    }

    setContactSubmitted(true);
    if (CHECKOUT_CONTACT_FIELDS.some(field => Boolean(contactValidation[field]))) {
      const form = e.currentTarget;
      // Đợi biểu mẫu hiện lỗi, rồi đưa con trỏ đến ô sai đầu tiên theo thứ tự trên trang.
      window.requestAnimationFrame(() => {
        if (!form.isConnected) return;
        const field = form.querySelector<HTMLElement>('[aria-invalid="true"]:not([disabled]):not([aria-hidden="true"])');
        if (!field) return;
        field.focus({ preventScroll: true });
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        field.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'center' });
      });
      return;
    }

    submissionLock.current = true;
    setIsSubmitting(true);
    const revision = checkoutRevision.current;

    try {
      const payload = JSON.stringify({
          customerName: fullName.trim(),
          customerEmail: email.trim(),
          customerPhone: phone.trim(),
          shippingAddress: address.trim(),
          shippingRecipient: {
            name: recipientName.trim(),
            phone: recipientPhone.trim(),
            addressLine: address.trim(),
            wardName: wardName.trim(),
            provinceName: provinceName.trim(),
          },
          customerNote: note.trim(),
          paymentMethod: paymentMethod,
          items: checkoutItems.map((item) => ({
            productId: item.product.id,
            productVariantId: item.variantId ?? item.product.variants.find(variant => variant.name === item.selectedColor)?.id,
            itemType: isCustomPrintItem(item) ? 'CUSTOM_PRINT' : 'READY_PRODUCT',
            itemName: item.product.title,
            quantity: item.quantity,
            unitPrice: item.product.price,
            color: item.product.variants.find(variant => variant.name === item.selectedColor)?.color ?? item.selectedColor,
            material: item.product.material,
          })),
        });
      // Khi gửi lại cùng nội dung, dùng cùng khóa để máy chủ nhận ra lần thử trước.
      if (pendingRequest.current?.payload !== payload) {
        pendingRequest.current = { payload, key: await checkoutRequestKey(payload) };
      }
      // Gọi API tạo đơn với đúng khóa của lần gửi.
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': pendingRequest.current.key },
        body: payload,
      });

      const resData: ApiResponse<CreatedOrderData> = await response.json();
      if (revision !== checkoutRevision.current) return;
      if (!response.ok || !resData.success) {
        throw new Error(resData.error || 'Tạo đơn hàng thất bại.');
      }

      completeCheckoutRequest(pendingRequest.current.key);
      pendingRequest.current = null;
      const createdOrderNumber = resData.data.orderNumber;
      // Màn hình VietQR dùng tổng tiền đã tính trên máy chủ.
      const orderGrandTotal = resData.data.grandTotal;

      setSubmittedItems(checkoutItems);
      submittedFromCart.current = !directBuyProduct;
      setOrderId(createdOrderNumber);
      setTrackingToken(resData.data.trackingToken);
      setHasDeclaredPayment(false);
      setFinalTotal(orderGrandTotal);
      setReceivingBank(resData.data.payment?.receivingBank ?? null);
      setPaymentNotice('');
      setIsPaymentUnavailable(false);

      const copy = SITE_CONFIG.checkout.payment;
      // Chọn màn hình tiếp theo theo trạng thái thanh toán từ máy chủ.
      if (resData.data.orderStatus === 'CANCELLED' || resData.data.payment?.verificationStatus === 'REFUNDED') {
        setCurrentStep('VIETQR_PAYMENT');
        setIsPaymentUnavailable(true);
        setPaymentNotice(resData.data.orderStatus === 'CANCELLED' ? copy.cancelledMessage : copy.refundedMessage);
      } else if (resData.data.paymentStatus === 'PAID' && resData.data.payment?.verificationStatus === 'VERIFIED') {
        if (submittedFromCart.current) clearCart();
        setCurrentStep('PAYMENT_VERIFIED');
      } else if (resData.data.paymentStatus === 'PAID') {
        setCurrentStep('VIETQR_PAYMENT');
        setIsPaymentUnavailable(true);
        setPaymentNotice(copy.reviewMessage);
      } else {
        if (!directBuyProduct) clearCart();
        setCurrentStep('VIETQR_PAYMENT');
      }
    } catch (err: unknown) {
      if (revision === checkoutRevision.current) {
        setErrorMessage(err instanceof Error ? err.message : 'Lỗi hệ thống khi tạo đơn hàng.');
      }
    } finally {
      submissionLock.current = false;
      setIsSubmitting(false);
    }
  };

  // Dùng mã đơn và mã theo dõi để đọc kết quả do quản trị viên cập nhật.
  const handleCheckStatus = useCallback(async (quiet = false) => {
    if (!orderId || paymentCheck.current) return;
    const controller = new AbortController();
    paymentCheck.current = controller;
    setIsCheckingPayment(true);
    if (!quiet) setErrorMessage('');
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      // Gọi API để lấy kết quả đối soát mới nhất.
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}?token=${encodeURIComponent(trackingToken)}`, {
        cache: 'no-store', signal: controller.signal,
      });
      const result: ApiResponse<TrackedOrderData> = await res.json();
      if (controller.signal.aborted || paymentCheck.current !== controller) return;
      if (!res.ok || !result.success) throw new Error('Payment status unavailable');
      const order = result.data;
      const copy = SITE_CONFIG.checkout.payment;
      const paymentDeclared = order.orderStatus === 'PENDING_PAYMENT'
        && order.paymentStatus === 'UNPAID'
        && order.payment?.verificationStatus === 'PENDING'
        && Boolean(order.payment.transferredAt);
      setHasDeclaredPayment(paymentDeclared);
      if (order.orderStatus === 'CANCELLED' || order.payment?.verificationStatus === 'REFUNDED') {
        setIsPaymentUnavailable(true);
        setPaymentNotice(order.orderStatus === 'CANCELLED' ? copy.cancelledMessage : copy.refundedMessage);
      } else if (order.paymentStatus === 'PAID' && order.payment?.verificationStatus === 'VERIFIED') {
        if (submittedFromCart.current) clearCart();
        setCurrentStep('PAYMENT_VERIFIED');
        setErrorMessage('');
      } else if (order.payment?.verificationStatus === 'REJECTED') {
        setIsPaymentUnavailable(false);
        setPaymentNotice(paymentRejectionNotice(order.payment.rejectionReason));
      } else {
        setIsPaymentUnavailable(false);
        setPaymentNotice(previous => paymentDeclared ? 'Đã gửi khai báo cho MinhLab. Đơn đang chờ đối soát ngân hàng.' : !quiet ? copy.pendingMessage
          : [copy.cancelledMessage, copy.refundedMessage, copy.reviewMessage].includes(previous) ? '' : previous);
      }
    } catch {
      if (!quiet && paymentCheck.current === controller) setErrorMessage(SITE_CONFIG.checkout.payment.checkError);
    } finally {
      window.clearTimeout(timeout);
      if (paymentCheck.current === controller) {
        paymentCheck.current = null;
        setIsCheckingPayment(false);
      }
    }
  }, [clearCart, orderId, trackingToken]);

  // Khai báo khách đã chuyển tiền để xưởng đối chiếu.
  const handleDeclarePayment = useCallback(async () => {
    if (!orderId || !trackingToken || isPaymentUnavailable || hasDeclaredPayment || paymentDeclarationLock.current) return;
    const revision = checkoutRevision.current;
    paymentDeclarationLock.current = true;
    setIsDeclaringPayment(true);
    setErrorMessage('');
    try {
      // Gửi khai báo kèm thông tin theo dõi đơn.
      const response = await fetch('/api/payments/declare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: orderId, trackingToken }),
      });
      const result: ApiResponse<unknown> = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Không gửi được khai báo chuyển khoản.');
      if (revision !== checkoutRevision.current) return;
      setHasDeclaredPayment(true);
      setPaymentNotice('Đã gửi khai báo cho MinhLab. Đơn vẫn chờ nhân viên đối soát ngân hàng.');
    } catch (error: unknown) {
      if (revision === checkoutRevision.current) {
        setErrorMessage(error instanceof Error ? error.message : 'Không gửi được khai báo chuyển khoản.');
      }
    } finally {
      if (revision === checkoutRevision.current) {
        paymentDeclarationLock.current = false;
        setIsDeclaringPayment(false);
      }
    }
  }, [hasDeclaredPayment, isPaymentUnavailable, orderId, trackingToken]);

  // Kiểm tra lại khi khách quay về màn hình thanh toán.
  useEffect(() => {
    if (!isCheckoutOpen || currentStep !== 'VIETQR_PAYMENT') return;
    // Chỉ làm mới khi khách đang nhìn thấy trang.
    const refresh = () => {
      if (document.visibilityState === 'visible') void handleCheckStatus(true);
    };
    const interval = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      paymentCheck.current?.abort();
    };
  }, [currentStep, handleCheckStatus, isCheckoutOpen]);

  // Đổi số lượng trước khi đơn được gửi.
  const handleQuantityChange = (item: CartItem, quantity: number) => {
    if (currentStep !== 'FORM' || isSubmitting) return;
    updateCheckoutQuantity(item.product.id, quantity, item.variantId ?? item.selectedColor);
  };

  const trackingHref = trackingToken
    ? `/theo-doi-don?order=${encodeURIComponent(orderId)}&token=${encodeURIComponent(trackingToken)}`
    : null;

  return {
    handleClose,
    receivingBank,
    vietQrAvailable:paymentOptions.vietQr,
    loadingPaymentOptions:paymentOptions.loading,
    currentStep,
    orderId,
    errorMessage,
    handleCreateOrder,
    fieldErrors,
    showContactSummary,
    handleFieldBlur,
    checkoutItems,
    handleQuantityChange,
    isCustomPrintItem,
    fullName,
    email,
    phone,
    recipientIsCustomer,
    setRecipientIsCustomer,
    recipientName,
    recipientPhone,
    note,
    setNote,
    address,
    wardName,
    provinceName,
    setContactField,
    isUsingRecentAddress: Boolean(suggestedAddress && contactEdits.address === undefined && !selectedAddressId),
    savedAddresses,
    selectedAddressId,
    selectSavedAddress,
    customerId,
    isAuthenticated,
    isAuthReady,
    saveAddress,
    isSavingAddress,
    addressBookMessage,
    addressBookError,
    hasCustomPrint,
    paymentMethod,
    subtotal,
    shippingFee,
    shippingPromotion,
    shippingPromotionActive,
    shippingPromotionError,
    totalAmount,
    isSubmitting,
    finalTotal,
    copyToClipboard,
    copiedField,
    isCheckingPayment,
    isDeclaringPayment,
    hasDeclaredPayment,
    paymentNotice,
    isPaymentUnavailable,
    trackingHref,
    handleCheckStatus,
    handleDeclarePayment,
    isCheckoutOpen,
  };
}
