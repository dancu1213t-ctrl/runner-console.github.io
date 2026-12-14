/* Restore the saved session before revealing authentication or readiness screens. */
(()=>{'use strict';
const $=id=>document.getElementById(id),root=$('workerSessionWelcome');if(!root)return;
let generation=0,busy=false,finished=false;
function phase(value){document.documentElement.dataset.workerBoot=value;root.hidden=value==='ready'||value==='signed-out';$('workerSessionActions').hidden=value!=='error';}
function fail(message){phase('error');$('workerSessionTitle').textContent='Let’s reconnect.';$('workerSessionMessage').textContent=message||'Your saved session could not be checked. Please try again.';}
async function session(){let timer;try{return await Promise.race([supabaseClient.auth.getSession(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Connection timed out. Check your connection and try again.')),18000);})]);}finally{clearTimeout(timer);}}
function ready(){return typeof currentUser!=='undefined'&&!!currentUser&&typeof currentProfile!=='undefined'&&!!currentProfile&&!$('dashboardScreen').classList.contains('hide');}
async function restore(){
 if(busy||finished)return;busy=true;const ticket=++generation;phase('checking');$('workerSessionTitle').textContent='Welcome back.';$('workerSessionMessage').textContent='Getting your workspace ready.';
 try{
  const result=await session();if(ticket!==generation)return;if(result.error)throw result.error;
  const saved=result.data?.session;
  if(!saved?.user){phase('signed-out');finished=true;return;}
  await window.loadSignedInUser(saved.user);if(ticket!==generation)return;
  const waiting=$('workerWaiting');
  if(ready()||waiting&&!waiting.hidden){phase('ready');finished=true;return;}
  const after=await session();if(ticket!==generation)return;if(after.error)throw after.error;
  if(!after.data?.session){phase('signed-out');finished=true;return;}
  fail('We couldn’t check your account. Check your connection, then try again.');
 }catch(error){if(ticket===generation)fail(error.message);}finally{if(ticket===generation)busy=false;}
}
$('workerSessionRetry').onclick=restore;
$('workerSessionSignin').onclick=async()=>{if(busy)return;busy=true;const button=$('workerSessionSignin');button.disabled=true;try{const result=await supabaseClient.auth.signOut({scope:'local'});if(result.error)throw result.error;location.reload();}catch(error){fail(error.message||'Could not sign out. Please try again.');busy=false;button.disabled=false;}};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',restore,{once:true});else restore();
window.SwiftWorkerSession={retry:restore};
})();
