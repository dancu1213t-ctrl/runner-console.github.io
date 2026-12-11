/* Offer resilience. No stored credentials, automatic mutation retries or simulated status. */
(()=>{'use strict';
const locks=new Set();let busy=0;
const online=()=>navigator.onLine!==false;
async function action(key,task){
 if(!online())throw Error('You are offline. Reconnect before changing this request.');
 if(locks.has(key))throw Error('This request is already being updated.');
 locks.add(key);busy++;window.SwiftAppHealth?.setBusy(true);
 try{return await task();}finally{locks.delete(key);busy--;window.SwiftAppHealth?.setBusy(busy>0);}
}
function createTotalsLoader({load,onUpdate,ttl=60000}){
 let owner='',generation=0;const cache=new Map(),pending=new Set(),latest=new Map();
 const signature=o=>JSON.stringify([String(o.order_id),o.customer_tracking_id,o.customer_total,o.runner_pay]);
 function prime(rows,user){
  if(owner!==user){owner=user;generation++;cache.clear();pending.clear();latest.clear();}
  if(!user)return;const ticket=generation,needed=[];
  for(const row of rows){const key=signature(row),hit=cache.get(key);latest.set(key,row);while(latest.size>500)latest.delete(latest.keys().next().value);if(hit&&Date.now()-hit.at<ttl){row.store_subtotal=hit.value;row.store_subtotal_loading=false;continue;}
   row.store_subtotal_loading=true;if(!pending.has(key)){pending.add(key);needed.push({row,key});}}
  for(let i=0;i<needed.length;i+=100){const batch=needed.slice(i,i+100);
   Promise.resolve().then(()=>load(batch.map(x=>String(x.row.order_id)))).then(data=>{
    if(ticket!==generation)return;const totals=new Map((data||[]).map(r=>[String(r.order_id),r.store_subtotal]));
    for(const item of batch){cache.set(item.key,{at:Date.now(),value:totals.get(String(item.row.order_id))??null});for(const row of [item.row,latest.get(item.key)])if(row){row.store_subtotal=totals.get(String(item.row.order_id))??null;row.store_subtotal_loading=false;}}
    while(cache.size>500)cache.delete(cache.keys().next().value);onUpdate(user);
   }).catch(()=>{if(ticket!==generation)return;for(const item of batch)for(const row of [item.row,latest.get(item.key)])if(row)row.store_subtotal_loading=false;onUpdate(user);})
    .finally(()=>{if(ticket===generation)for(const item of batch)pending.delete(item.key);});
  }
 }
 return {prime,clear(){owner='';generation++;cache.clear();pending.clear();latest.clear();}};
}
window.SwiftOfferQuality={action,createTotalsLoader,online};
function init(){
 const banner=document.createElement('aside');banner.id='offerConnection';banner.hidden=online();banner.setAttribute('role','status');banner.setAttribute('aria-live','polite');
 banner.innerHTML='<span>Offline · reconnect to accept or update requests.</span><button type="button">Check connection</button>';
 banner.querySelector('button').onclick=()=>{if(online()){banner.hidden=true;window.dispatchEvent(new Event('swift-offer-refresh'));}else banner.querySelector('span').textContent='Still offline · check Wi-Fi or mobile data.';};document.body.append(banner);
 function markConnection(){document.documentElement.dataset.offerOffline=String(!online());document.querySelectorAll('dialog').forEach(d=>d.dataset.offerOffline=String(!online()));}
 markConnection();window.addEventListener('offline',()=>{markConnection();banner.hidden=false;});window.addEventListener('online',()=>{markConnection();banner.hidden=true;window.dispatchEvent(new Event('swift-offer-refresh'));});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
