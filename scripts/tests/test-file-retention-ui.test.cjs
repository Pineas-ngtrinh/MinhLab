const test=require('node:test');
const assert=require('node:assert/strict');
require('../lib/register-typescript.cjs');
require.extensions['.tsx']=require.extensions['.ts'];
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
const {RequestRetention}=require('../../src/components/print-requests/RequestRetention.tsx');
const base={id:'request',revision:1,status:'SUBMITTED',quotes:[],retainedFiles:[],fileHolds:[]};
const render=(request,role='CUSTOMER')=>renderToStaticMarkup(React.createElement(RequestRetention,{request,role,busy:false,send:async()=>{}}));
test('a converted order cannot be closed or reopened through request controls',()=>{
  const html=render({...base,status:'CLOSED',closedReason:'CONVERTED',quotes:[{orderNumber:'ML-TEST'}]});
  assert.match(html,/7 ngày sau khi hoàn tất/);
  assert(!html.includes('value="CLOSE"'));assert(!html.includes('value="REOPEN"'));
});
test('purged files show reupload instructions and never offer reopening',()=>{
  const html=render({...base,status:'CLOSED',closedReason:'CUSTOMER_CLOSED',retainedFiles:[{id:'file',availability:'PURGED',scheduledDeletionAt:null}]});
  assert.match(html,/Vui lòng gửi lại file/);assert(!html.includes('value="REOPEN"'));
});
test('admins can see overdue holds; customers and retired staff cannot see internal reasons',()=>{
  const request={...base,fileHolds:[{id:'hold',reason:'INTERNAL-INCIDENT',reviewAt:'2026-11-10T00:00:00Z',overdue:true}]};
  assert.match(render(request,'ADMIN'),/INTERNAL-INCIDENT/);
  assert.match(render(request,'ADMIN'),/Đã đến hạn rà soát/);
  assert(!render(request,'STAFF').includes('INTERNAL-INCIDENT'));
  assert(!render(request).includes('INTERNAL-INCIDENT'));assert(!render(request).includes('Đã xử lý xong'));
});

test('print file status helper distinguishes pending scan, security rejection, failed scan/estimate, manual review, purged and ready states',()=>{
  const {describePrintFileStatus}=require('../../src/components/print-requests/PrintRequestsWorkspace.tsx');
  const pending=describePrintFileStatus({id:'f1',scanStatus:'PENDING',analysisStatus:'PENDING',availability:'ACTIVE'});
  assert.match(pending.label,/kiểm tra an toàn/);assert.match(pending.nextAction,/Tải lại/);

  const infected=describePrintFileStatus({id:'f2',scanStatus:'INFECTED',analysisStatus:'FAILED',availability:'ACTIVE'});
  assert.match(infected.label,/không đạt kiểm tra an toàn/);assert.match(infected.nextAction,/tệp sạch/);assert.equal(infected.tone,'error');

  const scanFailed=describePrintFileStatus({id:'f3',scanStatus:'FAILED',analysisStatus:'FAILED',availability:'ACTIVE'});
  assert.match(scanFailed.label,/Lỗi đọc tệp/);assert.equal(scanFailed.tone,'error');

  const estimateFailed=describePrintFileStatus({id:'f4',scanStatus:'CLEAN',analysisStatus:'FAILED',availability:'ACTIVE'});
  assert.match(estimateFailed.label,/kiểm thủ công/);assert.match(estimateFailed.nextAction,/đo và báo giá/);

  const manual=describePrintFileStatus({id:'f5',scanStatus:'CLEAN',analysisStatus:'MANUAL_REVIEW',availability:'ACTIVE'});
  assert.match(manual.label,/OBJ\/STEP/);

  const purged=describePrintFileStatus({id:'f6',scanStatus:'CLEAN',analysisStatus:'COMPLETE',availability:'PURGED'});
  assert.match(purged.label,/hết hạn lưu trữ/);assert.match(purged.nextAction,/tệp mới/);

  const ok=describePrintFileStatus({id:'f7',scanStatus:'CLEAN',analysisStatus:'COMPLETE',availability:'ACTIVE'});
  assert.equal(ok.tone,'ok');
});
