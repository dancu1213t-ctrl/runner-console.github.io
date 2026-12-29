/* Saved runner availability; no camera or timed shift entry. */
(()=>{'use strict';const $=id=>document.getElementById(id);
let owner='',generation=0,busy=false,ready=false;
const root=document.createElement('section');root.id='runnerWelcome';root.hidden=true;root.setAttribute('aria-label','Your runner dashboard');
root.innerHTML='<div class="rw-shell"><header class="rw-top"><span class="rw-brand">Swift<span>Driver</span></span><button id="rwLogout" type="button">Sign out</button></header><section id="rwProfile" class="rw-view"><span class="rw-eyebrow">YOUR NEXT RUN STARTS HERE</span><h1>Ready when<br>you are.</h1><p class="rw-intro">Welcome back, <strong id="rwName"></strong></p><div class="rw-metrics"><div><span>Customer rating</span><strong id="rwRating">—</strong><small id="rwRatingCount">Loading your ratings</small></div><div><span>Acceptance rate</span><strong id="rwAcceptance">—</strong><small id="rwResponseCount">Loading your history</small></div></div><p class="rw-metric-note">Acceptance = accepted ÷ accepted + declined runs recorded in your history.</p><div class="rw-vehicle"><span class="rw-vehicle-icon" aria-hidden="true"><svg viewBox="0 0 32 32"><circle cx="8" cy="23" r="5"/><circle cx="25" cy="23" r="5"/><path d="m8 23 6-12 8 12M12 15h10l3 8M18 8h5l2 6M12 10h5"/></svg></span><div><small>YOUR VEHICLE</small><strong id="rwVehicle">Loading…</strong></div><button id="rwEdit" type="button">Edit profile</button></div><div class="rw-presence"><span class="rw-dot"></span><div><strong id="rwOffline">Checking availability…</strong><p id="rwHint">Getting your account ready.</p></div></div><label class="rw-slide" id="rwSlideLabel"><span id="rwSlideText">Slide to go online</span><span class="rw-thumb" aria-hidden="true">→</span><input id="rwSlide" type="range" min="0" max="100" value="0" aria-label="Slide to go online" disabled></label><p class="rw-slide-hint">Slide right, or use the arrow keys and release.</p></section><p id="rwNotice" role="status" aria-live="polite"></p><button id="rwRetry" type="button" hidden>Try again</button></div>';
$('dashboardScreen').before(root);
function same(t){return t===generation&&currentUser?.id===owner&&currentProfile?.role==='runner';}
async function rpc(name,args={}){const r=await (window.SwiftWorkerReads?window.SwiftWorkerReads.request(name,args):supabaseClient.rpc(name,args).abortSignal(AbortSignal.timeout(12000)));if(r.error)throw r.error;return r.data;}
function showWelcome(){ready=false;root.hidden=false;window.SwiftRunnerDuty?.previewOffline?.(root);document.documentElement.classList.add('runner-welcome-open');$('dashboardScreen').inert=true;stopLoudAlarm();}
function showRuns(page='available'){window.SwiftRunnerDuty?.releaseMap?.();ready=true;root.hidden=true;document.documentElement.classList.remove('runner-welcome-open');$('dashboardScreen').inert=false;window.switchTab(page);window.dispatchEvent(new Event('swift-runner-ready'));window.renderOrders();}
async function prepare(){
 const t=++generation;busy=true;showWelcome();$('rwName').textContent=currentProfile.display_name||'Runner';$('rwSlide').disabled=true;$('rwRetry').hidden=true;$('rwNotice').textContent='';
 let home=null;
 rpc('swift_runner_home').then(data=>{if(!same(t))return;home=data;
  $('rwName').textContent=data.name||currentProfile.display_name||'Runner';const count=Number(data.rating?.count)||0,average=Number(data.rating?.average);
  $('rwRating').textContent=count&&Number.isFinite(average)?'★ '+average.toFixed(1):'New';$('rwRatingCount').textContent=count?count+' customer rating'+(count===1?'':'s'):'No ratings yet';
  $('rwAcceptance').textContent=data.acceptance==null?'—':Number(data.acceptance)+'%';$('rwResponseCount').textContent=Number(data.accepted)+Number(data.declined)>0?data.accepted+' accepted · '+data.declined+' declined':'No offers answered yet';$('rwVehicle').textContent=data.vehicle||'Vehicle not set';
  if(Number(data.active_runs)>0)showRuns('active');
 }).catch(()=>{if(same(t)){$('rwRatingCount').textContent='Ratings temporarily unavailable';$('rwResponseCount').textContent='History will refresh when connected';$('rwVehicle').textContent='Open profile for vehicle details';}});
 try{const duty=await rpc('swift_runner_shift_status');if(!same(t))return;
  currentProfile.dispatch_active=duty.online===true;setAvailabilityUI();window.SwiftRunnerDuty?.handleShift(duty);
  if(Number(duty.active_runs)>0||Number(home?.active_runs)>0){showRuns('active');return;}
  if(duty.closed_today){$('rwOffline').textContent='Sunday · Day off';$('rwHint').textContent='Runs resume Monday. Your availability preference is saved.';return;}
  if(duty.online===true){showRuns();window.syncExistingPushSubscription?.();return;}
  $('rwOffline').textContent='You are offline';$('rwHint').textContent='Go online when you’re ready to deliver.';$('rwSlide').disabled=false;
 }catch(e){if(same(t)){$('rwOffline').textContent='Could not load your account';$('rwNotice').textContent=e.message||'Check your connection and try again.';$('rwRetry').hidden=false;}}
 finally{if(same(t))busy=false;}
}

async function toggle(){
 if(currentProfile?.role!=='runner'||busy)return;const t=generation;busy=true;$('rwSlide').disabled=true;
 try{const next=currentProfile.dispatch_active!==true;const saved=await rpc('set_runner_dispatch_active',{p_dispatch_active:next});if(!same(t))return;if(saved!==next)throw Error('Availability was not saved. Try again.');
 currentProfile.dispatch_active=saved;setAvailabilityUI();if(saved){showRuns();window.syncExistingPushSubscription?.();fetchOrders(false,true);}else{showWelcome();$('rwOffline').textContent='You are offline';$('rwHint').textContent='Go online when you’re ready to deliver.';}
 }catch(e){if(same(t)){$('rwNotice').textContent='Could not change availability: '+e.message;window.toast?.('Could not change availability: '+e.message);}}
 finally{if(same(t)){busy=false;$('rwSlide').disabled=false;}}
}
function sync(){if(typeof currentProfile==='undefined'||typeof currentUser==='undefined')return;const id=currentProfile?.role==='runner'?currentUser?.id||'':'';if(id===owner)return;owner=id;++generation;ready=false;busy=false;if(!id){root.hidden=true;document.documentElement.classList.remove('runner-welcome-open');$('dashboardScreen').inert=false;return;}prepare();}
const init=window.initDashboard;window.initDashboard=function(){const r=init.apply(this,arguments);sync();return r;};
const previous=window.toggleRunnerAvailability;window.toggleRunnerAvailability=function(){return currentProfile?.role==='runner'?toggle():previous.apply(this,arguments);};
$('rwSlide').oninput=e=>root.style.setProperty('--rw-progress',String(Number(e.target.value)/100));
function release(){const slider=$('rwSlide');if(slider.disabled)return;const complete=Number(slider.value)>=90;slider.value=0;root.style.setProperty('--rw-progress','0');if(complete&&!busy)toggle();}
$('rwSlide').onchange=release;$('rwSlide').onpointerup=release;$('rwSlide').onkeyup=e=>{if(['ArrowRight','End'].includes(e.key))release();};$('rwSlide').onpointercancel=()=>{$('rwSlide').value=0;root.style.setProperty('--rw-progress','0');};
$('rwRetry').onclick=prepare;$('rwLogout').onclick=()=>window.handleRunnerLogout();$('rwEdit').onclick=()=>{root.hidden=true;document.documentElement.classList.remove('runner-welcome-open');$('dashboardScreen').inert=false;window.switchTab('profile');};
window.addEventListener('swift-workspace-page',e=>{if(owner&&!ready&&root.hidden&&e.detail?.page!=='profile')showWelcome();});
window.SwiftRunnerWelcome={get ready(){return ready;},get busy(){return busy;},refresh:prepare,shiftEnded:prepare,closed:prepare,sync};sync();
})();