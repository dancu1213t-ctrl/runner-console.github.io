/* Route-based pickup estimates. No straight-line travel times or ride-state mutations. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SwiftRidePickup=api;})(typeof window!=='undefined'?window:globalThis,function(){
'use strict';
const valid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
function metres(a,b){const rad=Math.PI/180,h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lng-a.lng)*rad/2)**2;return 12742000*Math.asin(Math.min(1,Math.sqrt(h)));}
function estimate(fix,path,durationSeconds,now=Date.now()){
 if(!valid(fix)||!Number.isFinite(fix.at)||now-fix.at>30000||fix.at>now+5000||!Number.isFinite(fix.accuracy)||fix.accuracy<0||fix.accuracy>100||!Array.isArray(path)||path.length<2||!path.every(valid)||!Number.isFinite(durationSeconds)||durationSeconds<=0)return null;
 const segments=[],scale=111320,c=Math.cos(fix.lat*Math.PI/180);let total=0,best=null;
 for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],length=metres(a,b);segments.push(length);if(length<.1)continue;const dx=(b.lng-a.lng)*scale*c,dy=(b.lat-a.lat)*scale,px=(fix.lng-a.lng)*scale*c,py=(fix.lat-a.lat)*scale,t=Math.max(0,Math.min(1,(px*dx+py*dy)/(dx*dx+dy*dy))),gap=Math.hypot(px-t*dx,py-t*dy);if(!best||gap<best.gap)best={gap,along:total+length*t};total+=length;}
 if(!best||best.gap>Math.max(75,fix.accuracy)||total<1)return null;
 const remaining=Math.max(0,total-best.along);return {seconds:Math.max(1,Math.min(14400,Math.ceil(durationSeconds*remaining/total))),metres:Math.round(remaining)};
}
return {estimate};
});
