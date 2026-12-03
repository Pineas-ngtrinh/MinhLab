// Ghép dependency phía server cho quy trình phiếu yêu cầu in và báo giá chính thức.
import { createHash } from 'node:crypto';
import { withTransaction } from '../lib/db';
import { createPrintRequestService } from '../services/print-requests/print-request.service';
import { PostgresRequestWriter, readRequestMaterials, readFileReviewers, lockPrintRequests } from '../repositories/print-requests/print-request.repository';
import { PostgresOrderWriteRepository } from '../repositories/orders/order-write.repository';
import { orderNotifications } from '../integrations/notifications/order-notifications';
import { enqueuePrintRequestSubmitted } from '../integrations/notifications/telegram-outbox';
import { createAcceptedCustomOrder } from '../services/orders';
import { manualVietQrDestination } from './payment-config';
import { productionRecord, productionNumber, productionDate, metadataCode } from '../lib/production-validation';
import { textField } from '../lib/request-validation';
import { isValidPhone } from '../domain/phone';
import {
    validateAddressLine,
    validatePersonName,
    validatePlaceName,
    validateWardName,
} from '../domain/contact-validation';
import { uuidField } from '../lib/catalog-validation';
import type { RequestActor } from '../services/print-requests/print-request.ports';
import type { PrintSubmission, PrintQuoteInput } from '../contracts/print-requests';
import { AppError } from '../lib/errors';
import { privateFileConfig } from '../integrations/private-files/local-store';
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const PrintRequestService = createPrintRequestService({ hash, now: () => new Date().toISOString(), transaction: operation => withTransaction(async (c) => {
        await lockPrintRequests(c);
        return operation(new PostgresRequestWriter(
            c,
            input => createAcceptedCustomOrder({ orders: new PostgresOrderWriteRepository(c), notifications: orderNotifications(c) }, input, manualVietQrDestination()),
            submitted => enqueuePrintRequestSubmitted(c, submitted, process.env.NEXT_PUBLIC_SITE_URL),
        ));
    }) });
export async function printWorkspace(actor: RequestActor, options: import('../contracts/pagination').PageOptions = { page: 1, pageSize: 25 }, mine = false) {
    const page = await PrintRequestService.list(actor, options, mine);
    const materials = actor.role === 'ADMIN' ? await readRequestMaterials() : [];
    return { requests: page.data.map(r => actor.role === 'ADMIN' ? r : { ...r, fileHolds: undefined }), pagination: page.pagination, materials, reviewers: actor.role === 'ADMIN' ? await readFileReviewers() : [], privateFilesConfigured: !!privateFileConfig() };
}
function submission(raw: unknown): PrintSubmission {
    const v = productionRecord(raw);
    const c = productionRecord(v.contact);
    if (typeof v.rightsAccepted !== 'boolean')
        throw new AppError('Cần ghi nhận quyền sử dụng file.');
    const phone = textField(c.phone, 'Điện thoại', 20);
    if (!isValidPhone(phone))
        throw new AppError('Điện thoại không hợp lệ.');
    const buyerPhone = textField(c.buyerPhone, 'Điện thoại người đặt', 20);
    if (!isValidPhone(buyerPhone))
        throw new AppError('Điện thoại người đặt không hợp lệ.');
    if (v.technology !== undefined && v.technology !== 'FDM' && v.technology !== 'RESIN') throw new AppError('Công nghệ in không hợp lệ.');
    if (v.needsConsultation !== undefined && typeof v.needsConsultation !== 'boolean') throw new AppError('Trạng thái cần tư vấn không hợp lệ.');
    const technology = v.technology === 'RESIN' ? 'RESIN' : 'FDM';
    const contactName = textField(c.name, 'Tên người nhận', 120);
    const contactAddress = textField(c.address, 'Địa chỉ để chốt phí giao', 255);
    const contactWard = textField(c.wardName, 'Phường/xã', 120);
    const contactProvince = textField(c.provinceName, 'Tỉnh/thành', 120);
    const contactError =
        validatePersonName(contactName, 'Tên người nhận') ??
        validateAddressLine(contactAddress) ??
        validateWardName(contactWard) ??
        validatePlaceName(contactProvince, 'Tỉnh/thành');
    if (contactError)
        throw new AppError(contactError);
    return { fileId: v.fileId ? uuidField(v.fileId) : null, technology, needsConsultation: v.needsConsultation === true || technology === 'RESIN', quantity: productionNumber(v.quantity, 'Số lượng', 1, 100), material: textField(v.material, 'Vật liệu mong muốn', 120), color: textField(v.color, 'Màu mong muốn', 60), purpose: textField(v.purpose, 'Mục đích / độ bền / hoàn thiện', 1000), note: textField(v.note, 'Ghi chú', 2000, false), rightsAccepted: v.rightsAccepted, contact: { name: contactName, phone, address: contactAddress, buyerPhone, wardName: contactWard, provinceName: contactProvince } };
}
export async function executePrintRequest(raw: unknown, actor: RequestActor, keyValue: string | null) {
    const v = productionRecord(raw);
    const key = textField(keyValue, 'Idempotency-Key', 120);
    if (!/^[A-Za-z0-9_-]{16,120}$/.test(key))
        throw new AppError('Khóa thao tác không hợp lệ.');
    const opKey = hash({ actor: actor.id, key });
    const id = () => uuidField(v.id), revision = () => productionNumber(v.revision, 'Revision', 1);
    switch (v.action) {
        case 'SUBMIT': return PrintRequestService.submit(actor, opKey, submission(v.input), v.id ? { id: id(), revision: revision() } : undefined);
        case 'FILE_MANUAL_ANALYSIS': {
            const b = productionRecord(v.input);
            return PrintRequestService.confirmManualAnalysis(actor, opKey, id(), revision(), { w: productionNumber(b.w, 'Kích thước X', 0.001, 9999999, false, 3), d: productionNumber(b.d, 'Kích thước Y', 0.001, 9999999, false, 3), h: productionNumber(b.h, 'Kích thước Z', 0.001, 9999999, false, 3) }, metadataCode(b.evidenceCode, 'Mã kiểm file tại xưởng'));
        }
        case 'ASSIGN': {
            const target = v.reviewerId === null || v.reviewerId === undefined || v.reviewerId === '' ? null : uuidField(v.reviewerId);
            const expectedVersion = v.expectedAssignmentVersion !== undefined ? productionNumber(v.expectedAssignmentVersion, 'Phiên bản phân công', 1) : undefined;
            const note = textField(v.note, 'Lý do phân công', 2000, false) || (target === null ? 'Quản trị viên nhận lại xử lý.' : 'Phân công xử lý kỹ thuật.');
            return PrintRequestService.assign(actor, opKey, id(), revision(), target, note, expectedVersion);
        }
        case 'TECHNICAL_FINDING':
            return PrintRequestService.recordTechnicalFindings(
                actor,
                opKey,
                id(),
                revision(),
                textField(v.findings, 'Ghi chú thẩm định kỹ thuật', 2000),
                v.flagProblem === true,
            );
        case 'DECLINE': return PrintRequestService.decline(actor, opKey, id(), uuidField(v.quoteId), revision(), textField(v.note, 'Nội dung điều chỉnh / từ chối', 2000));
        case 'CLOSE':
        case 'REOPEN':
        case 'HOLD':
        case 'RELEASE_HOLD': return PrintRequestService.lifecycle(actor, opKey, id(), revision(), v.action,
            textField(v.note, 'Lý do / kết quả xử lý', 2000), v.action === 'HOLD' ? productionDate(v.reviewAt) : undefined,
            v.action === 'RELEASE_HOLD' ? uuidField(v.holdId) : undefined);
        case 'ARCHIVE': return PrintRequestService.archive(actor, opKey, id(), revision(), textField(v.note, 'Lý do xóa phiếu', 2000, false) || 'Quản trị viên xóa phiếu khỏi danh sách.');
        case 'CLAIM': return PrintRequestService.claim(actor, opKey, id(), revision());
        case 'NEEDS_REVISION':
        case 'REJECTED': return PrintRequestService.decision(actor, opKey, id(), revision(), v.action, textField(v.note, 'Lý do và hướng dẫn', 2000));
        case 'ISSUE': {
            const b = productionRecord(v.input);
            if (b.checksConfirmed !== true)
                throw new AppError('Cần xác nhận đủ checklist kỹ thuật và giá cuối.');
            const input: PrintQuoteInput = { requestId: id(), revision: revision(), materialId: uuidField(b.materialId), color: textField(b.color, 'Màu chốt', 60), length: productionNumber(b.length, 'Kích thước X', 0.01, 9999999, false, 2), width: productionNumber(b.width, 'Kích thước Y', 0.01, 9999999, false, 2), height: productionNumber(b.height, 'Kích thước Z', 0.01, 9999999, false, 2), scale: productionNumber(b.scale, 'Tỉ lệ %', 0.01, 9999, false, 2), unitPrice: productionNumber(b.unitPrice, 'Giá mỗi bản', 1, 999999999), shipping: productionNumber(b.shipping, 'Phí giao hàng', 0, 999999999), validUntil: productionDate(b.validUntil), promisedFinishAt: productionDate(b.promisedFinishAt), terms: textField(b.terms, 'Điều khoản / thay đổi so với yêu cầu', 6000), evidenceCode: metadataCode(b.evidenceCode, 'Mã xác nhận kỹ thuật'), checksConfirmed: true };
            return PrintRequestService.issue(actor, opKey, input);
        }
        case 'ACCEPT': return PrintRequestService.accept(actor, opKey, id(), revision(), uuidField(v.quoteId), textField(v.termsHash, 'Hash điều khoản', 64));
        default: throw new AppError('Thao tác yêu cầu in không hợp lệ.');
    }
}
