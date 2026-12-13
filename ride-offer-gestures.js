/* Native range gestures, transform-only attention and an original two-tone chime. */
(()=>{'use strict';
function create({dialog,accept}){
 const slider=dialog.querySelector('#rideSlide'),input=dialog.querySelector('#rideSlideInput'),label=dialog.querySelector('#rideSlideLabel'),sound=dialog.querySelector('#rideOfferSound');
 let offered=false,busy=false,dragging=false,committed=false,timer=null,context=null,enabled=true,pointerGesture=false,pointerStart=0,pointerDistance=0,pointerStartOK=false,pointerRequired=0;const tones=new Set();
 const reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 const owner=()=>typeof currentUser!=='undefined'?currentUser?.id:'demo';
 const preference=()=>{try{const key='team.sound.'+owner(),saved=localStorage.getItem(key);if(saved===null){localStorage.setItem(key,'true');const setting=document.getElementById('teamAlertSound');if(setting)setting.checked=true;return true;}return saved==='true';}catch{return enabled;}};
 function audio(){try{if(typeof audioContext!=='undefined'&&audioContext)context=audioContext;if(!context){const C=window.AudioContext||window.webkitAudioContext;if(C)context=new C();}return context;}catch{return null;}}
 function stopSounds(){try{navigator.vibrate?.(0);}catch{}for(const tone of tones)try{tone.stop();}catch{}tones.clear();}
 function soundState(){const blocked=enabled&&context&&context.state!=='running';sound.setAttribute('aria-pressed',String(enabled));sound.setAttribute('aria-label',blocked?'Enable offer alert sound':enabled?'Mute offer alert':'Enable offer alert sound');sound.title=blocked?'Tap to enable offer sound':enabled?'Offer sound on':'Offer sound off';sound.dataset.muted=String(!enabled);}
 function chime(){enabled=preference();if(!enabled)return;const c=audio();soundState();if(!c||c.state!=='running')return;
  [0,.34].forEach(offset=>[880,659.25].forEach((frequency,i)=>{const tone=c.createOscillator(),gain=c.createGain(),t=c.currentTime+offset+i*.12;tone.type='sine';tone.frequency.setValueAtTime(frequency,t);gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.065,t+.015);gain.gain.exponentialRampToValueAtTime(.0001,t+.17);tone.connect(gain);gain.connect(c.destination);tones.add(tone);tone.onended=()=>{tones.delete(tone);tone.disconnect();gain.disconnect();};tone.start(t);tone.stop(t+.19);}));
 }
 function pulse(){if(!offered||busy||committed||dragging||!dialog.open||document.hidden||navigator.onLine===false)return;
  if(!reduced())slider.animate?.([{transform:'translateY(0)'},{transform:'translateY(-4px)',offset:.24},{transform:'translateY(0)',offset:.47},{transform:'translateY(-2px)',offset:.7},{transform:'translateY(0)'}],{duration:620,easing:'ease-in-out'});
  chime();if(enabled)try{navigator.vibrate?.([70,270,70]);}catch{}
 }
 function stop(){if(timer!==null)clearInterval(timer);timer=null;stopSounds();}
 function schedule(){stop();if(offered&&!busy&&dialog.open&&!document.hidden){pulse();timer=setInterval(pulse,1750);}}
 function reset(){input.value='0';input.style.setProperty('--run-slide','0%');input.setAttribute('aria-valuetext','Slide right to accept ride');pointerGesture=false;pointerDistance=0;}
 function setBusy(value){if(busy===value)return;busy=value;input.disabled=busy;label.textContent=busy?'Checking ride…':'Slide to accept ride';if(busy)stop();else schedule();}
 input.addEventListener('input',()=>{input.style.setProperty('--run-slide',input.value+'%');input.setAttribute('aria-valuetext',Number(input.value)>=96?'Release to accept ride':'Slide right to accept ride');});
 input.addEventListener('pointerdown',e=>{const rect=input.getBoundingClientRect();pointerGesture=true;pointerStart=e.clientX;pointerDistance=0;pointerStartOK=e.clientX-rect.left<=60&&Number(input.value)<=10;pointerRequired=Math.max(30,(rect.width-44)*.65);dragging=true;slider.getAnimations?.().forEach(a=>a.cancel());stopSounds();});
 input.addEventListener('pointermove',e=>{if(dragging)pointerDistance=Math.max(pointerDistance,e.clientX-pointerStart);});
 input.addEventListener('pointerup',e=>{pointerDistance=Math.max(pointerDistance,e.clientX-pointerStart);dragging=false;});input.addEventListener('pointercancel',()=>{dragging=false;reset();});input.addEventListener('keydown',()=>{pointerGesture=false;});
 input.addEventListener('change',async()=>{dragging=false;if(Number(input.value)<96||!offered||busy||committed||navigator.onLine===false||pointerGesture&&(!pointerStartOK||pointerDistance<pointerRequired)){reset();return;}committed=true;setBusy(true);try{await accept();}finally{committed=false;reset();setBusy(false);}});
 sound.onclick=async()=>{const c=audio();if(enabled&&c&&c.state!=='running'){try{await c.resume();}catch{}}else{enabled=!enabled;if(enabled)try{await c?.resume();}catch{}}
  try{localStorage.setItem('team.sound.'+owner(),String(enabled));const setting=document.getElementById('teamAlertSound');if(setting)setting.checked=enabled;}catch{}soundState();if(enabled)pulse();else stopSounds();};
 dialog.addEventListener('close',stop);document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else schedule();});window.addEventListener('offline',stop);window.addEventListener('online',schedule);
 return {sync({waiting}){const changed=offered!==waiting;offered=waiting;slider.hidden=!waiting;sound.hidden=!waiting;enabled=preference();soundState();if(!waiting){stop();reset();}else if(changed||timer===null)schedule();},setBusy,stop};
}
window.SwiftRideOfferUI={create};
})();
