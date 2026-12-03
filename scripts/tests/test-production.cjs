// Kiểm thử luồng HTTP và PostgreSQL trên dữ liệu cô lập.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { Pool } = require('pg');
const root = path.resolve(__dirname, '../..');
if (process.env.MINHLAB_ENV_FROM_PROCESS !== 'true') require('@next/env').loadEnvConfig(root);
const { resolveProductionTestTarget } = require('../lib/production-test-target.cjs');

async function main() {
  const { sourceUrl, appUrl } = resolveProductionTestTarget(process.env);
  let runtimePrivilegesTested = false;
  const databaseName = `minhlab_audit_test_${Date.now()}`;
  sourceUrl.pathname = '/postgres';
  const control = new Pool({ connectionString: sourceUrl.toString() });
  let created = false;
  let pool;
  const results = [];
  async function check(name, action) {
    const started = Date.now();
    try { await action(); results.push({ name, passed: true, durationMs: Date.now()-started }); process.stdout.write(`PASS ${name}\n`); }
    catch (error) { results.push({ name, passed: false, error: error.message }); throw error; }
  }
  try {
    await control.query(`CREATE DATABASE "${databaseName}"`); created = true;
    sourceUrl.pathname = `/${databaseName}`;
    appUrl.pathname = `/${databaseName}`;
    process.env.DATABASE_URL = appUrl.toString();
    process.env.MIGRATION_DATABASE_URL = sourceUrl.toString();
    process.env.NODE_ENV = 'production';
    process.env.MINHLAB_MANUAL_VIETQR_ENABLED='true';
    process.env.MINHLAB_VIETQR_BANK_BIN='970422';process.env.MINHLAB_VIETQR_BANK_NAME='Fixture bank';
    process.env.MINHLAB_VIETQR_ACCOUNT_NUMBER='0000000000';process.env.MINHLAB_VIETQR_ACCOUNT_NAME='ISOLATED TEST ONLY';
    process.env.MINHLAB_ADMIN_EMAIL = '';
    process.env.MINHLAB_ADMIN_PASSWORD = '';
    process.env.RESEND_API_KEY = '';
    process.env.MINHLAB_REQUIRE_EMAIL_VERIFICATION = 'false';
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3100';
    for (const script of ['scripts/database/db-migrate.cjs','scripts/database/db-seed-catalog.cjs']) {
      const result = spawnSync(process.execPath,[script],{cwd:root,env:process.env,encoding:'utf8'});
      assert.equal(result.status,0,result.stderr);
    }
    pool = new Pool({ connectionString: sourceUrl.toString() });
    await check('migrations are idempotent and tracked by checksum',async()=>{
      const replay=spawnSync(process.execPath,['scripts/database/db-migrate.cjs'],{cwd:root,env:process.env,encoding:'utf8'});
      assert.equal(replay.status,0,replay.stderr);assert.equal(Number((await pool.query('SELECT count(*) FROM schema_migrations')).rows[0].count),fs.readdirSync(path.join(root,'database/migrations')).filter(file=>file.endsWith('.sql')).length);
    });
    await require('../lib/test-migration-upgrade.cjs')({check,control,databaseName,root});
    await check('Telegram worker recovers expired leases without a sixth delivery attempt',async()=>{
      const recovery=spawnSync(process.execPath,['--test','scripts/tests/test-telegram-deliver.test.cjs'],{
        cwd:root,env:{...process.env,MINHLAB_TEST_DATABASE_URL:sourceUrl.toString()},encoding:'utf8',
      });
      assert.equal(recovery.status,0,`${recovery.stdout}\n${recovery.stderr}`);
    });
    if(appUrl.username === 'minhlab_app') {
      // Exercise the same privilege policy used by db:grant-runtime during deployment.
      await require('../lib/grant-runtime.cjs').grantRuntimePrivileges(pool);
      runtimePrivilegesTested=true;
      await check('runtime DB role has narrow attachment pointer permission and cannot delete orders',async()=>{
        const privileges=(await pool.query("SELECT r.rolsuper,has_table_privilege('minhlab_app','orders','DELETE') AS can_delete,has_table_privilege('minhlab_app','attachments','UPDATE') AS can_update_attachments,has_column_privilege('minhlab_app','attachments','is_current','UPDATE') AS can_update_current FROM pg_roles r WHERE r.rolname='minhlab_app'")).rows[0];assert.equal(privileges.rolsuper,false);assert.equal(privileges.can_delete,false);assert.equal(privileges.can_update_attachments,false);assert.equal(privileges.can_update_current,true);
      });
    }
    await check('runtime role can create, confirm and remove Telegram linking challenges using deployment grants',async()=>{
      const rights=(await pool.query(`SELECT
        has_table_privilege('minhlab_app','telegram_link_requests','SELECT') AS can_read,
        has_table_privilege('minhlab_app','telegram_link_requests','INSERT') AS can_insert,
        has_table_privilege('minhlab_app','telegram_link_requests','UPDATE') AS can_update,
        has_table_privilege('minhlab_app','telegram_link_requests','DELETE') AS can_delete`)).rows[0];
      assert.deepEqual(rights,{can_read:true,can_insert:true,can_update:true,can_delete:true});
    });
    require('../lib/register-typescript.cjs');
    const { NextRequest } = require('next/server');
    const routes = {
      catalog: require('../../app/api/catalog/route.ts'),
      visitors: require('../../app/api/visitor-presence/route.ts'),
      addresses: require('../../app/api/customer/addresses/route.ts'),
      profile: require('../../app/api/customer/profile/route.ts'),
      workshop: require('../../app/api/workshop/orders/route.ts'),
      production: require('../../app/api/workshop/production/route.ts'),
      printRequests: require('../../app/api/print-requests/route.ts'),
      shippingPromotion: require('../../app/api/shipping-promotion/route.ts'),
      paymentOptions: require('../../app/api/payments/options/route.ts'),
      products: require('../../app/api/admin/products/route.ts'), product: require('../../app/api/admin/products/[id]/route.ts'),
      catalogCategories: require('../../app/api/admin/catalog/categories/route.ts'),
      catalogCategory: require('../../app/api/admin/catalog/categories/[id]/route.ts'),
      team: require('../../app/api/admin/team/workshop-operators/route.ts'),
      teamAccounts: require('../../app/api/admin/team/accounts/route.ts'),
      overview: require('../../app/api/admin/overview/route.ts'),
      returnRequest: require('../../app/api/orders/[orderNumber]/return-request/route.ts'),
      returnAction: require('../../app/api/admin/orders/[orderNumber]/return-request/route.ts'),
      register: require('../../app/api/auth/register/route.ts'), login: require('../../app/api/auth/login/route.ts'),
      logout: require('../../app/api/auth/logout/route.ts'), session: require('../../app/api/auth/session/route.ts'),
      telegramLink: require('../../app/api/auth/telegram-link/route.ts'),
      orders: require('../../app/api/orders/route.ts'), detail: require('../../app/api/orders/[orderNumber]/route.ts'),
      orderFeedback: require('../../app/api/orders/[orderNumber]/feedback/route.ts'),
      customer: require('../../app/api/customer/orders/route.ts'), admin: require('../../app/api/admin/orders/route.ts'), payments: require('../../app/api/admin/payments/route.ts'),
      verify: require('../../app/api/admin/payments/verify/route.ts'), reject: require('../../app/api/admin/payments/reject/route.ts'),
      verifyEmail: require('../../app/api/auth/verify-email/route.ts'),
      verificationRequest: require('../../app/api/auth/verification/route.ts'),
      resetRequest: require('../../app/api/auth/password-reset/route.ts'), resetConfirm: require('../../app/api/auth/password-reset/confirm/route.ts'),
      declare: require('../../app/api/payments/declare/route.ts'),
      paymentProofUpload: require('../../app/api/orders/[orderNumber]/payment-proof/route.ts'),
      paymentProofDownload: require('../../app/api/admin/payments/[paymentId]/proof/[assetId]/route.ts'),
    };
    async function call(route, method='GET', body, cookie='', url='http://localhost:3100/api/test', params, headers={}) {
      const request = new NextRequest(url, { method, headers:{ 'Content-Type':'application/json',Cookie:cookie,...headers }, ...(body===undefined?{}:{body:JSON.stringify(body)}) });
      const response = await routes[route][method](request, params && {params});
      return { status:response.status, body:await response.json(), cookie:response.headers.get('set-cookie')?.split(';')[0] };
    }
    // Mở bản khai qua API như màn hình quản trị rồi gửi đúng dữ liệu đã xem.
    async function paymentReview(orderNumber, cookie) {
      const url = new URL('http://localhost:3100/api/admin/payments');
      url.searchParams.set('q', orderNumber);
      const list = await call('payments', 'GET', undefined, cookie, url.toString());
      assert.equal(list.status, 200);
      const payment = list.body.data.find(row => row.orderNumber === orderNumber);
      assert.ok(payment);
      return { paymentId: payment.id, reference: payment.transactionReference, transferredAt: payment.transferredAt ?? null };
    }
    const phones = new Map();
    const account = (email, fullName = 'Tài khoản kiểm thử cô lập', password = 'Isolated-test-password-2026') => {
      if (!phones.has(email)) phones.set(email, `0900${String(phones.size + 1).padStart(6, '0')}`);
      return { email, fullName, password, phone: phones.get(email), deliveryAddress: {
        addressLine: '12 Đường Mẫu', wardName: 'Phường Mẫu', provinceName: 'TP Hồ Chí Minh',
      } };
    };
    await check('viewer count combines shared cookies and excludes expired visitor activity', async () => {
      const first = await call('visitors', 'POST');
      assert.equal(first.status, 200);
      assert.equal(first.body.data.count, 1);
      assert.match(first.cookie, /^minhlab_viewer=[0-9a-f-]{36}$/);
      assert.equal((await call('visitors', 'POST', undefined, first.cookie)).body.data.count, 1);
      const second = await call('visitors', 'POST');
      assert.equal(second.body.data.count, 2);
      await pool.query("UPDATE visitor_presence SET expires_at=now() - interval '6 minutes' WHERE visitor_id=$1", [first.cookie.split('=')[1]]);
      assert.equal((await call('visitors', 'POST', undefined, second.cookie)).body.data.count, 1);
      assert.equal((await pool.query('SELECT 1 FROM visitor_presence')).rowCount, 1);
    });
    let owner, other, admin, operator, workshop, reviewer;
    await check('admin bootstrap cannot promote a pre-existing customer identity',async()=>{
      await pool.query("INSERT INTO users(email,email_normalized,password_hash,full_name,status) VALUES ('claimed@example.test','claimed@example.test','not-a-real-hash','Fixture identity','ACTIVE')");
      process.env.MINHLAB_ADMIN_EMAIL='claimed@example.test';process.env.MINHLAB_ADMIN_PASSWORD='Configured-admin-password-2026';
      try {
        assert.equal((await call('register','POST',account('bootstrap-probe@example.test'))).status,500);
        const roles=await pool.query("SELECT r.code FROM user_roles ur JOIN users u ON u.id=ur.user_id JOIN roles r ON r.id=ur.role_id WHERE u.email_normalized='claimed@example.test'");
        assert.equal(roles.rowCount,0);
      } finally {process.env.MINHLAB_ADMIN_EMAIL='';process.env.MINHLAB_ADMIN_PASSWORD='';}
    });
    await check('register defaults to CUSTOMER and stores a password hash', async()=>{
      owner=await call('register','POST',account('owner@example.test'));
      assert.equal(owner.status,201);assert.equal(owner.body.data.role,'CUSTOMER');
      const row=(await pool.query('SELECT password_hash FROM users WHERE id=$1',[owner.body.data.id])).rows[0];
      assert.match(row.password_hash,/^scrypt\$/);assert.notEqual(row.password_hash,account('').password);
    });
    await check('registration validates email, password length and duplicate identities',async()=>{
      assert.equal((await call('register','POST',{...account('wrong-email'),password:'short'})).status,400);
      assert.equal((await call('register','POST',account('owner@example.test'))).status,400);
      assert.equal((await call('register','POST',{...account('missing-address@example.test'),deliveryAddress:undefined})).status,400);
      assert.equal((await call('register','POST',{...account('missing-phone@example.test'),phone:'--------'})).status,400);
    });
    other=await call('register','POST',account('other@example.test'));
    admin=await call('register','POST',account('admin@example.test'));
    operator=await call('register','POST',account('operator@example.test'));
    workshop=await call('register','POST',account('workshop@example.test'));
    reviewer=await call('register','POST',account('reviewer@example.test'));
    async function assign(id,role){await pool.query('UPDATE user_roles SET role_id=(SELECT id FROM roles WHERE code=$2) WHERE user_id=$1',[id,role]);}
    await assign(admin.body.data.id,'ADMIN');await assign(operator.body.data.id,'WORKSHOP_OPERATOR');
    await assign(workshop.body.data.id,'WORKSHOP_OPERATOR');await assign(reviewer.body.data.id,'WORKSHOP_OPERATOR');
    await check('only ADMIN manages dated shipping promotions with optimistic revision, concurrency protection and audit',async()=>{
      const initial=await call('shippingPromotion');
      assert.equal(initial.status,200);
      assert.deepEqual(initial.body.data,{enabled:false,startsOn:null,endsOn:null,revision:1});
      const payload={...initial.body.data,enabled:true,startsOn:'2000-01-01',endsOn:'2099-12-31'};
      assert.equal((await call('shippingPromotion','PUT',payload)).status,401);
      assert.equal((await call('shippingPromotion','PUT',payload,workshop.cookie)).status,403);
      assert.equal((await call('shippingPromotion','PUT',payload,owner.cookie)).status,403);
      assert.equal((await call('shippingPromotion','PUT',{...payload,endsOn:'1999-12-31'},admin.cookie)).status,400);
      // Hai lần lưu đồng thời cùng revision=1 -> đúng 1 lần thành công (200), 1 lần bị từ chối 409.
      const [firstSave,secondSave]=await Promise.all([
        call('shippingPromotion','PUT',payload,admin.cookie),
        call('shippingPromotion','PUT',{...payload,endsOn:'2098-12-31'},admin.cookie),
      ]);
      const statuses=[firstSave.status,secondSave.status].sort((a,b)=>a-b);
      assert.deepEqual(statuses,[200,409]);
      const saved=firstSave.status===200?firstSave:secondSave;
      assert.equal(saved.body.data.revision,payload.revision+1);
      assert.equal((await call('shippingPromotion','PUT',payload,admin.cookie)).status,409);
      const audits=(await pool.query("SELECT actor_user_id,old_values,new_values FROM audit_logs WHERE action='SHIPPING_PROMOTION_CHANGED' ORDER BY created_at")).rows;
      assert.equal(audits.length,1);
      assert.equal(audits[0].actor_user_id,admin.body.data.id);
      assert.equal(audits[0].old_values.enabled,false);
      assert.equal(audits[0].new_values.enabled,true);
      assert.equal((await call('shippingPromotion','PUT',{...saved.body.data,enabled:false},admin.cookie)).status,200);
    });

    await check('customers can update their own contact and default address without affecting another account', async () => {
      const own = await call('addresses', 'GET', undefined, owner.cookie);
      const first = own.body.data[0];
      assert.equal(first.recipientName, account('owner@example.test').fullName);
      assert.equal(first.isDefault, true);
      const updated = { fullName: 'Tên khách cập nhật', phone: '0911112233', deliveryAddress: {
        ...account('owner@example.test').deliveryAddress, addressLine: '15 Đường Mẫu',
        recipientName: 'Người nhận đã chọn', recipientPhone: '0911112244',
      } };
      assert.equal((await call('profile', 'PATCH', updated)).status, 401);
      assert.equal((await call('profile', 'PATCH', updated, admin.cookie)).status, 403);
      assert.equal((await call('profile', 'PATCH', { ...updated, phone: account('other@example.test').phone }, owner.cookie)).status, 409);
      const saved = await call('profile', 'PATCH', { ...updated, userId: other.body.data.id, email: 'forged@example.test' }, owner.cookie);
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      assert.deepEqual(saved.body.data.user, { id: owner.body.data.id, role: 'CUSTOMER', email: 'owner@example.test', fullName: updated.fullName, phone: updated.phone });
      assert.equal(saved.body.data.deliveryAddress.id, first.id);
      assert.equal(saved.body.data.deliveryAddress.recipientName, updated.deliveryAddress.recipientName);
      assert.equal((await call('session', 'GET', undefined, owner.cookie)).body.data.fullName, updated.fullName);
      const otherAddress = (await call('addresses', 'GET', undefined, other.cookie)).body.data[0];
      assert.equal(otherAddress.addressLine, account('other@example.test').deliveryAddress.addressLine);
      const secondary = await call('addresses', 'POST', { ...updated.deliveryAddress, label: 'Địa chỉ phụ', isDefault: true }, owner.cookie);
      assert.equal(secondary.status, 201, JSON.stringify(secondary.body));
      assert.equal((await call('addresses', 'GET', undefined, owner.cookie)).body.data.filter(entry => entry.isDefault).length, 1);
    });
    await check('active sessions use database roles, not a role embedded in the cookie',async()=>{
      assert.equal((await call('session','GET',undefined,admin.cookie)).body.data.role,'ADMIN');
      assert.equal((await call('admin','GET',undefined,owner.cookie)).status,403);
      assert.equal((await call('admin')).status,401);
    });
    await check('login and session use the same highest-priority role for multi-role accounts',async()=>{
      await pool.query("INSERT INTO user_roles(user_id,role_id) SELECT $1,id FROM roles WHERE code='CUSTOMER'",[admin.body.data.id]);
      const login=await call('login','POST',account('admin@example.test'));
      assert.equal(login.body.data.role,'ADMIN');
      assert.equal((await call('session','GET',undefined,login.cookie)).body.data.role,'ADMIN');
      await pool.query("DELETE FROM user_roles WHERE user_id=$1 AND role_id=(SELECT id FROM roles WHERE code='CUSTOMER')",[admin.body.data.id]);
    });
    await check('a deleted or disabled account immediately loses session access',async()=>{
      await pool.query("UPDATE users SET status='LOCKED' WHERE id=$1",[other.body.data.id]);
      assert.equal((await call('session','GET',undefined,other.cookie)).body.data,null);
      await pool.query("UPDATE users SET status='ACTIVE',deleted_at=now() WHERE id=$1",[other.body.data.id]);
      assert.equal((await call('session','GET',undefined,other.cookie)).body.data,null);
      await pool.query('UPDATE users SET deleted_at=NULL WHERE id=$1',[other.body.data.id]);
    });
    await check('ADMIN grants and revokes workshop access using the restricted runtime role',async()=>{
      const input={email:'other@example.test'};
      assert.equal((await call('team','POST',input,workshop.cookie)).status,403);
      const granted=await call('team','POST',input,admin.cookie);
      assert.equal(granted.status,200,JSON.stringify(granted.body));
      assert.equal((await call('session','GET',undefined,other.cookie)).body.data.role,'WORKSHOP_OPERATOR');
      const removed=await call('team','DELETE',input,admin.cookie);
      assert.equal(removed.status,200,JSON.stringify(removed.body));
      assert.equal((await call('session','GET',undefined,other.cookie)).body.data.role,'CUSTOMER');
    });
    await require('../lib/test-team-roles.cjs')({check,call,pool,admin,workshop,operator,reviewer,account});
    await check('production catalogue hides draft and unapproved content',async()=>{
      const catalog=await call('catalog');assert.equal(catalog.status,200);
      assert.deepEqual(catalog.body.data.products,[]);
      assert(catalog.body.data.categories.some(category=>category.slug==='art-toys'));
    });
    await check('display backfill preserves database descriptions, prices, identities and approval',async()=>{
      const legacy=(await pool.query('SELECT id FROM products ORDER BY id LIMIT 1')).rows[0];
      await pool.query('DELETE FROM product_images WHERE product_id=$1',[legacy.id]);
      await pool.query("UPDATE products SET description='Database maintained description',material_description=NULL WHERE id=$1",[legacy.id]);
      const before=(await pool.query('SELECT id,name,description,publication_status,compliance_status FROM products ORDER BY id')).rows;
      const prices=(await pool.query('SELECT id,sale_price FROM product_variants ORDER BY id')).rows;
      const replay=spawnSync(process.execPath,['scripts/database/db-seed-catalog.cjs','--backfill-display'],{cwd:root,env:process.env,encoding:'utf8'});
      assert.equal(replay.status,0,replay.stderr);
      assert.deepEqual((await pool.query('SELECT id,name,description,publication_status,compliance_status FROM products ORDER BY id')).rows,before);
      assert.deepEqual((await pool.query('SELECT id,sale_price FROM product_variants ORDER BY id')).rows,prices);
      assert((await pool.query('SELECT 1 FROM product_images WHERE product_id=$1',[legacy.id])).rowCount>0);
    });
    const product=(await pool.query('SELECT p.slug,v.sale_price FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.status=$1 ORDER BY v.created_at LIMIT 1',['ACTIVE'])).rows[0];
    const orderInput={customerName:'Người thử cô lập',customerEmail:'owner@example.test',customerPhone:'0901234567',shippingAddress:'Địa chỉ kiểm thử',paymentMethod:'VIETQR',items:[{productId:product.slug,itemType:'READY_PRODUCT',itemName:'Untrusted title',quantity:1,unitPrice:1}]};
    await check('unpublished/unapproved products cannot be purchased in production',async()=>assert.equal((await call('orders','POST',orderInput,owner.cookie)).status,400));
    await pool.query("UPDATE products SET compliance_status='APPROVED',publication_status='PUBLISHED'");
    await check('order input rejects malformed types, negative quantities and unapproved custom prints',async()=>{
      assert.equal((await call('orders','POST',{...orderInput,customerNote:'x'.repeat(70000)},owner.cookie)).status,400);
      assert.equal((await call('orders','POST',{customerName:4},owner.cookie)).status,400);
      assert.equal((await call('orders','POST',{...orderInput,items:[{...orderInput.items[0],quantity:-1}]},owner.cookie)).status,400);
      assert.equal((await call('orders','POST',{...orderInput,items:[{...orderInput.items[0],printSpecificationId:randomUUID()}]},owner.cookie)).status,400);
      assert.equal((await call('orders','POST',{...orderInput,items:[{...orderInput.items[0],itemType:'CUSTOM_PRINT'}]},owner.cookie)).status,400);
    });
    await check('catalogue reads database edits and new products without a build or config change',async()=>{
      const initial=await call('catalog');assert.equal(initial.status,200);
      assert.equal(initial.body.data.products.length,require('../../database/seeds/catalog.json').products.length);
      const before=initial.body.data.products.find(p=>p.id===product.slug);
      assert.equal(before.price,Number(product.sale_price));assert(before.gallery.length>0);
      await pool.query("UPDATE products SET short_description='Description edited in DB' WHERE slug=$1",[product.slug]);
      assert.equal((await call('catalog')).body.data.products.find(p=>p.id===product.slug).description,'Description edited in DB');
      const inserted=(await pool.query(`INSERT INTO products(category_id,product_code,name,slug,short_description,
        product_source_type,production_mode,compliance_status,publication_status)
        SELECT category_id,'TEST-NEW','New database product','test-new-database-product','New description',
        product_source_type,production_mode,'APPROVED','PUBLISHED' FROM products WHERE slug=$1 RETURNING id`,[product.slug])).rows[0];
      await pool.query("INSERT INTO product_variants(product_id,sku,variant_name,color_name,sale_price,status) VALUES ($1,'TEST-NEW-001','Xám','Xám',99000,'ACTIVE')",[inserted.id]);
      const added=(await call('catalog')).body.data.products.find(p=>p.id==='test-new-database-product');
      assert.equal(added.title,'New database product');assert.equal(added.price,99000);
      assert.equal(added.image,'/images/product-placeholder.svg');
      await pool.query("UPDATE products SET publication_status='HIDDEN' WHERE id=$1",[inserted.id]);
      assert.equal((await call('catalog')).body.data.products.some(p=>p.id===added.id),false);
      assert.equal((await call('orders','POST',{...orderInput,items:[{...orderInput.items[0],productId:added.id}]},owner.cookie)).status,400);
    });
    await check('explicit SKU selection uses its database price and rejects SKUs from another product',async()=>{
      const catalog=(await call('catalog')).body.data.products;
      const source=catalog.find(p=>p.id===product.slug);
      const added=(await pool.query(`INSERT INTO product_variants(product_id,sku,variant_name,color_name,sale_price,status)
        SELECT id,'TEST-VARIANT-EXTRA','Màu thử','Màu thử',81000,'ACTIVE' FROM products WHERE slug=$1 RETURNING id`,[product.slug])).rows[0];
      const body={...orderInput,items:[{...orderInput.items[0],productVariantId:added.id,color:'Forged colour',material:'Forged material'}]};
      const result=await call('orders','POST',body,owner.cookie);assert.equal(result.status,201,JSON.stringify(result.body));
      assert.equal(result.body.data.grandTotal,111000);
      const snapshot=(await pool.query(`SELECT i.product_variant_id,i.unit_price,i.color_snapshot,i.material_snapshot
        FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.order_number=$1`,[result.body.data.orderNumber])).rows[0];
      assert.equal(snapshot.product_variant_id,added.id);assert.equal(Number(snapshot.unit_price),81000);
      assert.equal(snapshot.color_snapshot,'Màu thử');assert.equal(snapshot.material_snapshot,source.material);
      const otherProduct=catalog.find(p=>p.id!==product.slug);
      assert.equal((await call('orders','POST',{...body,items:[{...body.items[0],productVariantId:otherProduct.variants[0].id}]},owner.cookie)).status,400);
      assert.equal((await call('orders','POST',{...body,items:[{...body.items[0],productVariantId:'invalid'}]},owner.cookie)).status,400);
      await pool.query("UPDATE product_variants SET status='OUT_OF_STOCK' WHERE id=$1",[added.id]);
      assert.equal((await call('orders','POST',body,owner.cookie)).status,400);
      const changed=(await call('catalog')).body.data.products.find(p=>p.id===product.slug);
      assert.equal(changed.variants.find(v=>v.id===added.id).available,false);
    });
    await require('../lib/test-catalogue-management.cjs')({check,call,pool,admin,owner,operator,workshop,reviewer});
    let qr;
    const customizationNote = 'Màu trắng ngà, bề mặt mờ.\nGọi trước khi giao.';
    await check('server recalculates price and associates an order with the authenticated ID',async()=>{
      qr=await call('orders','POST',{...orderInput,customerNote:customizationNote},owner.cookie);assert.equal(qr.status,201);
      assert.equal(Number(qr.body.data.grandTotal),Number(product.sale_price)+(Number(product.sale_price)>=500000?0:30000));
      const row=(await pool.query('SELECT customer_id FROM orders WHERE order_number=$1',[qr.body.data.orderNumber])).rows[0];
      assert.equal(row.customer_id,owner.body.data.id);
      assert.equal(Number((await pool.query("SELECT count(*) FROM telegram_outbox WHERE order_number=$1 AND notification_type='STORE_ORDER_CREATED'",[qr.body.data.orderNumber])).rows[0].count),1);
    });
    await check('catalogue checkout applies zero shipping during an active campaign and preserves existing orders after campaign toggles',async()=>{
      // Tạo 1 biến thể dưới 500.000đ để kiểm chứng phí 30.000đ vs 0đ rõ ràng.
      const sub500=(await pool.query(`INSERT INTO product_variants(product_id,sku,variant_name,color_name,sale_price,status)
        SELECT id,'TEST-PROMO-SKU','Bản Promo','Đen',200000,'ACTIVE' FROM products WHERE slug=$1 RETURNING id`,[product.slug])).rows[0];
      const promoOrderBody={...orderInput,items:[{...orderInput.items[0],productVariantId:sub500.id,quantity:1}]};
      const beforePromo=await call('orders','POST',promoOrderBody,owner.cookie);
      assert.equal(beforePromo.status,201,JSON.stringify(beforePromo.body));
      assert.equal(Number(beforePromo.body.data.grandTotal),230000);

      const currentPromo=(await call('shippingPromotion')).body.data;
      const enabled=await call('shippingPromotion','PUT',{...currentPromo,enabled:true,startsOn:'2000-01-01',endsOn:'2099-12-31'},admin.cookie);
      assert.equal(enabled.status,200);

      const promoKey=`promo-replay-${randomUUID()}`;
      const duringPromo=await call('orders','POST',promoOrderBody,owner.cookie,'http://localhost:3100/api/orders',undefined,{'Idempotency-Key':promoKey});
      assert.equal(duringPromo.status,201,JSON.stringify(duringPromo.body));
      assert.equal(Number(duringPromo.body.data.grandTotal),200000);
      assert.equal(Number(duringPromo.body.data.payment.amount),200000);

      // Tắt chiến dịch: đơn đã tạo vẫn giữ nguyên grand_total & shipping_fee, đồng thời replay Idempotency-Key trả lại đúng đơn 200.000đ!
      const disabled=await call('shippingPromotion','PUT',{...enabled.body.data,enabled:false},admin.cookie);
      assert.equal(disabled.status,200);
      const replayed=await call('orders','POST',promoOrderBody,owner.cookie,'http://localhost:3100/api/orders',undefined,{'Idempotency-Key':promoKey});
      assert.equal(replayed.status,201);
      assert.equal(replayed.body.data.orderNumber,duringPromo.body.data.orderNumber);
      assert.equal(Number(replayed.body.data.grandTotal),200000);

      const savedRows=(await pool.query('SELECT order_number,shipping_fee,grand_total FROM orders WHERE order_number=ANY($1::varchar[])',[[beforePromo.body.data.orderNumber,duringPromo.body.data.orderNumber]])).rows;
      const byNum=new Map(savedRows.map(r=>[r.order_number,{fee:Number(r.shipping_fee),total:Number(r.grand_total)}]));
      assert.deepEqual(byNum.get(beforePromo.body.data.orderNumber),{fee:30000,total:230000});
      assert.deepEqual(byNum.get(duringPromo.body.data.orderNumber),{fee:0,total:200000});

      const afterPromo=await call('orders','POST',promoOrderBody,owner.cookie);
      assert.equal(afterPromo.status,201);
      assert.equal(Number(afterPromo.body.data.grandTotal),230000);
      await pool.query("UPDATE product_variants SET status='OUT_OF_STOCK' WHERE id=$1",[sub500.id]);
    });
    await check('checkout only accepts personal VietQR and requires its receiving configuration',async()=>{
      process.env.MINHLAB_MANUAL_VIETQR_ENABLED='false';
      try {
        assert.equal((await call('paymentOptions')).body.data.vietQr,false);
        assert.equal((await call('orders','POST',orderInput,owner.cookie)).status,503);
        assert.equal((await call('orders','POST',{...orderInput,paymentMethod:'COD'},owner.cookie)).status,400);
      } finally {process.env.MINHLAB_MANUAL_VIETQR_ENABLED='true';}
    });
    await require('../lib/test-payment-proof-postgres.cjs')({check,call,routes,pool,owner,admin,orderInput});
    await check('payment destination is snapshotted and is not silently changed by configuration rotation',async()=>{
      assert.equal(qr.body.data.payment.receivingBank.accountNumber,'0000000000');
      process.env.MINHLAB_VIETQR_ACCOUNT_NUMBER='0000000001';
      try {
        const previous=await call('detail','GET',undefined,owner.cookie,`http://localhost:3100/api/orders/${qr.body.data.orderNumber}`,{orderNumber:qr.body.data.orderNumber});
        assert.equal(previous.body.data.payment.receivingBank.accountNumber,'0000000000');
        const next=await call('orders','POST',{...orderInput,receivingBank:{accountNumber:'FORGED'}},owner.cookie);
        assert.equal(next.body.data.payment.receivingBank.accountNumber,'0000000001');
      } finally {process.env.MINHLAB_VIETQR_ACCOUNT_NUMBER='0000000000';}
    });
    let otherCustomerOrder;
    await check('checkout rejects guest orders without login and ties authenticated orders to session owner only',async()=>{
      // Khách vãng lai chưa đăng nhập phải bị chặn 401 khi đặt hàng.
      assert.equal((await call('orders','POST',orderInput)).status,401);
      // Tài khoản nhân sự có phiên hợp lệ nhưng không được tạo đơn khách hàng.
      for (const staff of [admin, workshop, operator, reviewer]) {
        assert.equal((await call('orders', 'POST', orderInput, staff.cookie)).status, 403);
      }
      const ownBefore=(await call('customer','GET',undefined,owner.cookie)).body.pagination.total;
      otherCustomerOrder=await call('orders','POST',orderInput,other.cookie);
      assert.equal(otherCustomerOrder.status,201);
      const number=otherCustomerOrder.body.data.orderNumber;
      const row=(await pool.query('SELECT customer_id FROM orders WHERE order_number=$1',[number])).rows[0];
      assert.equal(row.customer_id,other.body.data.id);
      const list=await call('customer','GET',undefined,owner.cookie);
      assert.equal(list.body.pagination.total,ownBefore);
      assert(!list.body.data.some((item)=>item.orderNumber===number));
    });
    await check('customer history uses bounded owner-only pages and full-history summary counts',async()=>{
      const before=(await call('customer','GET',undefined,owner.cookie)).body.pagination.total;
      for(let index=0;index<27;index++) assert.equal((await call('orders','POST',orderInput,owner.cookie)).status,201);
      const list=await call('customer','GET',undefined,owner.cookie,'http://localhost:3100/api/customer/orders?pageSize=10');
      assert.equal(list.status,200);assert.equal(list.body.data.length,10);assert.equal(list.body.pagination.total,before+27);
      assert.equal(list.body.summary.total,before+27);assert(list.body.summary.pendingPayment>=27);
      const next=await call('customer','GET',undefined,owner.cookie,'http://localhost:3100/api/customer/orders?pageSize=10&page=2');
      const firstNumbers=new Set(list.body.data.map(item=>item.orderNumber));
      assert(next.body.data.every(item=>!firstNumbers.has(item.orderNumber)));
      const otherAccount=await call('register','POST',account('page-owner-other@example.test'));
      const otherList=await call('customer','GET',undefined,otherAccount.cookie,`http://localhost:3100/api/customer/orders?customerId=${owner.body.data.id}`);
      assert.deepEqual(otherList.body.data,[]);assert.equal(otherList.body.summary.total,0);
      assert.equal((await call('customer','GET',undefined,owner.cookie,'http://localhost:3100/api/customer/orders?pageSize=101')).status,400);
      assert.equal((await call('customer','GET',undefined,admin.cookie)).status,403);
    });
    await check('checkout uses the shared shipping boundary and rejects numeric overflow before persistence',async()=>{
      const before=(await pool.query('SELECT id,sale_price,compare_at_price FROM product_variants WHERE product_id=(SELECT id FROM products WHERE slug=$1) ORDER BY created_at,id LIMIT 1',[product.slug])).rows[0];
      try {
        for(const [price,total] of [[499999,529999],[500000,500000]]) {
          await pool.query('UPDATE product_variants SET sale_price=$2,compare_at_price=NULL WHERE id=$1',[before.id,price]);
          const result=await call('orders','POST',orderInput,owner.cookie);assert.equal(result.status,201);assert.equal(result.body.data.grandTotal,total);
        }
        await pool.query('UPDATE product_variants SET sale_price=9999999999,compare_at_price=NULL WHERE id=$1',[before.id]);
        const count=(await pool.query('SELECT count(*)::int AS total FROM orders')).rows[0].total;
        const huge={...orderInput,items:[{...orderInput.items[0],quantity:100},{...orderInput.items[0],quantity:100}]};
        assert.equal((await call('orders','POST',huge,owner.cookie)).status,400);
        assert.equal((await pool.query('SELECT count(*)::int AS total FROM orders')).rows[0].total,count);
      } finally {await pool.query('UPDATE product_variants SET sale_price=$2,compare_at_price=$3 WHERE id=$1',[before.id,before.sale_price,before.compare_at_price]);}
    });
    const number=qr.body.data.orderNumber;
    const detail=(cookie='',token='')=>call('detail','GET',undefined,cookie,`http://localhost:3100/api/orders/${number}${token?`?token=${token}`:''}`,{orderNumber:number});
    await check('order tracking requires the owner or an unexpired secret token',async()=>{
      assert.equal((await detail()).status,404);assert.equal((await detail(other.cookie)).status,404);
      assert.equal((await detail('', 'wrong-token')).status,404);
      const owned=await detail(owner.cookie);assert.equal(owned.status,200);
      assert.equal(owned.body.data.customerNote,customizationNote);
      assert.equal((await detail('',qr.body.data.trackingToken)).status,200);
    });
    const declaration={orderNumber:number,transactionReference:'TEST-ISOLATED-ONLY',bankName:'Test bank',senderAccountName:'Test owner'};
    await check('a guessed order number cannot be used to mutate payment details',async()=>{
      assert.equal((await call('declare','POST',declaration,other.cookie)).status,400);
      assert.equal((await call('declare','POST',{...declaration,trackingToken:'wrong'})).status,400);
      assert.equal((await call('declare','POST',{...declaration,trackingToken:qr.body.data.trackingToken})).status,200);
      const alert=(await pool.query("SELECT body_text FROM telegram_outbox WHERE order_number=$1 AND notification_type='STORE_PAYMENT_DECLARED'",[number])).rows[0];
      assert.match(alert.body_text,/Chưa xác nhận tiền đã vào/);
      assert.match(alert.body_text,/Đối soát ngân hàng trước khi bấm xác nhận/);
      assert(alert.body_text.includes(orderInput.customerName));
      assert(alert.body_text.includes(orderInput.customerEmail));
      assert(alert.body_text.includes(orderInput.customerPhone));
      assert(alert.body_text.includes(orderInput.shippingAddress));
      assert.doesNotMatch(alert.body_text,/TEST-ISOLATED-ONLY|Test bank|Test owner/);
      const pending=(await pool.query(`SELECT o.order_status,o.payment_status,p.verification_status
        FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.order_number=$1`,[number])).rows[0];
      assert.equal(pending.order_status,'PENDING_PAYMENT');
      assert.equal(pending.payment_status,'UNPAID');
      assert.equal(pending.verification_status,'PENDING');
    });
    await check('payment declaration rejects public receipt URLs with the private-proof response',async()=>{
      for(const url of ['http://127.0.0.1/private','not-a-url','https://res.cloudinary.com:444/proof.jpg','https://res.cloudinary.com/fixture/%ZZ.jpg']) assert.equal((await call('declare','POST',{...declaration,paymentProofUrl:url},owner.cookie)).status,409);
    });
    await check('concurrent workshop verification commits once and queues one confirmation',async()=>{
      const catalogueProduct=async()=>(await call('catalog')).body.data.products.find(item=>item.id===product.slug);
      const before=await catalogueProduct();
      const review = await paymentReview(number, admin.cookie);
      // Một màn hình cũ không được áp dụng quyết định cho khai báo mới.
      const old = { ...review, reference: null, transferredAt: null };
      for (const route of ['verify', 'reject']) {
        assert.equal((await call(route, 'POST', {orderNumber: number}, admin.cookie)).status, 400);
        assert.equal((await call(route, 'POST', {orderNumber: number, review: old}, admin.cookie)).status, 409);
      }
      const payload = { orderNumber: number, review };
      const responses = await Promise.all([call('verify','POST',payload,admin.cookie),call('verify','POST',payload,admin.cookie)]);
      assert(responses.every(r=>r.status===200));assert.equal(responses.filter(r=>r.body.data.alreadyVerified).length,1);
      assert.equal((await catalogueProduct()).purchaseCount,before.purchaseCount+1);
      const detail=await call('detail','GET',undefined,owner.cookie,`http://localhost:3100/api/orders/${number}`,{orderNumber:number});
      assert.equal(detail.body.data.items[0].itemName,before.title);
      assert.equal(Number((await pool.query("SELECT count(*) FROM email_outbox WHERE order_number=$1 AND notification_type='CUSTOMER_PAYMENT_VERIFIED'",[number])).rows[0].count),1);
      assert.equal(Number((await pool.query("SELECT count(*) FROM telegram_outbox WHERE order_number=$1 AND notification_type='STORE_PAYMENT_VERIFIED'",[number])).rows[0].count),0);
    });
    await check('verified payments cannot be downgraded by declaration or rejection',async()=>{
      assert.equal((await call('declare','POST',declaration,owner.cookie)).status,400);
      assert.equal((await call('reject','POST',{orderNumber:number, review: await paymentReview(number, admin.cookie)},admin.cookie)).status,400);
      const row=(await pool.query('SELECT payment_status FROM orders WHERE order_number=$1',[number])).rows[0];assert.equal(row.payment_status,'PAID');
    });
    await check('paid orders cannot be cancelled without a refund workflow',async()=>assert.notEqual((await call('admin','PATCH',{orderNumber:number,newStatus:'CANCELLED'},admin.cookie)).status,200));
    await check('cancelled orders cannot be confirmed as paid',async()=>{
      const n=otherCustomerOrder.body.data.orderNumber;const cancelled=await call('admin','PATCH',{orderNumber:n,newStatus:'CANCELLED'},admin.cookie);assert.equal(cancelled.status,200,JSON.stringify(cancelled.body));
      assert.equal((await call('verify','POST',{orderNumber:n, review: await paymentReview(n, admin.cookie)},admin.cookie)).status,400);
    });
    let completedOrderNumber;
    await check('legacy COD orders retain production and collection history',async()=>{
      const orderNumber=`ML-LEGACY-${randomUUID().slice(0,8).toUpperCase()}`;
      const subtotal=Number(product.sale_price);const shippingFee=subtotal>=500000?0:30000;
      const legacy=(await pool.query(`INSERT INTO orders (
        order_number,customer_id,customer_name_snapshot,customer_email_snapshot,customer_phone_snapshot,
        shipping_recipient_name,shipping_recipient_phone,shipping_address_line,shipping_province_name,
        order_status,payment_status,payment_timing,currency,subtotal,shipping_fee,grand_total,required_deposit_amount
      ) VALUES ($1,$2,'Legacy fixture','legacy@example.test','0901234567','Legacy fixture','0901234567',
        'Fixture only','Việt Nam','CONFIRMED','UNPAID','COD','VND',$3,$4,$5,0) RETURNING id`,
      [orderNumber,owner.body.data.id,subtotal,shippingFee,subtotal+shippingFee])).rows[0];
      await pool.query(`INSERT INTO order_items (
        order_id,product_variant_id,item_type,item_name_snapshot,sku_snapshot,quantity,unit_price,line_total
      ) SELECT $1,v.id,'READY_PRODUCT',v.variant_name,v.sku,1,v.sale_price,v.sale_price
        FROM product_variants v JOIN products p ON p.id=v.product_id WHERE p.slug=$2 AND v.status='ACTIVE' LIMIT 1`,[legacy.id,product.slug]);
      const n=orderNumber;
      assert.notEqual((await call('admin','PATCH',{orderNumber:n,newStatus:'COMPLETED'},admin.cookie)).status,200);
      assert.equal((await call('admin','PATCH',{orderNumber:n,newStatus:'IN_PRODUCTION'},admin.cookie)).status,200);
      assert.equal((await call('admin','PATCH',{orderNumber:n,newStatus:'READY_TO_SHIP'},operator.cookie)).status,403);
      assert.equal((await call('admin','PATCH',{orderNumber:n,newStatus:'READY_TO_SHIP'},admin.cookie)).status,200);
      assert.equal((await call('admin','PATCH',{orderNumber:n,newStatus:'SHIPPED'},admin.cookie)).status,200);
      assert.equal((await call('admin','PATCH',{orderNumber:n,newStatus:'COMPLETED'},admin.cookie)).status,200);
      const row=(await pool.query('SELECT o.payment_status,p.payment_method,o.completed_at FROM orders o JOIN payments p ON p.order_id=o.id WHERE order_number=$1',[n])).rows[0];
      assert.equal(row.payment_status,'PAID');assert.equal(row.payment_method,'COD');assert(row.completed_at);
      completedOrderNumber = n;
    });
    await check('only the owner or a valid tracking link can leave one private feedback for a delivered order', async () => {
      const put = (orderNumber, input, cookie = '', headers = {}) => call('orderFeedback', 'PUT', input, cookie,
        `http://localhost:3100/api/orders/${orderNumber}/feedback`, { orderNumber }, headers);
      const input = { rating: 5, comment: '  Đóng gói kỹ.  ' };
      assert.equal((await put(number, input, owner.cookie)).status, 409);
      assert.equal((await put(completedOrderNumber, input, other.cookie)).status, 404);
      assert.equal((await put(completedOrderNumber, { rating: 5.5 }, owner.cookie)).status, 400);
      assert.equal((await put(completedOrderNumber, { ...input, comment: 'x'.repeat(1001) }, owner.cookie)).status, 400);

      const saved = await Promise.all([put(completedOrderNumber, input, owner.cookie), put(completedOrderNumber, input, owner.cookie)]);
      for (const result of saved) {
        assert.equal(result.status, 200, JSON.stringify(result.body));
        assert.equal(result.body.data.comment, 'Đóng gói kỹ.');
      }
      assert.deepEqual(saved[0].body.data, saved[1].body.data);
      const token = randomUUID();
      const hash = createHash('sha256').update(token).digest('hex');
      await pool.query(`INSERT INTO order_tracking_tokens(order_id,token_hash,expires_at)
        SELECT id,$2,now() + interval '5 minutes' FROM orders WHERE order_number=$1`, [completedOrderNumber, hash]);
      const tracking = { 'X-Order-Tracking-Token': token };
      const edited = await put(completedOrderNumber, { rating: 4, comment: 'Giao sớm hơn thì tốt.' }, '', tracking);
      assert.equal(edited.status, 200, JSON.stringify(edited.body));
      await pool.query("UPDATE order_tracking_tokens SET expires_at=now() - interval '1 minute' WHERE token_hash=$1", [hash]);
      assert.equal((await put(completedOrderNumber, input, '', tracking)).status, 404);

      const orderUrl = `http://localhost:3100/api/orders/${completedOrderNumber}`;
      const ownerView = await call('detail', 'GET', undefined, owner.cookie, orderUrl, { orderNumber: completedOrderNumber });
      assert.deepEqual(ownerView.body.data.feedback, edited.body.data);
      assert.equal((await call('detail', 'GET', undefined, other.cookie, orderUrl, { orderNumber: completedOrderNumber })).status, 404);
      const list = await call('admin', 'GET', undefined, admin.cookie, `http://localhost:3100/api/admin/orders?q=${completedOrderNumber}`);
      assert.deepEqual(list.body.data.find(order => order.orderNumber === completedOrderNumber).feedback, edited.body.data);
    });
    await check('workshop queue scopes unassigned operators to empty while ADMIN sees active queue without PII and generic order PATCH stays ADMIN-only',async()=>{
      const created=await call('orders','POST',orderInput,owner.cookie);
      assert.equal(created.status,201);const n=created.body.data.orderNumber;
      assert.equal((await call('verify','POST',{orderNumber:n, review: await paymentReview(n, admin.cookie)},admin.cookie)).status,200);
      assert.equal((await call('admin','PATCH',{orderNumber:n,newStatus:'IN_PRODUCTION'},admin.cookie)).status,409);
      // Real job/QC transitions are exercised by test-production-workflow.
      await pool.query("UPDATE orders SET order_status='IN_PRODUCTION' WHERE order_number=$1",[n]);
      assert.equal((await call('workshop')).status,401);
      assert.equal((await call('workshop','GET',undefined,owner.cookie)).status,403);
      const unassignedOp=await call('workshop','GET',undefined,operator.cookie);
      assert.equal(unassignedOp.status,200);assert.deepEqual(unassignedOp.body.data,[]);
      const adminQueue=await call('workshop','GET',undefined,admin.cookie);
      assert.equal(adminQueue.status,200);assert(adminQueue.body.data.some(order=>order.orderNumber===n));
      assert(adminQueue.body.data.every(order=>!('customerEmail' in order)&&!('grandTotal' in order)&&!('shippingAddress' in order)));
      assert.equal((await call('admin','GET',undefined,operator.cookie)).status,403);
      assert.equal((await call('workshop','GET',undefined,operator.cookie,'http://localhost:3100/api/workshop/orders?status=COMPLETED')).status,400);
      assert.equal((await call('admin','PATCH',{orderNumber:n,newStatus:'READY_TO_SHIP'},operator.cookie)).status,403);
      const ready=()=>call('admin','PATCH',{orderNumber:n,newStatus:'READY_TO_SHIP'},admin.cookie);
      const both=await Promise.all([ready(),ready()]);assert(both.every(response=>response.status===409));
      assert.equal((await pool.query("SELECT count(*)::int AS count FROM status_history WHERE entity_id=(SELECT id FROM orders WHERE order_number=$1) AND to_status='READY_TO_SHIP'",[n])).rows[0].count,0);
      await pool.query("UPDATE orders SET order_status='READY_TO_SHIP' WHERE order_number=$1",[n]);
      assert.equal((await call('admin','PATCH',{orderNumber:n,newStatus:'SHIPPED'},operator.cookie)).status,403);
    });
    await check('Telegram outbox failure rolls back a customer payment declaration',async()=>{
      const created=await call('orders','POST',orderInput,owner.cookie);
      const payload={orderNumber:created.body.data.orderNumber,trackingToken:created.body.data.trackingToken,transactionReference:'ROLLBACK-TEST',bankName:'Fixture bank',senderAccountName:'Fixture sender'};
      await pool.query("CREATE FUNCTION test_fail_telegram_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'isolated test failure'; END $$; CREATE TRIGGER test_fail_telegram_outbox BEFORE INSERT ON telegram_outbox FOR EACH ROW WHEN (NEW.notification_type='STORE_PAYMENT_DECLARED') EXECUTE FUNCTION test_fail_telegram_outbox();");
      try {
        assert.equal((await call('declare','POST',payload)).status,500);
      } finally {
        await pool.query('DROP TRIGGER test_fail_telegram_outbox ON telegram_outbox; DROP FUNCTION test_fail_telegram_outbox();');
      }
      assert.equal(Number((await pool.query("SELECT count(*) FROM telegram_outbox WHERE order_number=$1 AND notification_type='STORE_PAYMENT_DECLARED'",[payload.orderNumber])).rows[0].count),0);
      const payment=(await pool.query("SELECT verification_status FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.order_number=$1",[payload.orderNumber])).rows[0];
      assert.equal(payment.verification_status,'PENDING');
    });
    await check('database constraints reject negative prices and invalid statuses',async()=>{
      await assert.rejects(()=>pool.query('UPDATE product_variants SET sale_price=-1'),e=>e.code==='23514');
      await assert.rejects(()=>pool.query("UPDATE orders SET order_status='UNKNOWN'"),e=>e.code==='23514');
    });
    await check('checkout retries commit one order and one Telegram order alert across concurrent requests', async()=>{
      const key=randomUUID();
      const input={...orderInput,paymentMethod:'VIETQR'};
      const before=Number((await pool.query('SELECT count(*) FROM orders')).rows[0].count);
      const create=(body=input,cookie=owner.cookie)=>call('orders','POST',body,cookie,undefined,undefined,{'Idempotency-Key':key});
      const responses=await Promise.all([create(),create(),create()]);
      assert(responses.every(response=>response.status===201),JSON.stringify(responses));
      const number=responses[0].body.data.orderNumber;
      assert(responses.every(response=>response.body.data.orderNumber===number));
      assert.equal(Number((await pool.query('SELECT count(*) FROM orders')).rows[0].count),before+1);
      assert.equal(Number((await pool.query("SELECT count(*) FROM telegram_outbox WHERE order_number=$1 AND notification_type='STORE_ORDER_CREATED'",[number])).rows[0].count),1);
      const row=(await pool.query('SELECT checkout_key_hash,checkout_request_hash FROM orders WHERE order_number=$1',[number])).rows[0];
      assert.match(row.checkout_key_hash,/^[a-f0-9]{64}$/);assert.notEqual(row.checkout_key_hash,key);
      for(const response of responses) {
        const detail=await call('detail','GET',undefined,'',`http://localhost:3100/api/orders/${number}?token=${response.body.data.trackingToken}`,{orderNumber:number});
        assert.equal(detail.status,200);
      }
      assert.equal((await create({...input,customerName:'Different request'})).status,409);
      assert.equal((await create(input,other.cookie)).status,409);
      assert.equal((await create(input,'')).status,401);
      // Replaying an existing checkout does not depend on current catalogue availability.
      await pool.query("UPDATE products SET publication_status='HIDDEN' WHERE slug=$1",[product.slug]);
      assert.equal((await create()).body.data.orderNumber,number);
      await pool.query("UPDATE products SET publication_status='PUBLISHED' WHERE slug=$1",[product.slug]);
      assert.equal((await call('orders','POST',input,owner.cookie,undefined,undefined,{'Idempotency-Key':'invalid'})).status,400);
      const guestKey=randomUUID();
      const guestCreate=()=>call('orders','POST',input,'',undefined,undefined,{'Idempotency-Key':guestKey});
      assert.equal((await guestCreate()).status,401);
    });
    await check('admin lists have bounded pages, stable ordering and server filters',async()=>{
      const list=await call('admin','GET',undefined,admin.cookie,'http://localhost:3100/api/admin/orders?pageSize=2');
      assert.equal(list.status,200);assert.equal(list.body.data.length,2);assert(list.body.pagination.total>2);
      const next=await call('admin','GET',undefined,admin.cookie,'http://localhost:3100/api/admin/orders?pageSize=2&page=2');
      assert(!next.body.data.some(order=>list.body.data.some(first=>first.orderNumber===order.orderNumber)));
      const filtered=await call('admin','GET',undefined,admin.cookie,'http://localhost:3100/api/admin/orders?status=CANCELLED');
      assert(filtered.body.data.length>0);assert(filtered.body.data.every(order=>order.orderStatus==='CANCELLED'));
      const payments=await call('payments','GET',undefined,admin.cookie,'http://localhost:3100/api/admin/payments?status=VERIFIED&pageSize=1');
      assert.equal(payments.body.data.length,1);assert.equal(payments.body.data[0].verificationStatus,'VERIFIED');
      for(const query of ['page=0','page=-1','pageSize=101','page=NaN','status=UNKNOWN']) {
        assert.equal((await call('admin','GET',undefined,admin.cookie,`http://localhost:3100/api/admin/orders?${query}`)).status,400);
      }
    });
    await check('JSON validation and internal failures have safe, consistent API responses',async()=>{
      const invalid=await routes.orders.POST(new NextRequest('http://localhost:3100/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:'{broken'}));
      assert.equal(invalid.status,400);assert.match((await invalid.json()).error,/JSON/);
      const response=(error)=>require('../../src/lib/api-response.ts').apiErrorResponse(error,'Không thể xử lý.');
      const hidden=response(new Error('private database credential'));
      assert.equal(hidden.status,500);assert.equal((await hidden.json()).error,'Không thể xử lý.');
      const db=globalThis.minhlabPgPool;
      const original=db.query;
      db.query=async()=>{throw new Error('private database detail');};
      try {
        for(const name of ['admin','payments','customer','session','detail','catalog']) {
          const result=await call(name,'GET',undefined,owner.cookie,undefined,{orderNumber:number});
          assert.equal(result.status,500,name);assert.equal(result.body.success,false);assert(!JSON.stringify(result.body).includes('private'));
        }
        assert.equal((await call('login','POST',account('owner@example.test'))).status,500);
      } finally {db.query=original;}
    });
    await require('../lib/test-production-workflow.cjs')({check,call,paymentReview,pool,admin,workshop,operator,reviewer,owner,other,orderInput,product});
    await require('../lib/test-order-returns.cjs')({check,call,paymentReview,pool,admin,workshop,owner,other,orderInput});
    await check('payment review keeps declared transfers visible and only allows archive after rejection',async()=>{
      const baseline=(await call('overview','GET',undefined,admin.cookie)).body.data.metrics.pendingPaymentReviews;
      const countReviews=async()=>(await call('overview','GET',undefined,admin.cookie)).body.data.metrics.pendingPaymentReviews;
      const unreported=await call('orders','POST',orderInput,owner.cookie);
      assert.equal(unreported.status,201,JSON.stringify(unreported.body));
      assert.equal((await call('admin','DELETE',{orderNumber:unreported.body.data.orderNumber},admin.cookie)).status,200);
      assert.equal(await countReviews(),baseline);

      const created=await call('orders','POST',orderInput,owner.cookie);
      assert.equal(created.status,201,JSON.stringify(created.body));
      const number=created.body.data.orderNumber;
      assert.equal(await countReviews(),baseline);
      const declared=await call('declare','POST',{orderNumber:number,transactionReference:'ISOLATED-REVIEW-COUNT'},owner.cookie);
      assert.equal(declared.status,200,JSON.stringify(declared.body));
      assert.equal(await countReviews(),baseline+1);
      await pool.query('UPDATE orders SET admin_archived_at=now() WHERE order_number=$1',[number]);
      assert.equal(await countReviews(),baseline);
      await pool.query('UPDATE orders SET admin_archived_at=NULL WHERE order_number=$1',[number]);
      assert.equal(await countReviews(),baseline+1);
      assert.equal((await call('admin','DELETE',{orderNumber:number},admin.cookie)).status,409);
      assert.equal(await countReviews(),baseline+1);
      const rejected=await call('reject','POST',{orderNumber:number, review: await paymentReview(number, admin.cookie),reason:'Fixture payment mismatch'},admin.cookie);
      assert.equal(rejected.status,200,JSON.stringify(rejected.body));
      assert.equal(await countReviews(),baseline);
      assert.equal((await call('admin','DELETE',{orderNumber:number},admin.cookie)).status,200);
      assert.equal(await countReviews(),baseline);
    });
    await require('../lib/test-custom-print.cjs')({check,call,paymentReview,pool,owner,other,reviewer,admin,workshop,operator,account});
    await require('../lib/test-optional-delegation.cjs')({check,call,paymentReview,pool,owner,other,admin,orderInput,product,account});
    await check('logout revokes the stored session even if the old cookie is replayed',async()=>{
      await call('logout','POST',undefined,other.cookie);
      assert.equal((await call('session','GET',undefined,other.cookie)).body.data,null);
    });
    await check('role changes take effect on existing sessions immediately',async()=>{
      try {
        await assign(admin.body.data.id,'CUSTOMER');
        assert.equal((await call('admin','GET',undefined,admin.cookie)).status,403);
      } finally {
        await assign(admin.body.data.id,'ADMIN');
      }
      assert.equal((await call('session','GET',undefined,admin.cookie)).body.data.role,'ADMIN');
    });
    await check('login attempts are limited per account',async()=>{
      for(let i=0;i<10;i++) await call('login','POST',{email:'unknown@example.test',password:'wrong-password'});
      const limited=await call('login','POST',{email:'unknown@example.test',password:'wrong-password'});
      assert.equal(limited.status,429);assert.match(limited.body.error,/15 phút/);
    });
    await check('cross-origin mutations are rejected',async()=>{
      const {proxy}=require('../../proxy.ts');
      assert.equal(proxy(new NextRequest('http://localhost:3100/api/orders',{method:'POST',headers:{Origin:'https://untrusted.example'}})).status,403);
    });
    await check('email verification queues a single-use token and prevents login until verified',async()=>{
      process.env.MINHLAB_REQUIRE_EMAIL_VERIFICATION='true';
      process.env.RESEND_API_KEY='isolated-test-key-never-sent';process.env.EMAIL_FROM='test@example.test';
      const originalFetch=global.fetch;
      const sent=[];
      global.fetch=async (_url,options)=>{sent.push(JSON.parse(options.body));return new Response(JSON.stringify({id:`test-mail-${sent.length}`}),{status:200});};
      try {
      const pending=await call('register','POST',account('pending@example.test'));
      assert.equal(pending.status,201);assert.equal(pending.body.requiresEmailVerification,true);assert.equal(pending.cookie,undefined);
      assert.equal(sent.length,1);assert.deepEqual(sent[0].to,['pending@example.test']);
      assert.equal((await call('login','POST',account('pending@example.test'))).status,401);
      const mail=(await pool.query("SELECT body_text,status,attempts FROM email_outbox WHERE recipient='pending@example.test' AND notification_type='EMAIL_VERIFICATION'")).rows[0];
      assert.equal(mail.status,'SENT');assert.equal(mail.attempts,1);
      const token=mail.body_text.match(/Mã xác minh: ([0-9]{8})/)[1];
      assert.equal((await call('verifyEmail','POST',{code:token,email:'pending@example.test'})).status,200);
      assert.equal((await call('verifyEmail','POST',{code:token,email:'pending@example.test'})).status,400);
      assert.equal((await call('login','POST',account('pending@example.test'))).status,200);
      const expired=await call('register','POST',account('expired@example.test'));
      const expiredMail=(await pool.query("SELECT body_text FROM email_outbox WHERE recipient='expired@example.test'")).rows[0];
      const expiredToken=expiredMail.body_text.match(/Mã xác minh: ([0-9]{8})/)[1];
      await pool.query("UPDATE account_tokens SET created_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE user_id=$1",[expired.body.data.id]);
      assert.equal((await call('verifyEmail','POST',{code:expiredToken,email:'expired@example.test'})).status,400);
      const resend=await call('register','POST',account('resend@example.test'));
      assert.equal(resend.status,201);
      assert.equal((await call('verificationRequest','POST',{email:'resend@example.test'})).status,200);
      assert.equal(sent.length,4);
      } finally {global.fetch=originalFetch;}
      process.env.MINHLAB_REQUIRE_EMAIL_VERIFICATION='false';
    });
    await check('password reset emails a single-use code, does not enumerate accounts and revokes old sessions',async()=>{
      const originalFetch=global.fetch;
      let sendCount=0;
      let sentText='';
      global.fetch=async (_url,options)=>{sendCount++;sentText=JSON.parse(options.body).text;return new Response(JSON.stringify({id:`test-reset-${sendCount}`}),{status:200});};
      try {
      const logged=await call('login','POST',account('owner@example.test'));
      const known=await call('resetRequest','POST',{email:'owner@example.test'});
      const unknown=await call('resetRequest','POST',{email:'absent@example.test'});
      assert.deepEqual(known.body,unknown.body);
      assert.equal(sendCount,1);
      const mail=(await pool.query("SELECT body_text FROM email_outbox WHERE recipient='owner@example.test' AND notification_type='PASSWORD_RESET'")).rows[0];
      const code=sentText.match(/Mã đặt lại mật khẩu: ([0-9]{8})/)[1];
      assert(!mail.body_text.includes(code));
      const reset={email:'owner@example.test',code,password:'New-isolated-password-2026'};
      assert.equal((await call('resetConfirm','POST',reset)).status,200);
      assert.equal((await call('resetConfirm','POST',reset)).status,400);
      assert.equal((await call('session','GET',undefined,logged.cookie)).body.data,null);
      assert.equal((await call('login','POST',account('owner@example.test'))).status,401);
      assert.equal((await call('login','POST',{email:'owner@example.test',password:'New-isolated-password-2026'})).status,200);
      } finally {global.fetch=originalFetch;}
    });
    await require('../lib/test-auth-reset-postgres.cjs')({
      check,
      pool,
      authService: require('../../src/server/auth.ts').AuthService,
    });
    await check('mail provider failure leaves registration valid and retries the same outbox row',async()=>{
      process.env.MINHLAB_REQUIRE_EMAIL_VERIFICATION='true';
      const originalFetch=global.fetch;
      global.fetch=async()=>new Response('{}',{status:503});
      try {
        const pending=await call('register','POST',account('retry@example.test'));
        assert.equal(pending.status,201);assert.equal(pending.body.requiresEmailVerification,true);
        const failed=(await pool.query("SELECT id,status,attempts FROM email_outbox WHERE recipient='retry@example.test'")).rows[0];
        assert.equal(failed.status,'FAILED');assert.equal(failed.attempts,1);
        await pool.query("UPDATE email_outbox SET retry_after=now()-interval '1 second' WHERE id=$1",[failed.id]);
        global.fetch=async()=>new Response(JSON.stringify({id:'test-retry-ok'}),{status:200});
        const {deliverQueuedMail}=require('../../src/integrations/notifications/mail-delivery.ts');
        assert.equal(await deliverQueuedMail(pool,failed.id),'sent');
        assert.equal(await deliverQueuedMail(pool,failed.id),'empty');
        const recovered=(await pool.query('SELECT status,attempts,provider_message_id FROM email_outbox WHERE id=$1',[failed.id])).rows[0];
        assert.equal(recovered.status,'SENT');assert.equal(recovered.attempts,2);assert.equal(recovered.provider_message_id,'test-retry-ok');
      } finally {global.fetch=originalFetch;process.env.MINHLAB_REQUIRE_EMAIL_VERIFICATION='false';}
    });
    await check('expired account mail is retired without contacting the provider',async()=>{
      await pool.query(`INSERT INTO account_tokens(user_id,purpose,token_hash,expires_at,created_at)
        VALUES($1,'PASSWORD_RESET','fixture-expired',now()-interval '1 minute',now()-interval '31 minutes')`,[other.body.data.id]);
      const mail=(await pool.query(`INSERT INTO email_outbox(dedup_key,recipient,subject,body_text,notification_type)
        VALUES('PASSWORD_RESET-fixture-expired','expired@example.test','Expired fixture','Expired fixture','PASSWORD_RESET')
        RETURNING id`)).rows[0];
      const originalFetch=global.fetch;
      let deliveries=0;
      try {
        global.fetch=async()=>{deliveries++;throw new Error('Expired mail reached the provider');};
        const {deliverQueuedMail}=require('../../src/integrations/notifications/mail-delivery.ts');
        assert.equal(await deliverQueuedMail(pool,mail.id),'discarded');
        assert.equal(await deliverQueuedMail(pool,mail.id),'empty');
        assert.equal(deliveries,0);
        const row=(await pool.query('SELECT status,last_error,sent_at FROM email_outbox WHERE id=$1',[mail.id])).rows[0];
        assert.deepEqual(row,{status:'FAILED',last_error:'ACCOUNT_TOKEN_UNUSABLE',sent_at:null});
      } finally {global.fetch=originalFetch;}
    });
    await require('../lib/test-master-audit.cjs')({check,call,paymentReview,pool,orderInput,product,admin,workshop,operator,owner,account});
    await check('persisted carts reject corrupt data and refresh stale prices from the catalogue',async()=>{
      const {restoreCart,matchesCartItem}=require('../../src/lib/cart.ts');
      const products=(await call('catalog')).body.data.products;
      assert.deepEqual(restoreCart({bad:'input'},products),[]);
      const product=products[0];const restored=restoreCart([{product:{id:product.id,price:1},quantity:3}],products);assert.equal(restored[0].product.price,product.price);
      assert.equal(matchesCartItem({...restored[0],selectedColor:'Red'},product.id,'Blue'),false);
    });
    if(process.env.MINHLAB_QA_ENV_PATH) {
      const qaPath=path.resolve(process.env.MINHLAB_QA_ENV_PATH);
      if(!qaPath.startsWith(path.join(root,'.local')+path.sep))throw new Error('QA environment artifact must stay in .local.');
      await assign(admin.body.data.id,'ADMIN');
      const qaEnv={DATABASE_URL:process.env.DATABASE_URL,MIGRATION_DATABASE_URL:'',NEXT_PUBLIC_SITE_URL:'http://localhost:3191',RESEND_API_KEY:'',EMAIL_FROM:'',TELEGRAM_BOT_TOKEN:'',TELEGRAM_CHAT_ID:'',MINHLAB_ADMIN_EMAIL:'',MINHLAB_ADMIN_PASSWORD:'',MINHLAB_REQUIRE_EMAIL_VERIFICATION:'false',MINHLAB_PRODUCTION_AGENT_ENABLED:'false',MINHLAB_PRODUCTION_AGENT_API_KEY:'',MINHLAB_MANUAL_VIETQR_ENABLED:'true',MINHLAB_VIETQR_BANK_BIN:'970422',MINHLAB_VIETQR_BANK_NAME:'Fixture bank',MINHLAB_VIETQR_ACCOUNT_NUMBER:'0000000000',MINHLAB_VIETQR_ACCOUNT_NAME:'ISOLATED TEST ONLY',...globalThis.minhlabQaPrivateConfig};
      fs.mkdirSync(path.dirname(qaPath),{recursive:true,mode:0o700});fs.writeFileSync(qaPath,JSON.stringify({databaseName,env:qaEnv,privateRoot:globalThis.minhlabQaPrivateConfig?.MINHLAB_PRIVATE_FILES_ROOT}),{mode:0o600});
    }
  } finally {
    if(globalThis.minhlabPgPool) await globalThis.minhlabPgPool.end();
    if(pool) await pool.end();
    // The VPS preflight runs against a PostgreSQL container created solely for this
    // check and removes that whole container after the test process exits. Avoid
    // FORCE-dropping its database while pg pools are closing: PostgreSQL can emit
    // 57P01 on a still-draining pool and turn an otherwise-passing run into a crash.
    const externalDisposableLifecycle = process.env.MINHLAB_EXTERNAL_TEST_DATABASE_LIFECYCLE === 'true';
    if(created && !externalDisposableLifecycle && !(process.env.MINHLAB_QA_ENV_PATH && results.every(r=>r.passed))) await control.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
    await control.end();
    const report={generatedAt:new Date().toISOString(),isolation:'Disposable local database; no mail delivery',runtimePrivilegesTested,passed:results.filter(r=>r.passed).length,failed:results.filter(r=>!r.passed).length,results};
    const reportDirectory = path.join(root,'.local','test-results');
    fs.mkdirSync(reportDirectory,{recursive:true});fs.writeFileSync(path.join(reportDirectory,'production.json'),JSON.stringify(report,null,2)+'\n');
  }
}
main().catch(error=>{process.stderr.write(`${error.stack}\n`);process.exitCode=1;});
