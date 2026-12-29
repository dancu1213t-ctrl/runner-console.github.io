/* Driver navigation is presentation only; ride/payment transitions remain in the ride controller. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id), activeStatuses=['accepted','en_route','arrived','in_progress'];
 const dialog=document.createElement('dialog');dialog.id='driverNavigation';dialog.setAttribute('aria-labelledby','navTitle');
 dialog.innerHTML='<header><button id="navClose" aria-label="Back to ride board">←</button><div><small id="navStage">SWIFTRIDE</small><h2 id="navTitle">Your pickup</h2></div><button id="navVoice" aria-pressed="true">Voice on</button></header><section class="nav-instruction"><span id="navTurn" aria-hidden="true">↑</span><div><small id="navDistance">Finding your position</small><h3 id="navInstruction">Getting your route…</h3><p id="navDestination"></p></div></section><div id="driverNavigationMap"></div><footer><div class="nav-trip"><div><strong id="navETA">—</strong><span id="navRemaining">Live directions</span></div><div><small id="navPassengerLabel">PASSENGER</small><strong id="navCustomer"></strong><span id="navTarget"></span></div></div><p id="navNotice" role="status">Keep this screen open for voice guidance.</p><div class="nav-tools"><button id="navFollow" aria-pressed="true">Recenter</button><button id="navHeadingMode" aria-label="Switch to north-up map" aria-pressed="true">Heading up</button><button id="navRetry">Retry GPS / route</button><a id="navExternal" target="_blank" rel="noopener">Google Maps ↗</a></div><p id="navBoardingNote"></p><p id="navActionNotice" role="alert"></p><button id="navAction" class="nav-primary">I have arrived</button></footer>';
 document.body.append(dialog);
 let ride=null,leg='',generation=0,map=null,driverPin=null,targetPin=null,lines=[],steps=[],stepIndex=0,path=[],location=null,watch=null,routeBusy=false,lastRoute=0,routeOrigin=null,lastSpoken='',follow=true,voice=true,wake=null,offRouteCount=0,dismissed='',navHeading=null,northUp=false,mapLayer=null,markerFrame=null,routeSeconds=null,pickupSyncAt=0,pickupSyncBusy=false,pickupSyncRide='',actionBusy=false;
 const point=p=>p?{lat:Number(typeof p.lat==='function'?p.lat():p.lat),lng:Number(typeof p.lng==='function'?p.lng():p.lng)}:null;
 const valid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
 const metres=(a,b)=>{if(!valid(a)||!valid(b))return Infinity;const rad=Math.PI/180,dlat=(b.lat-a.lat)*rad,dlng=(b.lng-a.lng)*rad,h=Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlng/2)**2;return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));};
 const distance=d=>d<1000?Math.round(d/10)*10+' m':(d/1000).toFixed(1)+' km';
 function pathDistance(p,points){if(!points.length)return Infinity;const scale=111320,c=Math.cos(p.lat*Math.PI/180);let best=metres(p,points[0]);for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],ax=(a.lng-p.lng)*scale*c,ay=(a.lat-p.lat)*scale,bx=(b.lng-p.lng)*scale*c,by=(b.lat-p.lat)*scale,dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));best=Math.min(best,Math.hypot(ax+t*dx,ay+t*dy));}return best;}

 // Display-only projection. Guidance and rerouting always use the unmodified GPS fix.
 function roadPosition(p,points){if(!valid(p)||p.accuracy>35||points.length<2)return p;const scale=111320,c=Math.cos(p.lat*Math.PI/180);let best=null;
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];if(!valid(a)||!valid(b))continue;const dx=(b.lng-a.lng)*scale*c,dy=(b.lat-a.lat)*scale,len=dx*dx+dy*dy;if(len<1)continue;const px=(p.lng-a.lng)*scale*c,py=(p.lat-a.lat)*scale,t=Math.max(0,Math.min(1,(px*dx+py*dy)/len)),gap=Math.hypot(px-t*dx,py-t*dy),heading=(Math.atan2(dx,dy)*180/Math.PI+360)%360;
   if(Number.isFinite(p.heading)&&Math.abs(((heading-p.heading+540)%360)-180)>100)continue;
   if(!best||gap<best.gap)best={lat:a.lat+(b.lat-a.lat)*t,lng:a.lng+(b.lng-a.lng)*t,heading,gap};
  }return best&&best.gap<=Math.min(35,Math.max(18,p.accuracy))?best:p;
 }
 function tracker(){return navHeading||(navHeading=window.SwiftRunnerHeading?.create());}
 function reducedMotion(){return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;}
 function turnGlyph(){const glyph=driverPin?.content,heading=tracker()?.heading??location?.heading;if(!glyph||!Number.isFinite(heading))return;const target=heading-(Number(map?.getHeading?.())||0),old=Number(glyph.dataset.bearing)||0,angle=old+((target-old+540)%360)-180;glyph.dataset.bearing=String(angle);glyph.style.transition=reducedMotion()?'none':'transform 350ms ease-out';glyph.style.transform='rotate('+angle+'deg)';}
 function cancelMarkerMotion(){if(markerFrame!==null)cancelAnimationFrame(markerFrame);markerFrame=null;}
 function displayPosition(){if(!location||Date.now()-location.at>30000)return;const shown=roadPosition(location,path);if(driverPin){cancelMarkerMotion();const from=point(driverPin.position);driverPin.map=map;
  if(!reducedMotion()&&valid(from)&&metres(from,shown)<200&&typeof requestAnimationFrame==='function'){const pin=driverPin,token=generation,begin=performance.now();const tick=now=>{if(token!==generation||pin!==driverPin||!dialog.open||document.hidden){markerFrame=null;return;}const t=Math.min(1,(now-begin)/450),ease=1-(1-t)**3;pin.position={lat:from.lat+(shown.lat-from.lat)*ease,lng:from.lng+(shown.lng-from.lng)*ease};if(t<1)markerFrame=requestAnimationFrame(tick);else markerFrame=null;};markerFrame=requestAnimationFrame(tick);}else driverPin.position={lat:shown.lat,lng:shown.lng};
  turnGlyph();}
  if(map&&follow){const heading=tracker();if(heading)heading.follow(map,shown,{zoom:location.accuracy>80?14:17,tilt:25,northUp,reduced:reducedMotion()});else{map.panTo(shown);map.setZoom?.(location.accuracy>80?14:17);}}
 }
 function startHeading(){tracker()?.start(()=>{if(dialog.open&&!document.hidden&&location&&Date.now()-location.at<=30000){turnGlyph();if(follow)tracker()?.follow(map,roadPosition(location,path),{zoom:location.accuracy>80?14:17,tilt:25,northUp,reduced:reducedMotion()});}});}
 function pauseHeading(){navHeading?.stop();cancelMarkerMotion();}


 function speak(text){if(!voice||document.hidden||!dialog.open||!window.speechSynthesis)return;try{speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang='en-US';utterance.rate=.95;speechSynthesis.speak(utterance);}catch{}}
 function primeVoice(){if(!voice||!window.speechSynthesis)return;try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance('Navigation ready.');u.lang='en-US';speechSynthesis.speak(u);}catch{}}
 async function keepAwake(){if(document.hidden||!dialog.open||!navigator.wakeLock)return;try{wake=await navigator.wakeLock.request('screen');}catch{}}
 function stop(){pauseHeading();generation++;routeBusy=false;if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null;steps=[];path=[];routeSeconds=null;mapLayer?.route?.([]);location=null;lines.forEach(l=>l.setMap(null));lines=[];if(driverPin)driverPin.map=null;driverPin=null;if(targetPin)targetPin.map=null;targetPin=null;try{speechSynthesis.cancel();}catch{}if(wake)wake.release().catch(()=>{});wake=null;}
 function close(){if(dialog.open)dialog.close();else stop();}
 dialog.addEventListener('close',stop);dialog.addEventListener('cancel',()=>{dismissed=ride?.id+':'+ride?.status;});
 $('navClose').onclick=()=>{dismissed=ride?.id+':'+ride?.status;close();};
 $('navVoice').onclick=()=>{voice=!voice;$('navVoice').textContent=voice?'Voice on':'Voice off';$('navVoice').setAttribute('aria-pressed',String(voice));if(voice)speak($('navInstruction').textContent);else try{speechSynthesis.cancel();}catch{}};
 $('navFollow').onclick=()=>{tracker()?.requestCompass();startHeading();follow=true;$('navFollow').setAttribute('aria-pressed','true');displayPosition();};
 $('navHeadingMode').onclick=()=>{northUp=!northUp;if(!northUp)tracker()?.requestCompass();$('navHeadingMode').textContent=northUp?'North up':'Heading up';$('navHeadingMode').setAttribute('aria-pressed',String(!northUp));$('navHeadingMode').setAttribute('aria-label',northUp?'Switch to heading-up map':'Switch to north-up map');displayPosition();};
 function target(){return {lat:Number(leg==='dropoff'?ride.dropoff_lat:ride.pickup_lat),lng:Number(leg==='dropoff'?ride.dropoff_lng:ride.pickup_lng)};}
 function renderStage(){const drop=leg==='dropoff',arrived=ride.status==='arrived';
  $('navStage').textContent=drop?'ON YOUR RIDE':arrived?'AT POINT A':'PICKUP · POINT A';
  $('navTitle').textContent=drop?'Head towards Point B':arrived?'Meet your passenger':'Head towards Point A';
  $('navCustomer').textContent=ride.customer_name||'Passenger';$('navPassengerLabel').textContent=arrived?'YOUR PASSENGER':'PASSENGER';
  $('navTarget').textContent=drop?ride.dropoff_label:ride.pickup_label;$('navDestination').textContent=(drop?'Point B · ':'Point A · ')+(drop?ride.dropoff_label:ride.pickup_label);
  $('navAction').textContent=['accepted','en_route'].includes(ride.status)?'I have arrived':arrived?'Start Ride':'Payment & finish ride';
  $('navBoardingNote').hidden=!arrived;$('navBoardingNote').textContent=arrived?'Confirm '+(ride.customer_name||'your passenger')+' is seated and settled, then start the ride.':'';
  $('navAction').disabled=actionBusy;
  $('navExternal').href='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(target().lat+','+target().lng)+'&travelmode=driving&dir_action=navigate';
  if(arrived){$('navETA').textContent='At pickup';$('navRemaining').textContent='Passenger boarding';$('navTurn').textContent='●';$('navNotice').textContent='Wait until your passenger is seated and ready.';}
  dialog.dataset.stage=ride.status;
 }
 async function publishPickup(){
  if(pickupSyncBusy||!ride||!['accepted','en_route'].includes(ride.status)||!dialog.open||document.hidden||!location||routeSeconds===null)return;
  const estimate=window.SwiftRidePickup?.estimate(location,path,routeSeconds);if(!estimate)return;
  if(pickupSyncRide===ride.id&&Date.now()-pickupSyncAt<15000)return;
  const db=typeof supabaseClient!=='undefined'?supabaseClient:null;if(!db)return;
  const id=ride.id,token=generation;pickupSyncBusy=true;pickupSyncRide=id;pickupSyncAt=Date.now();
  try{const {data,error}=await db.rpc('swiftride_pickup_progress',{p_id:id,p_eta_seconds:estimate.seconds,p_remaining_metres:estimate.metres,p_lat:location.lat,p_lng:location.lng,p_accuracy:location.accuracy,p_observed_at:new Date(location.at).toISOString()}).abortSignal(AbortSignal.timeout(12000));if(error)throw error;if(token!==generation||ride?.id!==id||!['accepted','en_route'].includes(ride.status))return;
   $('navNotice').textContent=data?.pickup_near?'Passenger notified: please wait outside at Point A when safe.':'Passenger ETA updated · about '+Math.max(1,Math.ceil(estimate.seconds/60))+' min to Point A.';
  }catch{if(token===generation&&ride?.id===id)$('navNotice').textContent='Customer ETA update paused. It will retry with the next fresh GPS update.';}finally{pickupSyncBusy=false;}
 }

 let lastFixRequest=0,gpsStarted=0;
 function gpsLabel(text){$('navDistance').textContent=text;}
 function receiveFix(pos,token){
  if(token!==generation||!dialog.open||document.hidden)return;
  const p={lat:Number(pos.coords.latitude),lng:Number(pos.coords.longitude),at:Number(pos.timestamp),accuracy:Number(pos.coords.accuracy),heading:pos.coords.heading,speed:pos.coords.speed};
  if(!valid(p)||!Number.isFinite(p.at)||Date.now()-p.at>30000||!Number.isFinite(p.accuracy)||p.accuracy>10000){gpsLabel('Refreshing your location');return;}
  if(location&&p.at<location.at)return;location=p;tracker()?.update(p);
  gpsLabel(ride.status==='arrived'?'At pickup':'Location connected · ±'+Math.round(p.accuracy)+' m');
  displayPosition();publishPickup();
  if(!steps.length&&ride.status!=='arrived')calculate();else guide();
 }
 function gpsError(error,token){if(token!==generation||!dialog.open)return;
  if(error.code===1){gpsLabel('Location permission is off');$('navInstruction').textContent='Allow your location';$('navNotice').textContent='Allow location for this web app on your iPhone, then tap Reconnect GPS. Google Maps is available below.';}
  else{gpsLabel(error.code===3?'GPS is taking longer':'Reconnecting to GPS');$('navNotice').textContent='Finding your location. Keep the app open; you can retry or use Google Maps.';}
  try{speechSynthesis.cancel();}catch{}
 }
 function requestFix(precise=false){if(!navigator.geolocation?.getCurrentPosition||document.hidden||!dialog.open)return;const token=generation;lastFixRequest=Date.now();navigator.geolocation.getCurrentPosition(p=>receiveFix(p,token),e=>gpsError(e,token),{enableHighAccuracy:precise,maximumAge:precise?0:10000,timeout:precise?25000:12000});}
 function gps(){if(watch!==null||document.hidden)return;startHeading();
  if(!navigator.geolocation){$('navInstruction').textContent='GPS unavailable';$('navNotice').textContent='Use Google Maps for navigation.';return;}
  const token=generation;gpsStarted=Date.now();gpsLabel('Connecting to your location');
  // Start continuous precise GPS plus a fast initial fix. Approximate fixes can load a route overview, but never spoken turns.
  watch=navigator.geolocation.watchPosition(p=>receiveFix(p,token),e=>{gpsError(e,token);if(e.code!==1&&Date.now()-lastFixRequest>10000)requestFix(false);},{enableHighAccuracy:true,maximumAge:1000,timeout:25000});
  requestFix(false);
 }
 $('navRetry').textContent='Reconnect GPS';
 $('navRetry').onclick=()=>{primeVoice();if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null;location=null;lastRoute=0;gps();requestFix(true);};
 async function calculate(){if(!dialog.open||!map||!location||Date.now()-location.at>30000||ride.status==='arrived'||routeBusy||Date.now()-lastRoute<15000)return;routeBusy=true;lastRoute=Date.now();const token=generation,origin={lat:location.lat,lng:location.lng};$('navNotice').textContent='Updating road directions…';
  try{await loadGoogleMaps();const {Route}=await google.maps.importLibrary('routes');const result=await Route.computeRoutes({origin,destination:target(),travelMode:'DRIVING',language:'en',fields:['path','legs','distanceMeters','durationMillis']});if(token!==generation||!dialog.open||ride.status==='arrived')return;const route=result.routes?.[0];if(!route?.legs?.[0]?.steps?.length)throw Error('No road directions returned');steps=route.legs.flatMap(l=>l.steps);stepIndex=0;path=(route.path||[]).map(point);routeSeconds=Number.isFinite(route.durationMillis)&&route.durationMillis>0?route.durationMillis/1000:null;mapLayer?.route?.(path);routeOrigin=origin;displayPosition();offRouteCount=0;lastSpoken='';lines.forEach(l=>l.setMap(null));lines=route.createPolylines({strokeColor:'#203b30',strokeWeight:7});lines.forEach(l=>l.setMap(map));$('navETA').textContent=Math.max(1,Math.ceil(route.durationMillis/60000))+' min';$('navRemaining').textContent=distance(route.distanceMeters)+' · route estimate';$('navNotice').textContent=location.accuracy>80?'Route overview loaded. Waiting for precise GPS before speaking turns.':'Voice guidance · Keep this screen open';guide();publishPickup();
  }catch(e){if(token!==generation||ride.status==='arrived')return;steps=[];path=[];routeSeconds=null;mapLayer?.route?.([]);lines.forEach(l=>l.setMap(null));lines=[];$('navInstruction').textContent='Directions unavailable';gpsLabel(location?'Location connected · ±'+Math.round(location.accuracy)+' m':'Connecting to GPS');const reason=String(e.message||'Routing service did not respond').replace(/key=[^&\s]+/g,'key=[hidden]');$('navNotice').textContent='Road directions: '+reason+'. Retry or open Google Maps.';}
  finally{if(token===generation)routeBusy=false;}
 }
 function guide(){if(!dialog.open||!location||Date.now()-location.at>30000||ride.status==='arrived'||!steps.length)return;if(location.accuracy>80){gpsLabel('Approximate location · ±'+Math.round(location.accuracy)+' m');$('navInstruction').textContent='Your route is ready';$('navNotice').textContent='Enable Precise Location for spoken turns. Showing the route overview while GPS improves.';try{speechSynthesis.cancel();}catch{}return;}
  const endDistance=metres(location,target());if(endDistance<35){$('navDistance').textContent='Destination nearby';$('navInstruction').textContent=leg==='pickup'?'Check the pickup point':'Check the drop-off point';$('navTurn').textContent='●';if(lastSpoken!=='arrival'){lastSpoken='arrival';speak(leg==='pickup'?'Your pickup is nearby.':'Your destination is nearby.');}return;}
  // Advance only at a step end / the next step start, never by straight-line proximity to a later turn.
  while(stepIndex<steps.length-1){const here=steps[stepIndex],after=steps[stepIndex+1],herePath=(here.path||[here.startLocation,here.endLocation]).map(point).filter(valid),afterPath=(after.path||[after.startLocation,after.endLocation]).map(point).filter(valid);if(metres(location,point(here.endLocation))<25||(pathDistance(location,herePath)>35&&pathDistance(location,afterPath)<20))stepIndex++;else break;}
  const next=steps[stepIndex+1],current=steps[stepIndex],turn=point(next?.startLocation||current.endLocation),d=metres(location,turn);
  const instruction=(next&&d<180?next.instructions:current.instructions)||'Continue along the route';$('navDistance').textContent=Number.isFinite(d)?(next?'Next turn · ':'Continue · ')+distance(d):'Follow the road';$('navInstruction').textContent=instruction;const maneuver=(next&&d<180?next.maneuver:current.maneuver)||'';$('navTurn').textContent=/LEFT/.test(maneuver)?'↰':/RIGHT/.test(maneuver)?'↱':/ROUNDABOUT/.test(maneuver)?'↻':'↑';
  const key=stepIndex+':'+(next&&d<55?'now':next&&d<180?'soon':'continue');if(key!==lastSpoken){lastSpoken=key;speak((next&&d<55?'Now, ':next&&d<180?'In '+distance(d)+', ':'')+instruction);}
  // Route deviation requires multiple precise fixes; requests are throttled to prevent GPS jitter / excessive API calls.
  const nearest=path.length?pathDistance(location,path):0;if(nearest>100){offRouteCount++;if(offRouteCount>=3)calculate();}else offRouteCount=0;
  if(Date.now()-lastRoute>(leg==='pickup'?45000:120000)&&metres(location,routeOrigin)>(leg==='pickup'?50:100))calculate();
 }
 async function open(r,userGesture=false){if(!r||!activeStatuses.includes(r.status))return;if(userGesture)primeVoice();const nextLeg=r.status==='in_progress'?'dropoff':'pickup',changed=!dialog.open||ride?.id!==r.id||leg!==nextLeg;const changedPassenger=ride?.id!==r.id;ride=r;leg=nextLeg;if(changedPassenger)$('navActionNotice').textContent='';renderStage();if(!changed){if(r.status==='arrived'){steps=[];$('navInstruction').textContent=ride.customer_name||'Meet your passenger';$('navDistance').textContent='At pickup';try{speechSynthesis.cancel();}catch{}}return;}
  stop();lastRoute=0;lastSpoken='';follow=true;$('navFollow').setAttribute('aria-pressed','true');if(!dialog.open)dialog.showModal();dialog.scrollTop=0;const token=generation;$('navInstruction').textContent=r.status==='arrived'?(r.customer_name||'Meet your passenger'):'Head towards '+(nextLeg==='pickup'?'Point A':'Point B');$('navDistance').textContent=r.status==='arrived'?'At pickup':'Connecting to your location';$('navETA').textContent=r.status==='arrived'?'At pickup':'—';$('navRemaining').textContent=r.status==='arrived'?'Passenger boarding':'Live directions';keepAwake();gps();
  try{await loadGoogleMaps();const [{Map},{AdvancedMarkerElement}]=await Promise.all(['maps','marker'].map(x=>google.maps.importLibrary(x)));if(token!==generation||!dialog.open)return;if(!map){map=new Map($('driverNavigationMap'),{center:target(),zoom:17,mapId:'DEMO_MAP_ID',renderingType:'VECTOR',colorScheme:'DARK',mapTypeControl:false,streetViewControl:false,fullscreenControl:false,gestureHandling:'greedy'});mapLayer=window.SwiftMapLandmarks?.attach(map);map.addListener('dragstart',()=>{follow=false;$('navFollow').setAttribute('aria-pressed','false');navHeading?.stop();startHeading();});map.addListener('heading_changed',turnGlyph);}map.setCenter(target());const arrow=document.createElement('div');arrow.className='nav-driver-pin';arrow.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" width="28" height="34" viewBox="0 0 40 56" aria-hidden="true"><rect x="3" y="10" width="6" height="11" rx="2" fill="#17251f"/><rect x="31" y="10" width="6" height="11" rx="2" fill="#17251f"/><rect x="3" y="36" width="6" height="11" rx="2" fill="#17251f"/><rect x="31" y="36" width="6" height="11" rx="2" fill="#17251f"/><rect x="7" y="2" width="26" height="52" rx="10" fill="#2468d2" stroke="#164593" stroke-width="2"/><path d="M11 15Q20 10 29 15L27 25H13Z" fill="#d9f1ff"/><rect x="13" y="27" width="14" height="13" rx="3" fill="#4c88e3"/><path d="M13 43H27L29 48H11Z" fill="#b9dfff"/><rect x="10" y="5" width="5" height="3" rx="1" fill="#fff4b0"/><rect x="25" y="5" width="5" height="3" rx="1" fill="#fff4b0"/><rect x="10" y="49" width="5" height="3" rx="1" fill="#ff8b77"/><rect x="25" y="49" width="5" height="3" rx="1" fill="#ff8b77"/></svg>';driverPin=new AdvancedMarkerElement({map:location?map:null,position:location||target(),content:arrow,title:'Your position'});targetPin=new AdvancedMarkerElement({map,position:target(),title:leg==='pickup'?'Pickup':'Drop-off'});if(location){displayPosition();if(r.status!=='arrived')calculate();}}
  catch{$('navNotice').textContent='Map could not load. Retry or use Google Maps.';}
 }
 $('navAction').onclick=async()=>{
  const bridge=window.SwiftDriverRideBridge;if(!ride||!bridge||actionBusy||bridge.busy)return;
  if(ride.status==='in_progress'){dismissed=ride.id+':'+ride.status;close();bridge.finish(ride.id);return;}
  const id=ride.id,action=['accepted','en_route'].includes(ride.status)?'arrived':'in_progress',button=$('navAction');
  actionBusy=true;$('navActionNotice').textContent='';
  try{const result=await bridge.action(id,action,button);
   if(!result?.ok)throw Error(result?.error||'Could not confirm this step. Check your connection and retry.');
   const latest=bridge.rows.find(r=>r.id===id);if(latest&&activeStatuses.includes(latest.status)){dismissed='';await open(latest);}
  }catch(e){$('navActionNotice').textContent=e.message||'Could not update this ride. Please retry.';}
  finally{actionBusy=false;if(ride&&dialog.open)renderStage();}
 };

 window.SwiftDriverNavigation={open,sync(rows,uid,role){if(document.documentElement.dataset.workspacePage&&document.documentElement.dataset.workspacePage!=='rides'){close();return;}if(role!=='driver'){ride=null;dismissed='';close();return;}const active=rows.find(r=>r.driver_id===uid&&activeStatuses.includes(r.status));if(!active){ride=null;dismissed='';close();return;}if(dialog.open||dismissed!==active.id+':'+active.status)open(active);},primeVoice,close};
 document.addEventListener('visibilitychange',()=>{if(document.hidden){pauseHeading();if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null;try{speechSynthesis.cancel();}catch{}if(wake)wake.release().catch(()=>{});wake=null;}else if(dialog.open){keepAwake();lastSpoken='';location=null;gps();$('navNotice').textContent='Reconnecting GPS after reopening…';}});
 window.addEventListener('pagehide',close);
 setInterval(()=>{if(dialog.open&&!document.hidden&&ride?.status!=='arrived'&&(!location||Date.now()-location.at>30000)&&Date.now()-lastFixRequest>20000&&Date.now()-gpsStarted>15000)requestFix(false);if(dialog.open&&ride?.status!=='arrived'&&location&&Date.now()-location.at>30000){$('navInstruction').textContent='Waiting for GPS';$('navNotice').textContent='Location is stale. Turn instructions are paused.';try{speechSynthesis.cancel();}catch{}}},5000);
})();