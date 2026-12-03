// Xử lý tiếp nhận phiếu, thẩm định tệp và quyết định báo giá.
import type { RequestDependencies, RequestActor, RequestState } from './print-request.ports';
import { PRINT_FILE_RIGHTS_REQUIRED, type PrintSubmission, type PrintQuoteInput } from '../../contracts/print-requests';
import { customQuoteProblems, quoteIsWithinDeadline } from '../../domain/print-requests/quote-policy';
import { AppError } from '../../lib/errors';
const role = (a: RequestActor, roles: RequestActor['role'][]) => {
    if (!roles.includes(a.role))
        throw new AppError('Không có quyền thao tác yêu cầu in.', 403);
};
const own = (a: RequestActor, r: RequestState) => {
    if (a.role === 'CUSTOMER' && a.id !== r.ownerId)
        throw new AppError('Không tìm thấy yêu cầu in.', 404);
};
export function createPrintRequestService(d: RequestDependencies) {
    // Ghi nhớ kết quả để lần gửi lại cùng thao tác nhận đúng kết quả cũ.
    const operation = (a: RequestActor, key: string, input: unknown, run: (w: Parameters<Parameters<RequestDependencies['transaction']>[0]>[0]) => Promise<unknown>) => d.transaction(async (w) => {
        const hash = d.hash(input);
        const replay = await w.replay(key);
        if (replay) {
            if (replay.actorId !== a.id || replay.hash !== hash)
                throw new AppError('Khóa thao tác đã được dùng với nội dung khác.', 409);
            return replay.result;
        }
        const result = await run(w);
        await w.remember(key, a.id, hash, result);
        return result;
    });
    return {
        list: (a: RequestActor, options: import('../../contracts/pagination').PageOptions, _mine = false) => d.transaction(async (w) => {
            if (a.role === 'CUSTOMER') {
                const page = await w.list(a.id, options);
                return {
                    ...page,
                    data: page.data.map(r => ({
                        ...r,
                        technicalFindings: undefined,
                        technicalFindingsBy: undefined,
                        technicalFindingsAt: undefined,
                        technicalFlag: undefined,
                    })),
                };
            }
            if (a.role === 'WORKSHOP_OPERATOR') {
                // Nhân viên chỉ thấy phiếu đang mở được quản trị viên giao cho chính mình; ẩn liên hệ khách và báo giá tài chính.
                const page = await w.list(undefined, options, a.id, true);
                return {
                    ...page,
                    data: page.data.map(r => ({
                        ...r,
                        contact: { name: '', phone: '', address: '', buyerPhone: '', wardName: '', provinceName: '' },
                        quotes: [],
                        fileHolds: undefined,
                    })),
                };
            }
            return w.list(undefined, options);
        }),
        // Khách có thể gửi phiếu để được tư vấn trước, sau đó bổ sung tệp hoặc cập nhật phiếu.
        submit(a: RequestActor, key: string, input: PrintSubmission, existing?: {
            id: string;
            revision: number;
        }) {
            role(a, ['CUSTOMER']);
            return operation(a, key, { action: 'SUBMIT', input, existing }, async (w) => {
                const old = existing ? await w.request(existing.id) : null;
                if (existing && !old)
                    throw new AppError('Không tìm thấy yêu cầu in.', 404);
                if (old) {
                    own(a, old);
                    if (old.view.revision !== existing!.revision || ['CLOSED', 'REJECTED'].includes(old.view.status))
                        throw new AppError('Yêu cầu đã đổi hoặc đã chuyển đơn; cần yêu cầu/báo giá mới.', 409);
                }
                if (input.fileId && !await w.fileOwner(input.fileId, a.id))
                    throw new AppError('File không thuộc tài khoản hoặc không còn dùng được.', 404);
                if (input.fileId && !input.rightsAccepted)
                    throw new AppError(PRINT_FILE_RIGHTS_REQUIRED);
                const submitted = await w.submit(input, a.id, old ?? undefined);
                const { id } = submitted;
                await w.audit(old ? 'REQUEST_REVISED' : 'REQUEST_SUBMITTED', id, a.id, {});
                await w.requestSubmitted({
                    ...submitted,
                    revision: (existing?.revision ?? 0) + 1,
                    hasFile: Boolean(input.fileId),
                    technology: input.technology ?? 'FDM',
                    needsConsultation: input.needsConsultation === true || input.technology === 'RESIN' || !input.fileId,
                    contactPhone: input.needsConsultation === true || input.technology === 'RESIN' || !input.fileId ? input.contact.buyerPhone : undefined,
                });
                return { id };
            });
        },
        lifecycle(a: RequestActor, key: string, id: string, revision: number, action: 'CLOSE' | 'REOPEN' | 'HOLD' | 'RELEASE_HOLD', note: string, reviewAt?: string, holdId?: string) {
            role(a, action === 'HOLD' || action === 'RELEASE_HOLD' ? ['ADMIN'] : ['CUSTOMER', 'ADMIN']);
            return operation(a, key, { action, id, revision, note, reviewAt, holdId }, async w => {
                const r = await w.request(id);
                if (!r) throw new AppError('Không tìm thấy yêu cầu in.', 404);
                own(a, r);
                if (r.view.revision !== revision) throw new AppError('Phiếu đã thay đổi, vui lòng tải lại.', 409);
                const converted = r.view.closedReason === 'CONVERTED' || r.view.quotes.some(q => q.orderNumber);
                if ((action === 'CLOSE' || action === 'REOPEN') && converted) throw new AppError('Phiếu đã chuyển đơn; xử lý qua đơn hàng.', 409);
                if (action === 'CLOSE' && ['CLOSED', 'REJECTED'].includes(r.view.status)) throw new AppError('Phiếu đã kết thúc.', 409);
                if (action === 'REOPEN' && !['CLOSED', 'REJECTED'].includes(r.view.status)) throw new AppError('Phiếu vẫn đang hoạt động.', 409);
                if ((action === 'REOPEN' || action === 'HOLD') && !await w.canReuseFiles(id)) throw new AppError('File đã hết thời hạn lưu hoặc đang được xóa. Cần gửi file và yêu cầu mới.', 409);
                if (action === 'HOLD' && (!reviewAt || Date.parse(reviewAt) <= Date.parse(d.now()))) throw new AppError('Ngày rà soát giữ file phải ở tương lai.');
                await w.lifecycle(id, action, a.id, note, reviewAt, holdId);
                await w.audit(`REQUEST_${action}`, id, a.id, { note, reviewAt, holdId });
                return { id };
            });
        },
        // Xóa mềm phiếu lỗi/không in khỏi danh sách quản trị; chặn nếu đã chuyển thành đơn thật.
        archive(a: RequestActor, key: string, id: string, revision: number, note: string) {
            role(a, ['ADMIN']);
            return operation(a, key, { action: 'ARCHIVE', id, revision, note }, async (w) => {
                const r = await w.request(id);
                if (!r) throw new AppError('Không tìm thấy yêu cầu in.', 404);
                if (r.view.revision !== revision) throw new AppError('Phiếu đã thay đổi, vui lòng tải lại.', 409);
                const converted = r.view.closedReason === 'CONVERTED' || r.view.quotes.some(q => q.orderNumber);
                if (converted) throw new AppError('Phiếu đã chuyển thành đơn hàng; không thể xóa tại đây.', 409);
                await w.archive(id, a.id, note);
                await w.audit('REQUEST_ARCHIVED', id, a.id, { note });
                return { id };
            });
        },
        claim(a: RequestActor, _key: string, _id: string, _revision: number) {
            role(a, []);
            throw new AppError('Nhân viên không tự nhận phiếu; quản trị viên sẽ giao việc trực tiếp.', 403);
        },
        assign(a: RequestActor, key: string, id: string, revision: number, reviewerId: string | null, note: string, expectedAssignmentVersion?: number) {
            role(a, ['ADMIN']);
            return operation(a, key, { action: 'ASSIGN', id, revision, reviewerId, note, expectedAssignmentVersion }, async (w) => {
                const r = await w.request(id);
                if (!r)
                    throw new AppError('Không tìm thấy phiếu.', 404);
                if (r.view.revision !== revision || ['CLOSED', 'REJECTED'].includes(r.view.status))
                    throw new AppError('Phiếu đã đổi hoặc đã đóng; không thể phân công.', 409);
                if (expectedAssignmentVersion !== undefined && r.view.assignmentVersion !== undefined && r.view.assignmentVersion !== expectedAssignmentVersion)
                    throw new AppError('Phân công vừa thay đổi trên máy khác; vui lòng tải lại.', 409);
                if (reviewerId !== null && !await w.reviewerExists(reviewerId))
                    throw new AppError('Người nhận không có vai trò nhân viên vận hành xưởng đang hoạt động.', 409);
                const assignmentVersion = await w.assign(id, reviewerId, expectedAssignmentVersion);
                const auditAction = reviewerId === null ? 'REQUEST_TAKEN_OVER' : r.view.assignedReviewerId ? 'REQUEST_REASSIGNED' : 'REQUEST_ASSIGNED';
                await w.audit(auditAction, id, a.id, { from: r.view.assignedReviewerId, to: reviewerId, note });
                return { id, assignmentVersion };
            });
        },
        recordTechnicalFindings(a: RequestActor, key: string, id: string, revision: number, findings: string, flagProblem: boolean) {
            role(a, ['WORKSHOP_OPERATOR', 'ADMIN']);
            return operation(a, key, { action: 'TECHNICAL_FINDING', id, revision, findings, flagProblem }, async (w) => {
                const r = await w.request(id);
                if (a.role === 'WORKSHOP_OPERATOR' && (!r || r.view.assignedReviewerId !== a.id || ['CLOSED', 'REJECTED'].includes(r.view.status)))
                    throw new AppError('Phiếu này không còn thuộc danh sách việc được giao cho bạn.', 403);
                if (!r)
                    throw new AppError('Không tìm thấy yêu cầu.', 404);
                if (r.view.revision !== revision || ['CLOSED', 'REJECTED'].includes(r.view.status))
                    throw new AppError('Phiếu đã đổi phiên bản hoặc đã đóng.', 409);
                if (w.saveTechnicalFindings) {
                    await w.saveTechnicalFindings(r, a.id, findings, flagProblem);
                }
                const ownerTakeover = a.role === 'ADMIN' && !!r.view.assignedReviewerId && r.view.assignedReviewerId !== a.id;
                await w.audit('REQUEST_TECHNICAL_FINDING_RECORDED', id, a.id, { flagProblem, findings, assignedReviewerId: r.view.assignedReviewerId, ownerTakeover });
                return { id };
            });
        },
        decline(a: RequestActor, key: string, id: string, quoteId: string, revision: number, note: string) {
            role(a, ['CUSTOMER']);
            return operation(a, key, { action: 'DECLINE', id, quoteId, revision, note }, async (w) => {
                const r = await w.request(id);
                if (!r)
                    throw new AppError('Không tìm thấy phiếu.', 404);
                own(a, r);
                // Kiểm tra hạn ngay khi khách phản hồi, kể cả khi tác vụ dọn phiếu chưa chạy.
                const quote = r.view.quotes.find(q => q.id === quoteId);
                if (!quote || quote.status !== 'SENT' || quote.requestRevision !== revision || r.view.revision !== revision ||
                    !quoteIsWithinDeadline(quote.validUntil, Date.parse(d.now())))
                    throw new AppError('Báo giá không còn ở trạng thái chờ quyết định.', 409);
                await w.decline(id, quoteId, note);
                await w.audit('QUOTE_DECLINED', quoteId, a.id, { note });
                return { id };
            });
        },
        decision(a: RequestActor, key: string, id: string, revision: number, status: 'NEEDS_REVISION' | 'REJECTED', note: string) {
            // Quyết định thương mại (yêu cầu sửa gửi khách hoặc từ chối đơn) chỉ dành cho ADMIN.
            role(a, ['ADMIN']);
            return operation(a, key, { action: 'DECISION', id, revision, status, note }, async (w) => {
                const r = await w.request(id);
                if (!r)
                    throw new AppError('Không tìm thấy yêu cầu.', 404);
                if (r.view.revision !== revision || ['CLOSED', 'REJECTED'].includes(r.view.status))
                    throw new AppError('Phiếu đã đổi phiên bản hoặc đã chuyển đơn.', 409);
                await w.decision(r, status, note, a.id);
                await w.audit('REQUEST_REVIEW_DECISION', id, a.id, { status, note, assignedReviewerId: r.view.assignedReviewerId });
                return { id };
            });
        },
        confirmManualAnalysis(a: RequestActor, key: string, id: string, revision: number, bbox: {
            w: number;
            d: number;
            h: number;
        }, evidenceCode: string) {
            role(a, ['WORKSHOP_OPERATOR', 'ADMIN']);
            return operation(a, key, { action: 'FILE_MANUAL_ANALYSIS', id, revision, bbox, evidenceCode }, async (w) => {
                const r = await w.request(id);
                if (a.role === 'WORKSHOP_OPERATOR' && (!r || r.view.assignedReviewerId !== a.id || ['CLOSED', 'REJECTED'].includes(r.view.status)))
                    throw new AppError('Phiếu này không còn thuộc danh sách việc được giao cho bạn.', 403);
                if (!r)
                    throw new AppError('Không tìm thấy phiếu.', 404);
                if (r.view.revision !== revision || !r.view.file || ['CLOSED', 'REJECTED'].includes(r.view.status) || r.view.file.availability === 'PURGED')
                    throw new AppError('Phiếu đã đổi phiên bản hoặc tệp không còn hiệu lực.', 409);
                if (!await w.confirmManualAnalysis(r, a.id, bbox, evidenceCode))
                    throw new AppError('File chưa qua kiểm an toàn hoặc không ở bước kiểm thủ công.', 409);
                const ownerTakeover = a.role === 'ADMIN' && !!r.view.assignedReviewerId && r.view.assignedReviewerId !== a.id;
                await w.audit('FILE_MANUALLY_INSPECTED', id, a.id, { bbox, evidenceCode, assignedReviewerId: r.view.assignedReviewerId, ownerTakeover });
                return { id };
            });
        },
        // Admin gửi báo giá chính thức sau khi xưởng đã kiểm tra an toàn và kích thước tệp.
        issue(a: RequestActor, key: string, input: PrintQuoteInput) {
            role(a, ['ADMIN']);
            return operation(a, key, { action: 'ISSUE', input }, async (w) => {
                const r = await w.request(input.requestId);
                if (!r)
                    throw new AppError('Không tìm thấy yêu cầu.', 404);
                if (r.view.revision !== input.revision || ['CLOSED', 'REJECTED'].includes(r.view.status))
                    throw new AppError('Phiếu đã đổi phiên bản hoặc đã chuyển đơn.', 409);
                if (!r.view.rightsAccepted || !r.view.file || r.view.file.availability === 'PURGED' || r.view.file.scanStatus !== 'CLEAN' || r.view.file.analysisStatus !== 'COMPLETE')
                    throw new AppError('File chưa hoàn tất kiểm an toàn/phân tích hoặc chưa có xác nhận quyền sử dụng.', 409);
                const problems = customQuoteProblems({ ...input, quantity: r.view.quantity }, d.now());
                if (problems.length)
                    throw new AppError(problems.join(' '), 409);
                if (!await w.material(input.materialId))
                    throw new AppError('Vật liệu không hoạt động.');
                const termsHash = d.hash({ input, quantity: r.view.quantity, fileHash: r.fileHash, contact: r.view.contact });
                const id = await w.issue(r, input, termsHash, a.id);
                await w.audit('QUOTE_ISSUED', id, a.id, { requestId: r.view.id, revision: input.revision, evidenceCode: input.evidenceCode, assignedReviewerId: r.view.assignedReviewerId });
                return { id };
            });
        },
        accept(a: RequestActor, key: string, id: string, revision: number, quoteId: string, termsHash: string) {
            role(a, ['CUSTOMER']);
            return operation(a, key, { action: 'ACCEPT', id, revision, quoteId, termsHash }, async (w) => {
                const r = await w.request(id);
                if (!r)
                    throw new AppError('Không tìm thấy yêu cầu.', 404);
                own(a, r);
                const q = r.view.quotes.find(q => q.id === quoteId);
                if (!q || q.requestRevision !== revision || q.termsHash !== termsHash)
                    throw new AppError('Bản chốt/điều khoản không khớp.', 409);
                // Nếu báo giá đã thành đơn, lần bấm lại trả về đúng mã đơn cũ.
                const existing = await w.conversion(quoteId);
                if (existing)
                    return existing;
                if (r.view.revision !== revision || q.status !== 'SENT' || ['CLOSED', 'REJECTED'].includes(r.view.status) || r.view.file?.availability === 'PURGED' || !quoteIsWithinDeadline(q.validUntil, Date.parse(d.now())) || r.view.file?.scanStatus !== 'CLEAN' || r.view.file.analysisStatus !== 'COMPLETE')
                    throw new AppError('Báo giá đã đổi, hết hạn hoặc file không còn đủ điều kiện.', 409);
                if (!r.view.contact.buyerPhone?.trim() || !r.view.contact.name.trim() || !r.view.contact.phone.trim() ||
                    !r.view.contact.address.trim() || !r.view.contact.wardName?.trim() || !r.view.contact.provinceName?.trim())
                    throw new AppError('Phiếu cũ thiếu thông tin người đặt hoặc địa chỉ giao hàng. Hãy bổ sung phiếu và chờ xưởng phát hành lại báo giá.', 409);
                return w.convert(r, q.id, a.id, { quantity: q.quantity, unitPrice: q.unitPrice, shipping: q.shipping, description: `In theo yêu cầu ${r.view.number}`, color: q.spec.color, material: q.spec.material });
            });
        },
    };
}
