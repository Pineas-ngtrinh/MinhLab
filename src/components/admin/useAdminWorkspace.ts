// Quản lý thao tác và dữ liệu của bàn quản trị.
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import type { RoleCode } from '../../lib/auth-roles';
import type { PaymentReviewSnapshot } from '../../contracts/payments';
import type { PaymentRejectionOrderAction, ShippingHandoff } from '../../contracts/orders';
import type { AdminTab, PaymentItem, OrderItemAdmin, OrderReturnAction } from './admin.types';
import { useAdminList } from './useAdminList';
import { ORDER_STATUS_BADGES } from '../../lib/order-presentation';
import { readApiResponse } from '../../lib/read-api-response';

// Gửi dữ liệu từ hộp thoại mà nhân viên vừa đối chiếu với ngân hàng.
function reviewedPayment(payment: PaymentItem): PaymentReviewSnapshot {
  return { paymentId: payment.id, reference: payment.transactionReference, transferredAt: payment.transferredAt ?? null };
}

// Gom dữ liệu, hộp thoại và các lệnh gọi API của trang quản trị vào một chỗ.
export function useAdminWorkspace() {
  const router = useRouter();
  const { user, isAuthenticated, isAuthReady, logout } = useAuth();

  // Chọn mục mặc định theo vai trò; đổi tài khoản thì không giữ mục của vai trò cũ.
  const [tabSelection, setTabSelection] = useState<{ role: RoleCode; tab: AdminTab } | null>(null);
  const defaultTab: AdminTab = user?.role === 'ADMIN' ? 'OVERVIEW' : user?.role === 'WORKSHOP_OPERATOR' ? 'MY_TASKS' : 'ORDERS';
  const activeTab = tabSelection && tabSelection.role === user?.role ? tabSelection.tab : defaultTab;
  const setActiveTab = (tab: AdminTab) => { if (user) setTabSelection({ role: user.role, tab }); };

  // Sau thao tác thành công, tăng số này để phần sản xuất tải lại dữ liệu.
  const [queueRevision,setQueueRevision]=useState(0);
  const [actionSuccessMessage, setActionSuccessMessage] = useState('');
  const [actionErrorMessage, setActionErrorMessage] = useState('');
  const [verifyingOrderNum, setVerifyingOrderNum] = useState<string | null>(null);
  const [updatingOrderNumber, setUpdatingOrderNumber] = useState<string | null>(null);
  const [deletingOrderNumber, setDeletingOrderNumber] = useState<string | null>(null);
  const [updatingReturnOrderNumber, setUpdatingReturnOrderNumber] = useState<string | null>(null);

  // Các giao dịch và đơn đang mở trong hộp thoại.
  const [selectedReceiptPayment, setSelectedReceiptPayment] = useState<PaymentItem | null>(null);
  const [rejectingPayment, setRejectingPayment] = useState<PaymentItem | null>(null);
  const [rejectionReasonInput, setRejectionReasonInput] = useState('Chưa nhận được giao dịch chuyển khoản vào tài khoản ngân hàng');
  const [selectedOrderDetails, setSelectedOrderDetails] = useState<OrderItemAdmin | null>(null);
  // Chỉ Admin mới tải được danh sách đơn và thanh toán quản trị.
  const enabled = isAuthReady && (user?.role === 'ADMIN');
  const paymentsList = useAdminList<PaymentItem>('/api/admin/payments', enabled);
  const ordersList = useAdminList<OrderItemAdmin>('/api/admin/orders', enabled);
  const { setSearch: setOrderSearch } = ordersList;

  // Cho phép mở trực tiếp một đơn hàng từ mã đơn ở bàn sản xuất (/admin?tab=ORDERS&order=DH-...).
  useEffect(() => {
    if (!isAuthReady || user?.role !== 'ADMIN') return;
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get('tab');
    const requestedOrder = params.get('order')?.trim();
    if (requestedTab !== 'ORDERS' && !requestedOrder) return;
    const timer = window.setTimeout(() => {
      setTabSelection({ role: 'ADMIN', tab: 'ORDERS' });
      if (requestedOrder) setOrderSearch(requestedOrder);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isAuthReady, user?.role, setOrderSearch]);

  const listError = activeTab === 'PAYMENTS' ? paymentsList.error : activeTab === 'ORDERS' ? ordersList.error : '';
  const visibleError = actionErrorMessage || listError;
  const isLoading = paymentsList.isLoading || ordersList.isLoading;
  const loadData = () => {
    paymentsList.reload();
    ordersList.reload();
    setQueueRevision(value => value + 1);
  };

  // Chưa đăng nhập thì về trang đăng nhập; khách hàng về trang tài khoản.
  useEffect(() => {
    if (!isAuthReady) return;

    if (!isAuthenticated || !user) {
      router.replace('/dang-nhap');
      return;
    }

    if (user.role === 'CUSTOMER') {
      router.replace('/tai-khoan');
      return;
    }

  }, [isAuthReady, isAuthenticated, user, router]);

  // Gửi xác nhận sau khi Admin đã kiểm tra giao dịch trong ngân hàng.
  const handleVerifyPayment = async (payment: PaymentItem): Promise<boolean> => {
    const { orderNumber } = payment;
    setActionSuccessMessage('');
    setActionErrorMessage('');
    setVerifyingOrderNum(orderNumber);

    try {
      const res = await fetch('/api/admin/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          review: reviewedPayment(payment),
        }),
      });

      const data = await readApiResponse<unknown>(res);
      if (!res.ok || !data.success) {
        if (res.status === 409) {
          setSelectedReceiptPayment(null);
          loadData();
        }
        throw new Error(data.error || 'Xác nhận thanh toán thất bại.');
      }

      setActionSuccessMessage(
        `Đã xác nhận thanh toán cho đơn [${orderNumber}] thành công.`
      );

      loadData();
      return true;
    } catch (err: unknown) {
      setActionErrorMessage(err instanceof Error ? err.message : 'Lỗi khi duyệt thanh toán');
      return false;
    } finally {
      setVerifyingOrderNum(null);
    }
  };

  // Từ chối giao dịch; có thể giữ đơn, hủy đơn hoặc xóa ẩn theo lựa chọn của Admin.
  const handleRejectPayment = async (orderAction: PaymentRejectionOrderAction = 'KEEP_OPEN') => {
    if (!rejectingPayment) return;
    setActionSuccessMessage('');
    setActionErrorMessage('');
    setVerifyingOrderNum(rejectingPayment.orderNumber);

    try {
      const res = await fetch('/api/admin/payments/reject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: rejectingPayment.orderNumber,
          review: reviewedPayment(rejectingPayment),
          reason: rejectionReasonInput,
          orderAction,
        }),
      });

      const data = await readApiResponse<unknown>(res);
      if (!res.ok || !data.success) {
        if (res.status === 409) {
          setRejectingPayment(null);
          loadData();
        }
        throw new Error(data.error || 'Từ chối thanh toán thất bại.');
      }

      const fallbackMessage = orderAction === 'ARCHIVE_ORDER'
        ? `Đã từ chối thanh toán, hủy và xóa đơn [${rejectingPayment.orderNumber}] khỏi danh sách quản trị.`
        : orderAction === 'CANCEL_ORDER'
          ? `Đã từ chối thanh toán và hủy đơn [${rejectingPayment.orderNumber}].`
          : `Đã từ chối giao dịch của đơn [${rejectingPayment.orderNumber}].`;
      setActionSuccessMessage(data.message || fallbackMessage);
      setRejectingPayment(null);
      loadData();
    } catch (err: unknown) {
      setActionErrorMessage(err instanceof Error ? err.message : 'Lỗi khi từ chối');
    } finally {
      setVerifyingOrderNum(null);
    }
  };

  // Xin đổi trạng thái đơn; server kiểm tra bước chuyển có hợp lệ không.
  const handleUpdateOrderStatus = async (orderNumber: string, newStatus: string, handoff?: ShippingHandoff): Promise<boolean> => {
    setActionSuccessMessage('');
    setActionErrorMessage('');
    setUpdatingOrderNumber(orderNumber);
    try {
      const res = await fetch('/api/admin/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber, newStatus, handoff }),
      });
      const data = await readApiResponse<unknown>(res);
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Không thể cập nhật trạng thái đơn hàng.');
      }
      const statusLabel = ORDER_STATUS_BADGES[newStatus as keyof typeof ORDER_STATUS_BADGES]?.label ?? 'trạng thái mới';
      setActionSuccessMessage(`Đã cập nhật đơn [${orderNumber}] thành ${statusLabel}.`);
      loadData();
      return true;
    } catch (error: unknown) {
      setActionErrorMessage(error instanceof Error ? error.message : 'Không thể cập nhật trạng thái đơn hàng.');
      return false;
    } finally {
      setUpdatingOrderNumber(null);
    }
  };

  // Xóa ẩn đơn khỏi danh sách quản trị, vẫn giữ lịch sử trong database.
  const handleDeleteOrder = async (orderNumber: string): Promise<boolean> => {
    setActionSuccessMessage('');
    setActionErrorMessage('');
    setDeletingOrderNumber(orderNumber);
    try {
      const res = await fetch('/api/admin/orders', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber }),
      });
      const data = await readApiResponse<unknown>(res);
      if (!res.ok || !data.success) throw new Error(data.error || 'Không thể xóa đơn hàng.');
      setActionSuccessMessage(`Đã xóa đơn [${orderNumber}] khỏi danh sách quản trị.`);
      loadData();
      return true;
    } catch (error: unknown) {
      setActionErrorMessage(error instanceof Error ? error.message : 'Không thể xóa đơn hàng.');
      return false;
    } finally {
      setDeletingOrderNumber(null);
    }
  };

  // Ghi nhận nhận lại hàng hoặc khoản hoàn tiền, rồi cập nhật hộp thoại đang mở.
  const handleOrderReturnAction = async (orderNumber: string, command: OrderReturnAction): Promise<boolean> => {
    setActionSuccessMessage('');
    setActionErrorMessage('');
    setUpdatingReturnOrderNumber(orderNumber);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/return-request`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(command),
      });
      const data = await readApiResponse<NonNullable<OrderItemAdmin['returnRequest']>>(res);
      if (!res.ok || !data.success) throw new Error(data.error || 'Không thể cập nhật yêu cầu hoàn hàng.');
      setSelectedOrderDetails((current) => {
        if (current?.orderNumber !== orderNumber) return current;
        if (command.action === 'CANCEL_AND_REFUND') {
          return { ...current, orderStatus: 'CANCELLED', paymentStatus: 'REFUNDED', cancellationRefund: command };
        }
        return { ...current, returnRequest: data.data };
      });
      setActionSuccessMessage(command.action === 'RECEIVE'
        ? `Đã xác nhận nhận lại và kiểm tra hàng của đơn [${orderNumber}].`
        : command.action === 'CANCEL_AND_REFUND' ? `Đã hủy và ghi hoàn tiền cho đơn [${orderNumber}].`
          : `Đã ghi nhận khoản chuyển khoản hoàn cho đơn [${orderNumber}].`);
      loadData();
      return true;
    } catch (error: unknown) {
      setActionErrorMessage(error instanceof Error ? error.message : 'Không thể cập nhật yêu cầu hoàn hàng.');
      return false;
    } finally {
      setUpdatingReturnOrderNumber(null);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      router.push('/dang-nhap');
    } catch {
      setActionErrorMessage('Chưa thể đăng xuất. Vui lòng kiểm tra kết nối và thử lại.');
    }
  };

  return {
    user, isAuthenticated, isAuthReady,
    activeTab, setActiveTab, queueRevision,
    actionSuccessMessage, setActionSuccessMessage,
    setActionErrorMessage, listError, visibleError, isLoading, loadData,
    verifyingOrderNum, updatingOrderNumber, deletingOrderNumber,
    updatingReturnOrderNumber,
    selectedReceiptPayment, setSelectedReceiptPayment,
    rejectingPayment, setRejectingPayment,
    rejectionReasonInput, setRejectionReasonInput,
    selectedOrderDetails, setSelectedOrderDetails,
    paymentsList, ordersList,
    handleVerifyPayment, handleRejectPayment, handleUpdateOrderStatus, handleDeleteOrder, handleOrderReturnAction, handleLogout,
  };
}
