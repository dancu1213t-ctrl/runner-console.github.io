const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {JSDOM}=require(process.env.SWIFT_JSDOM||path.resolve(__dirname,'../../district-onboarding/qa-deps/node_modules/jsdom'));
const flush=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};
async function fixture({paid=false,swiftpay=false,role='runner',cached=false}={}){
 const dom=new JSDOM('<section id="dashboardScreen"></section>',{runScripts:'outside-only',pretendToBeVisual:true,url:'https://runner.swiftshopow.com/'}),w=dom.window;
 const calls=[],intervals=[];let mapCount=0,failClaim=false,withdraw=false;
 w.eval("var currentUser={id:'runner1'},currentProfile={role:'runner',dispatch_active:true},allOrders=[],declinedRunIds=new Set();function renderOrders(){}function parseRun(o){return {pay:o.runner_pay,items:o.items};}function isOpen(o){return !o.assigned_runner_id&&['Ready','Pending'].includes(o.status)&&!declinedRunIds.has(String(o.order_id));}function stopLoudAlarm(){}function toast(){}function switchTab(){}function loadGoogleMaps(){return Promise.resolve();}function routeLocation(s){const [lat,lng]=s.split(',').map(Number);return {lat,lng};}function resolveDirectionsLink(){return Promise.resolve({origin:'18,-88',destination:'18.01,-88.01'});}function fetchOrders(){return Promise.resolve();}");
 w.currentProfile.role=role;
 const row={order_id:'test-order',status:'Ready',assigned_runner_id:null,runner_pay:7.5,swift_tip_cents:100,is_paid:paid,customer_total:27.5,store_subtotal:20,payment_method:swiftpay?'SwiftPay':'Cash',customer_name:'Test customer',items:['2 × Tea','1 × Cake'],run_stops:[{label:'Cafe One',location:'18,-88'},{label:'Cafe Two',location:'18.001,-88.001'},{label:'Customer',location:'18.01,-88.01'}],next_stop:0};w.allOrders=[row];
 w.setInterval=fn=>{intervals.push(fn);return intervals.length;};w.clearInterval=()=>{};w.matchMedia=()=>({matches:true});w.scrollTo=()=>{};w.AbortSignal=AbortSignal;w.navigator.vibrate=()=>true;w.navigator.geolocation={watchPosition(ok,error){error({code:1});return 1;},clearWatch(){}};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 class MapStub{constructor(){mapCount++;this.heading=0;}addListener(){}setHeading(n){this.heading=n;}getHeading(){return this.heading;}setTilt(){}fitBounds(){}moveCamera(){}setCenter(){}setZoom(){}getZoom(){return 16;}}
 class Marker{constructor(o){Object.assign(this,o);}append(){}setMap(){}setPosition(){}}
 class Polyline{setMap(){}setPath(){}}
 class Bounds{extend(){}}
 const routes={computeRoutes:async()=>({routes:[{path:[{lat:18,lng:-88},{lat:18.01,lng:-88.01}],durationMillis:600000,distanceMeters:1500,legs:[{startLocation:{lat:18,lng:-88},endLocation:{lat:18.001,lng:-88.001},steps:[]},{endLocation:{lat:18.01,lng:-88.01}}]}]})};
 w.google={maps:{importLibrary:async name=>({maps:{Map:MapStub},routes:{Route:routes},marker:{AdvancedMarkerElement:Marker,PinElement:Marker},core:{LatLngBounds:Bounds}}[name]),Polyline,marker:{AdvancedMarkerElement:Marker}}};
 const sharedMap=new MapStub();w.SwiftRunnerDuty={canAccept:true,fix:null,borrowMap:async()=>sharedMap,releaseMap(){},refresh(){}};w.SwiftRunnerWelcome={ready:true};w.SwiftMapLandmarks={attach(){}};
 w.SwiftOfferQuality={action:async(key,fn)=>{if(w.navigator.onLine===false)throw Error('offline');return fn();}};
 w.SwiftTeamScanner={payment(){calls.push('scanner');}};
 w.supabaseClient={from(){return {select(){return this;},eq(){return this;},maybeSingle(){return this;},abortSignal:async()=>({data:{...row,assigned_runner_id:withdraw?'other':row.assigned_runner_id}})};},rpc(name,args){return {abortSignal:async()=>{calls.push(name);if(name==='swift_runner_offer')return {data:{outcome:'pending',seconds:30,server_now:new Date().toISOString(),expires_at:new Date(Date.now()+30000).toISOString()}};if(name==='claim_run'){if(failClaim)throw Error('network timeout');assert.equal(row.assigned_runner_id,null);row.assigned_runner_id='runner1';row.status='Claimed';}if(name==='swift_runner_collect_stop'){assert.equal(args.p_expected_stop,row.next_stop);row.next_stop++;row.status='On the Way';}if(name==='set_run_status')row.status=args.p_status;if(name==='decline_run')withdraw=true;return {data:{}};}};}};
 for(const f of ['runner-heading.js','run-route-progress.js','runner-alert.js','runner-delivery-stages.js','runner-pickup-markers.js','runner-completion.js','run-offer-ui.js','runner-offer-timer.js','run-navigation.js','trip-sheets.js']){
 if(cached&&f==='run-navigation.js'){
  delete w.SwiftRunnerStages;w.SwiftRunOfferUI={version:'old'};w.SwiftRunnerOfferTimer={version:'old'};
  const append=w.document.head.append.bind(w.document.head);w.document.head.append=node=>{append(node);if(node.tagName==='SCRIPT')queueMicrotask(()=>{const file=new URL(node.src).pathname.split('/').pop();calls.push('asset:'+file);w.eval(fs.readFileSync(file,'utf8'));node.onload();});};
 }
 w.eval(fs.readFileSync(f,'utf8'));
}
await flush();
 const $=id=>w.document.getElementById(id);
 async function open(){await w.SwiftRunNavigation.open(row.order_id);await flush();}
 async function action(){await $('rnAction').onclick();await flush();}
 return {w,row,calls,$,open,action,get mapCount(){return mapCount;},set failClaim(v){failClaim=v;},set withdraw(v){withdraw=v;},close(){w.close();}};
}
(async()=>{
 let f=await fixture();await f.open();assert.equal(f.$('runNavigation').open,true);assert.equal(f.$('rnAccept').disabled,false);assert.equal(f.$('rnMerchant').textContent,'Cafe One');assert.match(f.$('rnOfferMeta').textContent,/3 items.*1.5 km/);assert.equal(f.$('rnPay').textContent,'BZ$7.50');assert.equal(f.$('rnOfferDecline').hidden,false);
 await f.$('rnAccept').onclick();await flush();assert.equal(f.row.status,'Claimed','GPS denial cannot block a claim');assert.equal(f.mapCount,1,'Map is reused after acceptance');
 for(let pickup=0;pickup<2;pickup++){
  assert.equal(f.$('rnStepTitle').textContent,'Navigating to pickup');await f.action();assert.equal(f.$('rnStepTitle').textContent,'At pickup');await f.action();assert.equal(f.$('rnStepTitle').textContent,'Waiting for order');await f.action();assert.equal(f.$('rnStepTitle').textContent,'Confirm items');
  const writes=f.calls.filter(n=>n==='swift_runner_collect_stop').length;await f.action();assert.equal(f.calls.filter(n=>n==='swift_runner_collect_stop').length,writes,'Unchecked items must not collect');f.$('rnItemsConfirmed').checked=true;await f.action();assert.equal(f.row.next_stop,pickup+1);
 }
 assert.equal(f.$('rnStepTitle').textContent,'Navigating to customer');await f.action();assert.equal(f.$('rnStepTitle').textContent,'At customer');await f.action();assert.equal(f.$('rnHandoffCheck').hidden,false);await f.action();assert.equal(f.row.status,'On the Way','Unchecked handoff must not complete');f.$('rnHandoffConfirmed').checked=true;await f.action();assert.equal(f.row.status,'Delivered');assert.equal(f.$('runnerCompletion').open,true);assert.equal(f.$('runnerCompletion').querySelector('[data-pay]').textContent,'BZ$7.50');assert.equal(f.mapCount,1);f.close();
 f=await fixture({paid:true});await f.open();assert.equal(f.$('rnTotal').closest('.rn-store-total').hidden,true);assert.equal(f.$('rnCollection').hidden,true);f.withdraw=true;await f.$('rnAccept').onclick();assert.equal(f.calls.includes('claim_run'),false,'Already assigned orders cannot claim');f.close();
 f=await fixture();await f.open();f.failClaim=true;await f.$('rnAccept').onclick();assert.equal(f.calls.filter(x=>x==='claim_run').length,1,'Network ambiguity never retries a claim');assert.match(f.$('rnStatus').textContent,/Connection interrupted/);f.close();
 f=await fixture({swiftpay:true});f.row.assigned_runner_id='runner1';f.row.status='On the Way';f.row.next_stop=2;await f.open();await f.action();await f.action();f.$('rnHandoffConfirmed').checked=true;await f.action();assert.ok(f.calls.includes('scanner'));assert.equal(f.row.status,'On the Way','Opening the payment scanner must not complete a delivery');f.row.status='Delivered';f.w.renderOrders();await flush();assert.equal(f.$('runnerCompletion').open,true,'Server-confirmed scanner completion gets an earnings summary');f.close();
 f=await fixture({cached:true});await f.open();assert.equal(f.$('rnAccept').disabled,false,'Cached pages must recover the current acceptance controls');assert.ok(f.calls.includes('asset:run-offer-ui.js'));assert.ok(f.$('runNavigation').querySelector('.trip-sheet-grip'),'Recovered cached pages must mount the sheet gesture handle');await f.$('rnAccept').onclick();await flush();assert.equal(f.row.status,'Claimed');f.close();
 f=await fixture({role:'driver'});await f.open();assert.equal(f.$('runNavigation').open,false,'Driver account cannot open Runner offer');assert.equal(f.calls.includes('swift_runner_offer'),false);f.close();
 const stages=require('../runner-delivery-stages.js');const storage=new Map(),adapter={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};let api=stages.create(adapter);const order={order_id:'restore',status:'Claimed'};api.advance(order,'one',0,2,'navigate');api=stages.create(adapter);assert.equal(api.read(order,'one',0,2),'arrived');assert.equal(api.read(order,'two',0,2),'navigate');assert.equal(api.read(order,'one',1,3),'navigate');
 console.log('PASS complete multi-pickup flow, GPS denial, item/handoff gates, real amounts, payment privacy, one map, stale claims, network ambiguity, role isolation and checkpoint restart recovery.');
})().catch(e=>{console.error(e.stack?.split('\n').slice(0,7).join('\n')||e);process.exitCode=1});
