const {test}=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
require('../lib/register-typescript.cjs');require.extensions['.tsx']=require.extensions['.ts'];
const React=require('react');
let registerCall;
let authUser;
const load=Module._load;
Module._load=function(name,parent,...args){
  if(name==='next/navigation')return {useRouter:()=>({push(){},replace(){}})};
  if(name.endsWith('/context/AuthContext'))return {useAuth:()=>({register:input=>registerCall(input),user:authUser,isAuthenticated:!!authUser,isAuthReady:true})};
  return load.call(this,name,parent,...args);
};
let Register,Verification,CustomerAccount,TelegramLinkPanel,AccountActionForm;
try {
  Register=require('../../app/dang-ky/page.tsx').default;
  Verification=require('../../src/components/auth/EmailCodeVerification.tsx').EmailCodeVerification;
  CustomerAccount=require('../../src/components/account/CustomerAccount.tsx').CustomerAccount;
  TelegramLinkPanel=require('../../src/components/account/TelegramLinkPanel.tsx').TelegramLinkPanel;
  AccountActionForm=require('../../src/components/auth/AccountActionForm.tsx').default;
} finally {Module._load=load;}

// Exercise the real handlers across renders while keeping network and account storage isolated.
function withHooks(Component,props,action){
  const original={useState:React.useState,useRef:React.useRef};
  let cursor=0;const slots=[];
  React.useState=initial=>{const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];};
  React.useRef=initial=>{const i=cursor++;return slots[i]??(slots[i]={current:initial});};
  const render=()=>{cursor=0;return Component(props);};
  return Promise.resolve().then(()=>action(render)).finally(()=>Object.assign(React,original));
}
function elements(tree){
  if(!React.isValidElement(tree))return [];
  return [tree,...React.Children.toArray(tree.props.children).flatMap(elements)];
}
const find=(tree,predicate)=>elements(tree).find(predicate);
const form=tree=>find(tree,x=>x.type==='form');
const input=(tree,id)=>find(tree,x=>x.type==='input'&&x.props.id===id);
const submit=tree=>form(tree).props.onSubmit({preventDefault(){}});
const messages=tree=>elements(tree).filter(x=>x.props.role==='alert').map(x=>React.Children.toArray(x.props.children).join('')).join(' ');

test('session restore waits through a temporary failure and only marks a confirmed guest ready', async (t) => {
  const {AuthProvider}=require('../../src/context/AuthContext.tsx');
  let setup;
  t.mock.method(React, 'useEffect', (effect) => { setup=effect; });
  const fixture={id:'fixture',email:'fixture@example.test',fullName:'Fixture',phone:null,role:'CUSTOMER'};
  let restoredUser=fixture;
  let attempts=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'/api/session');
    assert.equal(options.credentials,'same-origin');
    if(++attempts===1) return new Response('Temporarily unavailable',{status:503});
    return Response.json({success:true,data:restoredUser});
  });
  t.mock.timers.enable({apis:['setTimeout']});
  const settled=()=>new Promise(resolve=>setImmediate(resolve));
  await withHooks(AuthProvider,{},async render=>{
    render();
    const dispose=setup();
    try {
      await settled();
      assert.equal(render().props.value.isAuthReady,false);
      assert.equal(render().props.value.isAuthenticated,false);
      t.mock.timers.tick(800);
      await settled();
      assert.equal(render().props.value.isAuthReady,true);
      assert.deepEqual(render().props.value.user,fixture);
    } finally { dispose(); }
    restoredUser=null;
    const disposeGuest=setup();
    try {
      await settled();
      assert.equal(render().props.value.isAuthReady,true);
      assert.equal(render().props.value.user,null);
    } finally { disposeGuest(); }
  });
});

test('forgot password accepts an emailed code on the same page and checks the password confirmation',async()=>{
  const originalFetch=global.fetch;
  const requests=[];
  global.fetch=async(url,{body})=>{requests.push([url,JSON.parse(body)]);return new Response(JSON.stringify({success:true}));};
  try {
    await withHooks(AccountActionForm,{mode:'request'},async render=>{
      const change=(id,value)=>input(render(),id).props.onChange({target:{value}});
      change('account-email','fixture@example.test');
      await submit(render());
      assert.deepEqual(requests,[['/api/auth/password-reset',{email:'fixture@example.test'}]]);
      assert.equal(input(render(),'reset-code').props.autoComplete,'one-time-code');
      change('reset-code','00123456');
      change('new-password','new-fixture-password');
      change('confirm-password','typo-fixture-password');
      await submit(render());
      assert.match(messages(render()),/không trùng khớp/);
      assert.equal(requests.length,1);
      change('confirm-password','new-fixture-password');
      await submit(render());
      assert.deepEqual(requests[1],['/api/auth/password-reset/confirm',{email:'fixture@example.test',code:'00123456',password:'new-fixture-password'}]);
      assert.equal(input(render(),'reset-code'),undefined);
    });
  } finally {global.fetch=originalFetch;}
});

test('customers have no Telegram link or controls and admins can use the linking panel', () => {
  const {renderToStaticMarkup}=require('react-dom/server');
  const render=Component=>renderToStaticMarkup(React.createElement(Component));
  authUser={id:'fixture',email:'fixture@example.test',fullName:'Tài khoản kiểm thử',phone:null,role:'CUSTOMER'};
  try {
    const account = render(CustomerAccount);
    assert.doesNotMatch(account, /lien-ket-telegram/);
    assert.match(account, /yeu-cau-in/);
    assert.match(account, /Cập nhật thông tin cá nhân/);
    assert.match(account, /Góp ý cho MinhLab.*Xem đơn đã giao.*Lịch Sử Đơn Hàng Của Bạn/);
    for (const role of ['CUSTOMER','WORKSHOP_OPERATOR']) {
      authUser={...authUser,role};
      assert.match(render(TelegramLinkPanel), /Chỉ quản trị viên/);
      assert.doesNotMatch(render(TelegramLinkPanel), /<button/);
    }
    authUser={...authUser,role:'ADMIN'};
    assert.match(render(TelegramLinkPanel), /<button[^>]*>Liên kết Telegram<\/button>/);
  } finally { authUser=undefined; }
});

test('registration can be corrected after invalid input, blocks concurrent sends and opens email verification',async(t)=>{
  let calls=0,resolve;
  const NativeFormData = globalThis.FormData;
  const deliveryAddress = {};
  globalThis.FormData = class extends NativeFormData {
    constructor() { super(); for (const [key, value] of Object.entries(deliveryAddress)) this.set(key, value); }
  };
  t.after(() => { globalThis.FormData = NativeFormData; });
  registerCall=(input)=>{
    assert.equal(input.phone,'0901234567');
    assert.deepEqual(input.deliveryAddress,deliveryAddress);
    calls++;return new Promise(r=>{resolve=r;});
  };
  await withHooks(Register,{},async render=>{
    let tree=render();assert.equal(form(tree).props.noValidate,true);
    for(const [id,value] of [['register-name','Fixture'],['register-email','fixture@example.test'],['register-phone','0901234567'],['register-password','short'],['register-password-confirm','short']]){
      const field=input(tree,id);assert(field,`missing ${id}`);field.props.onChange({target:{value}});
    }
    tree=render();await submit(tree);assert.equal(calls,0);
    assert(find(render(), x => typeof x.props.children === 'string' && x.props.children.includes('đầy đủ')));
    Object.assign(deliveryAddress,{addressLine:'12 Đường Mẫu',wardName:'Phường Mẫu',provinceName:'TP Hồ Chí Minh'});
    await submit(render());assert.equal(calls,0);
    tree=render();assert(elements(tree).some(x=>typeof x.props.children==='string'&&x.props.children.includes('tối thiểu')));
    input(tree,'register-password').props.onChange({target:{value:'Fixture-password-2026'}});
    input(tree,'register-password-confirm').props.onChange({target:{value:'Fixture-password-2026'}});
    tree=render();const pending=submit(tree);await submit(tree);assert.equal(calls,1);
    resolve({requiresEmailVerification:true});await pending;
    assert(find(render(),x=>x.type===Verification));
  });
});

test('verification reports Vietnamese errors and resend requires an email but no code',async()=>{
  const originalFetch=global.fetch;const requests=[];
  global.fetch=async(url,options)=>{requests.push({url,body:JSON.parse(options.body)});return new Response(JSON.stringify({success:true}),{headers:{'Content-Type':'application/json'}});};
  try {
    await withHooks(Verification,{initialEmail:'fixture@example.test'},async render=>{
      let tree=render();assert.equal(form(tree).props.noValidate,true);
      await submit(tree);tree=render();assert.match(messages(tree),/Vui lòng nhập mã xác minh gồm 8 chữ số/);assert.equal(requests.length,0);
      const code=find(tree,x=>x.type==='input'&&x.props.autoComplete==='one-time-code');
      code.props.onChange({target:{value:'123'}});tree=render();await submit(tree);assert.equal(requests.length,0);
      await find(render(),x=>x.type==='button'&&x.props.type==='button').props.onClick();
      // The click handler schedules send; allow its response promise to settle.
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(requests.length,1);assert.equal(requests[0].url,'/api/auth/verification');assert.deepEqual(requests[0].body,{email:'fixture@example.test'});
    });
    await withHooks(Verification,{},async render=>{
      await submit(render());assert.match(messages(render()),/Vui lòng nhập địa chỉ email hợp lệ/);assert.equal(requests.length,1);
    });
  }finally{global.fetch=originalFetch;}
});

test('delivery address fields render 2-tier province/ward selects and keep detailed address free-text', () => {
  const {renderToStaticMarkup} = require('react-dom/server');
  const {DeliveryAddressFields} = require('../../src/components/common/DeliveryAddressFields.tsx');
  const emptyHtml = renderToStaticMarkup(React.createElement(DeliveryAddressFields));
  assert.match(emptyHtml, /<select[^>]*name="provinceName"/);
  assert.match(emptyHtml, /Thành phố Hồ Chí Minh/);
  assert.match(emptyHtml, /Tỉnh Vĩnh Long/);
  assert.match(emptyHtml, /<select[^>]*name="wardName"[^>]*disabled=""/);
  assert.match(emptyHtml, /<input[^>]*name="addressLine"/);

  const legacyHtml = renderToStaticMarkup(React.createElement(DeliveryAddressFields, {
    address: { addressLine: '123 Đường Mẫu', wardName: 'Phường Phú Lợi', provinceName: 'Tỉnh Bình Dương' },
  }));
  assert.match(legacyHtml, /Tỉnh Bình Dương \(địa chỉ đã lưu\)/);
  assert.match(legacyHtml, /Phường Phú Lợi/);
});
