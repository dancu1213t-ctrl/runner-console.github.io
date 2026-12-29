const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{JSDOM}=require(process.env.SWIFT_JSDOM||path.resolve(__dirname,'../../district-onboarding/qa-deps/node_modules/jsdom'));
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8'),source=html.match(/<script id="swiftride-controller">([\s\S]*?)<\/script>/)[1],flush=()=>new Promise(r=>setTimeout(r,25));
async function setup({changed=false,slowCommission=false}={}){
const dom=new JSDOM('<section id="swiftRidePanel"></section>',{url:'https://runner.swiftshopow.com/',runScripts:'outside-only'}),w=dom.window,calls=[];
w.scrollTo=()=>{};w.confirm=()=>true;w.isSecureContext=true;w.setInterval=()=>0;w.clearInterval=()=>{};
w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
w.eval("var currentUser={id:'driver-test'},currentProfile={role:'driver'};function esc(s){return String(s??'').replaceAll('<','&lt;');}function cash(n){return 'BZ$'+Number(n||0).toFixed(2);}function stopLoudAlarm(){};function startLoudAlarm(){};");
w.handleRunnerLogout=async()=>{};w.switchTab=()=>{};w.SwiftDriverNavigation={sync(){},close(){},primeVoice(){},open(){}};
w.SwiftOfferQuality={action:async(key,fn)=>fn()};w.loadGoogleMaps=async()=>{throw Error('Offline map fixture');};
let online=false,reads=0;const ride={id:'ride-test',status:'requested',customer_name:'Test customer',pickup_label:'Pickup',dropoff_label:'Destination',pickup_lat:18.07918,pickup_lng:-88.56174,dropoff_lat:18.08278,dropoff_lng:-88.56032,created_at:new Date().toISOString(),pricing:{customerTotal:10,roadMiles:1},payment_method:'Cash'};
w.supabaseClient={rpc(name,args){calls.push({name,args});return{abortSignal:async()=>{
 if(name==='swiftride_driver_online'){if(args?.p_online!=null)online=args.p_online;return{data:{online}};}
 if(name==='swiftride_queue_priced'){reads++;return{data:[{...ride,pricing:{...ride.pricing,customerTotal:changed&&reads>1?12:10}}]};}
 if(name==='swift_worker_profile_v2')return{data:{photo:null,vehicle_model:'Test car'}};
 if(name==='swiftride_commission_today'){if(slowCommission)return new Promise(()=>{});return{data:{commissionRemaining:5}};}
 if(name==='swiftride_action_priced'){if(args.p_action==='accept'){ride.status='accepted';ride.driver_id='driver-test';}return{data:null};}
 return{data:null};
}}}};
w.eval(source);await flush();await flush();return{w,dom,calls,$:id=>w.document.getElementById(id)};
}
(async()=>{const t=await setup({slowCommission:true});assert.match(t.$('rideRows').textContent,/Test customer/,'Ride list must render while commission is still pending');assert.equal(t.calls.filter(c=>c.name==='swiftride_commission_today').length,1);t.w.dispatchEvent(new t.w.Event('swift-worker-ready'));await flush();assert.match(t.$('rideRows').textContent,/Test customer/);t.dom.window.close();console.log('PASS driver rides appear before slow earnings and refresh immediately when the worker session is ready');})().catch(e=>{console.error(e);process.exit(1)});