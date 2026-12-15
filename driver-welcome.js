/* Driver availability bridge. The map owns the screen; no blocking welcome/photo overlay. */
(()=>{'use strict';let account='',busy=false,ticket=0;
const driver=()=>typeof currentProfile!=='undefined'&&currentProfile?.role==='driver'&&typeof currentUser!=='undefined'&&!!currentUser?.id;
async function toggle(){if(busy||!driver())return;busy=true;window.dispatchEvent(new Event('swift-driver-availability-busy'));
 try{const bridge=window.SwiftDriverRideBridge;if(bridge.online)await bridge.goOffline();else{await bridge.goOnline();window.syncExistingPushSubscription?.();}window.dispatchEvent(new Event('swift-driver-ready'));await window.SwiftDriverDuty?.refresh?.(true);}
 catch(e){const n=document.getElementById('rideDutyMapNotice');if(n)n.textContent=e.message||'Could not change availability. Try again.';throw e;}
 finally{busy=false;window.dispatchEvent(new Event('swift-driver-availability-busy'));}
}
async function sync(){const id=driver()?currentUser.id:'';if(id===account)return;account=id;const token=++ticket;
 const dashboard=document.getElementById('dashboardScreen');if(dashboard)dashboard.inert=false;document.documentElement.classList.remove('driver-welcome-open');const legacy=document.getElementById('driverWelcome');if(legacy)legacy.remove();if(!id)return;
 try{const r=await supabaseClient.rpc('swiftride_driver_online').abortSignal(AbortSignal.timeout(12000));if(token!==ticket||r.error)return;if(r.data?.online)await window.SwiftDriverRideBridge.resumeTracking();if(token===ticket)window.dispatchEvent(new Event('swift-driver-ready'));}catch{}
}
const init=window.initDashboard;window.initDashboard=function(){const r=init.apply(this,arguments);sync();return r;};
window.toggleDriverAvailability=toggle;const button=document.getElementById('rideOnline');if(button)button.onclick=()=>toggle().catch(()=>{});
window.SwiftDriverWelcome={get ready(){return driver();},get busy(){return busy;},refresh:sync,pause(){window.SwiftDriverDuty?.refresh?.();},sync};sync();
})();
