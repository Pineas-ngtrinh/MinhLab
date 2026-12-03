// Kiểm tra luồng gửi phiếu và phản hồi báo giá của khách.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyTextToClipboard } from '../clipboard';
import { resolvePrintFileDimensions } from '../../components/print-request/print-file-dimensions';
import { estimatePrintQuantity, parsePrintQuantity } from '../../components/print-request/print-request-quantity';
import type { ReferenceQuoteView } from '../quote';
import { describePrintSettings, formatPrintDuration } from '../../components/print-request/print-request-settings';
import { createPrintRequestService } from '../../services/print-requests/print-request.service';
import type { RequestWriter, RequestState } from '../../services/print-requests/print-request.ports';
import type { PrintSubmission } from '../../contracts/print-requests';

test('submitting a file requires confirmation, while a fileless consultation can be saved', async () => {
  const submitted: PrintSubmission[] = [];
  const notified: Array<{ hasFile: boolean; revision: number; technology: string; needsConsultation: boolean; contactPhone?: string }> = [];
  const writer: Pick<RequestWriter, 'replay' | 'fileOwner' | 'submit' | 'requestSubmitted' | 'audit' | 'remember'> = {
    replay: async () => null,
    fileOwner: async () => true,
    submit: async (input: PrintSubmission) => { submitted.push(input); return { id: 'request-id', number: 'REQ-TEST' }; },
    requestSubmitted: async request => { notified.push(request); },
    audit: async () => {},
    remember: async () => {},
  };
  const service = createPrintRequestService({
    transaction: operation => operation(writer as RequestWriter),
    hash: JSON.stringify,
    now: () => '2026-11-20T00:00:00.000Z',
  });
  const actor = { id: 'customer-id', role: 'CUSTOMER' } as const;
  const input = {
    fileId: 'file-id', quantity: 1, material: 'PLA', color: 'Đen', purpose: 'Mô hình',
    note: '', rightsAccepted: false, contact: { name: 'Khách', phone: '0900000000', buyerPhone: '0911111111', address: 'Địa chỉ kiểm thử' },
  };
  await assert.rejects(service.submit(actor, 'unchecked', input), /xác nhận.*quyền sử dụng tệp/);
  assert.equal(submitted.length, 0);
  assert.equal(notified.length, 0);
  await service.submit(actor, 'checked', { ...input, rightsAccepted: true });
  await service.submit(actor, 'consultation', { ...input, fileId: null });
  await service.submit(actor, 'unpriced', { ...input, needsConsultation: true, rightsAccepted: true });
  await service.submit(actor, 'resin', { ...input, technology: 'RESIN', needsConsultation: false, rightsAccepted: true });
  assert.deepEqual(submitted.map(({ fileId, rightsAccepted }) => [fileId, rightsAccepted]), [
    ['file-id', true], [null, false], ['file-id', true], ['file-id', true],
  ]);
  assert.deepEqual(notified.map(({ hasFile, revision, technology, needsConsultation, contactPhone }) => [hasFile, revision, technology, needsConsultation, contactPhone]), [
    [true, 1, 'FDM', false, undefined],
    [false, 1, 'FDM', true, '0911111111'],
    [true, 1, 'FDM', true, '0911111111'],
    [true, 1, 'RESIN', true, '0911111111'],
  ]);
});

const unitQuote: ReferenceQuoteView = {
  status: 'ready', referencePriceVnd: 12345, lowPriceVnd: 10001, highPriceVnd: 15001,
  lowDeltaPercent: 19, highDeltaPercent: 22, massG: 10, modelTimeHours: 1,
  materialVnd: 12000, electricityVnd: 345,
};

test('multiple copies preserve the displayed unit price and multiply both ends of its estimate', () => {
  assert.deepEqual(estimatePrintQuantity(unitQuote, '3'), {
    quantity: 3, referencePriceVnd: 37035, lowPriceVnd: 30003, highPriceVnd: 45003,
  });
  assert.equal(unitQuote.referencePriceVnd, 12345);
  assert.equal(estimatePrintQuantity(unitQuote, '1')?.referencePriceVnd, 12345);
  assert.equal(estimatePrintQuantity(unitQuote, '100')?.referencePriceVnd, 1234500);
});

test('invalid quantities never produce totals for a print request', () => {
  for (const value of ['', ' ', '0', '-1', '1.5', '101', 'Infinity', 'NaN', 'abc']) {
    assert.equal(parsePrintQuantity(value), null, value);
    assert.equal(estimatePrintQuantity(unitQuote, value), null, value);
  }
});

test('requests awaiting file analysis or staff review cannot show a numeric total', () => {
  assert.equal(estimatePrintQuantity(null, '3'), null);
  assert.equal(estimatePrintQuantity({ status: 'review', message: 'Xưởng cần kiểm tra' }, '3'), null);
});

test('worker measurements preserve STL axes and units when WebGL cannot provide dimensions', () => {
  assert.deepEqual(resolvePrintFileDimensions(null, { bboxMm: { w: 12.345, d: 67.89, h: 23.456 } }), {
    x: 12.345, y: 67.89, z: 23.456,
  });
});

test('preview measurements keep existing behavior when available', () => {
  assert.deepEqual(resolvePrintFileDimensions({ x: 10, y: 20, z: 30 }, { bboxMm: { w: 11, d: 21, h: 31 } }), {
    x: 10, y: 20, z: 30,
  });
});

test('pending or invalid analysis cannot produce usable model dimensions', () => {
  assert.equal(resolvePrintFileDimensions(null, null), null);
  for (const w of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(resolvePrintFileDimensions(null, { bboxMm: { w, d: 20, h: 30 } }), null);
  }
});

test('copy waits for browser acknowledgement and preserves the complete Vietnamese summary', async () => {
  const text = 'Yêu cầu in MinhLab\nKích thước: 12 × 20 × 30 mm';
  let acknowledge: (() => void) | undefined;
  let completed = false;
  const result = copyTextToClipboard(text, {
    writeText(value) {
      assert.equal(value, text);
      return new Promise<void>((resolve) => { acknowledge = resolve; });
    },
  }).then((success) => { completed = true; return success; });
  await Promise.resolve();
  assert.equal(completed, false);
  assert.ok(acknowledge);
  acknowledge();
  assert.equal(await result, true);
});

test('denied and unavailable clipboard report failure, allowing a truthful retry', async () => {
  assert.equal(await copyTextToClipboard('summary'), false);
  assert.equal(await copyTextToClipboard('summary', {
    writeText: async () => { throw new Error('Permission denied'); },
  }), false);
  assert.equal(await copyTextToClipboard('summary', { writeText: async () => {} }), true);
});

test('official print requests preserve selected scale, infill and layer settings for staff', () => {
  const purpose = describePrintSettings('Mô hình kiến trúc', '75', '80', '0.20mm · mặc định');
  assert.ok(purpose.includes('Tỷ lệ mong muốn: 75%'));
  assert.ok(purpose.includes('Mật độ ruột: 80%'));
  assert.ok(purpose.includes('Chiều cao lớp: 0.20mm'));
  assert.ok(purpose.includes('Mô hình kiến trúc'));
});

test('print time uses hours and minutes consistently without presenting an invalid duration', () => {
  assert.equal(formatPrintDuration(1.5), '1 giờ 30 phút');
  assert.equal(formatPrintDuration(1), '1 giờ');
  assert.equal(formatPrintDuration(59.8 / 60), '1 giờ');
  assert.equal(formatPrintDuration(12 / 60), '12 phút');
  assert.equal(formatPrintDuration(0.1 / 60), 'Dưới 1 phút');
  for (const value of [0, -1, NaN, Infinity]) assert.equal(formatPrintDuration(value), 'Chưa xác định');
});

 test('request revisions notify once each while replay neither advances revision nor queues a third alert', async () => {
  const operations = new Map<string, { actorId: string; hash: string; result: unknown }>();
  let revision = 0;
  const notifications: number[] = [];
  const writer: Pick<RequestWriter, 'replay' | 'remember' | 'request' | 'submit' | 'requestSubmitted' | 'audit'> = {
    replay: async key => operations.get(key) ?? null,
    remember: async (key, actorId, hash, result) => { operations.set(key, { actorId, hash, result }); },
    request: async () => ({ ownerId: 'customer', view: { revision, status: 'SUBMITTED' } } as unknown as RequestState),
    submit: async (_input, _actor, existing) => { revision = (existing?.view.revision ?? 0) + 1; return { id: 'request', number: 'YC-TEST' }; },
    requestSubmitted: async request => { notifications.push(request.revision); },
    audit: async () => {},
  };
  const service = createPrintRequestService({ transaction: run => run(writer as RequestWriter), hash: JSON.stringify, now: () => '2026-11-20T00:00:00Z' });
  const actor = { id: 'customer', role: 'CUSTOMER' } as const;
  const input: PrintSubmission = { fileId: null, quantity: 1, material: 'PLA', color: 'Đen', purpose: 'Mô hình', note: '', rightsAccepted: false, contact: { name: 'Fixture', phone: '0900000000', buyerPhone: '0900000000', address: 'Fixture' } };
  await service.submit(actor, 'first', input);
  await service.submit(actor, 'first', input);
  await service.submit(actor, 'second', { ...input, quantity: 2 }, { id: 'request', revision: 1 });
  await service.submit(actor, 'second', { ...input, quantity: 2 }, { id: 'request', revision: 1 });
  assert.equal(revision, 2);
  assert.deepEqual(notifications, [1, 2]);
 });

test('Tại đúng hạn, báo giá đang SENT chặn cả hai quyết định và vẫn trả đơn đã tạo', async () => {
  const deadline = '2026-11-24T10:00:00.000Z';
  let now = deadline;
  let converted: { id: string; orderNumber: string } | null = null;
  let declined = 0;
  const request = { ownerId: 'khach', view: { status: 'READY_FOR_QUOTE', revision: 1,
    quotes: [{ id: 'gia', requestRevision: 1, termsHash: 'chot', validUntil: deadline, status: 'SENT' }] } } as RequestState;
  const writer = { replay: async () => null, request: async () => request, conversion: async () => converted,
    decline: async () => { declined++; }, audit: async () => {}, remember: async () => {} };
  const service = createPrintRequestService({ transaction: run => run(writer as unknown as RequestWriter), hash: JSON.stringify, now: () => now });
  const actor = { id: 'khach', role: 'CUSTOMER' } as const;
  const accept = () => service.accept(actor, 'dong-y', 'phieu', 1, 'gia', 'chot');
  const decline = () => service.decline(actor, 'tu-choi', 'phieu', 'gia', 1, 'Cần điều chỉnh');
  await assert.rejects(accept, { status: 409 });
  await assert.rejects(decline, { status: 409 });
  assert.equal(declined, 0);
  converted = { id: 'don', orderNumber: 'DH-1' };
  assert.deepEqual(await accept(), converted);
  converted = null;
  now = '2026-11-24T09:59:59.999Z';
  await decline();
  assert.equal(declined, 1);
});

test('delegation rules on print requests: CLAIM disabled, commercial actions ADMIN-only, assigned operator saves technical findings only', async () => {
  let assignedReviewerId: string | null = 'an-id';
  let assignmentVersion = 1;
  let savedFindings: { findings: string; flagProblem: boolean } | null = null;
  const baseRequest = () => ({
    ownerId: 'customer-1',
    view: {
      id: 'req-1',
      number: 'YC-1',
      status: 'UNDER_REVIEW',
      revision: 1,
      assignedReviewerId,
      assignmentVersion,
      technicalFindings: savedFindings?.findings ?? null,
      technicalFlag: savedFindings?.flagProblem ?? false,
      rightsAccepted: true,
      contact: { name: 'Khách A', phone: '0901234567', address: '123 Lê Lợi' },
      file: { id: 'f-1', scanStatus: 'CLEAN', analysisStatus: 'COMPLETE', availability: 'ACTIVE', hash: 'h'.repeat(64) },
      quotes: [{ id: 'q-1', revision: 1, requestRevision: 1, total: 100000, status: 'SENT' }],
    },
  } as unknown as RequestState);

  const writer = {
    replay: async () => null,
    remember: async () => {},
    request: async () => baseRequest(),
    list: async () => ({ data: [baseRequest().view], pagination: { page: 1, pageSize: 25, total: 1, totalPages: 1 } }),
    reviewerExists: async (id: string) => id === 'an-id' || id === 'binh-id',
    assign: async (_id: string, reviewerId: string | null) => { assignedReviewerId = reviewerId; assignmentVersion += 1; return assignmentVersion; },
    saveTechnicalFindings: async (_r: RequestState, _actorId: string, findings: string, flagProblem: boolean) => { savedFindings = { findings, flagProblem }; },
    audit: async () => {},
  } as unknown as RequestWriter;
  const service = createPrintRequestService({ transaction: run => run(writer), hash: JSON.stringify, now: () => '2026-11-30T00:00:00Z' });

  // Employee self-claim is disabled (403).
  assert.throws(() => service.claim({ id: 'an-id', role: 'WORKSHOP_OPERATOR' }, 'k-claim', 'req-1', 1), { status: 403 });
  // Commercial decisions & quote issuance are ADMIN-only even for assigned reviewer.
  assert.throws(() => service.decision({ id: 'an-id', role: 'WORKSHOP_OPERATOR' }, 'k-dec', 'req-1', 1, 'REJECTED', 'Không nhận'), { status: 403 });
  assert.throws(() => service.issue({ id: 'an-id', role: 'WORKSHOP_OPERATOR' }, 'k-iss', {} as never), { status: 403 });

  // Assigned operator records technical findings; unassigned operator gets 403.
  await assert.rejects(
    service.recordTechnicalFindings({ id: 'binh-id', role: 'WORKSHOP_OPERATOR' }, 'k-f1', 'req-1', 1, 'Kiểm tra lưới', false),
    { status: 403 },
  );
  await service.recordTechnicalFindings({ id: 'an-id', role: 'WORKSHOP_OPERATOR' }, 'k-f2', 'req-1', 1, 'Thành mỏng 0.4mm, cần hỏi lại khách', true);
  assert.deepEqual(savedFindings, { findings: 'Thành mỏng 0.4mm, cần hỏi lại khách', flagProblem: true });

  // Operator list redacts customer contact & quotes; Customer list strips internal technicalFindings.
  const pageOpts = { page: 1, pageSize: 25, offset: 0 };
  const opList = await service.list({ id: 'an-id', role: 'WORKSHOP_OPERATOR' }, pageOpts);
  assert.deepEqual(opList.data[0].contact, { name: '', phone: '', buyerPhone: '', address: '', wardName: '', provinceName: '' });
  assert.deepEqual(opList.data[0].quotes, []);
  const custList = await service.list({ id: 'customer-1', role: 'CUSTOMER' }, pageOpts);
  assert.equal(custList.data[0].technicalFindings, undefined);

  // ADMIN takeover (reviewerId: null) checks optimistic assignmentVersion.
  await assert.rejects(service.assign({ id: 'admin-1', role: 'ADMIN' }, 'k-stale', 'req-1', 1, null, 'Nhận lại', 99), { status: 409 });
  await service.assign({ id: 'admin-1', role: 'ADMIN' }, 'k-takeover', 'req-1', 1, null, 'Chủ shop nhận lại xử lý', 1);
  assert.equal(assignedReviewerId, null);
  assert.equal(assignmentVersion, 2);
});
