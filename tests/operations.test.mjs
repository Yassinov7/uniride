import test from 'node:test';
import assert from 'node:assert/strict';
import { executeOperation } from '../src/lib/server/operations.mjs';
import { notificationWrite } from '../src/lib/server/notifications.mjs';
import { formatNotification } from '../src/lib/notifications.mjs';
import { createMutationRunner } from '../src/lib/mutation-runner.mjs';
const id='00000000-0000-4000-8000-000000000002';
const payload={vehicle:'van',service_date:'2030-01-01',requested_time:'14:30',passengers:3,pickup:'مكان تجريبي',destination:'وجهة تجريبية',phone:'0999999999',note:''};
test('private transport uses caller-scoped RPC and retry key without financial writes',async()=>{
 const calls=[];const db={rpc:async(...args)=>{calls.push(args);return {data:{saved:true}};}};
 await executeOperation(db,{id,role:'student'},{action:'private-create',payload,key:id});
 assert.equal(calls[0][0],'uniride_operations_v6');assert.equal(calls[0][1].p_key,id);assert.equal(calls[0][1].p_payload.student_id,undefined);
});
test('students cannot broadcast, decide private requests or retry push deliveries',async()=>{
 let calls=0;const db={rpc:async()=>{calls++;return{};}};
 for(const action of ['announcement','private-status','push-retry'])await assert.rejects(executeOperation(db,{role:'student'},{action,payload:{},key:id}),e=>e.status===403);
 assert.equal(calls,0);
});
test('invalid request fields and injected owner never reach private request RPC',async()=>{
 let calls=0;const db={rpc:async()=>{calls++;return{};}};
 for(const change of [{student_id:id},{passengers:0},{requested_time:'24:00'},{vehicle:'bus'},{pickup:''},{note:'x'.repeat(1001)}])await assert.rejects(executeOperation(db,{role:'student'},{action:'private-create',payload:{...payload,...change},key:id}));
 assert.equal(calls,0);
});
test('announcement text and private decisions preserve role-specific destinations',()=>{
 const notice=formatNotification({kind:'announcement',context:{title:'تنويه',body:'نص كامل\nسطر ثانٍ'}});assert.equal(notice.title,'تنويه');assert.match(notice.body,/سطر ثانٍ/);assert.equal(notice.href,'/student/notifications');
 const updated=formatNotification({kind:'private_changed',context:{status:'accepted',note:'تواصل للتنسيق'}});assert.match(updated.body,/تم قبول الطلب/);assert.match(updated.body,/تواصل للتنسيق/);assert.equal(updated.href,'/student/private-request');
 assert.equal(formatNotification({kind:'private_new',context:{audience:'admin',vehicle:'taxi'}}).href,'/admin/private-requests');
});
test('admin broadcasts preserve selected audience and retry key',async()=>{
 for(const audience of ['all','students','drivers']){
  const payload={title:'Notice',body:'Body',audience};
  const db={rpc:async(name,args)=>{assert.equal(name,'uniride_announcement_v21');assert.deepEqual(args,{p_payload:payload,p_key:id});return {data:{saved:true,audience,recipients:3}};}};
  const result=await executeOperation(db,{id,role:'admin'},{action:'announcement',payload,key:id});assert.equal(result.data.audience,audience);
 }
});
test('drivers and students cannot broadcast; invalid recipients never reach database',async()=>{
 const db={rpc:()=>assert.fail('Denied before RPC')};
 for(const role of ['driver','student'])await assert.rejects(executeOperation(db,{id,role},{action:'announcement',payload:{title:'x',body:'y',audience:'all'},key:id}),{status:403});
 for(const extra of [{audience:'admin'},{audience:null},{audience:['drivers']},{audience:'all',recipient_id:id}])await assert.rejects(executeOperation(db,{id,role:'admin'},{action:'announcement',payload:{title:'x',body:'y',...extra},key:id}),{status:400});
});
test('uncertain announcement acknowledgement retains the same key and audience on retry',async()=>{
 const keys=[];let attempts=0;
 const run=createMutationRunner({getSession:async()=>({data:{session:{user:{id},access_token:'test'}}}),createKey:()=>crypto.randomUUID(),send:async request=>{keys.push(request.key);return ++attempts===1?{data:{saved:true}}:{data:{saved:true,audience:'drivers',recipients:2}};}});
 const payload={title:'Notice',body:'Body',audience:'drivers'};
 await assert.rejects(run('announcement',payload));await run('announcement',payload);assert.equal(keys[0],keys[1]);
});
test('device rebind sends browser subscription proof, rejects account overrides and requires configuration',async()=>{
 const calls=[];const db={rpc:async(...args)=>{calls.push(args);return{data:{saved:true}};}};
 const proof={device_id:id,endpoint:'https://fcm.googleapis.com/fcm/send/fixture',keys:{auth:'a'.repeat(22),p256dh:'b'.repeat(87)}};
 await notificationWrite(db,{id},{action:'bind',payload:proof},true);assert.equal(calls[0][0],'uniride_push_bind_v6');assert.deepEqual(calls[0][1],{p_payload:proof});
 await assert.rejects(notificationWrite(db,{id},{action:'bind',payload:{...proof,recipient_id:id}},true));
 await assert.rejects(notificationWrite(db,{id},{action:'bind',payload:proof},false));
});
