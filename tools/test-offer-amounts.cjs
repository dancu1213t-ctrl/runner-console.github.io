const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('run-navigation.js','utf8');
const render=source.slice(source.indexOf('function render(){'),source.indexOf('function activeRows('));
function preview(order){const nodes=new Map(),node=()=>({textContent:'',classList:{toggle(){}},replaceChildren(){},closest(){return this;}}),$=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const sandbox={$,order,paintActivePanel(){},offerItemCount:()=> '2 items',deliveryStages:{read:()=> 'navigate',labels:()=> ['Pickup','Arrived']},currentUser:{id:'r'},localStage:'navigate',mutation:false,offerTimer:{sync(){},canAccept:()=>true},window:{dispatchEvent(){}},CustomEvent:function(){},dialog:{setAttribute(){},classList:{toggle(){},contains(){return false;}}},offerUI:{sync(){}},available:()=>true,own:()=>false,updateMode(){},currentProfile:{role:'runner',dispatch_active:true},money:n=>'BZ$'+Number(n).toFixed(2),kindLabel:{},parseRun:o=>({pay:o.runner_pay,items:o.items||['2 drinks']}),hideCoordinates:s=>s,index:()=>0,stops:[],target:()=>null,displayStop:()=>'',document:{createElement:node,dispatchEvent(){}},URLSearchParams};
 vm.runInNewContext(render+'render();',sandbox);const get=id=>$(id).textContent;get.hidden=id=>$(id).hidden;return get;}
let get=preview({runner_pay:8,swift_tip_cents:200,store_subtotal:20,customer_total:28,is_paid:true,customer_name:'Yazz'});
assert.equal(get('rnPay'),'BZ$8.00');assert.match(get('rnTip'),/Includes BZ\$2.00 funded tip/);assert.equal(get('rnTotal'),'BZ$20.00');assert.equal(get('rnPayment'),'Paid');assert.equal(get('rnCustomer'),'Yazz');assert.equal(get.hidden('rnTotal'),true,'Paid order store total is hidden');
get=preview({runner_pay:0,store_subtotal:0,is_paid:false});assert.equal(get('rnPay'),'BZ$0.00');assert.equal(get('rnTotal'),'BZ$0.00');assert.equal(get('rnPayment'),'Unpaid');assert.equal(get.hidden('rnTotal'),false);
get=preview({runner_pay:null,store_subtotal:null,is_paid:null});assert.equal(get('rnPay'),'Not set');assert.equal(get('rnTotal'),'Not provided');assert.equal(get('rnPayment'),'Unpaid');
get=preview({runner_pay:3.5,store_subtotal:12.25,items:['Order total: BZ$15.75','Tea']});assert.equal(get('rnBrief'),'Tea');assert.equal(get('rnTotal'),'BZ$12.25');
const html=fs.readFileSync('index.html','utf8'),fare=html.slice(html.indexOf(' function driverFareCard(r){'),html.indexOf(' function routeLink(r){'));
function driver(pricing,cap=1){return vm.runInNewContext(fare+'driverFareCard({pricing,status:"requested"})',{pricing,currentProfile:{role:'driver'},commissionSummary:{commissionRemaining:cap},commissionSummaryAt:Date.now()});}
assert.match(driver({customerTotal:16,roadMiles:2}),/BZD \$16.00/);assert.match(driver({customerTotal:16,roadMiles:2},0),/BZD \$16.00/);
assert.match(driver({customerTotal:16,deferredCancellationFee:2}),/BZD \$14.00/);
assert.match(driver(null),/Fare unavailable/);
assert.match(html,/data-offer-action="cancel"/);assert.match(html,/data-offer-action="accept"/);
console.log('PASS: delivery fee, separate tip, store subtotal, zero/missing amounts, payment badges and driver commission calculations.');
