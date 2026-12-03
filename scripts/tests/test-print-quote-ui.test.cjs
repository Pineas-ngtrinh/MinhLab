const {test}=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
require('../lib/register-typescript.cjs');require.extensions['.tsx']=require.extensions['.ts'];
const React=require('react');const {renderToStaticMarkup}=require('react-dom/server');
const original=Module._load;let preset;
let requestTechnology='FDM';let quoteStatus='ready';
const submissionState=[];
Module._load=function(name,parent,...rest){
  if(parent?.filename.endsWith('/RequestSubmissionForm.tsx')){
    if(name==='react')return {
      ...React,
      useRef:current=>({current}),
      useState:initial=>[initial,value=>submissionState.push(value)],
    };
    if(name==='../../context/AuthContext')return {useAuth:()=>({isAuthReady:true,user:{role:'CUSTOMER'}})};
  }
  if(name==='./usePrintRequest')return {usePrintRequest:()=>({handleValidate(){},rawFile:null,quantity:'3',material:'PLA Basic',color:'Đen',purpose:'Mô hình',scalePercent:'75',infillPercent:'80',layerHeight:'0.20mm',notes:'',fullName:'Khách',phone:'0900000000',confirmedRights:true,hasValidScale:true,hasValidQuantity:true,technology:requestTechnology,referenceQuote:quoteStatus?{status:quoteStatus}:null})};
  if(['./PrintFilePanel','./PrintConfigurationPanel','./PrintSummaryModal'].includes(name))return {[name.slice(2)]:()=>null};
  if(name==='../print-requests/RequestSubmissionForm')return {RequestSubmissionForm:props=>{preset=props.preset;return null;}};
  if(name==='../common/ModalDialog')return {ModalDialog:({children})=>children};
  return original.call(this,name,parent,...rest);
};
let PrintRequestForm,PrintSummaryModal,RequestSubmissionForm;
try {
  ({PrintRequestForm}=require('../../src/components/print-request/PrintRequestForm.tsx'));
  ({PrintSummaryModal}=require('../../src/components/print-request/PrintSummaryModal.tsx'));
  ({RequestSubmissionForm}=require('../../src/components/print-requests/RequestSubmissionForm.tsx'));
}finally{Module._load=original;}
test('the actual page passes all selected print settings to the official submission',()=>{
  renderToStaticMarkup(React.createElement(PrintRequestForm));
  assert.equal(preset.quantity,3);assert.equal(preset.technology,'FDM');assert.equal(preset.needsConsultation,false);assert.match(preset.purpose,/Tỷ lệ mong muốn: 75%/);assert.match(preset.purpose,/Mật độ ruột: 80%/);assert.match(preset.purpose,/Chiều cao lớp: 0.20mm/);assert.equal(preset.validationError,null);
});
test('resin shows direct contact without a submission form; unpriced FDM keeps consultation',()=>{
  requestTechnology='RESIN';quoteStatus=null;
  preset=undefined;
  const html=renderToStaticMarkup(React.createElement(PrintRequestForm));
  assert.equal(preset,undefined);assert.match(html,/Chat Zalo/);assert.match(html,/Nhắn Fanpage/);assert.match(html,/tel:0969620230/);assert.doesNotMatch(html,/<form|official-print-request/);
  requestTechnology='FDM';quoteStatus='review';
  renderToStaticMarkup(React.createElement(PrintRequestForm));
  assert.equal(preset.technology,'FDM');assert.equal(preset.needsConsultation,true);
  requestTechnology='FDM';quoteStatus='ready';
});
test('the official form blocks unchecked file submissions before any upload',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>{throw new Error('Unexpected request');});
  const form=RequestSubmissionForm({preset:{
    file:new File(['STL fixture'],'fixture.stl'),quantity:1,material:'PLA',color:'Đen',
    purpose:'Mô hình',note:'',name:'Khách',phone:'0900000000',rights:false,
  }});
  await form.props.onSubmit({preventDefault(){}});
  assert.equal(fetch.mock.callCount(),0);
  assert(submissionState.includes('Vui lòng xác nhận bạn có quyền sử dụng tệp in này.'));
});
test('official submission includes the selected consultation type and requester Zalo phone',async()=>{
  const originalFormData=globalThis.FormData;const originalFetch=globalThis.fetch;const calls=[];
  globalThis.FormData=class {get(name){return name==='buyerPhone'?'0911111111':'';}};
  globalThis.fetch=async(_url,options)=>{calls.push(JSON.parse(options.body));return {ok:true,json:async()=>({success:true,data:{id:'request-id'}})};};
  try {
    const form=RequestSubmissionForm({preset:{file:null,technology:'RESIN',needsConsultation:true,quantity:1,material:'Resin (SLA)',color:'Trong',purpose:'Miniature',note:'Hoàn thiện bóng',name:'Khách',phone:'0900000000',rights:false}});
    await form.props.onSubmit({preventDefault(){},currentTarget:{}});
    assert.equal(calls.length,1);assert.equal(calls[0].input.technology,'RESIN');assert.equal(calls[0].input.needsConsultation,true);assert.equal(calls[0].input.contact.buyerPhone,'0911111111');
  } finally {globalThis.FormData=originalFormData;globalThis.fetch=originalFetch;}
});
const model={showSummary:true,setShowSummary(){},selectedFile:{name:'box.stl',size:'1 MB'},fullName:'Khách',phone:'0900000000',detectedDims:null,formatDimension:String,scaleValue:100,scaledDimensionsCm:null,technology:'FDM',material:'PLA',color:'Đen',layerHeight:'.2 mm',infillPercent:'15',quantity:'1',purpose:'Mô hình',notes:'',quantityEstimate:null,handleCopy(){},copied:false,copyError:'',handleSendZalo(){},handleSendEmail(){}};
test('summary displays resources separately and never treats the reference as an accepted quote',()=>{
  const html=renderToStaticMarkup(React.createElement(PrintSummaryModal,{model:{...model,referenceQuote:{status:'ready',referencePriceVnd:50000,lowPriceVnd:40000,highPriceVnd:60000,massG:12.34,modelTimeHours:1.5}}}));
  assert.match(html,/12.34 g/);assert.match(html,/1 giờ 30 phút/);assert.match(html,/Đây là giá tham khảo/);
  assert.match(html,/Sao chép nội dung/);assert.match(html,/dán nội dung/);assert.doesNotMatch(html,/Liên kết chỉ điền nội dung/);
  const buttons=markup=>Array.from(markup.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g),match=>match[0]);
  const beforeCopy=buttons(html).find(button=>button.includes('Sao chép trước để mở Zalo'));
  assert.match(beforeCopy ?? '', /^<button[^>]*\bdisabled=""/);
  const copiedHtml=renderToStaticMarkup(React.createElement(PrintSummaryModal,{model:{...model,copied:true,zaloReady:true}}));
  const afterCopy=buttons(copiedHtml).find(button=>button.includes('<span>Mở Zalo để dán và gửi</span>'));
  assert.ok(afterCopy);
  assert.doesNotMatch(afterCopy, /^<button[^>]*\bdisabled=/);
});
test('manual-review summaries do not display quantities or numeric reference quotes',()=>{
  const html=renderToStaticMarkup(React.createElement(PrintSummaryModal,{model:{...model,referenceQuote:{status:'review',message:'Cần kiểm tra'}}}));
  assert.doesNotMatch(html,/Nhựa ước tính|Thời gian in \/ sản phẩm|Khoảng dự kiến/);assert.match(html,/Chưa xác định/);
});
