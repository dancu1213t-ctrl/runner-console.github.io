const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{JSDOM}=require(process.env.SWIFT_JSDOM||path.resolve(__dirname,'../../district-onboarding/qa-deps/node_modules/jsdom'));
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8'),flush=()=>new Promise(r=>setTimeout(r,25));
async function setup(status=null){
 const dom=new JSDOM('<section id="dashboardScreen"><button id="rideOnline"></button><div id="profileTest">Profile</div></section>',{url:'https://runner.swiftshopow.com/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;let online=false,mapCount=0,toggles=0,gps=0;
 const intervals=[];w.setInterval=fn=>{intervals.push(fn);return intervals.length;};w.clearInterval=()=>{};w.scrollTo=()=>{};w.matchMedia=()=>({matches:true});w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.eval("var currentUser={id:'d'},currentProfile={role:'driver',display_name:'Driver'};function initDashboard(){}function stopLoudAlarm(){}");
 w.switchTab=page=>{w.document.documentElement.dataset.workspacePage=page;w.dispatchEvent(new w.CustomEvent('swift-workspace-page',{detail:{page}}));};
 w.handleRunnerLogout=async()=>{};w.SwiftRunnerHeading={create:()=>({heading:null,stop(){},update(){},follow(){}})};
 Object.defineProperty(w.navigator,'geolocation',{value:{watchPosition(ok,fail){gps++;fail({code:1});return gps;},clearWatch(){},getCurrentPosition(ok,fail){fail({code:1});}}});
 const ride={id:'r',status:status||'accepted',driver_id:'d',customer_name:'Customer',pickup_label:'Pickup',dropoff_label:'Destination',pickup_lat:18.08,pickup_lng:-88.56,dropoff_lat:18.09,dropoff_lng:-88.55};
 w.SwiftDriverRideBridge={rows:status?[ride]:[],get online(){return online;},busy:false,refresh(){},async resumeTracking(){online=true;},async goOnline(){toggles++;online=true;return true;},async goOffline(){toggles++;online=false;return false;},async action(){},finish(){}};
 w.supabaseClient={rpc(name){return{abortSignal:async()=>({data:name==='swiftride_driver_online'?{online}:name==='swiftride_driver_home'?{name:'Driver',rating:{count:1,average:5}}:{day:'2026-12-15',today_earned:10,runs:[]}})}}};
 class Map{constructor(div){this.div=div;mapCount++;}addListener(){return{remove(){}};}setCenter(){}getHeading(){return 0;}getDiv(){return this.div;}}
 class Marker{constructor(o){Object.assign(this,o);}setMap(m){this.map=m;}setPosition(){}setIcon(){}}
 w.google={maps:{importLibrary:async n=>n==='maps'?{Map}:n==='marker'?{AdvancedMarkerElement:Marker}:{},Marker,SymbolPath:{FORWARD_CLOSED_ARROW:'arrow'}}};w.loadGoogleMaps=async()=>{};
 for(const p of ['driver-navigation.js','driver-welcome.js','driver-map-home.js','trip-sheets.js'])w.eval(read(p));
 await flush();await flush();await w.SwiftDriverDuty.getMap();
 return{w,dom,ride,intervals,mapCount:()=>mapCount,toggles:()=>toggles,$:id=>w.document.getElementById(id)};
}
(async()=>{
 const t=await setup(),{w,$}=t;
 assert.equal($('driverMapHome').hidden,false,'offline map remains controllable');assert.equal($('rideDutyPresence').disabled,false);assert.match($('rideDutyOnlineTitle').textContent,/offline/);assert.equal($('dashboardScreen').inert,false);
 $('rideDutyPresence').value=100;await $('rideDutyPresence').onchange();await flush();assert.equal(t.toggles(),1);assert.match($('rideDutyOnlineTitle').textContent,/online/);
 w.SwiftDriverRideBridge.rows=[t.ride];w.SwiftDriverNavigation.sync([t.ride],'d','driver');await flush();await flush();
 assert.equal($('driverNavigation').tagName,'SECTION','active trip is not a modal overlay');assert.equal($('driverNavigation').parentElement,$('driverMapHome'));assert.equal($('driverNavigationMap'),null);assert.equal(t.mapCount(),1,'waiting and pickup use the same map');assert.equal($('driverMapHome').dataset.mapMode,'ride');
 for(let i=0;i<6;i++){w.SwiftDriverNavigation.sync([t.ride],'d','driver');for(const tick of t.intervals)tick();await flush();}
 assert.equal(t.mapCount(),1);assert.equal($('driverNavigation').open,true);
 $('rideDutyMenu').click();assert.equal($('rideDutyMenuDialog').open,true);$('rideDutyMenuDialog').querySelector('[data-rideDuty-page="profile"]').click();
 assert.equal($('driverMapHome').hidden,true);assert.equal($('driverNavigation').open,false);assert.equal($('dashboardScreen').inert,false);
 for(let i=0;i<5;i++){w.SwiftDriverNavigation.sync([t.ride],'d','driver');for(const tick of t.intervals)tick();await flush();}
 assert.equal($('driverMapHome').hidden,true,'polling cannot leave Profile');assert.equal($('driverNavigation').open,false);
 w.switchTab('rides');await flush();await flush();assert.equal($('driverNavigation').open,true);assert.equal(t.mapCount(),1);
 t.ride.status='arrived';w.SwiftDriverNavigation.sync([t.ride],'d','driver');await flush();assert.equal($('navAction').textContent,'Start Ride');
 t.ride.status='in_progress';w.SwiftDriverNavigation.sync([t.ride],'d','driver');await flush();await flush();assert.equal($('navTarget').textContent,'Destination');assert.equal(t.mapCount(),1);
 $('navClose').click();assert.equal($('driverNavigation').classList.contains('trip-sheet-collapsed'),true);assert.equal($('navAction').inert,true);
 w.SwiftDriverRideBridge.rows=[];w.SwiftDriverNavigation.sync([],'d','driver');await flush();assert.equal($('driverNavigation').open,false);assert.equal($('driverMapHome').dataset.mapMode,'waiting');assert.equal(t.mapCount(),1);
 $('rideDutyPresence').value=100;await $('rideDutyPresence').onchange();await flush();assert.equal($('rideDutyPresence').disabled,false);
 t.dom.window.close();const resumed=await setup('accepted');assert.equal(resumed.$('driverNavigation').open,true,'an existing ride resumes immediately on the shared map');assert.equal(resumed.mapCount(),1);resumed.dom.window.close();console.log('PASS single persistent map through online, pickup, repeated refresh, Profile, return, start/dropoff and completion; non-modal sheet; accessible menu and availability slider');
})().catch(e=>{console.error(e);process.exit(1);});
