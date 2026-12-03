'use client';

// Hộp thoại "Giao việc cho nhân viên" dùng chung cho phiếu in, chạy máy, QC và đóng gói (chỉ ADMIN).
import { useState } from 'react';
import { ModalDialog } from '../../common/ModalDialog';
import { BUTTON, INPUT, Field } from './ProductionForms';

export interface AssignableOperator {
    id: string;
    name: string;
}

export function AssignWorkDialog({
    taskLabel,
    stepLabel,
    currentAssigneeId,
    operators,
    busy,
    onClose,
    onSubmit,
}: {
    taskLabel: string;
    stepLabel: string;
    currentAssigneeId: string | null;
    operators: readonly AssignableOperator[];
    busy: boolean;
    onClose: () => void;
    onSubmit: (assigneeId: string | null, reason: string) => Promise<boolean>;
}) {
    const [selected, setSelected] = useState(currentAssigneeId ?? '');
    const [reason, setReason] = useState('');
    const [localError, setLocalError] = useState('');

    const currentName = currentAssigneeId
        ? (operators.find(o => o.id === currentAssigneeId)?.name ?? 'Nhân viên hiện tại')
        : 'Chủ shop tự xử lý (chưa giao)';

    async function handleSave(nextAssignee: string | null) {
        setLocalError('');
        const ok = await onSubmit(nextAssignee, reason.trim());
        if (ok) onClose();
        else setLocalError('Chưa lưu được phân công. Vui lòng kiểm tra thông báo và thử lại.');
    }

    return (
        <ModalDialog title="Giao việc cho nhân viên" onDismiss={() => { if (!busy) onClose(); }}>
            <section className="w-full max-w-md space-y-4 rounded-xl border border-[#27313C] bg-[#141A21] p-5 text-[#F4F1EA]">
                <div className="space-y-1">
                    <h3 className="text-lg font-semibold">Giao việc cho nhân viên</h3>
                    <p className="text-xs text-[#A5ADB8]">
                        {taskLabel} · Công đoạn: <strong className="text-[#F4F1EA]">{stepLabel}</strong>
                    </p>
                    <p className="text-xs text-[#C8A261]">
                        Hiện phụ trách: {currentName}
                    </p>
                </div>

                {operators.length === 0 ? (
                    <p className="rounded-lg border border-[#27313C] bg-[#0B0F14] p-3 text-sm text-[#A5ADB8]">
                        Chưa có tài khoản nhân viên vận hành xưởng nào đang hoạt động. Bạn có thể tự thực hiện trực tiếp hoặc cấp quyền tại mục Tài khoản &amp; phân quyền.
                    </p>
                ) : (
                    <form
                        className="space-y-3"
                        onSubmit={e => {
                            e.preventDefault();
                            void handleSave(selected || null);
                        }}
                    >
                        <Field label="Chọn người phụ trách">
                            <select
                                className={INPUT}
                                value={selected}
                                onChange={e => setSelected(e.target.value)}
                                disabled={busy}
                            >
                                <option value="">Chủ shop tự xử lý (chưa giao)</option>
                                {operators.map(op => (
                                    <option key={op.id} value={op.id}>{op.name}</option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Ghi chú ngắn (tùy chọn)">
                            <input
                                className={INPUT}
                                type="text"
                                maxLength={300}
                                value={reason}
                                onChange={e => setReason(e.target.value)}
                                placeholder="VD: Giao ca sáng hoặc đổi người phụ trách..."
                                disabled={busy}
                            />
                        </Field>
                        {localError && <p role="alert" className="text-xs text-[#FFB0A7]">{localError}</p>}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            {currentAssigneeId ? (
                                <button
                                    type="button"
                                    className={`${BUTTON} border-[#C8A261]/50 text-[#C8A261] hover:border-[#C8A261]`}
                                    disabled={busy}
                                    onClick={() => void handleSave(null)}
                                >
                                    Nhận lại xử lý
                                </button>
                            ) : <span />}
                            <div className="flex gap-2">
                                <button type="button" className={BUTTON} disabled={busy} onClick={onClose}>Đóng</button>
                                <button
                                    type="submit"
                                    className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
                                    disabled={busy}
                                >
                                    {busy ? 'Đang lưu…' : 'Lưu giao việc'}
                                </button>
                            </div>
                        </div>
                    </form>
                )}

                {operators.length === 0 && (
                    <div className="flex justify-end gap-2">
                        {currentAssigneeId && (
                            <button
                                type="button"
                                className={`${BUTTON} border-[#C8A261]/50 text-[#C8A261]`}
                                disabled={busy}
                                onClick={() => void handleSave(null)}
                            >
                                Nhận lại xử lý
                            </button>
                        )}
                        <button type="button" className={BUTTON} disabled={busy} onClick={onClose}>Đóng</button>
                    </div>
                )}
            </section>
        </ModalDialog>
    );
}
