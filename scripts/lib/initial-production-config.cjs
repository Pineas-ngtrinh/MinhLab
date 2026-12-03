const crypto=require('node:crypto');
const CONFIG={
 version:1,since:'2026-11-20T00:00:00+07:00',
 source:'Thiết bị và quy tắc nhóm tay/mirror lấy từ thông tin chủ dự án đã cung cấp. Mapping SKU, envelope, BOM chi tiết, lượng kho và thời gian là cấu hình ban đầu được chủ dự án cho phép tự thiết lập, cần hiệu chỉnh theo slicer/xưởng.',
 sources:['docs/research/production-agent-data-2026-11-10.md','docs/ooad/production-agent/DECISIONS.md'],
 printers:[
  {code:'SATURN-4U-16K',name:'Elegoo Saturn 4 Ultra 16K',technology:'SLA',status:'AVAILABLE',plate:{width:211.68,depth:118.37,height:220,margin:4,spacing:3}},
  {code:'A1-MINI',name:'Bambu Lab A1 mini',technology:'FDM',status:'AVAILABLE',plate:{width:180,depth:180,height:180,margin:4,spacing:3}},
 ],
 profiles:[
  {key:'RESIN-CLEAR',printerCode:'SATURN-4U-16K',material:'High Clear Art Engineering',color:'Clear',appearance:'CLEAR'},
  {key:'RESIN-WHITE',printerCode:'SATURN-4U-16K',material:'Jamghe Art Engineering White',color:'Trắng',appearance:'OPAQUE'},
  {key:'RESIN-BLACK',printerCode:'SATURN-4U-16K',material:'Jamghe Art Engineering Black',color:'Đen',appearance:'OPAQUE'},
  {key:'PETG-ORANGE',printerCode:'A1-MINI',material:'PETG',color:'Cam',appearance:'OPAQUE'},
 ],
 materialAvailable:5000,packagingAvailable:1000,
};
const ROBOTS=new Set(['prod-bdaman-black','prod-bdaman-three-claws','prod-bdaman-white','prod-bdaman-takeshi-robot','super-b-daman-jba-original-sp-3']);
const codeFor=(prefix,value)=>`${prefix}-${crypto.createHash('sha256').update(value).digest('hex').slice(0,12).toUpperCase()}`;
function componentsFor(v){
 const robot=ROBOTS.has(v.slug);const dark=['prod-bdaman-black','prod-bdaman-three-claws'].includes(v.slug);
 const resin=CONFIG.profiles.find(p=>p.key===(robot?(dark?'RESIN-BLACK':'RESIN-WHITE'):'RESIN-CLEAR'));
 const recipe=robot?[
  ['HEAD','Đầu',1,false,{width:30,depth:30,height:30},resin],
  ['ARMS','Nhóm tay trái/phải',2,true,{width:65,depth:25,height:45},resin],
  ['BODY','Thân',1,false,{width:35,depth:30,height:40},resin],
  ['BELLY','Nắp bụng',1,false,{width:25,depth:15,height:20},resin],
  ['LEGS','Nhóm chân',2,false,{width:50,depth:30,height:25},resin],
  ['CORE','Core và cò',1,false,{width:20,depth:15,height:20},CONFIG.profiles.find(p=>p.key==='PETG-ORANGE')],
 ]:[['PART','Cụm phụ kiện',1,false,{width:Math.max(10,Number(v.length_mm)||60),depth:Math.max(10,Number(v.width_mm)||40),height:Math.max(10,Number(v.height_mm)||60)},resin]];
 return recipe.map(([part,name,objectsPerUnit,mirrorRequired,envelope,profile])=>({code:codeFor('LK',`${v.id}:${part}`),kind:'COMPONENT',body:{
  name:`${v.product_name} · ${name}`,unit:'nhóm',routing:'PRINTED',objectsPerUnit,mirrorRequired,
  technology:profile.key.startsWith('PETG')?'FDM':'SLA',material:profile.material,color:profile.color,appearance:profile.appearance,
  geometryCode:`${v.sku}-${part}`,finishedColor:v.color_name||v.variant_name,envelope,
 }}));
}
function batchInput(profile,members,code,weights=new Map()){
 const units=members.reduce((n,m)=>n+m.quantity,0),resin=profile.body.technology==='SLA';
 return{code,profileRevisionId:profile.id,members,durationMinutes:resin?90:Math.max(20,units*25),preparationMinutes:10,plateReleaseMinutes:resin?30:5,finishingMinutes:(resin?30:5)+units*3,materialQuantity:Math.max(1,Math.ceil(members.reduce((n,m)=>n+(weights.get(m.componentRevisionId)||10)*m.quantity,0))),evidenceCode:`INITIAL-CONFIG-${CONFIG.version}-${code}`,resourcesConfirmed:true};
}
module.exports={CONFIG,codeFor,componentsFor,batchInput};
