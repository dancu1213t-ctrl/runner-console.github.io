const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
async function main(){
 const network={onLine:true},states=[],window={SwiftAppHealth:{setBusy:v=>states.push(v)}};
 vm.runInNewContext(fs.readFileSync('offer-quality.js','utf8'),{window,navigator:network,document:{readyState:'loading',addEventListener(){}},Set,Map,Date,Promise,Error});
 const api=window.SwiftOfferQuality;let release,calls=0;
 const first=api.action('run:a',()=>{calls++;return new Promise(r=>release=r);});
 await assert.rejects(api.action('run:a',()=>calls++),/already being updated/);assert.equal(calls,1);release();await first;assert.equal(states.at(-1),false);
 network.onLine=false;await assert.rejects(api.action('run:b',()=>calls++),/offline/);assert.equal(calls,1);network.onLine=true;
 await assert.rejects(api.action('run:b',()=>{throw Error('save failed');}),/save failed/);await api.action('run:b',()=>calls++);assert.equal(calls,2);
 let resolve,loads=0,updates=0;const loader=api.createTotalsLoader({load:()=>{loads++;return new Promise(r=>resolve=r);},onUpdate:()=>updates++});
 const a={order_id:'a',customer_total:20,runner_pay:3};loader.prime([a],'u1');assert.equal(loads,0,'Hydration must not block rendering');await Promise.resolve();assert.equal(loads,1);assert.equal(a.store_subtotal_loading,true);
 const newer={...a};loader.prime([newer],'u1');assert.equal(loads,1,'Concurrent refresh must coalesce');resolve([{order_id:'a',store_subtotal:17}]);await new Promise(r=>setImmediate(r));assert.equal(newer.store_subtotal,17,'Latest row gets a pending response');assert.equal(newer.store_subtotal_loading,false);
 const cached={order_id:'a',customer_total:20,runner_pay:3};loader.prime([cached],'u1');assert.equal(cached.store_subtotal,17);assert.equal(loads,1);
 const old={order_id:'b'};loader.prime([old],'u1');await Promise.resolve();const oldResolve=resolve;loader.prime([{order_id:'b'}],'u2');await Promise.resolve();oldResolve([{order_id:'b',store_subtotal:99}]);await new Promise(r=>setImmediate(r));assert.equal(old.store_subtotal,undefined,'Old user response must be discarded');resolve([{order_id:'b',store_subtotal:5}]);await new Promise(r=>setImmediate(r));assert.equal(updates,2);
 const run=fs.readFileSync('run-navigation.js','utf8');assert.doesNotMatch(run,/prepareAcceptance\(/);assert.doesNotMatch(run,/Checking GPS/);assert.match(run,/maybeSingle\(\)\.abortSignal/);assert.match(run,/customer_total'\]\.some/);
 const html=fs.readFileSync('index.html','utf8');assert.match(html,/The fare has changed/);assert.match(html,/Check Active rides after reconnecting/);assert.match(html,/ordersRead&&ordersReadUser===user/);
 const rideAction=html.slice(html.indexOf(' async function performRideAction('),html.indexOf(' const rideMapDialog='));
 async function tryRide({changed=false,stale=false,fail=false,offline=false}={}){
  const nodes=new Map(),button={disabled:false,textContent:'Accept ride'},node=()=>({textContent:'',querySelectorAll:()=>[button]}),$=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};let writes=0,refreshes=0,message='';
  const row={id:'r',status:'requested',pricing:{customerTotal:10}},latest={...row,status:stale?'accepted':'requested',pricing:{customerTotal:changed?12:10}};
  const ctx={$,SwiftOfferQuality:api,window:{SwiftOfferQuality:api,SwiftDriverOffer:{canAccept:true,accepted(){}}},currentProfile:{role:'driver'},rows:[row],rideActionBusy:false,rpc:async name=>{if(name==='swiftride_queue_priced')return [latest];writes++;if(fail)throw Error('network timeout');return {};},notice:s=>message=s,refresh:async()=>refreshes++,stopLoudAlarm(){},rideMapDialog:{open:false},button};
  vm.createContext(ctx);vm.runInContext(rideAction,ctx);network.onLine=!offline;await vm.runInContext("performRideAction('r','accept',button)",ctx);network.onLine=true;assert.equal(button.disabled,false);return {writes,refreshes,message};
 }
 assert.equal((await tryRide({changed:true})).writes,0,'Changed fares never submit');assert.equal((await tryRide({stale:true})).writes,0,'Stale requests never submit');assert.equal((await tryRide({offline:true})).writes,0,'Offline acceptance never submits');assert.equal((await tryRide()).writes,1);
 const timeout=await tryRide({fail:true});assert.equal(timeout.writes,1,'A timeout must never retry a mutation');assert.equal(timeout.refreshes,1);assert.match(timeout.message,/Check Active rides after reconnecting/);
 const decideSource=run.slice(run.indexOf('async function runCall('),run.indexOf("$('rnAction').onclick="));
 async function tryRun({gpsDenied=false,changed=false,offline=false}={}){
  const nodes=new Map(),node=()=>({textContent:'Accept run',disabled:false}),$=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};let writes=0,gps=0;
  const order={order_id:'a',status:'Ready',runner_pay:3.5,swift_tip_cents:0,is_paid:false,customer_total:10};const fresh={...order,assigned_runner_id:null,runner_pay:changed?5:3.5};
  const ctx={$,dockNotice:node(),offerUI:{setBusy(){}},SwiftOfferQuality:api,order,mutation:false,available:()=>true,own:()=>false,window:{SwiftOfferQuality:api,SwiftRunnerGPS:{prepareAcceptance:async()=>{gps++;if(gpsDenied)throw Error('GPS permission denied');}}},supabaseClient:{from(){return {select(){return this;},eq(){return this;},maybeSingle(){return this;},abortSignal:async()=>({data:fresh})};},rpc(){return {abortSignal:async()=>{writes++;return {data:{}};}};}},AbortSignal,stopLoudAlarm(){},switchTab(){},fetchOrders:async()=>{},open:async()=>{},dialog:{open:true,classList:{add(){}}},render(){}};
  vm.createContext(ctx);vm.runInContext(decideSource,ctx);network.onLine=!offline;await vm.runInContext('decide(false)',ctx);network.onLine=true;return {writes,gps,status:$('rnStatus').textContent};
 }
 assert.equal((await tryRun({gpsDenied:true})).writes,1,'GPS failure must not block acceptance');assert.equal((await tryRun({changed:true})).writes,0,'Changed run pay must not be accepted');assert.equal((await tryRun({offline:true})).writes,0);const accepted=await tryRun();assert.equal(accepted.gps,0);assert.equal(accepted.writes,1);
 console.log('PASS: offline protection, duplicate action suppression, failed-action unlock, nonblocking totals, deduplication, latest-row hydration, cache reuse, account isolation, stale/changed offer rejection, GPS denial and timeout recovery without repeated mutations.');
}main().catch(e=>{console.error(e);process.exitCode=1});



