const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../lib/register-typescript.cjs');
require.extensions['.tsx']=require.extensions['.ts'];
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
const {PlanCard,JobCard}=require('../../src/components/admin/production/ProductionPanels.tsx');
const {CustomProductionPanel,canOperatorDownloadCustomFile}=require('../../src/components/admin/production/CustomProductionPanel.tsx');
const {ProductionDecisionInbox}=require('../../src/components/admin/production/ProductionDecisionInbox.tsx');
const {AssignWorkDialog}=require('../../src/components/admin/production/AssignWorkDialog.tsx');
const {MyTasksWorkspace}=require('../../src/components/admin/my-tasks/MyTasksWorkspace.tsx');
const {ProductEditor}=require('../../src/components/admin/catalog/ProductEditor.tsx');
const {VariantEditor}=require('../../src/components/admin/catalog/VariantEditor.tsx');
const {newProduct,parseProductDraft,productDraftFromInput}=require('../../src/components/admin/catalog/product-form.ts');
const {PublicationDialog}=require('../../src/components/admin/catalog/PublicationDialog.tsx');
const {OrdersPanel}=require('../../src/components/admin/orders/OrdersPanel.tsx');
const {AdminDialogs}=require('../../src/components/admin/AdminDialogs.tsx');
const {OrderFeedbackForm}=require('../../src/components/order-tracking/OrderFeedbackForm.tsx');
const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));

function find(node, predicate) {
  if (!React.isValidElement(node)) return undefined;
  if (predicate(node)) return node;
  return React.Children.toArray(node.props.children).map((child) => find(child, predicate)).find(Boolean);
}

test('feedback asks for an optional private comment and allows editing a saved rating', () => {
  const props = { orderNumber: 'ML-FIXTURE', token: '' };
  const newFeedback = render(OrderFeedbackForm, props);
  assert.match(newFeedback, /Góp ý cho MinhLab/);
  assert.match(newFeedback, /Góp ý được gửi riêng đến MinhLab/);
  assert.equal((newFeedback.match(/type="radio"/g) ?? []).length, 5);
  assert.match(newFeedback, /<button[^>]*disabled[^>]*>Gửi góp ý/);
  const saved = render(OrderFeedbackForm, { ...props, initial: { rating: 4, comment: 'Đóng gói kỹ.' } });
  assert.match(saved, /Đóng gói kỹ\./);
  assert.match(saved, /Lưu góp ý/);
});

test('plan deletion is offered to admin only for undecided plans',()=>{
  const plan={id:'plan-123',revision:1,status:'PENDING_APPROVAL',decisionNote:null,body:{itemIds:[],jobs:[],stocks:[],blockers:[]}};
  const props={plan,data:{},send:async()=>true,busy:false,canApprove:false,onEdit(){}};
  assert.match(render(PlanCard,{...props,canDelete:true}),/Xóa kế hoạch/);
  assert.doesNotMatch(render(PlanCard,{...props,canDelete:false}),/Xóa kế hoạch/);
  assert.doesNotMatch(render(PlanCard,{...props,canDelete:true,plan:{...plan,status:'APPROVED'}}),/Xóa kế hoạch/);
});

test('only admins can decide a pending plan in the inbox with "Duyệt kế hoạch và tạo mẻ in"',()=>{
  const plan={id:'pending-plan',revision:1,status:'PENDING_APPROVAL',body:{itemIds:[],jobs:[],stocks:[],blockers:[],warnings:[]}};
  const workspace={items:[],plans:[plan],jobs:[],revisions:[],variants:[],printers:[],checks:[],agent:{status:'DISABLED',message:'Fixture'}};
  const original=React.useState;
  function inbox(role) {
    React.useState=initial=>original(initial===null?workspace:initial);
    try {return render(ProductionDecisionInbox,{role});}
    finally {React.useState=original;}
  }
  const adminHtml=inbox('ADMIN');
  assert.match(adminHtml,/Duyệt kế hoạch và tạo mẻ in/);
  assert.doesNotMatch(adminHtml,/Duyệt kế hoạch và phân công/);
  assert.match(adminHtml,/Yêu cầu sửa/);
  for(const role of ['WORKSHOP_OPERATOR','CUSTOMER']) {
    assert.doesNotMatch(inbox(role),/Duyệt kế hoạch và tạo mẻ in|Yêu cầu sửa/);
  }
});

test('paid confirmed orders expose production entry and shipping steps to the correct roles',()=>{
  const order={orderNumber:'ML-TEST',customerName:'Fixture',customerPhone:'',itemsCount:3,grandTotal:1000,paymentTiming:'VIETQR',paymentStatus:'PAID',orderStatus:'CONFIRMED',items:[
    {itemName:'Mô hình trưng bày',quantity:2},{itemName:'Bộ khớp màu trắng',quantity:1},{itemName:'Đế mô hình',quantity:1},
  ]};
  const props={role:'ADMIN',list:{data:[order],pagination:{page:1,pageSize:25,total:1,totalPages:1},status:'ALL',isLoading:false,setFilter(){},setPage(){}},actions:{setSelectedOrderDetails(){},handleUpdateOrderStatus:async()=>true},onViewPayments(){},onViewProduction(){}};
  assert.match(render(OrdersPanel,props),/Đưa vào in<\/button>/);
  assert.match(render(OrdersPanel,props),/2\s*×.*Mô hình trưng bày/);
  assert.match(render(OrdersPanel,props),/Bộ khớp màu trắng/);
  assert.match(render(OrdersPanel,props),/Xem thêm .*1.* mặt hàng/);
  assert.doesNotMatch(render(OrdersPanel,{...props,role:'STAFF'}),/Đưa vào in<\/button>/);
  assert.doesNotMatch(render(OrdersPanel,{...props,role:'WORKSHOP_OPERATOR'}),/Đưa vào in<\/button>/);
  const withOrder=o=>({...props,list:{...props.list,data:[{...order,...o}]}});
  assert.doesNotMatch(render(OrdersPanel,withOrder({paymentStatus:'UNPAID'})),/Đưa vào in<\/button>/);
  assert.match(render(OrdersPanel,withOrder({orderStatus:'READY_TO_SHIP'})),/Bàn giao đơn vị vận chuyển/);
  assert.match(render(OrdersPanel,withOrder({orderStatus:'SHIPPED'})),/Khách đã nhận hàng/);
  assert.match(render(OrdersPanel,withOrder({orderStatus:'COMPLETED',feedback:{rating:4}})),/Xem góp ý<\/button>/);
  assert.doesNotMatch(render(OrdersPanel,withOrder({orderStatus:'COMPLETED'})),/Xem góp ý/);
});


test('the order planning inbox exposes the same admin deletion action for waiting plans',()=>{
  const plan={id:'plan-123',revision:1,status:'WAITING_DATA',body:{itemIds:[],jobs:[],stocks:[],blockers:['BOM_NOT_PUBLISHED'],warnings:[]}};
  const workspace={items:[],plans:[plan],jobs:[],revisions:[],variants:[],printers:[],checks:[],agent:{status:'DISABLED',message:'Fixture'}};
  const original=React.useState;
  function inbox(role,plans=workspace.plans) {
    React.useState=initial=>original(initial===null?{...workspace,plans}:initial);
    try {return render(ProductionDecisionInbox,{role});}
    finally {React.useState=original;}
  }
  assert.match(inbox('ADMIN'),/Xóa kế hoạch/);
  assert.match(inbox('ADMIN',[{...plan,status:'PENDING_APPROVAL'}]),/Xóa kế hoạch/);
  for(const role of ['STAFF','WORKSHOP_OPERATOR','CUSTOMER']) assert.doesNotMatch(inbox(role),/Xóa kế hoạch/);
  assert.doesNotMatch(inbox('ADMIN',[{...plan,status:'APPROVED'}]),/Xóa kế hoạch/);
  assert.match(inbox('ADMIN'),/Thiếu định mức sản phẩm/);
});


test('admins can find order deletion and see why paid or shipped orders are locked',()=>{
  const order={orderNumber:'ML-DELETE-TEST',customerName:'Fixture',customerPhone:'',itemsCount:1,grandTotal:1000,paymentTiming:'VIETQR',paymentStatus:'UNPAID',orderStatus:'PENDING_PAYMENT'};
  const props={role:'ADMIN',list:{data:[order],pagination:{page:1,pageSize:25,total:1,totalPages:1},status:'ALL',isLoading:false,setFilter(){},setPage(){}},actions:{updatingOrderNumber:null,deletingOrderNumber:null,setSelectedOrderDetails(){},handleUpdateOrderStatus:async()=>true,handleDeleteOrder:async()=>true},onViewPayments(){},onViewProduction(){}};
  const markup=(changes={},role='ADMIN')=>render(OrdersPanel,{...props,role,list:{...props.list,data:[{...order,...changes}]}});
  const deletionButton=html=>html.match(/<button[^>]*aria-label="Xóa đơn [^"]*"[^>]*>/)?.[0];
  assert(deletionButton(markup()));
  assert.doesNotMatch(deletionButton(markup()),/\sdisabled(?:=|\s|>)/);
  assert.doesNotMatch(deletionButton(markup({orderStatus:'CANCELLED'})),/\sdisabled(?:=|\s|>)/);
  for(const paymentStatus of ['PAID','PARTIALLY_PAID','REFUNDED']) {
    assert.match(deletionButton(markup({paymentStatus})),/\sdisabled(?:=|\s|>)/);
    assert.match(markup({paymentStatus}),/Đơn đã có thanh toán; cần giữ lịch sử/);
  }
  for(const orderStatus of ['SHIPPED','COMPLETED']) {
    assert.match(deletionButton(markup({orderStatus})),/\sdisabled(?:=|\s|>)/);
    assert.match(markup({orderStatus}),/Đơn đã bàn giao hoặc hoàn tất; cần giữ lịch sử/);
  }
  for(const role of ['STAFF','WORKSHOP_OPERATOR','CUSTOMER']) assert.equal(deletionButton(markup({},role)),undefined);
});


test('product editing keeps draft saving separate from explicit publication review',()=>{
  const props={product:null,categories:[{id:'category-fixture',name:'Fixture',slug:'fixture'}],onSaved(){},onCancel(){}};
  const draft=render(ProductEditor,props);
  assert.match(draft,/Lưu bản nháp chưa đưa sản phẩm lên cửa hàng/);
  assert.doesNotMatch(draft,/Lưu &amp; duyệt xuất bản<\/button>/);
  const admin=render(ProductEditor,{...props,onRequestPublication(){}});
  assert.match(admin,/Lưu &amp; duyệt xuất bản<\/button>/);
  const review=render(PublicationDialog,{product:{code:'ML-P-TEST',name:'Fixture',revision:7},action:'PUBLISH',busy:false,error:'',onClose(){},onSubmit(){}});
  assert.match(review,/<input[^>]*type="checkbox"[^>]*required/);
  assert.match(review,/Ghi chú \/ lý do/);
  assert.match(review,/Tôi đã kiểm tra nguồn gốc/);
});

test('product numeric fields preserve typing and validate prices and measurements before save', () => {
  const draft = { ...newProduct('11111111-1111-4111-8111-111111111111'), name: 'Sản phẩm thử' };
  const priceInput = () => find(VariantEditor({ variants: draft.variants, disabled: false,
    onChange(variants) { draft.variants = variants; },
  }), (node) => node.type === 'input' && node.props.placeholder === '399.000');
  assert.equal(priceInput().props.value, '');
  for (const text of ['0', '', '399.', '399.000']) {
    priceInput().props.onChange({ target: { value: text } });
    assert.equal(priceInput().props.value, text);
  }
  Object.assign(draft.variants[0], { originalPrice: '450,000', lengthMm: '12,5', widthMm: '18.25' });
  const saved = parseProductDraft(draft);
  assert.deepEqual([saved.variants[0].price, saved.variants[0].originalPrice, saved.variants[0].lengthMm, saved.variants[0].widthMm, saved.variants[0].heightMm, saved.sortOrder], [399000, 450000, 12.5, 18.25, null, 0]);
  assert.equal(productDraftFromInput(saved).variants[0].price, '399.000');
  for (const invalid of ['399.5', '1.23.456', '1e3', '-399000', '10.000.000.000']) {
    draft.variants[0].price = invalid;
    assert.throws(() => parseProductDraft(draft), /Giá bán của biến thể 1/);
  }
  draft.variants[0].price = '399000';
  draft.variants[0].originalPrice = '398.000';
  assert.throws(() => parseProductDraft(draft), /Giá niêm yết của biến thể 1 phải từ giá bán/);
  draft.variants[0].originalPrice = '';
  draft.variants[0].lengthMm = '12,345';
  assert.throws(() => parseProductDraft(draft), /Chiều dài của biến thể 1/);
  draft.variants[0].lengthMm = '';
  draft.sortOrder = '12.5';
  assert.throws(() => parseProductDraft(draft), /Thứ tự hiển thị phải là số nguyên/);
});

test('product images can be picked first; final validation keeps them and saving retries only failed uploads', async (t) => {
  const categoryId = '11111111-1111-4111-8111-111111111111';
  const productId = '22222222-2222-4222-8222-222222222222';
  const calls = [];
  let failGallery = true;
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/api/workshop/production') return Response.json({ success: true, data: { variants: [], revisions: [] } });
    if (url.endsWith('/images')) {
      const placement = options.body.get('placement');
      const name = options.body.get('image').name;
      calls.push([placement, name]);
      if (placement === 'GALLERY' && failGallery) {
        failGallery = false;
        return Response.json({ success: false, error: 'Kho ảnh tạm thời gián đoạn.' }, { status: 502 });
      }
      return Response.json({ success: true, data: { url: `https://res.cloudinary.com/test/image/upload/${name}` } });
    }
    assert.match(url, /^\/api\/admin\/products/);
    calls.push([options.method, url]);
    const body = JSON.parse(options.body);
    assert.equal(body.variants[0].price, 399000);
    assert(body.images.every((image) => !image.startsWith('blob:')));
    const variants = body.variants.map((variant) => ({ ...variant, id: '33333333-3333-4333-8333-333333333333', sku: 'SP-1-MD' }));
    return Response.json({ success: true, data: { ...body, variants, id: productId, code: 'SP-1', revision: 1, publication: 'DRAFT' } });
  });
  const state = [];
  const refs = [];
  const props = { product: null, categories: [{ id: categoryId }], onSaved() {}, onCancel() {}, onRequestPublication() {} };
  function editor() {
    let stateIndex = 0;
    let refIndex = 0;
    const { useState, useRef, useEffect } = React;
    React.useState = (initial) => {
      const index = stateIndex++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [state[index], (next) => { state[index] = typeof next === 'function' ? next(state[index]) : next; }];
    };
    React.useRef = (initial) => refs[refIndex++] ?? (refs[refIndex - 1] = { current: initial });
    React.useEffect = () => {};
    try { return ProductEditor(props); }
    finally { Object.assign(React, { useState, useRef, useEffect }); }
  }
  function select(id, name) {
    const file = new File(['preview fixture'], name, { type: 'image/png' });
    const field = find(editor(), (node) => node.props.id === id);
    assert.equal(field.props.disabled, false);
    field.props.onChange({ currentTarget: { files: [file], value: name } });
  }
  select('gallery-image-input', 'mat-sau.png');
  select('gallery-image-input', 'mat-ben.png');
  select('main-image-input', 'mat-truoc.png');
  const html = renderToStaticMarkup(editor());
  const previewUrls = Array.from(html.matchAll(/src="(blob:[^"]+)"/g), (match) => match[1]);
  try {
    assert.equal(previewUrls.length, 3);
    assert.match(html, /Xem trước mat-truoc\.png/);
    assert.match(html, /Xem trước mat-sau\.png/);
    assert.match(html, /Xem trước mat-ben\.png/);
    find(editor(), (node) => node.type === 'button' && node.props.children === 'Lưu & duyệt xuất bản').props.onClick();
    const invalidHtml = renderToStaticMarkup(editor());
    assert.match(invalidHtml, /Nhập tên sản phẩm/);
    assert.match(invalidHtml, /Nhập giá bán cho biến thể 1/);
    assert.match(invalidHtml, /Cần mô tả ngắn và mô tả chi tiết/);
    assert.match(invalidHtml, /Cần ghi rõ vật liệu/);
    assert.doesNotMatch(invalidHtml, /Cần ít nhất một ảnh sản phẩm/);
    assert.match(invalidHtml, /Xem trước mat-sau\.png/);
    assert.equal(fetch.mock.callCount(), 0);

    find(editor(), (node) => node.type === 'input' && node.props.maxLength === 200).props.onChange({ target: { value: 'Sản phẩm thử' } });
    const variantForm = VariantEditor(find(editor(), (node) => node.type === VariantEditor).props);
    find(variantForm, (node) => node.type === 'input' && node.props.placeholder === '399.000').props.onChange({ target: { value: '399.000' } });
    async function save() {
      const form = find(editor(), (node) => node.type === 'form');
      form.props.ref.current = { checkValidity: () => true };
      await form.props.onSubmit({ preventDefault() {} });
    }
    await save();
    assert.deepEqual(calls, [['POST', '/api/admin/products'], ['MAIN', 'mat-truoc.png'], ['GALLERY', 'mat-sau.png']]);
    const failedHtml = renderToStaticMarkup(editor());
    assert.match(failedHtml, /mat-sau\.png.*Kho ảnh tạm thời gián đoạn/);
    assert.match(failedHtml, /Xem trước mat-sau\.png/);
    assert.doesNotMatch(failedHtml, /Xem trước mat-truoc\.png/);
    await save();
    assert.deepEqual(calls.slice(3), [['PUT', `/api/admin/products/${productId}`], ['GALLERY', 'mat-sau.png'], ['GALLERY', 'mat-ben.png']]);
    assert.match(renderToStaticMarkup(editor()), /3\/20 ảnh đã lưu/);
  } finally { previewUrls.forEach((url) => URL.revokeObjectURL(url)); }
});

test('planning inbox surfaces grouped items needing reprint after QC failure and hides failed jobs from active list', () => {
  const bom = { id: 'bom-1', kind: 'BOM', code: 'BOM-1', revision: 1, status: 'PUBLISHED', variantId: 'var-1', printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { lines: [{ componentRevisionId: 'comp-1', quantity: 1 }] } };
  const comp = { id: 'comp-1', kind: 'COMPONENT', code: 'COMP-1', revision: 1, status: 'PUBLISHED', variantId: null, printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { name: 'Thân mô hình', unit: 'nhóm', routing: 'PRINTED', objectsPerUnit: 1, mirrorRequired: false, technology: 'FDM', material: 'PLA', color: 'Trắng', appearance: 'OPAQUE' } };
  const workspace = {
    planningSince: '2026-11-19T17:00:00.000Z',
    serverTime: '2026-11-23T06:00:00.000Z',
    items: [{ id: 'item-1', orderId: 'ord-1', orderNumber: 'DH-50', variantId: 'var-1', sku: 'SKU-1', quantity: 2, placedAt: '2026-11-21T00:00:00.000Z', orderStatus: 'IN_PRODUCTION', paymentStatus: 'PAID', paymentTiming: 'PREPAID', bomRevisionId: 'bom-1', groupId: 'grp-1', packedAt: null, dispatchReadyAt: null, stockReserved: false }],
    revisions: [bom, comp],
    variants: [{ id: 'var-1', sku: 'SKU-1', name: 'Mẫu thử' }],
    inventory: [], checks: [], printers: [], holds: [], plans: [],
    supplies: [{ id: 'sup-1', itemId: 'item-1', componentRevisionId: 'comp-1', jobId: 'job-fail', quantity: 2, good: 1, failed: 1, inspectedAt: '2026-11-22T00:00:00.000Z' }],
    jobs: [{ id: 'job-fail', number: 'JOB-FAIL', printerId: 'p1', holdId: 'h1', status: 'FAILED', startAt: '2026-11-21T01:00:00Z', finishAt: '2026-11-21T02:00:00Z', actualStartAt: '2026-11-21T01:00:00Z', actualFinishAt: '2026-11-21T02:00:00Z', check: { id: 'c1', code: 'C1', profileRevisionId: 'prof', members: [], durationMinutes: 60, preparationMinutes: 10, finishingMinutes: 10, materialQuantity: 10, resourcesConfirmed: true, evidenceCode: 'E1', verifiedBy: 'op', revoked: false }, supplies: [] }],
    agent: { status: 'DISABLED', message: 'Fixture' },
  };
  const original = React.useState;
  React.useState = (initial) => original(initial === null ? workspace : initial);
  let html;
  try { html = render(ProductionDecisionInbox, { role: 'ADMIN' }); }
  finally { React.useState = original; }
  assert.match(html, /1 đơn sẵn sàng xếp mẻ in/);
  assert.match(html, /Gợi ý mẻ in tối ưu · 1 đơn/);
  assert.match(html, /DH-50/);
  assert.doesNotMatch(html, /JOB-FAIL/);
});

test('orders panel surfaces refund next step for RETURN_RECEIVED orders on desktop and mobile', () => {
  const order = { orderNumber: 'DH-77', customerName: 'Khách', customerPhone: '0901234567', itemsCount: 1, grandTotal: 150000, paymentTiming: 'PREPAID', paymentStatus: 'PAID', orderStatus: 'COMPLETED', returnRequest: { status: 'RETURN_RECEIVED', reason: 'Lỗi', requestedAt: '2026-11-22T00:00:00Z' } };
  const html = render(OrdersPanel, { role: 'ADMIN', list: { data: [order], pagination: { page: 1, pageSize: 25, total: 1, totalPages: 1 }, status: 'ALL', isLoading: false, setFilter() {}, setPage() {} }, actions: { updatingOrderNumber: null, deletingOrderNumber: null, setSelectedOrderDetails() {}, handleUpdateOrderStatus: async () => true, handleDeleteOrder: async () => true }, onViewPayments() {}, onViewProduction() {} });
  assert.match(html, /Đã nhận lại hàng; mở chi tiết để ghi nhận hoàn tiền\./);
  assert.match(html, /Chờ ghi hoàn/);
});

test('planning inbox shows per-item decision metrics, batch policy and disabled approve guidance when blocked', () => {
  const bom = { id: 'bom-1', kind: 'BOM', code: 'BOM-1', revision: 1, status: 'PUBLISHED', variantId: 'var-1', printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { lines: [{ componentRevisionId: 'comp-1', quantity: 2 }] } };
  const comp = { id: 'comp-1', kind: 'COMPONENT', code: 'COMP-1', revision: 1, status: 'PUBLISHED', variantId: null, printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { name: 'Thân mô hình', unit: 'cái', routing: 'PRINTED', objectsPerUnit: 1, mirrorRequired: false, technology: 'FDM', material: 'PLA', color: 'Trắng', appearance: 'Mờ' } };
  const prof = { id: 'prof-1', kind: 'PROFILE', code: 'PROF-1', revision: 1, status: 'PUBLISHED', variantId: null, printerId: 'p1', verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { name: 'A1 mini PLA Trắng', technology: 'FDM', material: 'PLA', color: 'Trắng', appearance: 'Mờ', processCode: 'FDM-02' } };
  const plan = {
    id: 'plan-1', revision: 2, status: 'WAITING_DATA', snapshotHash: 'h', proposedBy: 'agent', decisionNote: null,
    body: {
      itemIds: ['item-1'],
      stocks: [{ itemId: 'item-1', componentRevisionId: null, key: 'finished:var-1:bom-1', quantity: 1 }],
      jobs: [{ checkId: 'chk-1', printerId: 'p1', startAt: '2026-11-23T08:00:00Z', printEndsAt: '2026-11-23T09:30:00Z', finishAt: '2026-11-23T09:45:00Z', packingAt: '2026-11-23T10:00:00Z', allocations: [{ itemId: 'item-1', componentRevisionId: 'comp-1', quantity: 2 }] }],
      blockers: ['INVENTORY_UNKNOWN:material:PLA:Trắng:Mờ'],
      groupId: null,
      warnings: ['NO_DUE_DATE: ưu tiên FIFO'],
    },
  };
  const workspace = {
    planningSince: '2026-11-19T17:00:00.000Z',
    batchPolicy: { minOrders: 3, maxWaitHours: 24, workerEnabled: true },
    serverTime: '2026-11-23T06:00:00.000Z',
    items: [{ id: 'item-1', orderId: 'ord-1', orderNumber: 'DH-88', variantId: 'var-1', sku: 'SKU-1', quantity: 2, placedAt: '2026-11-21T00:00:00.000Z', orderStatus: 'CONFIRMED', paymentStatus: 'PAID', paymentTiming: 'PREPAID', bomRevisionId: 'bom-1', groupId: null, packedAt: null, dispatchReadyAt: null, stockReserved: false }],
    revisions: [bom, comp, prof],
    variants: [{ id: 'var-1', sku: 'SKU-1', name: 'Robot Mẫu' }],
    inventory: [{ key: 'finished:var-1:bom-1', available: 1, revision: 1 }, { key: 'component:comp-1', available: 0, revision: 1 }],
    checks: [{ id: 'chk-1', code: 'CHK-A1', profileRevisionId: 'prof-1', members: [{ componentRevisionId: 'comp-1', quantity: 2 }], durationMinutes: 90, preparationMinutes: 10, finishingMinutes: 15, materialQuantity: 45, resourcesConfirmed: true, evidenceCode: 'EV-1', verifiedBy: 'op', revoked: false }],
    printers: [{ id: 'p1', code: 'A1M', name: 'Bambu Lab A1 mini', technology: 'FDM', status: 'AVAILABLE' }],
    supplies: [], holds: [], jobs: [], plans: [plan],
    agent: { status: 'WAITING_CONFIGURATION', message: 'Nội bộ' },
  };
  const original = React.useState;
  React.useState = (initial) => original(initial === null ? workspace : initial);
  let html;
  try { html = render(ProductionDecisionInbox, { role: 'ADMIN' }); }
  finally { React.useState = original; }
  assert.match(html, /Lịch in cần bổ sung dữ liệu/);
  assert.doesNotMatch(html, /\b(?:Agent|FIFO)\b/i);
  assert.match(html, /1 đơn/);
  assert.match(html, /1 mẻ/);
  assert.match(html, /1g 30p/);
  assert.match(html, /Có sẵn kho: 1/);
  assert.match(html, /Thứ tự hoàn thiện đơn/);
  assert.match(html, /Bambu Lab A1 mini/);
  assert.match(html, /Tự bổ sung dữ liệu thiếu/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Duyệt kế hoạch và tạo mẻ in<\/button>/);

  // WORKSHOP_OPERATOR không được thấy các nút AUTO_CONFIGURE (tạo máy in + công bố định mức).
  const opOriginal = React.useState;
  const waitingWorkspace = {
    ...workspace,
    items: [{ ...workspace.items[0], bomRevisionId: null }],
    revisions: [],
  };
  React.useState = (initial) => opOriginal(initial === null ? waitingWorkspace : initial);
  let opWaitingHtml;
  try { opWaitingHtml = render(ProductionDecisionInbox, { role: 'WORKSHOP_OPERATOR' }); }
  finally { React.useState = opOriginal; }
  assert.doesNotMatch(opWaitingHtml, /Tự bổ sung dữ liệu thiếu/);
  assert.doesNotMatch(opWaitingHtml, /Tự thiết lập ngay/);

  React.useState = (initial) => opOriginal(initial === null ? waitingWorkspace : initial);
  let adminWaitingHtml;
  try { adminWaitingHtml = render(ProductionDecisionInbox, { role: 'ADMIN' }); }
  finally { React.useState = opOriginal; }
  assert.match(adminWaitingHtml, /Tự thiết lập ngay/);
});

test('blocked plan with no proposed jobs never falsely claims enough stock and accounts for partial stock and QC failure', () => {
  const bom = { id: 'bom-1', kind: 'BOM', code: 'BOM-1', revision: 1, status: 'PUBLISHED', variantId: 'var-1', printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { lines: [{ componentRevisionId: 'comp-1', quantity: 2 }] } };
  const comp = { id: 'comp-1', kind: 'COMPONENT', code: 'COMP-1', revision: 1, status: 'PUBLISHED', variantId: null, printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { name: 'Khung chính', unit: 'cái', routing: 'PRINTED', objectsPerUnit: 1, mirrorRequired: false, technology: 'FDM', material: 'PLA', color: 'Đen', appearance: 'Mờ' } };
  const plan = {
    id: 'plan-blocked', revision: 1, status: 'WAITING_DATA', snapshotHash: 'h', proposedBy: 'agent', decisionNote: null,
    body: {
      itemIds: ['item-1'],
      stocks: [{ itemId: 'item-1', componentRevisionId: 'comp-1', key: 'component:comp-1', quantity: 1 }],
      jobs: [],
      blockers: ['TECHNICAL_CHECK_REQUIRED:comp-1:2'],
      groupId: null,
      warnings: [],
    },
  };
  const workspace = {
    planningSince: '2026-11-19T17:00:00.000Z',
    batchPolicy: { minOrders: 3, maxWaitHours: 24, workerEnabled: false },
    serverTime: '2026-11-23T06:00:00.000Z',
    // Đặt 2 bộ (cần 4 linh kiện); trước đó job đã in 2 (1 đạt, 1 hỏng QC -> unmet = 3); bản nháp cấp thêm 1 từ kho -> còn thiếu 2 chưa xếp mẻ!
    items: [{ id: 'item-1', orderId: 'ord-1', orderNumber: 'DH-99', variantId: 'var-1', sku: 'SKU-1', quantity: 2, placedAt: '2026-11-21T00:00:00.000Z', orderStatus: 'IN_PRODUCTION', paymentStatus: 'PAID', paymentTiming: 'PREPAID', bomRevisionId: 'bom-1', groupId: 'grp-1', packedAt: null, dispatchReadyAt: null, stockReserved: false }],
    revisions: [bom, comp],
    variants: [{ id: 'var-1', sku: 'SKU-1', name: 'Robot Đen' }],
    inventory: [{ key: 'finished:var-1:bom-1', available: 0, revision: 1 }, { key: 'component:comp-1', available: 1, revision: 1 }],
    supplies: [{ id: 'sup-1', itemId: 'item-1', componentRevisionId: 'comp-1', jobId: 'job-old', quantity: 2, good: 1, failed: 1, inspectedAt: '2026-11-22T00:00:00Z' }],
    checks: [], printers: [], holds: [], jobs: [], plans: [plan],
    agent: { status: 'WAITING_CONFIGURATION', message: 'Nội bộ' },
  };
  const original = React.useState;
  React.useState = (initial) => original(initial === null ? workspace : initial);
  let html;
  try { html = render(ProductionDecisionInbox, { role: 'WORKSHOP_OPERATOR' }); }
  finally { React.useState = original; }
  assert.match(html, /Chưa xếp mẻ/);
  assert.match(html, /Thiếu mẻ in tương thích/);
  assert.doesNotMatch(html, /Đủ từ kho/);
});

test('planning inbox explains rejected-plan suppression and offers explicit revision action only to authorized managers', () => {
  const bom = { id: 'bom-1', kind: 'BOM', code: 'BOM-1', revision: 1, status: 'PUBLISHED', variantId: 'var-1', printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { lines: [{ componentRevisionId: 'comp-1', quantity: 1 }] } };
  const comp = { id: 'comp-1', kind: 'COMPONENT', code: 'COMP-1', revision: 1, status: 'PUBLISHED', variantId: null, printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { name: 'Thân mẫu', unit: 'cụm', routing: 'PRINTED', objectsPerUnit: 1, mirrorRequired: false, technology: 'FDM', material: 'PLA', color: 'Trắng', appearance: 'Mờ' } };
  const rejectedPlan = {
    id: 'plan-rej-1234', revision: 1, status: 'REJECTED', snapshotHash: 'h', proposedBy: 'agent', decisionNote: 'Đổi sang giờ in sáng mai cho an toàn.',
    body: { itemIds: ['item-1'], stocks: [], jobs: [], blockers: [], groupId: null, warnings: [] },
  };
  const workspace = {
    planningSince: '2026-11-19T17:00:00.000Z',
    batchPolicy: { minOrders: 3, maxWaitHours: 24, workerEnabled: true },
    serverTime: '2026-11-23T06:00:00.000Z',
    items: [{ id: 'item-1', orderId: 'ord-1', orderNumber: 'DH-77', variantId: 'var-1', sku: 'SKU-1', quantity: 1, placedAt: '2026-11-21T00:00:00.000Z', orderStatus: 'CONFIRMED', paymentStatus: 'PAID', paymentTiming: 'PREPAID', bomRevisionId: 'bom-1', groupId: null, packedAt: null, dispatchReadyAt: null, stockReserved: false }],
    revisions: [bom, comp],
    variants: [{ id: 'var-1', sku: 'SKU-1', name: 'Art Toy Mẫu' }],
    inventory: [], supplies: [], checks: [], printers: [], holds: [], jobs: [],
    plans: [rejectedPlan],
    agent: { status: 'WAITING_CONFIGURATION', message: 'Nội bộ' },
  };
  const original = React.useState;
  const renderWith = (role) => {
    React.useState = (initial) => original(initial === null ? workspace : initial);
    try { return render(ProductionDecisionInbox, { role }); }
    finally { React.useState = original; }
  };
  const adminHtml = renderWith('ADMIN');
  assert.match(adminHtml, /Phương án trước đã yêu cầu sửa/);
  assert.match(adminHtml, /Đổi sang giờ in sáng mai cho an toàn\./);
  assert.match(adminHtml, /Lập lại phương án · 1 đơn/);
  for (const role of ['WORKSHOP_OPERATOR', 'CUSTOMER']) {
    const restrictedHtml = renderWith(role);
    assert.match(restrictedHtml, /Phương án trước đã yêu cầu sửa/);
    assert.doesNotMatch(restrictedHtml, /Lập lại phương án/);
  }
});

test('payment dialogs expose quick short-transfer presets and 1-click cancel/archive options; orders panel exposes cancel for unpaid orders', () => {
  const payment = {
    id: 'pay-1', paymentNumber: 'PAY-1', orderNumber: 'DH-101', orderStatus: 'PENDING_PAYMENT',
    customerName: 'Khách thử', customerEmail: 'khach@example.test', customerPhone: '0901234567',
    amount: 250000, paymentMethod: 'VIETQR', paymentPurpose: 'FULL_PAYMENT',
    transactionReference: 'FT123', bankName: 'MB', senderAccountName: 'KHACH THU',
    transferredAt: '2026-11-23T17:00:00.000Z', verificationStatus: 'PENDING',
    attachments: [], createdAt: '2026-11-23T16:59:00.000Z',
  };
  const baseDialogProps = {
    selectedReceiptPayment: null, setSelectedReceiptPayment() {},
    rejectingPayment: null, setRejectingPayment() {},
    rejectionReasonInput: 'Khách chuyển khoản thiếu; cần chuyển bổ sung và khai báo lại.',
    setRejectionReasonInput() {},
    selectedOrderDetails: null, setSelectedOrderDetails() {},
    verifyingOrderNum: null, handleVerifyPayment: async () => true,
    handleRejectPayment: async () => {}, canProcessReturns: true,
    updatingReturnOrderNumber: null, handleOrderReturnAction: async () => true,
    actionError: '',
  };
  const reviewHtml = render(AdminDialogs, { ...baseDialogProps, selectedReceiptPayment: payment });
  assert.match(reviewHtml, /Từ chối \/ CK thiếu/);
  assert.match(reviewHtml, /Đã đối chiếu, xác nhận tiền về/);

  const rejectHtml = render(AdminDialogs, { ...baseDialogProps, rejectingPayment: payment });
  assert.match(rejectHtml, /Chuyển khoản thiếu/);
  assert.match(rejectHtml, /Chưa thấy tiền về/);
  assert.match(rejectHtml, /Thông tin chưa khớp/);
  assert.match(rejectHtml, /Giữ đơn chờ thanh toán/);
  assert.match(rejectHtml, /Từ chối &amp; Hủy đơn/);
  assert.match(rejectHtml, /Từ chối, Hủy &amp; Xóa khỏi danh sách/);

  const order = {
    orderNumber: 'DH-101', customerName: 'Khách thử', customerPhone: '0901234567',
    itemsCount: 1, grandTotal: 250000, paymentTiming: 'PREPAID',
    paymentStatus: 'UNPAID', orderStatus: 'PENDING_PAYMENT',
  };
  const baseOrdersProps = {
    role: 'ADMIN',
    list: { data: [order], pagination: { page: 1, pageSize: 25, total: 1, totalPages: 1 }, status: 'ALL', isLoading: false, setFilter() {}, setPage() {} },
    actions: { updatingOrderNumber: null, deletingOrderNumber: null, setSelectedOrderDetails() {}, handleUpdateOrderStatus: async () => true, handleDeleteOrder: async () => true },
    onViewPayments() {}, onViewProduction() {},
  };
  const cancelButton = (html) => html.match(/<button[^>]*aria-label="Hủy đơn [^"]*"[^>]*>/)?.[0];
  const openUnpaidHtml = render(OrdersPanel, baseOrdersProps);
  assert(cancelButton(openUnpaidHtml));
  assert.doesNotMatch(cancelButton(openUnpaidHtml), /\sdisabled(?:=|\s|>)/);

  const declaredPendingHtml = render(OrdersPanel, {
    ...baseOrdersProps,
    list: { ...baseOrdersProps.list, data: [{ ...order, payment: { amount: 250000, verificationStatus: 'PENDING', transferredAt: '2026-11-23T17:00:00.000Z' } }] },
  });
  assert.match(cancelButton(declaredPendingHtml), /\sdisabled(?:=|\s|>)/);
  assert.match(declaredPendingHtml, /Bấm Kiểm tra thanh toán để đối chiếu hoặc từ chối &amp; xóa đơn/);

  const rejectedPaymentHtml = render(OrdersPanel, {
    ...baseOrdersProps,
    list: { ...baseOrdersProps.list, data: [{ ...order, payment: { amount: 250000, verificationStatus: 'REJECTED', transferredAt: '2026-11-23T17:00:00.000Z' } }] },
  });
  assert.doesNotMatch(cancelButton(rejectedPaymentHtml), /\sdisabled(?:=|\s|>)/);
});

test('custom production file download link matches assigned-step eligibility for WORKSHOP_OPERATOR and blocks CUSTOMER/packer', () => {
  const baseItem = {
    id: 'item-1',
    orderId: 'order-1',
    orderNumber: 'DH-501',
    quantity: 2,
    materialId: 'mat-1',
    materialCode: 'PLA_BASIC',
    technology: 'FDM',
    color: 'Đen',
    fileId: 'file-custom-1',
    fileHash: 'a'.repeat(64),
    fileReady: true,
    reviewerId: 'reviewer-1',
    assignedPackerId: 'packer-1',
    packedAt: null,
    readyAt: null,
    orderStatus: 'CONFIRMED',
    paymentStatus: 'PAID',
    length: 50,
    width: 40,
    height: 30,
  };
  const activeBatch = {
    id: 'batch-1',
    itemId: 'item-1',
    printerId: 'printer-1',
    holdId: 'hold-1',
    status: 'QUEUED',
    quantity: 2,
    good: 0,
    failed: 0,
    startAt: '2026-11-24T10:00:00.000Z',
    finishAt: '2026-11-24T12:00:00.000Z',
    actualStartAt: null,
    actualFinishAt: null,
    profileId: 'profile-1',
    evidenceCode: 'EV-01',
    assignedOperatorId: 'an-id',
    assignedQcId: 'binh-id',
    readyToProduce: true,
  };
  const renderPanel = (role, userId, itemOverrides = {}, batches = [activeBatch]) => render(CustomProductionPanel, {
    data: { items: [{ ...baseItem, ...itemOverrides }], batches },
    profiles: [],
    role,
    userId,
    send: async () => true,
    busy: false,
  });

  // Nhân viên chạy máy (An) được tải tệp khi đơn PAID + CONFIRMED/IN_PRODUCTION và mẻ ở QUEUED/PRINTING/POST_PROCESSING.
  for (const orderStatus of ['CONFIRMED', 'IN_PRODUCTION']) {
    assert.equal(canOperatorDownloadCustomFile({ ...baseItem, orderStatus }, [activeBatch], 'an-id'), true);
    assert.match(renderPanel('WORKSHOP_OPERATOR', 'an-id', { orderStatus }, [activeBatch]), /href="\/api\/print-files\/file-custom-1"/);
  }

  // Nhân viên QC (Bình) chỉ được tải khi mẻ ở QC_PENDING, không được tải khi mẻ còn QUEUED.
  assert.equal(canOperatorDownloadCustomFile(baseItem, [activeBatch], 'binh-id'), false);
  const qcBatch = { ...activeBatch, status: 'QC_PENDING' };
  assert.equal(canOperatorDownloadCustomFile(baseItem, [qcBatch], 'binh-id'), true);
  assert.equal(canOperatorDownloadCustomFile(baseItem, [qcBatch], 'an-id'), false);

  // Nhân viên đóng gói, nhân viên không được giao, hoặc reviewer cũ sau chuyển đơn KHÔNG được tải tệp 3D.
  for (const deniedUser of ['packer-1', 'cuong-id', 'reviewer-1']) {
    assert.equal(canOperatorDownloadCustomFile(baseItem, [activeBatch], deniedUser), false);
    assert.doesNotMatch(renderPanel('WORKSHOP_OPERATOR', deniedUser, {}, [activeBatch]), /href="\/api\/print-files\/file-custom-1"/);
  }

  // Mẻ đã hủy hoặc đơn chưa PAID / đã READY_TO_SHIP -> ẩn link tải.
  const cancelledBatch = { ...activeBatch, status: 'CANCELLED' };
  assert.equal(canOperatorDownloadCustomFile(baseItem, [cancelledBatch], 'an-id'), false);
  assert.equal(canOperatorDownloadCustomFile({ ...baseItem, orderStatus: 'READY_TO_SHIP' }, [activeBatch], 'an-id'), false);
  assert.equal(canOperatorDownloadCustomFile({ ...baseItem, paymentStatus: 'UNPAID' }, [activeBatch], 'an-id'), false);

  // CUSTOMER không được vào khu vực đơn in theo tệp của xưởng.
  const customerHtml = renderPanel('CUSTOMER', 'cust-1', {}, [activeBatch]);
  assert.match(customerHtml, /Chỉ quản trị viên hoặc nhân viên vận hành xưởng/);
  assert.doesNotMatch(customerHtml, /href="\/api\/print-files\/file-custom-1"/);
});

test('MyTasksWorkspace renders empty state, assigned steps, and Sẵn sàng sản xuất only when readyToProduce is true', () => {
  const emptyProd = {
    planningSince: null,
    serverTime: '2026-11-30T00:00:00.000Z',
    items: [],
    revisions: [],
    variants: [],
    inventory: [],
    checks: [],
    printers: [],
    supplies: [],
    holds: [],
    jobs: [],
    plans: [],
    custom: { items: [], batches: [] },
    agent: { status: 'DISABLED', message: '' },
  };
  const emptyReqs = { requests: [], materials: [], reviewers: [], pagination: { page: 1, pageSize: 25, total: 0, totalPages: 1 } };
  const emptyHtml = render(MyTasksWorkspace, { userId: 'an-id', initialProduction: emptyProd, initialRequests: emptyReqs });
  assert.match(emptyHtml, /Việc của tôi/);
  assert.match(emptyHtml, /Bạn chưa có việc được giao\./);

  const job = {
    id: 'job-ready-1',
    number: 'JOB-1',
    printerId: 'p1',
    holdId: 'h1',
    status: 'QUEUED',
    startAt: '2026-11-30T08:00:00.000Z',
    finishAt: '2026-11-30T09:00:00.000Z',
    actualStartAt: null,
    actualFinishAt: null,
    assignedOperatorId: 'an-id',
    assignedQcId: 'binh-id',
    readyToProduce: true,
    check: { id: 'c1', code: 'C1', profileRevisionId: 'prof', members: [], durationMinutes: 60, preparationMinutes: 10, finishingMinutes: 10, materialQuantity: 10, resourcesConfirmed: true, evidenceCode: 'E1', verifiedBy: 'admin', revoked: false },
    supplies: [{ id: 's1', itemId: 'it1', componentRevisionId: null, jobId: 'job-ready-1', quantity: 1, good: 0, failed: 0, inspectedAt: null }],
  };
  const assignedHtml = render(MyTasksWorkspace, {
    userId: 'an-id',
    initialProduction: { ...emptyProd, printers: [{ id: 'p1', code: 'A1', name: 'Bambu A1', technology: 'FDM', status: 'AVAILABLE' }], jobs: [job] },
    initialRequests: emptyReqs,
  });
  assert.match(assignedHtml, /Chạy máy in · Catalogue/);
  assert.match(assignedHtml, /Sẵn sàng sản xuất/);
  assert.match(assignedHtml, />Bắt đầu in</);
  assert.doesNotMatch(assignedHtml, /Hủy mẻ chưa chạy/);

  // Nhân viên được giao kiểm tra (QC) sớm khi mẻ vẫn đang QUEUED vẫn thấy ngay việc trong Việc của tôi.
  const earlyQcHtml = render(MyTasksWorkspace, {
    userId: 'binh-id',
    initialProduction: { ...emptyProd, printers: [{ id: 'p1', code: 'A1', name: 'Bambu A1', technology: 'FDM', status: 'AVAILABLE' }], jobs: [{ ...job, assignedOperatorId: null, assignedQcId: 'binh-id' }] },
    initialRequests: emptyReqs,
  });
  assert.match(earlyQcHtml, /Kiểm tra chất lượng · QC \(1\)/);
  assert.match(earlyQcHtml, /Đã giao kiểm tra cho bạn · chờ in xong để kiểm tra/);

  // Khi readyToProduce=false thì không hiển thị nhãn "Sẵn sàng sản xuất".
  const notReadyJobHtml = render(JobCard, { job: { ...job, readyToProduce: false }, data: emptyProd, send: async () => true, busy: false, canOperate: true, canInspect: false, canCancel: false });
  assert.doesNotMatch(notReadyJobHtml, /Sẵn sàng sản xuất/);

  // AssignWorkDialog có tiêu đề "Giao việc cho nhân viên" và nút "Nhận lại xử lý" khi đang giao.
  const dialogHtml = render(AssignWorkDialog, {
    taskLabel: 'Mẻ #job-re',
    stepLabel: 'Chạy máy in',
    currentAssigneeId: 'an-id',
    operators: [{ id: 'an-id', name: 'Nguyễn Văn An' }],
    busy: false,
    onClose() {},
    onSubmit: async () => true,
  });
  assert.match(dialogHtml, /Giao việc cho nhân viên/);
  assert.match(dialogHtml, /Nhận lại xử lý/);
});


test('customer progress distinguishes unpaid, reported transfer, rejected transfer, mixed items, IN_STOCK, historical and terminal states', () => {
  const { CustomerOrderProgress } = require('../../src/components/common/CustomerOrderProgress.tsx');
  // 1. Chờ thanh toán (chưa báo chuyển khoản)
  const pending = render(CustomerOrderProgress, { order: { orderStatus: 'PENDING_PAYMENT', paymentStatus: 'UNPAID', production: [] } });
  assert.match(pending, /Hiện tại: Chờ thanh toán/);
  assert.match(pending, /Bước 1\/7/);
  assert.match(pending, /Sau khi chuyển khoản VietQR/);

  // 2. Khách đã báo chuyển khoản nhưng ADMIN chưa xác nhận -> vẫn ở bước Chờ thanh toán và nêu rõ chưa xác nhận tiền về
  const declared = render(CustomerOrderProgress, {
    order: {
      orderStatus: 'PENDING_PAYMENT',
      paymentStatus: 'UNPAID',
      production: [],
      payment: { verificationStatus: 'PENDING', transferredAt: '2026-11-30T05:00:00.000Z' },
    },
  });
  assert.match(declared, /Hiện tại: Chờ thanh toán/);
  assert.match(declared, /Bạn đã báo chuyển khoản/);
  assert.match(declared, /chủ shop đối soát sao kê và xác nhận tiền về/);

  // 3. Khai báo bị từ chối
  const rejected = render(CustomerOrderProgress, {
    order: {
      orderStatus: 'PENDING_PAYMENT',
      paymentStatus: 'UNPAID',
      production: [],
      payment: { verificationStatus: 'REJECTED' },
    },
  });
  assert.match(rejected, /Hiện tại: Chờ thanh toán/);
  assert.match(rejected, /cần kiểm tra lại hoặc chuyển bổ sung/);

  // 4. Đơn IN_STOCK bỏ qua in -> nhảy thẳng sang Kiểm tra / đóng gói
  const packing = render(CustomerOrderProgress, {
    order: { orderStatus: 'CONFIRMED', paymentStatus: 'PAID', production: [{ itemName: 'Hàng có sẵn', quantity: 1, status: 'WAITING_PACKING' }] },
  });
  assert.match(packing, /Hiện tại: Kiểm tra \/ đóng gói/);
  assert.match(packing, /không cần chờ in/);
  assert.match(packing, /aria-current="step"/);

  // 5. Đơn nhiều món hỗn hợp (1 món sẵn đóng gói, 1 món còn đang in) -> KHÔNG nhảy sang Kiểm tra / đóng gói hay Sẵn sàng giao
  const mixed = render(CustomerOrderProgress, {
    order: {
      orderStatus: 'IN_PRODUCTION',
      paymentStatus: 'PAID',
      production: [
        { itemName: 'Hàng có sẵn', quantity: 1, status: 'READY_FOR_DISPATCH' },
        { itemName: 'Mô hình đang in', quantity: 1, status: 'IN_PROGRESS' },
      ],
    },
  });
  assert.match(mixed, /Hiện tại: Chuẩn bị \/ in/);
  assert.match(mixed, /vẫn đang chế tác các món còn lại/);

  // 6. Đơn lịch sử không có dữ liệu production chi tiết -> hiển thị đúng theo orderStatus
  for (const [status, expected] of [
    ['CONFIRMED', /Hiện tại: Đã xác nhận/],
    ['IN_PRODUCTION', /Hiện tại: Chuẩn bị \/ in/],
    ['READY_TO_SHIP', /Hiện tại: Sẵn sàng giao/],
    ['SHIPPED', /Hiện tại: Đang giao/],
    ['COMPLETED', /Hiện tại: Đã giao/],
  ]) {
    const html = render(CustomerOrderProgress, { order: { orderStatus: status, paymentStatus: 'PAID' } });
    assert.match(html, expected);
  }

  // 7. Đơn đã hủy không hiện bước hiện tại gây hiểu lầm
  const cancelled = render(CustomerOrderProgress, { order: { orderStatus: 'CANCELLED', paymentStatus: 'UNPAID', production: [] } });
  assert.match(cancelled, /Đơn đã hủy/);
  assert.doesNotMatch(cancelled, /aria-current="step"/);

  // 8. Đơn COD lịch sử đã xác nhận nhưng chưa thu tiền không được báo sai là "đã xác nhận thanh toán"
  const legacyCodConfirmed = render(CustomerOrderProgress, {
    order: { orderStatus: 'CONFIRMED', paymentStatus: 'UNPAID', production: [] },
  });
  assert.match(legacyCodConfirmed, /Hiện tại: Đã xác nhận/);
  assert.match(legacyCodConfirmed, /Bước 2\/7/);
  assert.match(legacyCodConfirmed, /Shop đã xác nhận đơn và đang chuẩn bị hàng hoặc sắp lịch in\./);
  assert.doesNotMatch(legacyCodConfirmed, /xác nhận thanh toán/i);
  assert.doesNotMatch(legacyCodConfirmed, /justify-between/);
});

test('PrintQuoteForm unitPrice accepts positive integer VND amounts including 120000', () => {
  const { PrintQuoteForm } = require('../../src/components/print-requests/PrintQuoteForm.tsx');
  const html = render(PrintQuoteForm, {
    request: {
      id: 'req-q1',
      number: 'YC-101',
      revision: 1,
      status: 'UNDER_REVIEW',
      assignedReviewerId: null,
      itemId: 'item-1',
      quantity: 2,
      requested: { material: 'PLA', color: 'Trắng', purpose: 'Trưng bày', technology: 'FDM' },
      note: '',
      rightsAccepted: true,
      contact: { name: 'Khách', phone: '0901234567', address: '123 Demo' },
      file: {
        id: 'file-1',
        originalFilename: 'model.stl',
        scanStatus: 'CLEAN',
        analysisStatus: 'COMPLETE',
        bytes: 1024,
        analysis: { bboxMm: { w: 60, d: 45, h: 35 }, triangleCount: 500, flags: [] },
      },
      issue: null,
      quotes: [],
    },
    materials: [{ id: 'mat-1', name: 'PLA Trắng' }],
    send: async () => true,
    busy: false,
  });
  const unitPriceInput = html.match(/<input[^>]*name="unitPrice"[^>]*>/)?.[0] ?? '';
  assert.ok(unitPriceInput, 'unitPrice input must render');
  assert.match(unitPriceInput, /\bmin="1"/);
  assert.match(unitPriceInput, /\bstep="1"/);
  assert.doesNotMatch(unitPriceInput, /\bstep="1000"/);
});

test('MyTasksWorkspace paginates assigned review requests, prevents duplicates/mixing and preserves production tasks', () => {
  const { sanitizeAssignedRequests } = require('../../src/components/admin/my-tasks/useMyTasks.ts');
  const makeReq = (id, number, assignee, overrides = {}) => ({
    id,
    number,
    revision: 1,
    status: 'UNDER_REVIEW',
    assignedReviewerId: assignee,
    itemId: `item-${id}`,
    quantity: 1,
    requested: { material: 'PLA', color: 'Trắng', purpose: 'Demo', technology: 'FDM' },
    note: '',
    rightsAccepted: true,
    contact: { name: '', phone: '', address: '' },
    file: null,
    issue: null,
    quotes: [],
    technicalFlag: false,
    technicalFindings: null,
    ...overrides,
  });

  // Lọc bỏ phiếu trùng id và phiếu của nhân viên khác.
  const sanitized = sanitizeAssignedRequests([
    makeReq('r1', 'YC-01', 'an-id'),
    makeReq('r1', 'YC-01', 'an-id'),
    makeReq('r-other', 'YC-OTHER', 'binh-id'),
    makeReq('r2', 'YC-02', 'an-id'),
  ], 'an-id');
  assert.deepEqual(sanitized.map((r) => r.id), ['r1', 'r2']);

  const emptyProd = {
    planningSince: null,
    serverTime: '2026-11-30T00:00:00.000Z',
    items: [],
    revisions: [],
    variants: [],
    inventory: [],
    checks: [],
    printers: [{ id: 'p1', code: 'A1', name: 'Bambu A1', technology: 'FDM', status: 'AVAILABLE' }],
    supplies: [],
    holds: [],
    jobs: [{
      id: 'job-1', number: 'JOB-1', printerId: 'p1', holdId: 'h1', status: 'QUEUED',
      startAt: '2026-11-30T08:00:00.000Z', finishAt: '2026-11-30T09:00:00.000Z',
      actualStartAt: null, actualFinishAt: null, assignedOperatorId: 'an-id', assignedQcId: null,
      readyToProduce: true,
      check: { id: 'c1', code: 'C1', profileRevisionId: 'prof', members: [], durationMinutes: 60, preparationMinutes: 10, finishingMinutes: 10, materialQuantity: 10, resourcesConfirmed: true, evidenceCode: 'E1', verifiedBy: 'admin', revoked: false },
      supplies: [{ id: 's1', itemId: 'it1', componentRevisionId: null, jobId: 'job-1', quantity: 1, good: 0, failed: 0, inspectedAt: null }],
    }],
    plans: [],
    custom: { items: [], batches: [] },
    agent: { status: 'DISABLED', message: '' },
  };

  // Trang 1/2 với tổng 26 phiếu: hiện phân trang Trang 1 / 2 · 26 kết quả và vẫn giữ nguyên mẻ in được giao.
  const page1Html = render(MyTasksWorkspace, {
    userId: 'an-id',
    initialProduction: emptyProd,
    initialRequests: {
      requests: [makeReq('r26', 'YC-26', 'an-id'), makeReq('r-binh', 'YC-BINH', 'binh-id')],
      materials: [],
      reviewers: [],
      pagination: { page: 1, pageSize: 25, total: 26, totalPages: 2 },
    },
  });
  assert.match(page1Html, /Thẩm định tệp kỹ thuật \(26\)/);
  assert.match(page1Html, /Trang 1 \/ 2 · 26 kết quả/);
  assert.match(page1Html, /YC-26/);
  assert.doesNotMatch(page1Html, /YC-BINH/);
  assert.match(page1Html, /Chạy máy in · Catalogue \(1\)/);

  // Trang 2/2 hiển thị phiếu thứ 26.
  const page2Html = render(MyTasksWorkspace, {
    userId: 'an-id',
    initialProduction: emptyProd,
    initialRequests: {
      requests: [makeReq('r01', 'YC-01', 'an-id')],
      materials: [],
      reviewers: [],
      pagination: { page: 2, pageSize: 25, total: 26, totalPages: 2 },
    },
  });
  assert.match(page2Html, /Trang 2 \/ 2 · 26 kết quả/);
  assert.match(page2Html, /YC-01/);
  assert.match(page2Html, /Chạy máy in · Catalogue \(1\)/);
});

test('AssignedRequestCard initializes warning/findings, preserves unsaved edits on refresh, clears when unchecked, and isolates switching requests', async () => {
  const { AssignedRequestCard } = require('../../src/components/admin/my-tasks/AssignedRequestCard.tsx');
  const flaggedReq = {
    id: 'req-flag',
    number: 'YC-FLAG',
    revision: 1,
    status: 'UNDER_REVIEW',
    assignedReviewerId: 'an-id',
    itemId: 'item-flag',
    quantity: 1,
    requested: { material: 'PLA', color: 'Trắng', purpose: 'Demo', technology: 'FDM' },
    note: '',
    rightsAccepted: true,
    contact: { name: '', phone: '', address: '' },
    file: null,
    issue: null,
    quotes: [],
    technicalFlag: true,
    technicalFindings: 'Thành mỏng 0.4mm',
  };
  const cleanReq = {
    ...flaggedReq,
    id: 'req-clean',
    number: 'YC-CLEAN',
    technicalFlag: false,
    technicalFindings: null,
  };

  // Kiểm tra SSR: phiếu có cảnh báo được tick sẵn checkbox và điền sẵn ghi chú.
  const flaggedHtml = render(AssignedRequestCard, { request: flaggedReq, busy: false, onSendRequest: async () => true });
  assert.match(flaggedHtml, /<input type="checkbox" checked=""\/>/);
  assert.match(flaggedHtml, /Thành mỏng 0\.4mm/);

  // Kiểm tra luồng state thực tế qua các lần render/sự kiện:
  const originalUseState = React.useState;
  const slots = [];
  let cursor = 0;
  React.useState = (initial) => {
    const i = cursor++;
    if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
    return [slots[i], (val) => { slots[i] = typeof val === 'function' ? val(slots[i]) : val; }];
  };
  const sent = [];
  let currentProps = {
    request: flaggedReq,
    busy: false,
    onSendRequest: async (input) => { sent.push(input); return true; },
  };
  const draw = () => { cursor = 0; return AssignedRequestCard(currentProps); };

  try {
    // 1. Khởi tạo từ dữ liệu phiếu có cảnh báo -> checked=true, text='Thành mỏng 0.4mm'
    let tree = draw();
    const textarea1 = find(tree, (n) => n.type === 'textarea');
    const checkbox1 = find(tree, (n) => n.type === 'input' && n.props.type === 'checkbox');
    assert.equal(textarea1.props.value, 'Thành mỏng 0.4mm');
    assert.equal(checkbox1.props.checked, true);

    // 2. Chỉ sửa nội dung text -> cảnh báo vẫn giữ true
    textarea1.props.onChange({ target: { value: 'Thành mỏng 0.4mm, cần tăng 2 tường' } });
    tree = draw();
    assert.equal(find(tree, (n) => n.type === 'textarea').props.value, 'Thành mỏng 0.4mm, cần tăng 2 tường');
    assert.equal(find(tree, (n) => n.type === 'input' && n.props.type === 'checkbox').props.checked, true);

    // 3. Reload dữ liệu mới từ server trong lúc có sửa chưa lưu -> KHÔNG ghi đè bản nháp đang gõ
    currentProps = { ...currentProps, request: { ...flaggedReq, technicalFindings: 'Nội dung server mới' } };
    tree = draw();
    assert.equal(find(tree, (n) => n.type === 'textarea').props.value, 'Thành mỏng 0.4mm, cần tăng 2 tường');
    assert.equal(find(tree, (n) => n.type === 'input' && n.props.type === 'checkbox').props.checked, true);

    // 4. Lưu khi chỉ sửa text -> gửi flagProblem=true
    const form1 = find(tree, (n) => n.type === 'form');
    await form1.props.onSubmit({ preventDefault() {} });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].findings, 'Thành mỏng 0.4mm, cần tăng 2 tường');
    assert.equal(sent[0].flagProblem, true);

    // 5. Bỏ tick cảnh báo rõ ràng và lưu -> gửi flagProblem=false
    tree = draw();
    find(tree, (n) => n.type === 'input' && n.props.type === 'checkbox').props.onChange({ target: { checked: false } });
    tree = draw();
    assert.equal(find(tree, (n) => n.type === 'input' && n.props.type === 'checkbox').props.checked, false);
    await find(tree, (n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.equal(sent.length, 2);
    assert.equal(sent[1].flagProblem, false);

    // 6. Chuyển sang phiếu khác không mang theo dữ liệu phiếu cũ
    currentProps = { ...currentProps, request: { ...flaggedReq, technicalFlag: true, technicalFindings: 'Cảnh báo cũ' } };
    tree = draw();
    find(tree, (n) => n.type === 'textarea').props.onChange({ target: { value: 'Đang sửa dở phiếu cũ' } });
    currentProps = { ...currentProps, request: cleanReq };
    tree = draw();
    assert.equal(find(tree, (n) => n.type === 'textarea').props.value, '');
    assert.equal(find(tree, (n) => n.type === 'input' && n.props.type === 'checkbox').props.checked, false);
  } finally {
    React.useState = originalUseState;
  }
});

test('assigned review form locks edits during a delayed save and retains the draft on failure', async () => {
  const { AssignedRequestCard } = require('../../src/components/admin/my-tasks/AssignedRequestCard.tsx');
  const originalUseState = React.useState;
  let state;
  let complete;
  React.useState = (initial) => {
    if (state === undefined) state = typeof initial === 'function' ? initial() : initial;
    return [state, (value) => { state = typeof value === 'function' ? value(state) : value; }];
  };
  let props = {
    request: {
      id: 'slow-request', number: 'YC-SLOW', revision: 1, quantity: 1,
      requested: { material: 'PLA', color: 'Trắng' },
      technicalFindings: 'Cảnh báo ban đầu', technicalFlag: true,
    },
    busy: false,
    onSendRequest: () => new Promise((resolve) => { complete = resolve; }),
  };
  try {
    let tree = AssignedRequestCard(props);
    find(tree, n => n.type === 'textarea').props.onChange({ target: { value: 'Ghi chú đang lưu' } });
    tree = AssignedRequestCard(props);
    const saving = find(tree, n => n.type === 'form').props.onSubmit({ preventDefault() {} });
    props = { ...props, busy: true };
    tree = AssignedRequestCard(props);
    assert.equal(find(tree, n => n.type === 'textarea').props.disabled, true);
    assert.equal(find(tree, n => n.type === 'input' && n.props.type === 'checkbox').props.disabled, true);
    complete(false);
    await saving;
    props = { ...props, busy: false };
    tree = AssignedRequestCard(props);
    assert.equal(find(tree, n => n.type === 'textarea').props.value, 'Ghi chú đang lưu');
    assert.equal(find(tree, n => n.type === 'textarea').props.disabled, false);
    assert.equal(find(tree, n => n.type === 'input' && n.props.type === 'checkbox').props.checked, true);
  } finally {
    React.useState = originalUseState;
  }
});

test('Vietnam-time scheduling helpers convert UTC timestamps consistently regardless of host timezone', () => {
  const { toVietnamDateTimeInput, parseVietnamDateTimeInput, describePlanningMode } = require('../../src/components/admin/production/production-plan-helpers.ts');
  assert.equal(toVietnamDateTimeInput('2026-11-30T10:00:00.000Z', 10), '2026-11-30T17:10');
  assert.equal(parseVietnamDateTimeInput('2026-11-30T17:10'), '2026-11-30T10:10:00.000Z');
  assert.equal(parseVietnamDateTimeInput('invalid-date'), null);
  assert.equal(describePlanningMode({ status: 'WAITING_CONFIGURATION', message: '' }).label, 'Bộ tối ưu nội bộ của xưởng');
  assert.match(describePlanningMode({ status: 'CONFIGURED', message: '' }).label, /Có hỗ trợ AI đề xuất nháp/);
});

test('planning inbox surfaces stale plan recovery, replaces main planning CTA during review, and shows active running label', () => {
  const bom = { id: 'bom-1', kind: 'BOM', code: 'BOM-1', revision: 1, status: 'PUBLISHED', variantId: 'var-1', printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { lines: [{ componentRevisionId: 'comp-1', quantity: 1 }] } };
  const comp = { id: 'comp-1', kind: 'COMPONENT', code: 'COMP-1', revision: 1, status: 'PUBLISHED', variantId: null, printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { name: 'Thân mẫu', unit: 'cụm', routing: 'PRINTED', objectsPerUnit: 1, mirrorRequired: false, technology: 'FDM', material: 'PLA', color: 'Trắng', appearance: 'Mờ' } };
  const prof = { id: 'prof-1', kind: 'PROFILE', code: 'PROF-1', revision: 1, status: 'PUBLISHED', variantId: null, printerId: 'p1', verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { name: 'A1 PLA Trắng', technology: 'FDM', material: 'PLA', color: 'Trắng', appearance: 'Mờ', processCode: 'FDM-02' } };
  const baseWorkspace = {
    planningSince: '2026-11-19T17:00:00.000Z',
    serverTime: '2026-11-30T08:00:00.000Z',
    items: [{ id: 'item-1', orderId: 'ord-1', orderNumber: 'DH-501', variantId: 'var-1', sku: 'SKU-1', quantity: 1, placedAt: '2026-11-29T00:00:00.000Z', orderStatus: 'CONFIRMED', paymentStatus: 'PAID', paymentTiming: 'PREPAID', bomRevisionId: 'bom-1', groupId: null, packedAt: null, dispatchReadyAt: null, stockReserved: false }],
    revisions: [bom, comp, prof],
    variants: [{ id: 'var-1', sku: 'SKU-1', name: 'Art Toy Mẫu' }],
    inventory: [{ key: 'finished:var-1:bom-1', available: 0, revision: 1 }, { key: 'component:comp-1', available: 0, revision: 1 }],
    supplies: [],
    checks: [{ id: 'chk-1', code: 'CHK-1', profileRevisionId: 'prof-1', members: [{ componentRevisionId: 'comp-1', quantity: 1 }], durationMinutes: 60, preparationMinutes: 10, finishingMinutes: 10, materialQuantity: 30, resourcesConfirmed: true, evidenceCode: 'EV-1', verifiedBy: 'admin', revoked: false }],
    printers: [{ id: 'p1', code: 'A1', name: 'Bambu A1', technology: 'FDM', status: 'AVAILABLE' }],
    holds: [],
    jobs: [],
    plans: [],
    custom: { items: [], batches: [] },
    agent: { status: 'WAITING_CONFIGURATION', message: '' },
  };

  // 1. Khi phương án trước bị STALE -> hiện hướng dẫn rõ và nút chính "Lập lại phương án · 1 đơn"
  const staleHtml = render(ProductionDecisionInbox, {
    role: 'ADMIN',
    workspace: {
      ...baseWorkspace,
      plans: [{ id: 'plan-stale-1', revision: 1, status: 'STALE', snapshotHash: 'h', proposedBy: 'agent', decisionNote: null, body: { itemIds: ['item-1'], stocks: [], jobs: [], blockers: [], groupId: null, warnings: [] } }],
    },
  });
  assert.match(staleHtml, /Phương án trước đã cũ vì dữ liệu xưởng vừa thay đổi/);
  assert.match(staleHtml, /Lập lại phương án · 1 đơn/);
  assert.match(staleHtml, /Bộ tối ưu nội bộ của xưởng/);
  assert.match(staleHtml, /href="\/admin\?tab=ORDERS&amp;order=DH-501"/);
  assert.doesNotMatch(staleHtml, /\b(?:Agent|FIFO)\b/i);
  assert.doesNotMatch(staleHtml, /type="datetime-local"/);

  // 2. Khi đang chạy RUN_AGENT -> hiện trạng thái đang thực thi "Đang lập phương án…"
  const runningHtml = render(ProductionDecisionInbox, {
    role: 'ADMIN',
    workspace: baseWorkspace,
    externalBusy: true,
    inFlightAction: 'RUN_AGENT',
  });
  assert.match(runningHtml, /Đang lập phương án…/);

  // 3. Khi đã có phương án PENDING_APPROVAL -> chỉ còn 1 nút chính đỏ "Duyệt kế hoạch và tạo mẻ in", hiện sẵn máy + vật liệu + giờ bắt đầu/xong
  const reviewHtml = render(ProductionDecisionInbox, {
    role: 'ADMIN',
    workspace: {
      ...baseWorkspace,
      plans: [{
        id: 'plan-ok-1', revision: 1, status: 'PENDING_APPROVAL', snapshotHash: 'h', proposedBy: 'agent', decisionNote: null,
        body: {
          itemIds: ['item-1'], stocks: [], blockers: [], groupId: null, warnings: [],
          jobs: [{ checkId: 'chk-1', printerId: 'p1', startAt: '2026-11-30T09:00:00.000Z', printEndsAt: '2026-11-30T10:00:00.000Z', finishAt: '2026-11-30T10:15:00.000Z', packingAt: '2026-11-30T10:30:00.000Z', allocations: [{ itemId: 'item-1', componentRevisionId: 'comp-1', quantity: 1 }] }],
        },
      }],
    },
  });
  assert.match(reviewHtml, /Bambu A1/);
  assert.match(reviewHtml, /PLA · Trắng/);
  assert.match(reviewHtml, /Duyệt kế hoạch và tạo mẻ in/);
  assert.match(reviewHtml, /Lập lại phương án · 1 đơn/);
  assert.match(reviewHtml, /Chi tiết linh kiện trong mẻ/);
  assert.match(reviewHtml, /Thứ tự hoàn thiện đơn/);
  assert.doesNotMatch(reviewHtml, /type="datetime-local"/);
});

test('ProductionPackingSection separates ready vs waiting items in plain Vietnamese without raw component codes and JobCard explains QC failure', () => {
  const { ProductionPackingSection } = require('../../src/components/admin/production/ProductionPackingSection.tsx');
  const bom = { id: 'bom-1', kind: 'BOM', code: 'BOM-RAW-999', revision: 1, status: 'PUBLISHED', variantId: 'var-1', printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { lines: [{ componentRevisionId: 'comp-1', quantity: 1 }] } };
  const comp = { id: 'comp-1', kind: 'COMPONENT', code: 'COMP-RAW-777', revision: 1, status: 'PUBLISHED', variantId: null, printerId: null, verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { name: 'Thân mô hình', unit: 'cụm', routing: 'PRINTED', objectsPerUnit: 1, mirrorRequired: false, technology: 'FDM', material: 'PLA', color: 'Đen', appearance: 'Mờ' } };
  const prof = { id: 'prof-1', kind: 'PROFILE', code: 'PROF-1', revision: 1, status: 'PUBLISHED', variantId: null, printerId: 'p1', verifiedBy: 'op', verifiedAt: '2026-11-20T00:00:00Z', body: { name: 'A1 PLA Đen', technology: 'FDM', material: 'PLA', color: 'Đen', appearance: 'Mờ', processCode: 'FDM-02' } };
  const readyItem = { id: 'it-ready', orderId: 'o1', orderNumber: 'DH-601', variantId: 'var-1', sku: 'SKU-1', quantity: 1, placedAt: '2026-11-28T00:00:00.000Z', orderStatus: 'IN_PRODUCTION', paymentStatus: 'PAID', paymentTiming: 'PREPAID', bomRevisionId: 'bom-1', groupId: 'g1', packedAt: null, dispatchReadyAt: null, stockReserved: false };
  const waitItem = { id: 'it-wait', orderId: 'o2', orderNumber: 'DH-602', variantId: 'var-1', sku: 'SKU-1', quantity: 1, placedAt: '2026-11-29T00:00:00.000Z', orderStatus: 'IN_PRODUCTION', paymentStatus: 'PAID', paymentTiming: 'PREPAID', bomRevisionId: 'bom-1', groupId: 'g1', packedAt: null, dispatchReadyAt: null, stockReserved: false };
  const workspace = {
    planningSince: '2026-11-20T00:00:00.000Z',
    serverTime: '2026-11-30T08:00:00.000Z',
    items: [readyItem, waitItem],
    revisions: [bom, comp, prof],
    variants: [{ id: 'var-1', sku: 'SKU-1', name: 'Khỉ Kỹ Sư' }],
    inventory: [],
    supplies: [
      { id: 's-ok', itemId: 'it-ready', componentRevisionId: 'comp-1', jobId: 'j-ok', quantity: 1, good: 1, failed: 0, inspectedAt: '2026-11-29T05:00:00.000Z' },
      { id: 's-fail', itemId: 'it-wait', componentRevisionId: 'comp-1', jobId: 'j-fail', quantity: 1, good: 0, failed: 1, inspectedAt: '2026-11-29T06:00:00.000Z' },
    ],
    checks: [],
    printers: [{ id: 'p1', code: 'A1', name: 'Bambu A1', technology: 'FDM', status: 'AVAILABLE' }],
    holds: [],
    jobs: [],
    plans: [],
    operators: [],
    custom: { items: [], batches: [] },
    agent: { status: 'WAITING_CONFIGURATION', message: '' },
  };
  const packHtml = render(ProductionPackingSection, {
    data: workspace,
    packingItems: [readyItem, waitItem],
    packedItems: [],
    operator: true,
    admin: true,
    busy: false,
    send: async () => true,
    onAssignPacking() {},
  });
  assert.match(packHtml, /Sẵn sàng đóng gói ngay — làm theo thứ tự \(1\)/);
  assert.match(packHtml, /Đang chờ đủ hàng đạt kiểm tra \(1\)/);
  assert.match(packHtml, /có bản in lỗi; cần lập phương án in bù ở mục Lập kế hoạch/);
  assert.doesNotMatch(packHtml, /COMP-RAW-777|BOM-RAW-999/);
  // Khi xưởng chưa có nhân viên (operators=[]), không hiện nút giao việc thừa cho chủ xưởng tự thao tác.
  assert.doesNotMatch(packHtml, /Giao nhân viên|Giao trước/);

  const failedJobHtml = render(JobCard, {
    job: {
      id: 'j-fail', number: 'JOB-F', printerId: 'p1', holdId: 'h1', status: 'FAILED',
      startAt: '2026-11-29T04:00:00.000Z', finishAt: '2026-11-29T05:00:00.000Z',
      actualStartAt: '2026-11-29T04:00:00.000Z', actualFinishAt: '2026-11-29T05:00:00.000Z',
      check: { id: 'c1', code: 'C1', profileRevisionId: 'prof-1', members: [], durationMinutes: 60, preparationMinutes: 10, finishingMinutes: 10, materialQuantity: 20, resourcesConfirmed: true, evidenceCode: 'E1', verifiedBy: 'admin', revoked: false },
      supplies: [workspace.supplies[1]],
    },
    data: workspace,
    send: async () => true,
    busy: false,
    operator: true,
  });
  assert.match(failedJobHtml, /PLA · Đen/);
  assert.match(failedJobHtml, /Phần còn thiếu đã tự quay về bước 1\. Xếp lịch in để xếp mẻ in bù/);
});
