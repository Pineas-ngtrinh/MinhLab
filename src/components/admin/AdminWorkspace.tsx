"use client";
// Khung trang quản trị: chọn mục làm việc và ghép các bảng chức năng.

import Link from "next/link";
import Image from "next/image";
import {
  Boxes,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileCheck,
  LayoutDashboard,
  LogOut,
  Package,
  Printer,
  RefreshCw,
  Search,
  Tag,
  Users,
} from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import type { RoleCode } from "../../lib/auth-roles";
import { Button, Toast } from "./ui";
import { PaymentsPanel } from "./payments/PaymentsPanel";
import { OrdersPanel } from "./orders/OrdersPanel";
import { AdminDialogs } from "./AdminDialogs";
import { ProductionQueue } from "./ProductionQueue";
import { MyTasksWorkspace } from "./my-tasks/MyTasksWorkspace";
import { AdminOverview } from "./overview/AdminOverview";
import { useAdminWorkspace } from "./useAdminWorkspace";
import type { AdminTab } from "./admin.types";

const WORKSPACE_COPY: Record<RoleCode, { title: string; summary: string }> = {
  ADMIN: {
    title: "Quản trị cửa hàng",
    summary: "Theo dõi đơn hàng, thanh toán và hoạt động cửa hàng.",
  },
  WORKSHOP_OPERATOR: {
    title: "Việc của tôi",
    summary:
      "Thực hiện các công việc được quản trị viên giao (thẩm định tệp kỹ thuật, chạy mẻ in, QC và đóng gói).",
  },
  CUSTOMER: {
    title: "Tài khoản khách hàng",
    summary: "Theo dõi đơn hàng và tiến độ sản xuất.",
  },
};

const TAB_COPY: Record<AdminTab, { label: string; icon: ReactNode }> = {
  OVERVIEW: {
    label: "Tổng quan",
    icon: <LayoutDashboard aria-hidden="true" className="h-4 w-4" />,
  },
  ORDERS: {
    label: "Đơn hàng",
    icon: <Boxes aria-hidden="true" className="h-4 w-4" />,
  },
  PAYMENTS: {
    label: "Thanh toán",
    icon: <CreditCard aria-hidden="true" className="h-4 w-4" />,
  },
  FILE_REVIEW: {
    label: "Báo giá & duyệt tệp",
    icon: <FileCheck aria-hidden="true" className="h-4 w-4" />,
  },
  PRINTERS: {
    label: "Kế hoạch & tiến độ in",
    icon: <Printer aria-hidden="true" className="h-4 w-4" />,
  },
  MY_TASKS: {
    label: "Việc của tôi",
    icon: <Printer aria-hidden="true" className="h-4 w-4" />,
  },
};

// Hai menu dùng chung đường dẫn và icon, chỉ khác nhãn ngắn trên điện thoại.
const MANAGEMENT_LINKS = [
  {
    href: "/admin/san-pham", icon: <Package aria-hidden="true" className="h-4 w-4" />,
    label: "Sản phẩm & định mức", compactLabel: "Sản phẩm",
  },
  {
    href: "/admin/san-xuat", icon: <Printer aria-hidden="true" className="h-4 w-4" />,
    label: "Máy, vật liệu & mẻ in", compactLabel: "Sản xuất",
  },
  {
    href: "/admin/khuyen-mai", icon: <Tag aria-hidden="true" className="h-4 w-4" />,
    label: "Khuyến mãi vận chuyển", compactLabel: "Khuyến mãi",
  },
  {
    href: "/admin/nhan-su", icon: <Users aria-hidden="true" className="h-4 w-4" />,
    label: "Tài khoản & phân quyền", compactLabel: "Phân quyền",
  },
];

export function AdminWorkspace() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Hook quản lý dữ liệu và thao tác; file này tập trung ghép giao diện.
  const {
    user,
    isAuthenticated,
    isAuthReady,
    activeTab,
    setActiveTab,
    queueRevision,
    actionSuccessMessage,
    setActionSuccessMessage,
    setActionErrorMessage,
    listError,
    visibleError,
    isLoading,
    loadData,
    verifyingOrderNum,
    updatingOrderNumber,
    deletingOrderNumber,
    updatingReturnOrderNumber,
    selectedReceiptPayment,
    setSelectedReceiptPayment,
    rejectingPayment,
    setRejectingPayment,
    rejectionReasonInput,
    setRejectionReasonInput,
    selectedOrderDetails,
    setSelectedOrderDetails,
    paymentsList,
    ordersList,
    handleVerifyPayment,
    handleRejectPayment,
    handleUpdateOrderStatus,
    handleDeleteOrder,
    handleOrderReturnAction,
    handleLogout,
  } = useAdminWorkspace();

  // Chờ xác định tài khoản trước khi hiển thị khu vực quản trị.
  if (!isAuthReady || !isAuthenticated || !user || user.role === "CUSTOMER") {
    return (
      <div
        className="admin-theme flex min-h-[65vh] items-center justify-center bg-admin-canvas px-4 text-sm text-admin-secondary"
        role="status"
      >
        Đang kiểm tra tài khoản…
      </div>
    );
  }

  // Admin thấy các mục quản lý; nhân viên chỉ thấy mục Việc của tôi.
  const role = user.role;
  const workspace = WORKSPACE_COPY[role];
  const isAdmin = role === "ADMIN";
  const tabs: AdminTab[] = isAdmin
    ? ["OVERVIEW", "ORDERS", "PAYMENTS", "FILE_REVIEW", "PRINTERS"]
    : ["MY_TASKS"];
  const activeTitle = TAB_COPY[activeTab].label;

  function searchOrders(value: string) {
    ordersList.setSearch(value);
    if (value) setActiveTab("ORDERS");
  }

  return (
    <div className="admin-theme h-dvh overflow-hidden bg-admin-canvas text-admin-text">
      <div className="flex h-full">
        <aside
          className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-admin-border bg-admin-surface transition-[width] duration-150 lg:flex ${sidebarCollapsed ? "w-16" : "w-60"}`}
        >
          <div
            className={`relative flex h-14 items-center border-b border-admin-border px-3 ${sidebarCollapsed ? "justify-center" : "gap-2 px-5"}`}
          >
            <Link
              href="/"
              className="flex min-w-0 items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-admin-accent"
              title="Về trang chủ MinhLab"
              aria-label="Về trang chủ MinhLab"
            >
              <Image
                src="/images/logo.png"
                alt=""
                width={112}
                height={40}
                sizes={sidebarCollapsed ? "40px" : "112px"}
                className={`shrink-0 object-contain ${sidebarCollapsed ? "h-4 w-10" : "h-10 w-28"}`}
              />
            </Link>
            {!sidebarCollapsed && (
              <Button
                variant="quiet"
                onClick={() => setSidebarCollapsed(true)}
                aria-label="Thu gọn thanh bên"
                title="Thu gọn thanh bên"
                className="ml-auto min-h-8 px-1.5"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </Button>
            )}
            {sidebarCollapsed && (
              <Button
                variant="quiet"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Mở rộng thanh bên"
                title="Mở rộng thanh bên"
                className="absolute right-0 top-1/2 min-h-8 -translate-y-1/2 px-1"
              >
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </Button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 py-4">
            {!sidebarCollapsed && (
              <p className="px-2 pb-2 text-[11px] font-medium uppercase tracking-wide text-admin-muted">
                Không gian làm việc
              </p>
            )}
            <nav aria-label="Điều hướng chính" className="space-y-1">
              {tabs.map((tab) => (
                <WorkspaceNavButton
                  key={tab}
                  tab={tab}
                  active={activeTab === tab}
                  onClick={() => setActiveTab(tab)}
                  collapsed={sidebarCollapsed}
                />
              ))}
            </nav>
            {isAdmin && (
              <>
                {!sidebarCollapsed && (
                  <p className="px-2 pb-2 pt-6 text-[11px] font-medium uppercase tracking-wide text-admin-muted">
                    Quản lý
                  </p>
                )}
                <nav aria-label="Điều hướng quản lý" className="space-y-1">
                  {MANAGEMENT_LINKS.map((link) => (
                    <SidebarLink key={link.href} href={link.href} icon={link.icon} collapsed={sidebarCollapsed}>
                      {link.label}
                    </SidebarLink>
                  ))}
                </nav>
              </>
            )}
          </div>
          <div className="mt-auto border-t border-admin-border px-4 py-3">
            <SidebarLink
              href="/"
              icon={<ChevronLeft aria-hidden="true" className="h-4 w-4" />}
              collapsed={sidebarCollapsed}
            >
              Về cửa hàng
            </SidebarLink>
            {!sidebarCollapsed && (
              <>
                <p className="truncate text-sm font-medium text-admin-text">
                  {user.fullName}
                </p>
                <p className="truncate text-xs text-admin-muted">
                  {user.email}
                </p>
              </>
            )}
            <Button
              variant="quiet"
              onClick={handleLogout}
              className={`${sidebarCollapsed ? "mx-auto mt-1" : "mt-2 w-full justify-start"} px-2 text-admin-secondary`}
              aria-label="Đăng xuất"
              title="Đăng xuất"
            >
              <LogOut aria-hidden="true" className="h-4 w-4" />{" "}
              {!sidebarCollapsed && "Đăng xuất"}
            </Button>
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="z-20 flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-admin-border bg-admin-surface px-4 sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Link
                href="/"
                className="flex shrink-0 items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent lg:hidden"
                aria-label="Về trang chủ MinhLab"
              >
                <Image
                  src="/images/logo.png"
                  alt=""
                  width={96}
                  height={34}
                  sizes="96px"
                  className="h-7 w-24 object-contain"
                />
              </Link>
              {isAdmin && activeTab !== "PAYMENTS" && (
                <label className="relative hidden min-w-0 w-full max-w-md sm:block">
                  <span className="sr-only">Tìm đơn hàng và khách hàng</span>
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-admin-muted"
                  />
                  <input
                    type="search"
                    value={ordersList.search}
                    onChange={(event) => searchOrders(event.target.value)}
                    placeholder="Tìm mã đơn, khách hàng hoặc số điện thoại…"
                    className="min-h-10 w-full rounded-md border border-admin-border bg-admin-canvas pl-9 pr-3 text-base sm:text-sm text-admin-text placeholder:text-admin-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
                  />
                </label>
              )}
              {(!isAdmin || activeTab === "PAYMENTS") && (
                <p className="truncate text-sm font-medium text-admin-secondary">
                  {workspace.title}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {activeTab !== "OVERVIEW" && (
                <Button
                  variant="quiet"
                  onClick={loadData}
                  disabled={isLoading}
                  className="h-10 w-10 px-2 text-admin-secondary"
                  aria-label="Làm mới dữ liệu"
                  title="Làm mới dữ liệu"
                >
                  <RefreshCw
                    aria-hidden="true"
                    className={`h-4 w-4 ${isLoading ? "animate-spin motion-reduce:animate-none" : ""}`}
                  />
                </Button>
              )}
              {role === "ADMIN" && (
                <Link
                  href="/lien-ket-telegram"
                  className="hidden min-h-11 items-center rounded-md px-2 text-xs text-admin-accent sm:inline-flex focus-visible:ring-2 focus-visible:ring-admin-accent"
                >
                  Liên kết Telegram
                </Link>
              )}
              <span className="hidden max-w-44 truncate text-xs text-admin-secondary sm:inline">
                {user.fullName}
              </span>
              <Button
                variant="quiet"
                onClick={handleLogout}
                className="px-2 lg:hidden"
                aria-label="Đăng xuất"
              >
                <LogOut aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>
          </header>

          {isAdmin && activeTab !== "PAYMENTS" && (
            <label className="relative mx-3 my-2 block sm:hidden">
              <span className="sr-only">
                Tìm đơn theo mã, tên hoặc số điện thoại
              </span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-admin-muted"
              />
              <input
                type="search"
                value={ordersList.search}
                onChange={(event) => searchOrders(event.target.value)}
                placeholder="Tìm mã đơn, tên hoặc số điện thoại"
                className="min-h-11 w-full rounded-md border border-admin-border bg-admin-canvas pl-9 pr-3 text-base focus-visible:ring-2 focus-visible:ring-admin-accent"
              />
            </label>
          )}
          <nav
            aria-label="Điều hướng không gian làm việc"
            className="shrink-0 border-b border-admin-border bg-admin-surface px-3 py-2 lg:hidden"
          >
            <button
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-admin-menu"
              onClick={() => setMobileMenuOpen((value) => !value)}
              className="flex min-h-11 w-full items-center justify-between rounded-md px-2 text-sm"
            >
              <span>
                Menu quản trị · <strong>{activeTitle}</strong>
              </span>
              <span className="text-admin-accent">
                {mobileMenuOpen ? "Đóng" : "Đổi mục"}
              </span>
            </button>
            {mobileMenuOpen && (
              <div id="mobile-admin-menu">
                <div className="grid grid-cols-2 gap-1">
                  {tabs.map((tab) => (
                    <WorkspaceNavButton
                      key={tab}
                      tab={tab}
                      active={activeTab === tab}
                      onClick={() => {
                        setActiveTab(tab);
                        setMobileMenuOpen(false);
                      }}
                      compact
                    />
                  ))}
                </div>
                {isAdmin && (
                  <details className="mt-1 border-t border-admin-border pt-1">
                    <summary className="min-h-11 cursor-pointer py-3 text-sm text-admin-secondary">
                      Quản lý sản phẩm, xưởng &amp; tài khoản
                    </summary>
                    <div className="grid grid-cols-2 gap-1">
                      {MANAGEMENT_LINKS.map((link) => (
                        <SidebarLink key={link.href} href={link.href} icon={link.icon} compact>
                          {link.compactLabel}
                        </SidebarLink>
                      ))}
                      <SidebarLink
                        href="/"
                        icon={
                          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                        }
                        compact
                      >
                        Cửa hàng
                      </SidebarLink>
                      <SidebarLink
                        href="/lien-ket-telegram"
                        icon={
                          <CreditCard aria-hidden="true" className="h-4 w-4" />
                        }
                        compact
                      >
                        Telegram
                      </SidebarLink>
                    </div>
                  </details>
                )}
              </div>
            )}
          </nav>

          <section
            key={activeTab}
            aria-label={`Vùng làm việc: ${activeTitle}`}
            tabIndex={0}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-admin-info"
          >
            <div className="mx-auto w-full max-w-screen-2xl space-y-5 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
              {activeTab === "FILE_REVIEW" && (
                <header className="border-b border-admin-border pb-4">
                  <h1 className="text-xl font-semibold tracking-tight text-admin-text">
                    {activeTitle}
                  </h1>
                  <p className="mt-1 text-sm text-admin-muted">
                    {workspace.summary}
                  </p>
                </header>
              )}

              {(actionSuccessMessage || visibleError) && (
                <div className="flex flex-wrap items-center gap-2">
                  {actionSuccessMessage && (
                    <Toast tone="success" message={actionSuccessMessage} />
                  )}
                  {visibleError && (
                    <Toast tone="danger" message={visibleError} />
                  )}
                  {(actionSuccessMessage || visibleError) && (
                    <Button
                      variant="quiet"
                      onClick={() => {
                        setActionSuccessMessage("");
                        setActionErrorMessage("");
                        if (listError) loadData();
                      }}
                      aria-label="Ẩn thông báo"
                      className="min-h-8 px-2"
                    >
                      Ẩn thông báo
                    </Button>
                  )}
                </div>
              )}

              {isAdmin && activeTab === "OVERVIEW" && (
                <AdminOverview
                  key={queueRevision}
                  onOpenOrders={() => setActiveTab("ORDERS")}
                  onOpenPayments={() => {
                    paymentsList.setFilter("PENDING");
                    paymentsList.setSearch("");
                    setActiveTab("PAYMENTS");
                  }}
                />
              )}
              {isAdmin && activeTab === "PAYMENTS" && (
                <PaymentsPanel
                  list={paymentsList}
                  onReview={setSelectedReceiptPayment}
                />
              )}
              {isAdmin && activeTab === "ORDERS" && (
                <OrdersPanel
                  list={ordersList}
                  role={role}
                  onViewPayments={(orderNumber) => {
                    paymentsList.setFilter("PENDING");
                    paymentsList.setSearch(orderNumber ?? "");
                    setActiveTab("PAYMENTS");
                  }}
                  onViewProduction={() => setActiveTab("PRINTERS")}
                  actionError={visibleError}
                  actions={{
                    updatingOrderNumber,
                    deletingOrderNumber,
                    handleUpdateOrderStatus,
                    handleDeleteOrder,
                    setSelectedOrderDetails,
                  }}
                />
              )}
              {isAdmin && activeTab === "FILE_REVIEW" && (
                <section className="space-y-3">
                  <p className="text-sm text-admin-secondary">
                    Xem file 3D khách gửi, soạn báo giá trực tiếp hoặc từ
                    chối/xóa phiếu lỗi.
                  </p>
                  <Link
                    className="inline-flex min-h-9 items-center rounded-md border border-admin-border bg-admin-surface px-3 text-sm font-medium text-admin-accent hover:bg-admin-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
                    href="/yeu-cau-in"
                  >
                    Mở danh sách yêu cầu in
                  </Link>
                </section>
              )}
              {isAdmin && activeTab === "PRINTERS" && (
                <ProductionQueue
                  key={`${user.id}:${queueRevision}`}
                  scope={user.id}
                  role={role}
                />
              )}
              {!isAdmin && activeTab === "MY_TASKS" && (
                <MyTasksWorkspace
                  key={`${user.id}:${queueRevision}`}
                  userId={user.id}
                />
              )}
            </div>
          </section>
        </div>
      </div>

      <AdminDialogs
        selectedReceiptPayment={selectedReceiptPayment}
        setSelectedReceiptPayment={setSelectedReceiptPayment}
        rejectingPayment={rejectingPayment}
        setRejectingPayment={setRejectingPayment}
        rejectionReasonInput={rejectionReasonInput}
        setRejectionReasonInput={setRejectionReasonInput}
        selectedOrderDetails={selectedOrderDetails}
        setSelectedOrderDetails={setSelectedOrderDetails}
        verifyingOrderNum={verifyingOrderNum}
        handleVerifyPayment={handleVerifyPayment}
        handleRejectPayment={handleRejectPayment}
        canProcessReturns={role === "ADMIN"}
        updatingReturnOrderNumber={updatingReturnOrderNumber}
        handleOrderReturnAction={handleOrderReturnAction}
        actionError={visibleError}
      />
    </div>
  );
}

function WorkspaceNavButton({
  tab,
  active,
  onClick,
  compact = false,
  collapsed = false,
}: {
  tab: AdminTab;
  active: boolean;
  onClick: () => void;
  compact?: boolean;
  collapsed?: boolean;
}) {
  const item = TAB_COPY[tab];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      aria-label={item.label}
      title={collapsed ? item.label : undefined}
      className={`flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2.5 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent ${compact ? "w-full whitespace-normal leading-snug" : collapsed ? "mx-auto w-10 justify-center px-0" : "w-full"} ${active ? "bg-admin-accent-soft font-medium text-admin-accent" : "text-admin-secondary hover:bg-admin-subtle hover:text-admin-text"}`}
    >
      <span className="shrink-0">{item.icon}</span>
      {(!collapsed || compact) && (
        <span className="min-w-0 break-words">{item.label}</span>
      )}
    </button>
  );
}

function SidebarLink({
  href,
  icon,
  children,
  collapsed = false,
  compact = false,
}: {
  href: string;
  icon: ReactNode;
  children: ReactNode;
  collapsed?: boolean;
  compact?: boolean;
}) {
  return (
    <Link
      href={href}
      title={collapsed ? String(children) : undefined}
      className={`flex min-h-10 min-w-0 items-center gap-2 rounded-md px-2.5 text-sm text-admin-secondary hover:bg-admin-subtle hover:text-admin-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent ${compact ? "whitespace-normal leading-snug" : "shrink-0 whitespace-nowrap"} ${collapsed ? "mx-auto w-10 justify-center px-0" : ""}`}
    >
      <span className="shrink-0">{icon}</span>
      {!collapsed && <span className="min-w-0 break-words">{children}</span>}
    </Link>
  );
}
