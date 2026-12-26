const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {JSDOM}=require(process.env.SWIFT_JSDOM||path.resolve(__dirname,'../../district-onboarding/qa-deps/node_modules/jsdom'));
const source=fs.readFileSync(path.resolve(__dirname,'../runner-offer-timer.js'),'utf8');
const flush=async()=>{for(let i=0;i<4;i++)await new Promise(r=>setImmediate(r));};
async function fixture(){const dom=new JSDOM('<dialog open><section><div class="rn-actions"><div id="rnSlide"><span id="rnSlideLabel"></span><button id="rnAccept"></button></div></div></section></dialog>',{runScripts:'outside-only',url:'https://runner.swiftshopow.com/',pretendToBeVisual:true}),w=dom.window,ticks=[];let now=100000,calls=0,resolved=[],expired=0,outcome='pending',failure=false,deadline=130000;
 w.currentUser={id:'r'};w.Date.now=()=>now;w.setInterval=fn=>{ticks.push(fn);return ticks.length;};w.clearInterval=()=>{};
 w.supabaseClient={rpc:()=>({abortSignal:async()=>{calls++;if(failure)throw Error('offline');return{data:{outcome:now>=deadline?(outcome==='pending'?'timed_out':outcome):outcome,expires_at:new Date(deadline).toISOString(),server_now:new Date(now).toISOString(),seconds:30}};}})};
 w.eval(source);const api=w.SwiftRunnerOfferTimer.create({dialog:w.document.querySelector('dialog'),onExpired:()=>expired++,onResolved:(result,id)=>resolved.push([result,id])});api.sync({order_id:'one'},true);await flush();
 return {w,api,ticks,set now(n){now=n;},set failure(v){failure=v;},set outcome(v){outcome=v;},get calls(){return calls;},get resolved(){return resolved;},get expired(){return expired;},close(){w.currentUser=null;w.close();}};
}
(async()=>{
 let f=await fixture();assert.equal(f.api.canAccept(),true);assert.match(f.w.document.querySelector('[data-offer-time]').textContent,/^30$/);const first=f.calls;
 f.now=109000;f.api.sync({order_id:'one'},true);assert.equal(f.calls,first,'Rerender must not register a new deadline');assert.match(f.w.document.querySelector('[data-offer-time]').textContent,/^21$/);
 f.now=130000;f.ticks.at(-1)();await flush();assert.equal(f.api.canAccept(),false);assert.equal(f.w.document.getElementById('rnAccept').disabled,true);assert.equal(f.resolved[0][0],'timed_out');assert.equal(f.expired,1);assert.equal(f.w.document.querySelector('.rn-offer-countdown').style.getPropertyValue('--offer-left'),'0');
 f.api.sync(null,false);assert.equal(f.w.document.querySelector('.rn-offer-countdown').hidden,true);f.close();
 f=await fixture();f.failure=true;f.now=110001;f.ticks.at(-1)();await flush();assert.equal(f.api.canAccept(),false,'Failed refresh must lock acceptance');f.now=111000;f.ticks.at(-1)();assert.equal(f.w.document.getElementById('rnAccept').disabled,true,'Animation tick cannot re-enable an unverified offer');f.failure=false;f.now=113000;f.ticks.at(-1)();await flush();assert.equal(f.api.canAccept(),true);assert.equal(f.w.document.querySelector('[data-offer-time]').textContent,'17','Reconnect preserves the server deadline');f.outcome='withdrawn';f.now=123001;f.ticks.at(-1)();await flush();assert.equal(f.api.canAccept(),false);assert.equal(f.resolved[0][0],'withdrawn');f.close();
 const nav=fs.readFileSync(path.resolve(__dirname,'../run-navigation.js'),'utf8');assert.match(nav,/if\(available\(\)&&force!==true\)return/);assert.match(nav,/if\(available\(\)\)\{e.preventDefault\(\);return;/);assert.match(nav,/rnDecline'\).hidden=true/);assert.match(nav,/rnOfferDecline'\)\.onclick/);
 console.log('PASS offer countdown drains, rerenders keep deadline, timeout never accepts, acceptance locks, pending offer cannot dismiss');
})().catch(e=>{console.error(e);process.exit(1)});
