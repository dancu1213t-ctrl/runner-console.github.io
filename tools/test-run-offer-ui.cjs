const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
async function main(){
 const docEvents={},winEvents={},timers=new Map(),saved=new Map();let started=0,stopped=0,accepted=0,next=0,resolveAccept;
 const node=()=>({handlers:{},dataset:{},style:{setProperty(){}},disabled:false,setAttribute(k,v){this[k]=v;},addEventListener(e,fn){this.handlers[e]=fn;}});
 const button=node(),slider=node(),sound=node(),dialog=node();dialog.open=true;dialog.querySelector=s=>({'#rnAccept':button,'#rnSlide':slider,'#rnOfferSound':sound}[s]);
 const document={hidden:false,addEventListener:(e,f)=>docEvents[e]=f},navigator={onLine:true};
 const window={SwiftRunnerAlert:{start(preference){if(preference())started++;},stop(){stopped++;}},addEventListener:(e,f)=>winEvents[e]=f};
 vm.runInNewContext(fs.readFileSync('run-offer-ui.js','utf8'),{window,document,navigator,currentUser:{id:'runner'},localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},setInterval:(f,delay)=>{assert.equal(delay,2000);timers.set(++next,f);return next;},clearInterval:id=>timers.delete(id)});
 const ui=window.SwiftRunOfferUI.create({dialog,accept:()=>{accepted++;return new Promise(r=>resolveAccept=r);}});ui.sync({waiting:true});assert.equal(started,1);assert.equal(slider.hidden,true);assert.equal(button.hidden,false);
 const pending=button.onclick();assert.equal(accepted,1);assert.equal(button.disabled,true);assert.equal(timers.size,0);await button.onclick();assert.equal(accepted,1,'Double tap must submit once');resolveAccept();await pending;assert.equal(button.disabled,false);
 sound.onclick();assert.equal(saved.get('team.sound.runner'),'false');assert.equal(timers.size,0);ui.sync({waiting:false});await button.onclick();assert.equal(accepted,1,'Expired or withdrawn offers cannot submit');
 ui.sync({waiting:true});document.hidden=true;docEvents.visibilitychange();assert.equal(timers.size,0);document.hidden=false;docEvents.visibilitychange();assert.equal(timers.size,1);winEvents.offline();assert.equal(timers.size,0);dialog.handlers.close();assert.equal(timers.size,0);assert.ok(stopped>0);
 const alerts=new Map(),vibrations=[];let beeps=0;document.hidden=false;navigator.onLine=true;navigator.vibrate=p=>vibrations.push(p);window.playBeepSound=()=>beeps++;
 vm.runInNewContext(fs.readFileSync('runner-alert.js','utf8'),{window,document,navigator,playBeepSound:()=>beeps++,setInterval:(fn,ms)=>{assert.equal(ms,2000);alerts.set(++next,fn);return next;},clearInterval:id=>alerts.delete(id)});
 window.SwiftRunnerAlert.start(()=>true);window.SwiftRunnerAlert.start(()=>true);assert.equal(alerts.size,1,'Only one repeating sound owner');assert.equal(beeps,2);[...alerts.values()][0]();assert.equal(beeps,3);window.SwiftRunnerAlert.stop();assert.equal(alerts.size,0);assert.equal(vibrations.at(-1),0);
 console.log('PASS explicit acceptance, single submit, disabled/withdrawn guards, persistent mute, lifecycle stop and one two-second alert loop.');
}main().catch(e=>{console.error(e);process.exitCode=1});
