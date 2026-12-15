const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{JSDOM}=require(process.env.SWIFT_JSDOM||path.resolve(__dirname,'../../district-onboarding/qa-deps/node_modules/jsdom'));
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8'),source=html.match(/<script id="swiftride-controller">([\s\S]*?)<\/script>/)[1],flush=()=>new Promise(r=>setTimeout(r,25));
async function setup({changed=false}={}){
const dom=new JSDOM('<section id="dashboardScreen"><section id="swiftRidePanel"></section></section>',{url:'https://runner.swiftshopow.com/',runScripts:'outside-only'}),w=dom.window,calls=[];
w.scrollTo=()=>{};w.initDashboard=()=>{};w.SwiftRunnerHeading={create:()=>({heading:null,stop(){},update(){},follow(){}})};w.matchMedia=()=>({matches:true});let cameras=0;Object.defineProperty(w.navigator,'mediaDevices',{value:{getUserMedia:async()=>{cameras++;throw Error('Camera must not be requested');}}});Object.defineProperty(w.navigator,'geolocation',{value:{watchPosition(ok,fail){fail({code:1});return 1;},clearWatch(){},getCurrentPosition(ok,fail){fail({code:1});}}});w.confirm=()=>true;w.isSecureContext=true;w.setInterval=()=>0;w.clearInterval=()=>{};
w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
w.eval("var currentUser={id:'driver-test'},currentProfile={role:'driver'};function esc(s){return String(s??'').replaceAll('<','&lt;');}function cash(n){return 'BZ$'+Number(n||0).toFixed(2);}function stopLoudAlarm(){};function startLoudAlarm(){};");
w.handleRunnerLogout=async()=>{};w.switchTab=()=>{};w.SwiftDriverNavigation={sync(){},close(){},primeVoice(){},open(){}};
w.SwiftOfferQuality={action:async(key,fn)=>fn()};w.loadGoogleMaps=async()=>{throw Error('Offline map fixture');};
let online=false,reads=0;const ride={id:'ride-test',status:'requested',customer_name:'Test customer',pickup_label:'Pickup',dropoff_label:'Destination',pickup_lat:18.07918,pickup_lng:-88.56174,dropoff_lat:18.08278,dropoff_lng:-88.56032,created_at:new Date().toISOString(),pricing:{customerTotal:10,roadMiles:1},payment_method:'Cash'};
w.supabaseClient={rpc(name,args){calls.push({name,args});return{abortSignal:async()=>{
 if(name==='swiftride_driver_online'){if(args?.p_online!=null)online=args.p_online;return{data:{online}};}
 if(name==='swiftride_queue_priced'){reads++;return{data:[{...ride,pricing:{...ride.pricing,customerTotal:changed&&reads>1?12:10}}]};}
 if(name==='swiftride_driver_home')return{data:{name:'Test driver',rating:{count:2,average:4.8},vehicle:'Test car',accepted:3,declined:1,acceptance:75,active_runs:0}};
 if(name==='swiftride_day')return{data:{day:'2026-12-15',today_earned:12,today_runs:2,runs:[]}};
 if(name==='swift_worker_profile_v2')return{data:{photo:null,vehicle_model:'Test car'}};
 if(name==='swiftride_commission_today')return{data:{commissionRemaining:5}};
 if(name==='swiftride_action_priced'){if(args.p_action==='accept'){ride.status='accepted';ride.driver_id='driver-test';}return{data:null};}
 return{data:null};
}}}};
w.eval(source);for(const p of ['driver-welcome.js','driver-map-home.js','ride-offer-gestures.js','driver-offer.js'])w.eval(fs.readFileSync(path.resolve(__dirname,'..',p),'utf8'));await flush();await flush();return{w,dom,calls,cameras:()=>cameras,$:id=>w.document.getElementById(id)};
}
(async()=>{
for(const name of ['driver-welcome.js','driver-map-home.js','ride-offer-gestures.js','driver-offer.js','runner-welcome.js','runner-map-home.js','runner-offer-timer.js','driver-navigation.js','map-landmarks.js'])assert.ok(html.includes('src="'+name+'?'),name+' retained');
let t=await setup();assert.equal(t.$('driverWelcome'),null);assert.equal(t.$('dwPhoto'),null,'no photo stage');assert.equal(t.$('driverMapHome').hidden,false);assert.equal(t.cameras(),0);
assert.equal(t.$('rideDutyRunnerName').textContent,'Test driver');t.$('rideDutyPresence').value=100;t.$('rideDutyPresence').dispatchEvent(new t.w.Event('change'));await flush();await flush();
assert.equal(t.w.SwiftDriverWelcome.ready,true);assert.equal(t.$('driverMapHome').hidden,false);assert.equal(t.w.SwiftDriverDuty.canAccept,true);assert.doesNotMatch(t.$('driverMapHome').textContent,/six.hour|6.hour|shift complete/i);
assert.match(t.$('rideDutyMapNotice').textContent,/location|map|GPS/i);
await t.w.SwiftDriverRideBridge.openOffer('ride-test',true);assert.equal(t.$('swiftRideMap').open,true);assert.equal(t.$('rideTimedOffer').hidden,false);
const slider=t.$('rideSlideInput');assert.equal(slider.disabled,false);slider.value=100;slider.dispatchEvent(new t.w.Event('change'));await flush();await flush();
assert.equal(t.calls.filter(c=>c.name==='swiftride_action_priced'&&c.args.p_action==='accept').length,1,'animated slider accepts once even with denied GPS');
assert.equal(t.$('swiftRideMap').open,false);assert.equal(t.$('rideFilter').value,'mine');assert.equal(t.cameras(),0);
assert.ok(!t.calls.some(c=>['swiftride_photo','swiftride_shift_status','swiftride_present_offer'].includes(c.name)),'no photo, shift or extra timer checks');
t.dom.window.close();t=await setup({changed:true});await t.w.SwiftDriverRideBridge.action('ride-test','accept',{disabled:false,textContent:'Accept ride'});assert.equal(t.calls.filter(c=>c.name==='swiftride_action_priced').length,0);assert.match(t.$('rideOfferStatus').textContent,/fare has changed/);t.dom.window.close();
console.log('PASS map UI and animated online/accept sliders with denied GPS; no camera, six-hour or extra timer gate; changed fares rejected; runner assets retained');
})().catch(e=>{console.error(e);process.exit(1);});

