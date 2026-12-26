const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {JSDOM}=require(process.env.SWIFT_JSDOM||path.resolve(__dirname,'../../district-onboarding/qa-deps/node_modules/jsdom'));
const base=path.resolve(__dirname,'..'),heading=require(path.join(base,'runner-heading.js'));
assert.equal(heading.course(null,{lat:18,lng:-88,at:1,accuracy:10,heading:null,speed:null}),null);
assert.equal(heading.course(null,{lat:18,lng:-88,at:1,accuracy:10,heading:0,speed:2}),0);
assert.equal(heading.course(null,{lat:18,lng:-88,at:1,accuracy:10,heading:80,speed:0}),null);
assert.equal(heading.delta(359,1),2);assert.equal(heading.delta(1,359),-2);
assert.equal(heading.course({lat:18,lng:-88,at:1000,accuracy:5},{lat:18,lng:-87.9998,at:2000,accuracy:5}),heading.course({lat:18,lng:-88,at:1000,accuracy:5},{lat:18,lng:-87.9998,at:2000,accuracy:5,heading:null}));
assert.equal(heading.course({lat:18,lng:-88,at:1000,accuracy:5},{lat:18.000001,lng:-88,at:2000,accuracy:5}),null);
const settle=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));};
async function fixture({expired=false,active=0,offline=false}={}){
 const dom=new JSDOM('<section id="dashboardScreen"></section><button id="notifyButton"></button>',{url:'https://runner.swiftshopow.com/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;const calls=[],intervals=[];let signouts=0,gpsCleared=0;
 w.eval("var currentUser={id:'r1'},currentProfile={role:'runner',dispatch_active:true},allOrders=[];function renderOrders(){}function setAvailabilityUI(){}function stopLoudAlarm(){}function loadGoogleMaps(){return Promise.reject(Error('no map fixture'))}");
 w.SwiftRunnerHeading=heading;w.SwiftRunnerWelcome={ready:true,shiftEnded(){this.paused=(this.paused||0)+1;},refresh(){this.resumed=(this.resumed||0)+1;}};w.matchMedia=()=>({matches:true});w.setInterval=fn=>{intervals.push(fn);return intervals.length;};w.scrollTo=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};w.switchTab=page=>{w.document.documentElement.dataset.workspacePage=page;w.dispatchEvent(new w.CustomEvent('swift-workspace-page',{detail:{page}}));};
 const status={server_now:new Date().toISOString(),started:true,ends_at:new Date(Date.now()+(expired?-1000:3600000)).toISOString(),expired,online:!offline,active_runs:active,remaining_seconds:expired?0:3600};
 w.supabaseClient={auth:{signOut:()=>{signouts++;return new Promise(()=>{});}},rpc(name){calls.push(name);return {abortSignal:async()=>({data:name==='swift_runner_shift_status'?status:{day:'2026-12-12',today_earned:12,today_runs:1,today_cash_earnings:3,today_online_earnings:9,payout_due:9,fee_owed:2.5,pending_payment:0,runs:[{id:'run1',customer:'A <safe>',pay:12,payment_method:'Cash',pickup:'Cafe',completed_at:new Date().toISOString(),tips:1}]}})};}};
 w.navigator.geolocation={watchPosition(){return 1;},clearWatch(){gpsCleared++;}};
 w.eval(fs.readFileSync(path.join(base,'runner-map-home.js'),'utf8'));await settle();return {w,calls,intervals,status,get signouts(){return signouts;},get gpsCleared(){return gpsCleared;},close:()=>{w.currentUser=null;w.close();}};
}
(async()=>{
 let f=await fixture();assert.equal(f.w.SwiftRunnerDuty.canAccept,true);assert.equal(f.w.document.getElementById('runnerMapHome').hidden,false);assert.equal(f.w.document.getElementById('dutyTodayAmount').textContent,'BZ$12.00');let count=f.calls.length;for(let i=0;i<5;i++)f.intervals[0]();await settle();assert.equal(f.calls.length,count,'No every-second RPC loop');
 f.w.SwiftRunnerDuty.home();assert.match(f.w.document.getElementById('dutyHomeContent').textContent,/SwiftShop owes you.*BZ\$9.00/);assert.equal(f.w.document.querySelector('.duty-run-row span strong').children.length,0);f.w.document.querySelector('.duty-run-row').click();assert.match(f.w.document.getElementById('dutyHomeContent').textContent,/Run|COMPLETED DELIVERY/);f.w.allOrders=[{order_id:'owned',assigned_runner_id:'r1',status:'Claimed',customer_name:'Current customer'}];f.w.renderOrders();assert.equal(f.w.document.getElementById('dutyActiveRun').hidden,false);assert.equal(f.w.document.getElementById('dutyActiveName').textContent,'Current customer');assert.ok(f.w.document.getElementById('dutyActivePage'));f.w.switchTab('profile');assert.equal(f.w.document.getElementById('runnerMapHome').hidden,true);assert.ok(f.gpsCleared>0);f.close();
 f=await fixture({expired:true,active:1});assert.equal(f.w.SwiftRunnerDuty.canAccept,true,'old shift expiry no longer blocks runs');assert.equal(f.signouts,0);assert.equal(f.w.document.getElementById('dutyTimeRemaining').textContent,'Online until you go offline');f.status.active_runs=0;await f.w.SwiftRunnerDuty.refresh();assert.equal(f.w.SwiftRunnerWelcome.paused,undefined);f.close();
 f=await fixture({offline:true});assert.equal(f.w.SwiftRunnerDuty.canAccept,false);assert.equal(f.signouts,0);f.close();
 console.log('PASS direction evidence, north-zero, shortest rotation, GPS jitter, map home, earnings, escaping, bounded polling, unlimited availability, explicit offline and saved sign-in');
})().catch(e=>{console.error(e);process.exit(1);});



