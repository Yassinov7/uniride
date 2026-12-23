import test from 'node:test';
import assert from 'node:assert/strict';
import { executeAction } from '../src/lib/server/actions.mjs';
import { readData } from '../src/lib/server/data.mjs';
import { driverRpc } from '../src/lib/server/drivers.mjs';
import { createMutationRunner } from '../src/lib/mutation-runner.mjs';
import { readApiResponse } from '../src/lib/api-response.mjs';
import { roleHome, sessionDestination } from '../src/lib/session.mjs';
import { formatNotification, safeNotificationHref } from '../src/lib/notifications.mjs';
const id='11111111-1111-4111-8111-111111111111',key='22222222-2222-4222-8222-222222222222';
const driver={id,role:'driver'},admin={id,role:'admin'};
test('driver cannot enter student/admin data or actions',async()=>{
 const db={rpc:()=>assert.fail('Denied before database access')};
 for(const resource of ['my-wallet','admin-driver-pay','options','admin-driver-links']) await assert.rejects(readData(db,driver,resource,new URLSearchParams()),{status:403});
 for(const action of ['driver-fine','driver-link','driver-payout','profile-update','password-change'])await assert.rejects(executeAction(db,driver,{action,payload:{},key}),{status:403});
});
test('all writes return JSON acknowledgements through one atomic RPC',async()=>{
 const requests=[['driver-link',{driver_id:id,bus_id:id}],['driver-wage-set',{bus_id:id,amount:'1.25'}],['driver-fine',{bus_id:id,amount:'0.25',note:'Reason'}],['driver-payout',{bus_id:id,note:'Paid',expected:[{bus_id:id,balance:1}]}],['driver-trip-complete',{ride_id:id,expected_wage:'1.25'}]];
 for(const [action,payload] of requests){const result=await executeAction({rpc:async(name,args)=>{assert.equal(name,action==='driver-trip-complete'?'uniride_driver_complete_v20':'uniride_driver_action_v19');assert.equal(args.p_key,key);assert.deepEqual(args.p_payload,payload);return {data:{confirmed:true}};}},action==='driver-trip-complete'?driver:admin,{action,payload,key});assert.deepEqual(await readApiResponse(Response.json(result)),{data:{confirmed:true}});}
});
test('invalid amounts, injected fields, absent quote and retry key never reach RPC',async()=>{
 const db={rpc:()=>assert.fail('Invalid request reached RPC')};
 for(const amount of ['NaN',-1,'1.001','Infinity',100000001])await assert.rejects(executeAction(db,admin,{action:'driver-wage-set',payload:{bus_id:id,amount},key}),{status:400});
 await assert.rejects(executeAction(db,admin,{action:'driver-payout',payload:{note:'Paid'},key}),{status:400});
 await assert.rejects(executeAction(db,admin,{action:'driver-fine',payload:{bus_id:id,amount:1,note:'x',driver_id:id},key}),{status:400});
 await assert.rejects(executeAction(db,driver,{action:'driver-trip-complete',payload:{ride_id:id,expected_wage:1}}),{status:400});
});
test('missing migration is actionable, business errors survive, scalar responses fail closed',async()=>{
 await assert.rejects(driverRpc({rpc:async()=>({error:{code:'PGRST202'}})},'read'),e=>e.code==='DRIVER_SETUP_REQUIRED');
 await assert.rejects(driverRpc({rpc:async()=>({error:{code:'P0001',message:'Balance changed'}})},'pay'),{status:400,message:'Balance changed'});
 for(const data of [null,'id',[]]) await assert.rejects(driverRpc({rpc:async()=>({data})},'write'),{status:502});
});
test('uncertain financial response retains retry identity until acknowledgement',async()=>{
 let sends=0;const keys=[];
 const run=createMutationRunner({getSession:async()=>({data:{session:{user:{id},access_token:'test'}}}),createKey:()=>String(Math.random()),send:async request=>{keys.push(request.key);return ++sends===1?{data:null}:{data:{transaction_id:id}};}});
 await assert.rejects(run('driver-fine',{bus_id:id,amount:1,note:'Reason'}));
 await run('driver-fine',{bus_id:id,amount:1,note:'Reason'});assert.equal(keys[0],keys[1]);
});
test('driver routing rejects student destinations',()=>{
 assert.equal(roleHome('driver'),'/driver');assert.equal(sessionDestination('driver','/student/wallet'),'/driver');assert.equal(sessionDestination('driver','/driver/trips'),'/driver/trips');
});
test('arrival proof is passed only as a bounded path to the v20 completion RPC',async()=>{
 const payload={ride_id:id,expected_wage:0,photo_path:`${id}/${id}/${key}.jpg`};
 const result=await executeAction({rpc:async(name,args)=>{assert.equal(name,'uniride_driver_complete_v20');assert.deepEqual(args.p_payload,payload);return {data:{ride_id:id,credited:false}};}},driver,{action:'driver-trip-complete',payload,key});
 assert.equal(result.data.credited,false);
});
test('driver financial and trip notices stay inside driver routes; birthday recipients get appropriate text',()=>{
 const driverEvent=formatNotification({kind:'driver_money',context:{audience:'driver',kind:'fine',amount:-25,note:'Reason'}});
 assert.equal(driverEvent.href,'/driver/transactions');assert.match(driverEvent.body,/25/);
 assert.equal(formatNotification({kind:'driver_trip',context:{audience:'driver'}}).href,'/driver/trips');
 assert.equal(safeNotificationHref('/admin/users','driver'),'/driver/notifications');
 assert.equal(formatNotification({kind:'birthday',context:{audience:'student',student:'Student'}}).href,'/student');
 assert.match(formatNotification({kind:'birthday',context:{audience:'admin',student:'Student'}}).body,/Student/);
});
test('arrival images are signed on demand only for an admin and never expose internal storage paths',async()=>{
 const db={rpc:async(name,args)=>{assert.equal(name,'uniride_arrival_photo_v20');assert.equal(args.p_ride,id);return {data:{photo_path:'private/path.jpg'}};},storage:{from:bucket=>{assert.equal(bucket,'driver-arrivals');return {createSignedUrl:async(path,ttl)=>{assert.equal(path,'private/path.jpg');assert.equal(ttl,300);return {data:{signedUrl:'https://storage.invalid/signed'}};}};}}};
 await assert.rejects(readData(db,driver,'admin-driver-photo',new URLSearchParams({ride:id})),{status:403});
 const result=await readData(db,admin,'admin-driver-photo',new URLSearchParams({ride:id}));
 assert.deepEqual(result,{data:{url:'https://storage.invalid/signed'}});
});
