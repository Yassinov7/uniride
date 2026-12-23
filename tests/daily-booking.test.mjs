import test from 'node:test';
import assert from 'node:assert/strict';
import { executeAction } from '../src/lib/server/actions.mjs';
import { readData } from '../src/lib/server/data.mjs';
import { createMutationRunner } from '../src/lib/mutation-runner.mjs';
import { expandedBookingDates } from '../src/lib/booking-recurrence.mjs';
import { formatNotification } from '../src/lib/notifications.mjs';
const id='11111111-1111-4111-8111-111111111111',key='22222222-2222-4222-8222-222222222222',student={id,role:'student'},admin={id,role:'admin'};
const tomorrow=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
test('new booking submits immutable versions and recurrence to one atomic RPC',async()=>{
 const calls=[],db={rpc:async(name,args)=>{calls.push({name,args});return{data:[{id}]};}};
 const payload={dates:[tomorrow],group_id:id,repeat:4,policy_version:2,experience_version:3,expected_fare:'10'};
 await executeAction(db,student,{action:'request-create',payload,key});
 assert.deepEqual(calls,[{name:'uniride_booking_action_v15',args:{p_action:'request-create',p_payload:payload,p_key:key}}]);
 const noDB={rpc:()=>assert.fail('Must validate before database')};
 for(const invalid of [{...payload,repeat:5},{...payload,amount:0},{...payload,experience_version:0},{...payload,dates:[tomorrow,tomorrow]}])await assert.rejects(executeAction(noDB,student,{action:'request-create',payload:invalid,key}),e=>e.status===400);
});
test('cancel refuses role/amount injection and passes reviewed quote to caller RPC',async()=>{
 const calls=[],db={rpc:async(name,args)=>{calls.push({name,args});return{data:{request_id:id}};}};
 const payload={request_id:id,scope:'following',expected_refund:'130.000'};
 await executeAction(db,student,{action:'request-cancel',payload,key});
 assert.deepEqual(calls[0],{name:'uniride_booking_action_v15',args:{p_action:'request-cancel',p_payload:payload,p_key:key}});
 for(const invalid of [{...payload,student_id:key},{...payload,scope:'all-students'},{...payload,expected_refund:-1},{...payload,expected_refund:'NaN'}])await assert.rejects(executeAction({rpc:()=>assert.fail()},student,{action:'request-cancel',payload:invalid,key}),e=>e.status===400);
});
test('cancel preview never accepts a supplied account and routes scope to authenticated RPC',async()=>{
 let actual;const db={rpc:async(name,args)=>{actual={name,args};return{data:{}};}};
 await readData(db,student,'booking-cancel-preview',new URLSearchParams({request:id,scope:'single',student_id:key}));
 assert.deepEqual(actual.args,{p_action:'cancel-preview',p_payload:{request_id:id,scope:'single'}});
 await assert.rejects(readData(db,student,'booking-cancel-preview',new URLSearchParams({request:id,scope:'invalid'})),e=>e.status===400);
});
test('student cannot activate policy and missing migration never falls back to REST writes',async()=>{
 await assert.rejects(executeAction({rpc:()=>assert.fail()},student,{action:'booking-policy-activate',payload:{enabled:true,version:1}}),e=>e.status===403);
 await assert.rejects(executeAction({rpc:async()=>({error:{code:'PGRST202'}}),from:()=>assert.fail('No REST fallback')},admin,{action:'request-status',payload:{group_id:id,student_id:id,status:'approved'},key}),e=>e.status===503&&e.code==='DAILY_BOOKING_SETUP_REQUIRED');
});
test('four-week display expands exact weekdays across month/year without mutating input',()=>{
 const dates=['2026-12-25','2026-12-26'],before=[...dates];
 const result=expandedBookingDates(dates,4);assert.equal(result.length,8);assert.equal(result[6],'2027-01-15');assert.equal(result[7],'2027-01-16');assert.deepEqual(dates,before);assert.deepEqual(expandedBookingDates(dates,5),[]);
});
test('uncertain cancellation preserves its operation key until matching acknowledgement',async()=>{
 const keys=[];let count=0;
 const run=createMutationRunner({getSession:async()=>({data:{session:{user:{id},access_token:'mock'}}}),createKey:()=>key,send:async p=>{keys.push(p.key);return ++count===1?{data:{request_id:id,scope:'single',days:[],refunded:'5'}}:{data:{request_id:id,scope:'single',days:[{request_id:id}],refunded:'5'}};}});
 const payload={request_id:id,scope:'single',expected_refund:'5'};
 await assert.rejects(run('request-cancel',payload));await run('request-cancel',payload);assert.deepEqual(keys,[key,key]);
});

test('cancellation notifications show actual refund and keep role destinations',()=>{
 const event={kind:'request_cancelled',context:{service_date:'2027-01-01',refunded:13,student:'تجريبي'}};
 assert.match(formatNotification(event).body,/13/);assert.equal(formatNotification(event).href,'/student/request');
 assert.equal(formatNotification({...event,context:{...event.context,audience:'admin'}}).href,'/admin/requests');
 assert.match(formatNotification({...event,context:{...event.context,refunded:0}}).body,/لا يوجد مبلغ/);
});

test('booking amount previews preserve decimal values without multiplying binary floats',async()=>{
 const {bookingTotal}=await import('../src/lib/booking-money.mjs');
 assert.equal(bookingTotal('0.1',7),'0.7');assert.equal(bookingTotal('0.0001',28),'0.0028');assert.equal(bookingTotal('10.25',4),'41.00');assert.equal(bookingTotal(null,4),null);assert.equal(bookingTotal('10',29),null);
});
