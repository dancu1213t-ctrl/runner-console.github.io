/* Animated slide-to-accept offers. No shift, face-photo or additional timer gate. */
(()=>{'use strict';const $=id=>document.getElementById(id),dialog=$('swiftRideMap'),finished=new Set();let ride=null,waiting=false,forced=false,declining=false;
const host=document.createElement('div');host.id='rideTimedOffer';host.innerHTML='<button id="rideOfferDecline" type="button">Decline</button><button id="rideOfferSound" type="button" aria-label="Offer sound">♪</button><label id="rideSlide" class="rn-slide"><span id="rideSlideLabel">Slide to accept ride</span><input id="rideSlideInput" type="range" min="0" max="100" value="0" aria-label="Slide to accept ride"></label>';$('rideOfferActions').after(host);
function locked(){return waiting&&!forced&&!finished.has(ride?.id);}
function close(){forced=true;waiting=false;gesture.sync({waiting:false});if(dialog.open)dialog.close();forced=false;}
const gesture=window.SwiftRideOfferUI.create({dialog,accept:async()=>{if(!waiting||declining||finished.has(ride?.id)||window.SwiftDriverRideBridge.busy)return;await window.SwiftDriverRideBridge.action(ride.id,'accept',{disabled:false,textContent:''});}});
$('rideOfferDecline').onclick=async()=>{if(!waiting||declining||window.SwiftDriverRideBridge.busy)return;const id=ride.id;declining=true;gesture.setBusy(true);$('rideOfferDecline').disabled=true;
 try{const r=await supabaseClient.rpc('swiftride_action_priced',{p_id:id,p_action:'decline'}).abortSignal(AbortSignal.timeout(12000));if(r.error)throw r.error;finished.add(id);close();await window.SwiftDriverRideBridge.refresh(true);}
 catch(e){$('rideOfferStatus').textContent=e.message||'Could not decline. Please try again.';}
 finally{declining=false;gesture.setBusy(false);$('rideOfferDecline').disabled=false;}
};
dialog.addEventListener('cancel',e=>{if(locked())e.preventDefault();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&dialog.open&&locked()){e.preventDefault();e.stopImmediatePropagation();}},true);
dialog.addEventListener('close',()=>{if(locked())queueMicrotask(()=>{if(locked()&&!dialog.open)dialog.showModal();});});
window.SwiftDriverOffer={get canAccept(){return waiting&&!declining&&!finished.has(ride?.id);},resolved:id=>finished.has(id),accepted(id){finished.add(id);close();},sync(r,offered){ride=r;waiting=offered&&!finished.has(r.id);host.hidden=!waiting;$('rideMapClose').hidden=waiting;$('rideOfferActions').hidden=waiting;dialog.setAttribute('closedby',waiting?'none':'closerequest');gesture.sync({waiting});queueMicrotask(()=>gesture.sync({waiting}));}};
})();