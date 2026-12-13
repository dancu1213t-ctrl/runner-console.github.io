const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require(process.env.SWIFT_JSDOM||path.resolve(__dirname,'../../district-onboarding/qa-deps/node_modules/jsdom'));
const flush=()=>new Promise(r=>setImmediate(r)),read=n=>fs.readFileSync(path.resolve(__dirname,'..',n),'utf8');
async function setup(active=0,failPhoto=false){
const d=new JSDOM('<section id="dashboardScreen"></section><button id="rideOnline"></button>',{url:'https://runner.swiftshopow.com',runScripts:'outside-only'}),w=d.window,calls=[];w.scrollTo=()=>{};
w.eval("var currentUser={id:'d1'},currentProfile={role:'driver',display_name:'Driver <safe>'};function initDashboard(){};function stopLoudAlarm(){};");
w.switchTab=()=>{};w.handleRunnerLogout=()=>{};w.SwiftDriverRideBridge={rows:[],online:false,refresh(){},async resumeTracking(){calls.push('resume');},async goOffline(){calls.push('offline');this.online=false;return false;},async goOnline(){calls.push('online');this.online=true;return true;}};
let photo=null;w.supabaseClient={rpc(name,args){return {abortSignal:async()=>{calls.push(name);if(name==='swiftride_driver_home')return {data:{name:'Driver <safe>',vehicle:'Car',rating:{count:2,average:4.5},accepted:8,declined:2,acceptance:80,active_runs:active}};if(name==='swiftride_shift_status')return {data:{expired:false,active_runs:active}};if(name==='swiftride_photo'){if(args?.p_save){if(failPhoto)return {error:Error('save failed')};photo=args.p_photo;}return {data:photo};}return {data:null};}};}};
w.eval(read('driver-welcome.js'));await flush();await flush();return {w,calls,$:id=>w.document.getElementById(id),close:()=>w.close()};
}
(async()=>{
let t=await setup();assert.equal(t.$('dwName').textContent,'Driver <safe>');assert.equal(t.$('dwName').children.length,0);assert.equal(t.$('dwAcceptance').textContent,'80%');assert.equal(t.w.SwiftDriverWelcome.ready,false);assert.equal(t.calls.includes('online'),false);
t.$('dwSlide').value=50;t.$('dwSlide').dispatchEvent(new t.w.Event('change'));assert.equal(t.$('dwPhoto').hidden,true);t.$('dwSlide').value=100;t.$('dwSlide').dispatchEvent(new t.w.Event('change'));assert.equal(t.$('dwPhoto').hidden,false);assert.equal(t.$('dwStart').disabled,true);t.close();
for(const fail of [false,true]){
t=await setup(0,fail);t.$('dwSlide').value=100;t.$('dwSlide').dispatchEvent(new t.w.Event('change'));Object.defineProperty(t.w.navigator,'mediaDevices',{value:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}});t.$('dwVideo').play=async()=>{};Object.defineProperty(t.$('dwVideo'),'videoWidth',{value:720});Object.defineProperty(t.$('dwVideo'),'videoHeight',{value:720});t.w.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}});t.w.HTMLCanvasElement.prototype.toDataURL=()=>'data:image/jpeg;base64,/9j/AAAA';await t.$('dwCamera').onclick();t.$('dwCapture').click();await Promise.all([t.$('dwStart').onclick(),t.$('dwStart').onclick()]);assert.equal(t.w.SwiftDriverWelcome.ready,!fail);assert.equal(t.calls.filter(c=>c==='online').length,fail?0:1);if(fail)assert.match(t.$('dwNotice').textContent,/Could not start/);t.close();
}
t=await setup(1);assert.equal(t.w.SwiftDriverWelcome.ready,true);assert.equal(t.calls.includes('offline'),false);assert.equal(t.calls.includes('resume'),true);t.close();
console.log('PASS driver safe landing, partial-slide rejection, photo gate, single online mutation, failed-photo recovery, accepted-ride resume');
})().catch(e=>{console.error(e);process.exitCode=1});
