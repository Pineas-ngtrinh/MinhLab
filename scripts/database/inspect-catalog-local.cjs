/** Read-only public catalogue metadata; no customer, account or environment-file access. */
const {Client}=require('pg');const fs=require('node:fs');const path=require('node:path');
const expected=['ĐẾ CHÂN DÒNG E-UNIT','Magazine B-Daman Wild Wyvern','SUPER B-DAMAN JBA ORIGINAL'];
const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9]/g,'');
async function main(){
 const c=new Client({host:'127.0.0.1',port:5433,database:'minhlab',user:'minhlab_dev',connectionTimeoutMillis:5000});
 try{
  await c.connect();await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const identity=(await c.query('SELECT current_database() AS database,current_user AS role,inet_server_port() AS port')).rows[0];
  const products=(await c.query(`SELECT p.id,p.product_code,p.name,p.slug,p.publication_status,p.compliance_status,p.production_mode,p.created_at,p.updated_at,
   c.name AS category_name,c.slug AS category_slug,
   (SELECT count(*)::int FROM product_images i WHERE i.product_id=p.id) AS image_count,
   COALESCE((SELECT jsonb_agg(jsonb_build_object('id',v.id,'sku',v.sku,'name',v.variant_name,'status',v.status,'price',v.sale_price) ORDER BY v.id) FROM product_variants v WHERE v.product_id=p.id),'[]'::jsonb) AS variants
   FROM products p JOIN categories c ON c.id=p.category_id ORDER BY p.created_at,p.id`)).rows;
  await c.query('COMMIT');
  const matches=expected.map(name=>({expected:name,matches:products.filter(product=>normalize(product.name)===normalize(name)).map(product=>({id:product.id,name:product.name,publication:product.publication_status,compliance:product.compliance_status}))}));
  const dir=path.join(__dirname,'../../.local/agent-review');fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const output=path.join(dir,'local-catalog-inventory.json');fs.writeFileSync(output,JSON.stringify({capturedAt:new Date().toISOString(),identity,products,matches},null,2)+'\n',{mode:0o600});
  for(const product of products)console.log(`${product.product_code} · ${product.name} · ${product.publication_status}/${product.compliance_status}`);
  for(const match of matches)console.log(`${match.expected}: ${match.matches.length?'có trong local':'chưa tìm thấy trong local'}`);
  console.log(`Kết quả: ${output}\nChỉ kiểm kê; không sửa sản phẩm hoặc giá.`);
 }finally{await c.end();}
}
main().catch(error=>{console.error(`Không kiểm kê được catalogue: ${error.code??'ERROR'} · ${error.message}`);process.exitCode=1;});
