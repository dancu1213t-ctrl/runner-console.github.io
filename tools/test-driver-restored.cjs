const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{JSDOM}=require(process.env.SWIFT_JSDOM||path.resolve(__dirname,'../../district-onboarding/qa-deps/node_modules/jsdom'));
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8'),source=html.match(/<script id="swiftride-controller">([\s\S]*?)<\/script>/)[1],flush=()=>new Promise(r=>setTimeout(r,25));
async function setup({changed=false}={}){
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
 if(name==='swiftride_commission_today')return{data:{commissionRemaining:5}};
 if(name==='swiftride_action_priced'){if(args.p_action==='accept'){ride.status='accepted';ride.driver_id='driver-test';}return{data:null};}
 return{data:null};
}}}};
w.eval(source);await flush();await flush();return{w,dom,calls,$:id=>w.document.getElementById(id)};
}
(async()=>{
 for(const name of ['driver-welcome.js','driver-map-home.js','driver-offer.js','ride-offer-gestures.js'])assert.ok(!html.includes('src="'+name+'?'),'new driver gates are not loaded: '+name);
 for(const name of ['runner-welcome.js','runner-map-home.js','runner-offer-timer.js','driver-navigation.js','map-landmarks.js','shared-map-features.js'])assert.ok(html.includes('src="'+name+'?'),'runner flow and decorated driver maps retained: '+name);
 assert.match(source,/colorScheme:'DARK'/);assert.doesNotMatch(source,/eligible offer timer/);
 let t=await setup();assert.ok(t.$('rideRows').textContent.includes('Test customer'));assert.ok(t.$('rideOnline'));
 await t.$('rideOnline').onclick();assert.equal(t.w.SwiftDriverRideBridge.online,true,'driver goes online directly');
 await t.w.SwiftDriverRideBridge.openOffer('ride-test',true);assert.equal(t.$('swiftRideMap').open,true);
 const accept=t.$('rideOfferActions').querySelector('[data-offer-action="accept"]');assert.ok(accept);accept.click();await flush();await flush();
 assert.equal(t.calls.filter(c=>c.name==='swiftride_action_priced'&&c.args.p_action==='accept').length,1,'one accept submits without duty or timer globals');
 assert.equal(t.$('rideFilter').value,'mine');assert.equal(t.$('swiftRideMap').open,false);assert.match(t.$('rideRows').textContent,/I have arrived/);
 assert.ok(!t.calls.some(c=>['swiftride_photo','swiftride_shift_status','swiftride_present_offer'].includes(c.name)));
 t.dom.window.close();
 t=await setup({changed:true});await t.w.SwiftDriverRideBridge.action('ride-test','accept',{disabled:false,textContent:'Accept ride'});assert.equal(t.calls.filter(c=>c.name==='swiftride_action_priced').length,0);assert.match(t.$('rideOfferStatus').textContent,/fare has changed/);t.dom.window.close();
 console.log('PASS restored driver ride board, direct online, accept button, one mutation, active-ride progress, changed-fare guard, no photo/shift/timer RPCs; runner flow and dark maps retained');
})().catch(e=>{console.error(e);process.exit(1);});
