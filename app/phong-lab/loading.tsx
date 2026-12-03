// Màn hình chờ tải tạm thời khi trình duyệt mở trang tour 3D /phong-lab.
export default function LabTourLoading() {
  return <section className="flex min-h-[60vh] items-center justify-center px-6" aria-live="polite" aria-busy="true">
    <div className="space-y-3 text-center">
      <h1 className="text-xl font-semibold text-[#F4F1EA]">Đang mở tour phòng lab…</h1>
      <p className="text-sm text-[#A5ADB8]">MinhLab đang chuẩn bị không gian xưởng 3D.</p>
    </div>
  </section>;
}
