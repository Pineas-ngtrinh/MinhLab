// Điền dữ liệu kế hoạch vào mẫu HTML của xưởng và mở hộp thoại in.
import type { ProductionPlan, ProductionWorkspace } from '../../../contracts/production';
import { shortOrderNumber } from '../../../lib/format';

const formatDate = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
});

function dateTime(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? formatDate.format(timestamp) : 'Chưa xác định';
}

const STATUSES: Record<string, string> = {
  WAITING_DATA: 'Thiếu dữ liệu', PENDING_APPROVAL: 'Chờ quản lý duyệt', APPROVED: 'Đã phân công',
  REJECTED: 'Đã từ chối', STALE: 'Cần tính lại', SUPERSEDED: 'Đã thay bằng kế hoạch mới',
};

function field(root: ParentNode, name: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(`[data-field="${name}"]`);
  if (!element) throw new Error('Mẫu in thiếu ô dữ liệu. Hãy tải lại trang.');
  return element;
}

// Dùng textContent để tên sản phẩm và ghi chú được in đúng như văn bản.
function fillPlan(doc: Document, plan: ProductionPlan, workspace: ProductionWorkspace, blockerText: (code: string) => string) {
  function appendText(parent: Element, tag: string, value: string | number) {
    const element = doc.createElement(tag);
    element.textContent = String(value);
    parent.append(element);
    return element;
  }
  const { itemIds, stocks, jobs, blockers, warnings } = plan.body;
  const item = (id: string) => workspace.items.find(candidate => candidate.id === id);
  function itemLabel(id: string) {
    const orderItem = item(id);
    if (!orderItem) return 'Mặt hàng';
    const variant = workspace.variants.find(candidate => candidate.id === orderItem.variantId);
    return `Đơn ${shortOrderNumber(orderItem.orderNumber)} · ${variant?.name ?? orderItem.sku} × ${orderItem.quantity}`;
  }
  function componentName(id: string) {
    const revision = workspace.revisions.find(candidate => candidate.id === id);
    return revision?.kind === 'COMPONENT' ? revision.body.name : revision?.code ?? 'Linh kiện';
  }

  // Tổng thời lượng máy chỉ tính phần in của từng mẻ.
  const machineMinutes = jobs.reduce((total, job) => {
    const elapsed = Date.parse(job.printEndsAt ?? job.finishAt) - Date.parse(job.startAt);
    return Number.isFinite(elapsed) && elapsed >= 0 ? total + elapsed / 60_000 : total;
  }, 0);
  doc.title = `Kế hoạch sản xuất ${plan.revision}`;
  const summary = {
    revision: plan.revision, generated: dateTime(new Date().toISOString()), status: STATUSES[plan.status] ?? plan.status,
    orders: new Set(itemIds.map(id => item(id)?.orderId).filter(Boolean)).size,
    items: itemIds.length, jobs: jobs.length, hours: `${(machineMinutes / 60).toFixed(1)} giờ`,
  };
  for (const [name, value] of Object.entries(summary)) field(doc, name).textContent = String(value);
  const orders = field(doc, 'order-list');
  for (const id of itemIds) appendText(orders, 'li', itemLabel(id));
  if (!itemIds.length) appendText(orders, 'li', 'Không có mặt hàng');

  // In phần cấp kho trước, sau đó liệt kê mẻ theo giờ bắt đầu.
  if (stocks.length) {
    field(doc, 'stock-heading').textContent = 'Cấp từ kho trước khi in';
    field(doc, 'no-stock').hidden = true;
    field(doc, 'stock-table').hidden = false;
    const rows = field(doc, 'stock-list');
    for (const stock of stocks) {
      const row = doc.createElement('tr');
      for (const value of [stock.componentRevisionId ? componentName(stock.componentRevisionId) : 'Thành phẩm', stock.quantity, itemLabel(stock.itemId)]) {
        appendText(row, 'td', value);
      }
      rows.append(row);
    }
  }
  field(doc, 'no-jobs').hidden = jobs.length > 0;
  const template = doc.querySelector<HTMLTemplateElement>('#job');
  if (!template) throw new Error('Mẫu in thiếu phần lịch mẻ.');
  const jobList = field(doc, 'job-list');
  for (const [index, job] of [...jobs].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt)).entries()) {
    const run = doc.importNode(template.content, true);
    const printer = workspace.printers.find(p => p.id === job.printerId);
    const check = workspace.checks.find(c => c.id === job.checkId);
    field(run, 'machine').textContent = `Mẻ ${index + 1} · ${printer?.name ?? 'Máy in'}`;
    field(run, 'check').textContent = check?.code ?? 'Chưa xác định';
    const schedule = job.resourceSchedule;
    if (schedule) {
      const times = run.querySelector('dl')!;
      times.hidden = false;
      field(run, 'no-schedule').hidden = true;
      for (const [label, period] of [['Chuẩn bị', schedule.preparation], ['In', schedule.printing],
        ['Dỡ bàn', schedule.unloading], ['Hậu xử lý', schedule.finishing]] as const) {
        const group = doc.createElement('div');
        appendText(group, 'dt', label);
        appendText(group, 'dd', `${dateTime(period.startAt)} – ${dateTime(period.endAt)}`);
        times.append(group);
      }
    }
    const allocations = field(run, 'allocations');
    for (const a of job.allocations) appendText(allocations, 'li', `${itemLabel(a.itemId)} → ${componentName(a.componentRevisionId)} × ${a.quantity}`);
    if (!job.allocations.length) appendText(allocations, 'li', 'Chưa có phân bổ');
    jobList.append(run);
  }
  for (const [name, messages] of [
    ['blockers', blockers.map(blockerText)],
    ['warnings', warnings.map(code => code.startsWith('NO_DUE_DATE:') ? 'Chưa có ngày giao đã xác nhận; kế hoạch ưu tiên đơn đặt trước.' : code)],
  ] as const) {
    const section = field(doc, name);
    section.hidden = messages.length === 0;
    for (const message of messages) appendText(section.querySelector('ul')!, 'li', message);
  }
}

export async function printProductionPlan(plan: ProductionPlan, workspace: ProductionWorkspace, blockerText: (code: string) => string) {
  // Mở ngay từ lần bấm của người dùng để trình duyệt cho phép cửa sổ in.
  const popup = window.open('', '_blank', 'width=1000,height=760');
  if (!popup) throw new Error('Trình duyệt đã chặn cửa sổ in. Hãy cho phép cửa sổ bật lên của website rồi thử lại.');
  try {
    const response = await fetch('/print/production-plan/plan.html');
    if (!response.ok) throw new Error('Không tải được mẫu in. Hãy thử lại.');
    const template = new DOMParser().parseFromString(await response.text(), 'text/html');
    fillPlan(template, plan, workspace, blockerText);
    if (popup.closed) return;
    const doc = popup.document;
    const page = doc.importNode(template.documentElement, true);
    const stylesheet = page.querySelector('link')!;
    const ready = new Promise<void>((resolve, reject) => {
      stylesheet.onload = () => resolve();
      stylesheet.onerror = () => reject(new Error('Không tải được kiểu trình bày bản in. Hãy thử lại.'));
    });
    if (!doc.doctype) doc.insertBefore(doc.implementation.createDocumentType('html', '', ''), doc.documentElement);
    doc.replaceChild(page, doc.documentElement);
    page.querySelector('button')!.onclick = () => popup.print();
    await ready;
    if (!popup.closed) {
      popup.focus();
      popup.print();
    }
  } catch (error) {
    popup.close();
    throw error;
  }
}
