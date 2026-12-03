'use client';
// Các tab cấu hình xưởng: Linh kiện & định mức (DATA), Máy in & thông số (MACHINES) và modal biểu mẫu chỉnh sửa.

import type { Printer, ProductionWorkspace, Revision } from '../../../contracts/production';
import { ModalDialog } from '../../common/ModalDialog';
import { BUTTON, CheckForm, InventoryForm, PrinterForm, RevisionForm, type Command } from './ProductionForms';

export type ProductionEditorTarget =
  | { kind: 'REVISION'; initial?: Revision }
  | { kind: 'PRINTER'; initial?: Printer }
  | { kind: 'INVENTORY' }
  | { kind: 'CHECK' };

export function ProductionDataConfigPanel({
  data,
  admin,
  manager,
  operator,
  busy,
  send,
  onOpenEditor,
}: {
  data: ProductionWorkspace;
  admin: boolean;
  manager: boolean;
  operator: boolean;
  busy: boolean;
  send: Command;
  onOpenEditor: (target: ProductionEditorTarget) => void;
}) {
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap gap-3">
        {manager && <button className={BUTTON} onClick={() => onOpenEditor({ kind: 'REVISION' })}>Thêm linh kiện, định mức hoặc cấu hình</button>}
        {manager && <button className={BUTTON} onClick={() => onOpenEditor({ kind: 'INVENTORY' })}>Ghi nhận tồn kho thực tế</button>}
      </div>
      {!data.revisions.length && (
        <p className="py-8 text-sm text-admin-secondary">Chưa có dữ liệu sản xuất. Bấm &ldquo;Tự thiết lập sản phẩm&rdquo; ở góc trên để tạo nhanh.</p>
      )}
      <ul className="divide-y divide-admin-border">
        {data.revisions.map((r) => (
          <li key={r.id} className="space-y-3 py-4">
            <p className="break-words text-sm">
              <span className="font-mono">{r.code} · r{r.revision}</span> · {r.kind === 'BOM' ? 'Định mức' : r.kind === 'COMPONENT' ? 'Linh kiện' : 'Cấu hình'} · {r.status === 'PUBLISHED' ? 'Đã công bố' : r.status === 'REVOKED' ? 'Đã thu hồi' : 'Bản nháp'}
            </p>
            {r.kind === 'BOM' ? (
              <ul className="space-y-1 text-xs text-admin-secondary">
                {r.body.lines.map((l, idx) => (
                  <li key={idx}>{data.revisions.find((c) => c.id === l.componentRevisionId)?.code} × {l.quantity}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-admin-secondary">{r.body.name}</p>
            )}
            <div className="flex flex-wrap gap-2">
              {operator && r.status === 'DRAFT' && !r.verifiedBy && (
                <button className={BUTTON} disabled={busy} onClick={() => void send({ action: 'VERIFY', id: r.id })}>Xác nhận kỹ thuật</button>
              )}
              {admin && r.status === 'DRAFT' && (
                <button className={BUTTON} disabled={busy} onClick={() => void send({ action: 'PUBLISH', id: r.id })}>Công bố ngay</button>
              )}
              {manager && (
                <button className={BUTTON} onClick={() => onOpenEditor({ kind: 'REVISION', initial: r })}>Tạo bản mới</button>
              )}
              {admin && r.status === 'PUBLISHED' && (
                <button className={BUTTON} disabled={busy} onClick={() => void send({ action: 'REVOKE', id: r.id })}>Thu hồi</button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ProductionMachinesConfigPanel({
  data,
  admin,
  operator,
  busy,
  send,
  onOpenEditor,
}: {
  data: ProductionWorkspace;
  admin: boolean;
  operator: boolean;
  busy: boolean;
  send: Command;
  onOpenEditor: (target: ProductionEditorTarget) => void;
}) {
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap gap-3">
        {admin && <button className={BUTTON} onClick={() => onOpenEditor({ kind: 'PRINTER' })}>Thêm máy in</button>}
        {operator && <button className={BUTTON} onClick={() => onOpenEditor({ kind: 'CHECK' })}>Ghi nhận kiểm tra mẻ in</button>}
      </div>
      {data.printers.length === 0 && <p className="py-6 text-sm text-[#A5ADB8]">Chưa có máy in nào.</p>}
      {data.printers.map((p) => {
        const h = data.holds.find((x) => x.printerId === p.id);
        const running = data.jobs.some((j) => j.printerId === p.id && j.status === 'PRINTING');
        return (
          <div key={p.id} className="space-y-2 border-t border-[#27313C] py-4">
            <h3 className="text-sm font-semibold">{p.code} · {p.name}</h3>
            <p className="text-xs text-[#A5ADB8]">
              {p.technology} · {p.status === 'AVAILABLE' ? (running ? 'Đang in' : h ? 'Đang giữ đến đóng gói' : 'Sẵn sàng') : p.status === 'MAINTENANCE' ? 'Đang bảo trì' : 'Chưa sẵn sàng'}
            </p>
            {admin && <button className={BUTTON} onClick={() => onOpenEditor({ kind: 'PRINTER', initial: p })}>Cập nhật máy</button>}
          </div>
        );
      })}
      <h2 className="pt-4 text-base font-semibold">Các mẻ in đã xác nhận ({data.checks.length})</h2>
      {data.checks.map((c) => (
        <div key={c.id} className="space-y-2 border-t border-[#27313C] py-3">
          <p className="text-sm">{c.code} · {c.durationMinutes}p · {c.materialQuantity} g/ml · {c.revoked ? 'Đã thu hồi' : 'Hiệu lực'}</p>
          {(operator || admin) && !c.revoked && (
            <button className={BUTTON} disabled={busy} onClick={() => void send({ action: 'REVOKE_CHECK', id: c.id })}>Thu hồi</button>
          )}
        </div>
      ))}
    </section>
  );
}

export function ProductionEditorModal({
  editor,
  data,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  editor: ProductionEditorTarget;
  data: ProductionWorkspace;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSubmit: Command;
}) {
  return (
    <ModalDialog title="Dữ liệu sản xuất" onDismiss={() => { if (!busy) onClose(); }} className="items-start p-4 sm:p-8">
      <section className="my-auto w-full max-w-2xl min-w-0 rounded-xl border border-[#27313C] bg-[#08090C] p-5 sm:p-8">
        <button className={`${BUTTON} mb-6`} disabled={busy} onClick={onClose}>Đóng</button>
        {error && <p role="alert" className="mb-4 break-words text-sm text-[#FFB0A7]">{error}</p>}
        {editor.kind === 'REVISION' ? (
          <RevisionForm key={editor.initial?.id ?? 'new'} data={data} send={onSubmit} busy={busy} initial={editor.initial} />
        ) : editor.kind === 'PRINTER' ? (
          <PrinterForm send={onSubmit} busy={busy} initial={editor.initial} />
        ) : editor.kind === 'CHECK' ? (
          <CheckForm data={data} send={onSubmit} busy={busy} />
        ) : (
          <InventoryForm data={data} send={onSubmit} busy={busy} />
        )}
      </section>
    </ModalDialog>
  );
}
