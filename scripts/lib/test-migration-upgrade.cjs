const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {createHash}=require('node:crypto');const {spawnSync}=require('node:child_process');const {Pool}=require('pg');
module.exports=async function({check,control,databaseName,root}) {
 await check('upgrade from schema 008 preserves existing orders and adds no invented manufacturing approvals',async()=>{
  const name=`${databaseName}_upgrade`;const url=new URL(process.env.MIGRATION_DATABASE_URL);url.pathname=`/${name}`;let pool;
  await control.query(`CREATE DATABASE "${name}"`);
  try {
   pool=new Pool({connectionString:url.toString()});
   await pool.query('CREATE TABLE schema_migrations(filename text PRIMARY KEY,checksum char(64) NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
   const files=fs.readdirSync(path.join(root,'database/migrations')).filter(f=>/^00[1-8]_.*\.sql$/.test(f)).sort();assert.equal(files.length,8);
   for(const filename of files){const sql=fs.readFileSync(path.join(root,'database/migrations',filename),'utf8');await pool.query('BEGIN');try{await pool.query(sql);await pool.query('INSERT INTO schema_migrations(filename,checksum) VALUES($1,$2)',[filename,createHash('sha256').update(sql).digest('hex')]);await pool.query('COMMIT');}catch(e){await pool.query('ROLLBACK');throw e;}}
   const env={...process.env,DATABASE_URL:url.toString(),MIGRATION_DATABASE_URL:url.toString()};
   const seed=spawnSync(process.execPath,['scripts/database/db-seed-catalog.cjs'],{cwd:root,env,encoding:'utf8'});assert.equal(seed.status,0,seed.stderr);
   const variant=(await pool.query('SELECT id FROM product_variants ORDER BY id LIMIT 1')).rows[0].id;
   const order=(await pool.query(`INSERT INTO orders(order_number,customer_name_snapshot,customer_email_snapshot,customer_phone_snapshot,shipping_recipient_name,shipping_recipient_phone,shipping_address_line,shipping_province_name,subtotal,grand_total,required_deposit_amount)
    VALUES('UPGRADE-FIXTURE','Synthetic legacy','legacy@example.test','0901234567','Synthetic legacy','0901234567','Fixture address','Fixture province',1000,1000,1000) RETURNING id`)).rows[0];
   await pool.query("INSERT INTO order_items(order_id,product_variant_id,item_type,item_name_snapshot,quantity,unit_price,line_total) VALUES($1,$2,'READY_PRODUCT','Legacy immutable snapshot',1,1000,1000)",[order.id,variant]);
   const before=(await pool.query('SELECT id,order_number,order_status,grand_total FROM orders WHERE id=$1',[order.id])).rows[0];
   await pool.query("INSERT INTO roles(code,name) VALUES('STAFF','Legacy order staff') ON CONFLICT(code) DO NOTHING");
   const legacy=(await pool.query("INSERT INTO users(email,email_normalized,password_hash,full_name,status) VALUES('legacy-staff@example.test','legacy-staff@example.test','fixture-only','Legacy staff','ACTIVE') RETURNING id")).rows[0];
   await pool.query("INSERT INTO user_roles(user_id,role_id) SELECT $1,id FROM roles WHERE code='STAFF'",[legacy.id]);
   for(let i=0;i<2;i++){const migrated=spawnSync(process.execPath,['scripts/database/db-migrate.cjs'],{cwd:root,env,encoding:'utf8'});assert.equal(migrated.status,0,migrated.stderr);}
   assert.deepEqual((await pool.query('SELECT id,order_number,order_status,grand_total FROM orders WHERE id=$1',[order.id])).rows[0],before);
   const grants=(await pool.query('SELECT r.code,r.is_active FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 ORDER BY r.code',[legacy.id])).rows;
   assert.deepEqual(grants,[{code:'CUSTOMER',is_active:true},{code:'STAFF',is_active:false}]);
   const item=(await pool.query('SELECT manufacturing_revision_id,item_name_snapshot,quantity,unit_price FROM order_items WHERE order_id=$1',[order.id])).rows[0];assert.equal(item.manufacturing_revision_id,null);assert.equal(item.item_name_snapshot,'Legacy immutable snapshot');assert.equal(Number(item.unit_price),1000);
   assert.equal(Number((await pool.query('SELECT count(*) FROM manufacturing_revisions')).rows[0].count),0);assert.equal(Number((await pool.query('SELECT count(*) FROM production_jobs')).rows[0].count),0);
   assert.equal(Number((await pool.query('SELECT count(*) FROM schema_migrations')).rows[0].count),fs.readdirSync(path.join(root,'database/migrations')).filter(f=>f.endsWith('.sql')).length);
  }finally{if(pool)await pool.end();await control.query(`DROP DATABASE "${name}" WITH(FORCE)`);}
 });
 await check('upgrade from schema 038 migrates FILE_REVIEWER and PRINT_OPERATOR grants to WORKSHOP_OPERATOR without ADMIN access and supports later role edits',async()=>{
  const name=`${databaseName}_upgrade_038`;const url=new URL(process.env.MIGRATION_DATABASE_URL);url.pathname=`/${name}`;let pool;
  await control.query(`CREATE DATABASE "${name}"`);
  try {
   pool=new Pool({connectionString:url.toString()});
   await pool.query('CREATE TABLE schema_migrations(filename text PRIMARY KEY,checksum char(64) NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
   const files=fs.readdirSync(path.join(root,'database/migrations')).filter(f=>/^\d+_.*\.sql$/.test(f)&&Number(f.slice(0,3))<=38).sort();
   assert.equal(files.length,38);
   for(const filename of files){
    const sql=fs.readFileSync(path.join(root,'database/migrations',filename),'utf8');
    await pool.query('BEGIN');
    try{
     await pool.query(sql);
     await pool.query('INSERT INTO schema_migrations(filename,checksum) VALUES($1,$2)',[filename,createHash('sha256').update(sql).digest('hex')]);
     await pool.query('COMMIT');
    }catch(e){await pool.query('ROLLBACK');throw e;}
   }
   const createUser=async(email,fullName,roleCodes)=>{
    const userId=(await pool.query("INSERT INTO users(email,email_normalized,password_hash,full_name,status,email_verified_at) VALUES($1,$1,'fixture-only',$2,'ACTIVE',now()) RETURNING id",[email,fullName])).rows[0].id;
    for(const code of roleCodes){
     await pool.query('INSERT INTO user_roles(user_id,role_id) SELECT $1,id FROM roles WHERE code=$2 ON CONFLICT DO NOTHING',[userId,code]);
    }
    return userId;
   };
   // Simulate a live schema-038 database where ADMIN, FILE_REVIEWER, PRINT_OPERATOR, and retired STAFF exist in roles.
   await pool.query(`INSERT INTO roles(code,name,is_active) VALUES
    ('ADMIN','Quản trị viên',true),
    ('FILE_REVIEWER','Nhân viên duyệt tệp',true),
    ('PRINT_OPERATOR','Kỹ thuật viên in',true),
    ('STAFF','Legacy order staff',false)
    ON CONFLICT(code) DO NOTHING`);
   const adminId=await createUser('upgrade038-admin@example.test','Upgrade Admin',['CUSTOMER','ADMIN']);
   const reviewerId=await createUser('upgrade038-reviewer@example.test','Upgrade Reviewer',['CUSTOMER','FILE_REVIEWER']);
   const operatorId=await createUser('upgrade038-operator@example.test','Upgrade Operator',['CUSTOMER','PRINT_OPERATOR']);
   const combinedId=await createUser('upgrade038-both@example.test','Upgrade Combined',['CUSTOMER','FILE_REVIEWER','PRINT_OPERATOR']);
   const env={...process.env,DATABASE_URL:url.toString(),MIGRATION_DATABASE_URL:url.toString()};
   for(let i=0;i<2;i++){
    const migrated=spawnSync(process.execPath,['scripts/database/db-migrate.cjs'],{cwd:root,env,encoding:'utf8'});
    assert.equal(migrated.status,0,migrated.stderr);
   }
   const activeRoles=(await pool.query('SELECT code FROM roles WHERE is_active=true ORDER BY code')).rows.map(r=>r.code);
   assert.deepEqual(activeRoles,['ADMIN','CUSTOMER','WORKSHOP_OPERATOR']);
   const retiredRoles=(await pool.query("SELECT code FROM roles WHERE is_active=false AND code IN ('STAFF','FILE_REVIEWER','PRINT_OPERATOR') ORDER BY code")).rows.map(r=>r.code);
   assert.deepEqual(retiredRoles,['FILE_REVIEWER','PRINT_OPERATOR','STAFF']);
   const readGrants=async(userId)=>(await pool.query('SELECT r.code,r.is_active FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 ORDER BY r.code',[userId])).rows;
   assert.deepEqual(await readGrants(reviewerId),[
    {code:'CUSTOMER',is_active:true},
    {code:'FILE_REVIEWER',is_active:false},
    {code:'WORKSHOP_OPERATOR',is_active:true},
   ]);
   assert.deepEqual(await readGrants(operatorId),[
    {code:'CUSTOMER',is_active:true},
    {code:'PRINT_OPERATOR',is_active:false},
    {code:'WORKSHOP_OPERATOR',is_active:true},
   ]);
   assert.deepEqual(await readGrants(combinedId),[
    {code:'CUSTOMER',is_active:true},
    {code:'FILE_REVIEWER',is_active:false},
    {code:'PRINT_OPERATOR',is_active:false},
    {code:'WORKSHOP_OPERATOR',is_active:true},
   ]);
   const adminGrants=(await pool.query("SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE r.code='ADMIN' AND ur.user_id=ANY($1::uuid[])",[[reviewerId,operatorId,combinedId]])).rows;
   assert.equal(adminGrants.length,0,'Migration 039 must never auto-grant ADMIN');

   // Verify runtime AuthRepository and TeamManagementService behavior after migration + later role edit.
   require('./register-typescript.cjs');
   const {PostgresAuthRepository}=require('../../src/repositories/auth/auth.repository.ts');
   const {PostgresTeamManagementRepository}=require('../../src/repositories/auth/team-management.repository.ts');
   const {createTeamManagementService}=require('../../src/services/auth/team-management.service.ts');
   const authRepo=new PostgresAuthRepository(pool);
   assert.equal((await authRepo.findAccount('upgrade038-reviewer@example.test'))?.role,'WORKSHOP_OPERATOR');
   assert.equal((await authRepo.findAccount('upgrade038-operator@example.test'))?.role,'WORKSHOP_OPERATOR');
   const teamService=createTeamManagementService({
    requireVerifiedEmail:()=>false,
    transaction:async(op)=>{
     const client=await pool.connect();
     try{await client.query('BEGIN');const res=await op(new PostgresTeamManagementRepository(client));await client.query('COMMIT');return res;}
     catch(e){await client.query('ROLLBACK');throw e;}
     finally{client.release();}
    },
   });
   const listed=await teamService.accounts({id:adminId,role:'ADMIN'},{page:1,pageSize:25,search:'upgrade038-'});
   const listedReviewer=listed.data.find(a=>a.id===reviewerId);
   assert.deepEqual(listedReviewer.roles,['CUSTOMER','WORKSHOP_OPERATOR']);
   assert.equal(listedReviewer.effectiveRole,'WORKSHOP_OPERATOR');
   // Re-assigning WORKSHOP_OPERATOR is a clean no-op despite retained inactive PRINT_OPERATOR row.
   const unchanged=await teamService.assign({id:adminId,role:'ADMIN'},{userId:operatorId,role:'WORKSHOP_OPERATOR',expectedRoles:['CUSTOMER','WORKSHOP_OPERATOR'],reason:'Keep workshop access'});
   assert.equal(unchanged.unchanged,true);
   // Demoting migrated FILE_REVIEWER to CUSTOMER succeeds cleanly and leaves only CUSTOMER active.
   const demoted=await teamService.assign({id:adminId,role:'ADMIN'},{userId:reviewerId,role:'CUSTOMER',expectedRoles:['CUSTOMER','WORKSHOP_OPERATOR'],reason:'End workshop duty'});
   assert.equal(demoted.unchanged,false);
   assert.equal(demoted.account.effectiveRole,'CUSTOMER');
   assert.deepEqual(await readGrants(reviewerId),[{code:'CUSTOMER',is_active:true}]);
   assert.equal((await authRepo.findAccount('upgrade038-reviewer@example.test'))?.role,'CUSTOMER');
  }finally{if(pool)await pool.end();await control.query(`DROP DATABASE "${name}" WITH(FORCE)`);}
 });
 await check('upgrade from schema 039 to 040 is idempotent, preserves existing records without inventing historical performers, and grants minhlab_app access',async()=>{
  const name=`${databaseName}_upgrade_039`;const url=new URL(process.env.MIGRATION_DATABASE_URL);url.pathname=`/${name}`;let pool;
  await control.query(`CREATE DATABASE "${name}"`);
  try {
   pool=new Pool({connectionString:url.toString()});
   await pool.query('CREATE TABLE schema_migrations(filename text PRIMARY KEY,checksum char(64) NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
   const files=fs.readdirSync(path.join(root,'database/migrations')).filter(f=>/^\d+_.*\.sql$/.test(f)&&Number(f.slice(0,3))<=39).sort();
   assert.equal(files.length,39);
   for(const filename of files){
    const sql=fs.readFileSync(path.join(root,'database/migrations',filename),'utf8');
    await pool.query('BEGIN');
    try{
     await pool.query(sql);
     await pool.query('INSERT INTO schema_migrations(filename,checksum) VALUES($1,$2)',[filename,createHash('sha256').update(sql).digest('hex')]);
     await pool.query('COMMIT');
    }catch(e){await pool.query('ROLLBACK');throw e;}
   }
   const u1=(await pool.query("INSERT INTO users(email,email_normalized,password_hash,full_name,status,email_verified_at) VALUES('u039-op@example.test','u039-op@example.test','fixture','Op 039','ACTIVE',now()) RETURNING id")).rows[0].id;
   const cust=(await pool.query("INSERT INTO users(email,email_normalized,password_hash,full_name,status,email_verified_at) VALUES('u039-c@example.test','u039-c@example.test','fixture','Cust 039','ACTIVE',now()) RETURNING id")).rows[0].id;
   const printer=(await pool.query("INSERT INTO printers(printer_code,name,technology,status) VALUES('P039','Printer 039','FDM','AVAILABLE') RETURNING id")).rows[0].id;
   const env={...process.env,DATABASE_URL:url.toString(),MIGRATION_DATABASE_URL:url.toString()};
   assert.equal(spawnSync(process.execPath,['scripts/database/db-seed-catalog.cjs'],{cwd:root,env,encoding:'utf8'}).status,0);
   const variant=(await pool.query('SELECT id FROM product_variants ORDER BY id LIMIT 1')).rows[0].id;
   const order=(await pool.query(`INSERT INTO orders(order_number,customer_id,customer_name_snapshot,customer_email_snapshot,customer_phone_snapshot,shipping_recipient_name,shipping_recipient_phone,shipping_address_line,shipping_province_name,order_status,payment_status,payment_timing,subtotal,grand_total)
     VALUES('ORD-039',$1,'Cust 039','u039-c@example.test','0901234567','Cust 039','0901234567','1 Addr','HCM','IN_PRODUCTION','PAID','PREPAID',100000,100000) RETURNING id`,[cust])).rows[0].id;
   const item=(await pool.query(`INSERT INTO order_items(order_id,product_variant_id,item_type,item_name_snapshot,quantity,unit_price,line_total)
     VALUES($1,$2,'READY_PRODUCT','Product 039',1,100000,100000) RETURNING id`,[order,variant])).rows[0].id;
   const jobAssigned=(await pool.query(`INSERT INTO production_jobs(job_number,order_item_id,assigned_printer_id,assigned_operator_id,status,planned_start_at,planned_finish_at)
     VALUES('JOB-039-A',$1,$2,$3,'COMPLETED',now()-interval '2 hours',now()-interval '1 hour') RETURNING id`,[item,printer,u1])).rows[0].id;
   const jobUnassigned=(await pool.query(`INSERT INTO production_jobs(job_number,order_item_id,assigned_printer_id,status,planned_start_at,planned_finish_at)
     VALUES('JOB-039-U',$1,$2,'QUEUED',now()+interval '1 hour',now()+interval '2 hours') RETURNING id`,[item,printer])).rows[0].id;
   const reqClosed=(await pool.query(`INSERT INTO print_requests(request_number,customer_id,status,closed_reason,closed_at,assigned_reviewer_id)
     VALUES('YC-039-C',$1,'CLOSED','CONVERTED',now(),$2) RETURNING id`,[cust,u1])).rows[0].id;
   for(let i=0;i<2;i++){
    const migrated=spawnSync(process.execPath,['scripts/database/db-migrate.cjs'],{cwd:root,env,encoding:'utf8'});
    assert.equal(migrated.status,0,migrated.stderr);
   }
   const jobs=(await pool.query('SELECT id,assigned_operator_id,assigned_qc_id,started_by,finished_by,assignment_version FROM production_jobs WHERE id=ANY($1::uuid[]) ORDER BY job_number',[[jobAssigned,jobUnassigned]])).rows;
   assert.equal(jobs[0].assigned_operator_id,u1);
   assert.equal(jobs[0].assigned_qc_id,null);
   assert.equal(jobs[0].started_by,null,'Migration 040 must NOT invent historical started_by');
   assert.equal(jobs[0].finished_by,null,'Migration 040 must NOT invent historical finished_by');
   assert.equal(jobs[0].assignment_version,1);
   assert.equal(jobs[1].assigned_operator_id,null);
   assert.equal(jobs[1].started_by,null);
   const oi=(await pool.query('SELECT custom_assigned_packer_id,custom_packed_by,custom_dispatch_ready_by,custom_assignment_version FROM order_items WHERE id=$1',[item])).rows[0];
   assert.deepEqual(oi,{custom_assigned_packer_id:null,custom_packed_by:null,custom_dispatch_ready_by:null,custom_assignment_version:1});
   const reqRow=(await pool.query('SELECT status,closed_reason,assigned_reviewer_id,assignment_version,technical_findings,technical_flag FROM print_requests WHERE id=$1',[reqClosed])).rows[0];
   assert.deepEqual(reqRow,{status:'CLOSED',closed_reason:'CONVERTED',assigned_reviewer_id:u1,assignment_version:1,technical_findings:null,technical_flag:false});
   const appRole=(await pool.query("SELECT 1 FROM pg_roles WHERE rolname='minhlab_app'")).rowCount>0;
   if(appRole){
    await require('./grant-runtime.cjs').grantRuntimePrivileges(pool);
    const grants=(await pool.query(`SELECT
     has_column_privilege('minhlab_app','order_items','custom_assigned_packer_id','UPDATE') AS can_assign_custom_packer,
     has_column_privilege('minhlab_app','order_items','custom_packed_by','UPDATE') AS can_custom_packed_by,
     has_column_privilege('minhlab_app','order_items','custom_dispatch_ready_by','UPDATE') AS can_custom_ready_by,
     has_column_privilege('minhlab_app','order_items','custom_assignment_version','UPDATE') AS can_custom_version`)).rows[0];
    assert.deepEqual(grants,{can_assign_custom_packer:true,can_custom_packed_by:true,can_custom_ready_by:true,can_custom_version:true});
   }
  }finally{if(pool)await pool.end();await control.query(`DROP DATABASE "${name}" WITH(FORCE)`);}
 });
 await check('upgrade from schema 040 to 041 is idempotent, initializes disabled shipping_promotion and grants minhlab_app access',async()=>{
  const name=`${databaseName}_upgrade_040`;const url=new URL(process.env.MIGRATION_DATABASE_URL);url.pathname=`/${name}`;let pool;
  await control.query(`CREATE DATABASE "${name}"`);
  try {
   pool=new Pool({connectionString:url.toString()});
   await pool.query('CREATE TABLE schema_migrations(filename text PRIMARY KEY,checksum char(64) NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
   const files=fs.readdirSync(path.join(root,'database/migrations')).filter(f=>/^\d+_.*\.sql$/.test(f)&&Number(f.slice(0,3))<=40).sort();
   assert.equal(files.length,40);
   for(const filename of files){
    const sql=fs.readFileSync(path.join(root,'database/migrations',filename),'utf8');
    await pool.query('BEGIN');
    try{
     await pool.query(sql);
     await pool.query('INSERT INTO schema_migrations(filename,checksum) VALUES($1,$2)',[filename,createHash('sha256').update(sql).digest('hex')]);
     await pool.query('COMMIT');
    }catch(e){await pool.query('ROLLBACK');throw e;}
   }
   const env={...process.env,DATABASE_URL:url.toString(),MIGRATION_DATABASE_URL:url.toString()};
   for(let i=0;i<2;i++){
    const migrated=spawnSync(process.execPath,['scripts/database/db-migrate.cjs'],{cwd:root,env,encoding:'utf8'});
    assert.equal(migrated.status,0,migrated.stderr);
   }
   const promo=(await pool.query('SELECT id,enabled,starts_on,ends_on,revision FROM shipping_promotion')).rows;
   assert.deepEqual(promo,[{id:true,enabled:false,starts_on:null,ends_on:null,revision:1}]);
   const appRole=(await pool.query("SELECT 1 FROM pg_roles WHERE rolname='minhlab_app'")).rowCount>0;
   if(appRole){
    await require('./grant-runtime.cjs').grantRuntimePrivileges(pool);
    const grants=(await pool.query(`SELECT
     has_table_privilege('minhlab_app','shipping_promotion','SELECT') AS can_read,
     has_table_privilege('minhlab_app','shipping_promotion','UPDATE') AS can_update,
     has_table_privilege('minhlab_app','shipping_promotion','DELETE') AS can_delete`)).rows[0];
    assert.deepEqual(grants,{can_read:true,can_update:true,can_delete:false});
   }
  }finally{if(pool)await pool.end();await control.query(`DROP DATABASE "${name}" WITH(FORCE)`);}
 });
};
