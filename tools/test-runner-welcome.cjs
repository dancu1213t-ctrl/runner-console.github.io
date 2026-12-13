const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const {JSDOM}=require(process.env.SWIFT_JSDOM||path.resolve(__dirname,'../../district-onboarding/qa-deps/node_modules/jsdom'));
const source=fs.readFileSync(path.resolve(__dirname,'../runner-welcome.js'),'utf8');
const pause=()=>new Promise(r=>setImmediate(r));
async function setup({active=0,fail='',role='runner'}={}){
 const dom=new JSDOM('<section id="dashboardScreen"></section>',{url:'https://runner.swiftshopow.com/',runScripts:'outside-only'}),w=dom.window,calls=[];w.scrollTo=()=>{};w.URL.revokeObjectURL=()=>{};
 w.eval("var currentUser={id:'runner1'},currentProfile={role:"+JSON.stringify(role)+",display_name:'Runner <safe>',dispatch_active:true},allOrders=[];function initDashboard(){};function setAvailabilityUI(){};function stopLoudAlarm(){};function fetchOrders(){};");
 w.switchTab=page=>w.dispatchEvent(new w.CustomEvent('swift-workspace-page',{detail:{page}}));w.renderOrders=()=>{};w.toggleRunnerAvailability=async()=>w.eval('currentProfile.dispatch_active=false');w.handleRunnerLogout=()=>{};let stored=null;
 w.supabaseClient={rpc(name,args){calls.push([name,args]);const run=async()=>{if(name===fail)throw Error('Network failed');if(name==='swift_runner_home')return {data:{name:'Runner <safe>',vehicle:'Motorcycle',rating:{count:0,average:null},acceptance:null,accepted:0,declined:0,active_runs:active}};if(name==='save_runner_profile_photo')stored=args.p_photo;if(name==='get_my_runner_profile_photo')return {data:stored};if(name==='set_runner_dispatch_active')return {data:args.p_dispatch_active};return {data:null};};return {abortSignal:run};}};
 w.eval(source);await pause();await pause();return {w,calls,$:id=>w.document.getElementById(id),close:()=>w.close()};
}
(async()=>{
 let t=await setup();assert.equal(t.$('rwName').textContent,'Runner <safe>');assert.equal(t.$('rwName').children.length,0);assert.equal(t.$('rwRatingCount').textContent,'No ratings yet');assert.equal(t.$('rwAcceptance').textContent,'—');assert.equal(t.$('rwOffline').textContent,'You are offline');assert.equal(t.w.SwiftRunnerWelcome.ready,false);assert.equal(t.$('rwSlide').disabled,false);assert.equal(t.calls.filter(c=>c[0]==='set_runner_dispatch_active'&&c[1].p_dispatch_active===true).length,0);
 t.$('rwSlide').value=50;t.$('rwSlide').dispatchEvent(new t.w.Event('change'));assert.equal(t.$('rwPhoto').hidden,true);
 t.$('rwSlide').value=100;t.$('rwSlide').dispatchEvent(new t.w.Event('change'));assert.equal(t.$('rwPhoto').hidden,false);assert.equal(t.$('rwStart').disabled,true);assert.equal(t.w.SwiftRunnerWelcome.ready,false);
 t.$('rwBack').click();assert.equal(t.$('rwProfile').hidden,false);t.close();
 for(const fail of ['', 'save_runner_profile_photo','set_runner_dispatch_active']){
  t=await setup();t.$('rwSlide').value=100;t.$('rwSlide').dispatchEvent(new t.w.Event('change'));
  Object.defineProperty(t.w.navigator,'mediaDevices',{value:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}});
  t.$('rwVideo').play=async()=>{};Object.defineProperty(t.$('rwVideo'),'videoWidth',{value:720});Object.defineProperty(t.$('rwVideo'),'videoHeight',{value:720});
  t.w.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}});t.w.HTMLCanvasElement.prototype.toDataURL=()=> 'data:image/jpeg;base64,/9j/AAAA';
  await t.$('rwCamera').onclick();t.$('rwCapture').click();assert.equal(t.$('rwStart').disabled,false);
  if(fail){const original=t.w.supabaseClient.rpc;t.w.supabaseClient.rpc=(name,args)=>name===fail?{abortSignal:async()=>({error:Error('save failed')})}:original(name,args);}
  const first=t.$('rwStart').onclick();const second=t.$('rwStart').onclick();await Promise.all([first,second]);
  assert.equal(t.w.SwiftRunnerWelcome.ready,!fail);assert.equal(t.calls.filter(c=>c[0]==='save_runner_profile_photo').length,fail==='save_runner_profile_photo'?0:1,'Only one photo save per double action');
  if(fail)assert.match(t.$('rwNotice').textContent,/Could not start/);else{assert.equal(t.$('runnerWelcome').hidden,true);assert.equal(t.calls.at(-1)[1].p_dispatch_active,true);}
  t.close();
 }
 t=await setup({active:1});assert.equal(t.w.SwiftRunnerWelcome.ready,true);assert.equal(t.$('runnerWelcome').hidden,true);assert.equal(t.calls.filter(c=>c[0]==='set_runner_dispatch_active').length,0,'Active delivery must not be switched offline');t.close();
 t=await setup({fail:'swift_runner_home'});assert.equal(t.$('rwSlide').disabled,true);assert.equal(t.$('rwRetry').hidden,false);assert.equal(t.w.SwiftRunnerWelcome.ready,false);t.close();
 t=await setup({role:'driver'});assert.equal(t.calls.length,0,'Ride drivers are unchanged');assert.equal(t.$('runnerWelcome').hidden,true);t.close();
 console.log('PASS runner offline landing, slide threshold, photo gate, escaped profile, active-delivery resume, error recovery, driver isolation');
})().catch(e=>{console.error(e);process.exit(1)});