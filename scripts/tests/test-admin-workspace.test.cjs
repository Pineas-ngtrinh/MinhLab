const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../lib/register-typescript.cjs');
require.extensions['.tsx'] = require.extensions['.ts'];
const React = require('react');
const {renderToStaticMarkup} = require('react-dom/server');
const workspaceHook = require('../../src/components/admin/useAdminWorkspace.ts');
const {AdminWorkspace} = require('../../src/components/admin/AdminWorkspace.tsx');

function workspace(role, overrides = {}) {
  const list = {data: [], pagination: {page: 1, pageSize: 25, total: 0, totalPages: 1}, search: '', status: 'ALL', isLoading: false, setSearch() {}, setFilter() {}, setPage() {}};
  return {
    user: {id: 'fixture-user', role, fullName: 'Người kiểm thử', email: 'fixture@example.test'},
    isAuthenticated: true, isAuthReady: true,
    activeTab: role === 'ADMIN' ? 'OVERVIEW' : 'MY_TASKS',
    actionSuccessMessage: '', visibleError: '', queueRevision: 0,
    ordersList: list, paymentsList: list,
    setActiveTab() {}, setActionSuccessMessage() {}, setActionErrorMessage() {},
    setSelectedReceiptPayment() {}, setRejectingPayment() {}, setRejectionReasonInput() {},
    setSelectedOrderDetails() {}, loadData() {}, handleLogout() {},
    ...overrides,
  };
}

function renderWorkspace(t, role, menuOpen = false, collapsed = false) {
  t.mock.method(workspaceHook, 'useAdminWorkspace', () => workspace(role));
  const useState = React.useState;
  let slot = 0;
  t.mock.method(React, 'useState', initial => useState(slot++ === 0 ? menuOpen : slot === 2 ? collapsed : initial));
  return renderToStaticMarkup(React.createElement(AdminWorkspace));
}

test('admin navigation keeps desktop and mobile labels on the same management routes', t => {
  const html = renderWorkspace(t, 'ADMIN', true);
  for (const route of ['/admin/san-pham', '/admin/san-xuat', '/admin/khuyen-mai', '/admin/nhan-su']) {
    assert.equal(html.split(`href="${route}"`).length - 1 >= 2, true, route);
  }
  for (const label of ['Sản phẩm &amp; định mức', 'Máy, vật liệu &amp; mẻ in', 'Khuyến mãi vận chuyển', 'Tài khoản &amp; phân quyền']) {
    assert(html.includes(label), label);
  }
  assert.match(html, /aria-controls="mobile-admin-menu"/);
  assert.match(html, /id="mobile-admin-menu"/);
});

test('collapsed sidebar keeps its management link titles', t => {
  const html = renderWorkspace(t, 'ADMIN', false, true);
  assert.match(html, /title="Sản phẩm &amp; định mức"/);
  assert.match(html, /title="Tài khoản &amp; phân quyền"/);
});

test('operator navigation never exposes admin management links', t => {
  const html = renderWorkspace(t, 'WORKSHOP_OPERATOR', true);
  assert.match(html, /Việc của tôi/);
  assert.doesNotMatch(html, /href="\/admin\/(san-pham|san-xuat|khuyen-mai|nhan-su)"/);
});

test('both search inputs update the order query and switch tabs only for a nonempty search', t => {
  const searches = [], tabs = [];
  const state = workspace('ADMIN');
  state.ordersList = {...state.ordersList, setSearch: value => searches.push(value)};
  state.setActiveTab = tab => tabs.push(tab);
  t.mock.method(workspaceHook, 'useAdminWorkspace', () => state);
  t.mock.method(React, 'useState', initial => [initial, () => {}]);

  function elements(node) {
    if (!React.isValidElement(node)) return [];
    return [node, ...React.Children.toArray(node.props.children).flatMap(elements)];
  }
  const inputs = elements(AdminWorkspace()).filter(node => node.type === 'input' && node.props.type === 'search');
  assert.equal(inputs.length, 2);
  for (const input of inputs) {
    input.props.onChange({target: {value: 'ML-FIXTURE'}});
    input.props.onChange({target: {value: ''}});
  }
  assert.deepEqual(searches, ['ML-FIXTURE', '', 'ML-FIXTURE', '']);
  assert.deepEqual(tabs, ['ORDERS', 'ORDERS']);
});
