import test from 'node:test';
import assert from 'node:assert/strict';
import { executeAction } from '../src/lib/server/actions.mjs';
import { readData } from '../src/lib/server/data.mjs';
import { bookingPolicyError, defaultBookingPolicyDraft, bookingPolicySummary } from '../src/lib/booking-policy.mjs';
import { apiError } from '../src/lib/server/auth.js';
import { readApiResponse } from '../src/lib/api-response.mjs';
const id='11111111-1111-4111-8111-111111111111',admin={id,role:'admin'},student={id,role:'student'};
const policy=()=>({...defaultBookingPolicyDraft});
test('private note actions and financial draft reject students before database access', async()=>{
 const db={rpc:()=>assert.fail('No database access')};
 for(const action of ['admin-note-save','admin-note-archive','booking-policy-draft-save']) await assert.rejects(executeAction(db,student,{action,payload:{}}),e=>e.status===403);
 for(const resource of ['admin-notepad','admin-booking-policy-draft']) await assert.rejects(readData(db,student,resource,new URLSearchParams()),e=>e.status===403);
});
test('note validation rejects owner injection, empty titles and oversized text',async()=>{
 const db={rpc:()=>assert.fail('No database access')}, valid={id,version:0,title:'عنوان',body:'محتوى'};
 for(const p of [{...valid,admin_id:id},{...valid,title:' '},{...valid,title:'x'.repeat(121)},{...valid,body:'x'.repeat(5001)},{...valid,version:-1}]) await assert.rejects(executeAction(db,admin,{action:'admin-note-save',payload:p}),e=>e.status===400);
 await assert.rejects(executeAction(db,admin,{action:'admin-note-archive',payload:{id,version:1,body:'x'}}),e=>e.status===400);
});
test('note writes send explicit ID/version and read search is paginated through caller RPC',async()=>{
 const calls=[],db={rpc:async(name,args)=>{calls.push({name,args});return{data:{id},error:null};}};
 await executeAction(db,admin,{action:'admin-note-save',payload:{id,version:0,title:' عنوان ',body:'محتوى'}});
 await executeAction(db,admin,{action:'admin-note-archive',payload:{id,version:1}});
 await readData(db,admin,'admin-notepad',new URLSearchParams({page:'2',q:'الخميس'}));
 assert.deepEqual(calls.map(c=>c.args),[{p_action:'save',p_payload:{id,version:0,title:'عنوان',body:'محتوى'}},{p_action:'archive',p_payload:{id,version:1}},{p_action:'list',p_payload:{page:2,q:'الخميس'}}]);
 assert.ok(calls.every(c=>c.name==='uniride_note_entries_v13'));
});
test('financial draft accepts valid independent events and rejects malformed/linked conflicts',()=>{
 assert.equal(bookingPolicyError(policy()),'');assert.equal(bookingPolicyError({...policy(),link_directions:false,return_charge_event:'ride_assignment'}),'');
 for(const p of [{...policy(),active:true},{...policy(),charge_event:'anything'},{...policy(),recurrence_weeks:5},{...policy(),allow_cancellation:1},{...policy(),return_charge_event:'ride_assignment'}]) assert.ok(bookingPolicyError(p));
 assert.match(bookingPolicySummary(policy()).join(' '),/لا استرداد/);
});
test('financial draft is saved as inactive and cannot activate or call money RPCs',async()=>{
 const calls=[],db={rpc:async(name,args)=>{calls.push({name,args});return{data:{policy:policy(),version:2,status:'draft',active:false}};}};
 const result=await executeAction(db,admin,{action:'booking-policy-draft-save',payload:{policy:policy(),version:1}});
 assert.equal(result.data.active,false);assert.equal(calls.length,1);assert.equal(calls[0].name,'uniride_booking_policy_draft_v14');
 await assert.rejects(executeAction(db,admin,{action:'booking-policy-draft-save',payload:{policy:policy(),version:1,active:true}}),e=>e.status===400);
 const forged={rpc:async()=>({data:{policy:policy(),version:2,status:'active',active:true}})};
 await assert.rejects(readData(forged,admin,'admin-booking-policy-draft',new URLSearchParams()),/Invalid booking policy response/);
});
test('missing note/draft migrations are friendly end to end and SQL conflicts remain conflicts',async()=>{
 for(const [action,payload,code] of [['admin-note-save',{id,version:0,title:'x',body:''},'NOTES_SETUP_REQUIRED'],['booking-policy-draft-save',{policy:policy(),version:1},'BOOKING_POLICY_SETUP_REQUIRED']]){
  let failure;try{await executeAction({rpc:async()=>({error:{code:'PGRST202'}})},admin,{action,payload});}catch(e){failure=e;}
  await assert.rejects(readApiResponse(apiError(failure)),e=>e.status===503&&e.code===code);
 }
 await assert.rejects(executeAction({rpc:async()=>({error:{code:'P0001',message:'تعارض'}})},admin,{action:'admin-note-archive',payload:{id,version:1}}),e=>e.status===409&&e.message==='تعارض');
});

test('daily fare split has no assumed ratio and is explicitly chosen by admin',()=>{
 assert.equal(defaultBookingPolicyDraft.go_share_percent,null);
 assert.equal(defaultBookingPolicyDraft.fare_basis,'daily_total');
 assert.match(bookingPolicySummary(policy()).join(' '),/غير محدد/);
 for(const go of [0,30,65,100]) { const selected={...policy(),go_share_percent:go}; assert.equal(bookingPolicyError(selected),''); assert.ok(bookingPolicySummary(selected).join(' ').includes(go+'% للذهاب و'+(100-go)+'% للعودة')); }
 for(const go of [-1,101,50.5,'50',undefined]) assert.ok(bookingPolicyError({...policy(),go_share_percent:go}));
 assert.ok(bookingPolicyError({...policy(),fare_basis:'per_direction'}));
});
