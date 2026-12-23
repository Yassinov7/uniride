import test from 'node:test';
import assert from 'node:assert/strict';
import { clock12, latinDigits } from '../src/lib/ui-format.mjs';
import { calendarInput } from '../src/lib/form-controls.mjs';
import { filterReturnBoard } from '../src/lib/return-board.mjs';
import { createSessionManager } from '../src/lib/session.mjs';
import { executeAction } from '../src/lib/server/actions.mjs';
import { readData } from '../src/lib/server/data.mjs';
const id='11111111-1111-4111-8111-111111111111';
test('display uses Latin digits and 12-hour noon/midnight without changing canonical time',()=>{
 for(const [input,output] of [['00:00','12:00 صباحًا'],['12:00:00','12:00 مساءً'],['18:05','6:05 مساءً'],['23:59','11:59 مساءً']]) assert.equal(clock12(input),output);
 for(const input of ['24:00','18:99',null,'not-time']) assert.equal(clock12(input),'غير محدد');
 assert.equal(latinDigits('٠١٢٣٤٥٦٧٨٩ ۰۱۲۳۴۵۶۷۸۹'),'0123456789 0123456789');
 assert.equal(calendarInput('۲۰۲۶/۱۲/۲۳'),'2026-12-23'); assert.equal(calendarInput('٢٠٢٦/١٢/٢٣'),'2026-12-23');
});
test('outside-return students remain visible in all/excluded but leave campus and ready queues',()=>{
 const students=[{student_id:'a',ready:true,excluded:true},{student_id:'b',ready:false,excluded:true},{student_id:'c',ready:false},{student_id:'d',ready:true}];
 assert.deepEqual(filterReturnBoard(students,{status:'campus'}).map(s=>s.student_id),['c']);
 assert.deepEqual(filterReturnBoard(students,{status:'confirmed'}).map(s=>s.student_id),['d']);
 assert.equal(filterReturnBoard(students,{status:'excluded'}).length,2); assert.equal(filterReturnBoard(students).length,4);
});
test('expired access token gets exactly one refresh and re-verifies same account',async()=>{
 const states=[],tokens=[]; let renewals=0;
 const manager=createSessionManager({getSession:async()=>({data:{session:{user:{id},access_token:'old'}}}),renewSession:async()=>{renewals++;return {data:{session:{user:{id},access_token:'new'}}};},verify:async token=>{tokens.push(token);if(token==='old')throw Object.assign(new Error('expired'),{status:401});return{id,role:'student'};},publish:s=>states.push(s),onIdentityChange:()=>{}});
 await manager.refresh(); assert.equal(states.at(-1).status,'ready');assert.equal(renewals,1);assert.deepEqual(tokens,['old','new']);manager.dispose();
});
test('refresh outage remains retryable; fresh token denial is not endlessly retried',async()=>{
 for(const offline of [true,false]){
  const states=[];let calls=0;
  const manager=createSessionManager({getSession:async()=>({data:{session:{user:{id},access_token:'old'}}}),renewSession:async()=>{calls++;if(offline)throw new TypeError('offline');return{data:{session:{user:{id},access_token:'new'}}};},verify:async()=>{throw Object.assign(new Error('denied'),{status:401});},publish:s=>states.push(s),onIdentityChange:()=>{}});
  await manager.refresh();assert.equal(states.at(-1).status,offline?'error':'anonymous');assert.equal(calls,1);manager.dispose();
 }
});
test('new writes reject students and invalid payloads before any RPC',async()=>{
 const db={rpc:()=>assert.fail('Must not call database')};
 for(const action of ['admin-notes-save','return-exclusion-set']) await assert.rejects(executeAction(db,{id,role:'student'},{action,payload:{}}),e=>e.status===403);
 await assert.rejects(readData(db,{id,role:'student'},'admin-notepad',new URLSearchParams()),e=>e.status===403);
 for(const payload of [{body:'x',version:-1},{body:'x'.repeat(5001),version:0},{body:'x',version:0,admin_id:id}]) await assert.rejects(executeAction(db,{id,role:'admin'},{action:'admin-notes-save',payload}),e=>e.status===400);
 await assert.rejects(executeAction(db,{id,role:'admin'},{action:'return-exclusion-set',payload:{student_id:id,date:'2026-12-23',excluded:'true'}}),e=>e.status===400);
});
test('admin writes use dedicated caller-scoped RPCs and preserve note conflict/setup errors',async()=>{
 const calls=[];const db={rpc:async(name,args)=>{calls.push({name,args});return{data:{ok:true},error:null};}};
 await executeAction(db,{id,role:'admin'},{action:'admin-notes-save',payload:{body:'ملاحظة',version:3}});
 await executeAction(db,{id,role:'admin'},{action:'return-exclusion-set',payload:{student_id:id,date:'2026-12-23',excluded:true}});
 assert.deepEqual(calls,[{name:'uniride_admin_notes_v12',args:{p_body:'ملاحظة',p_version:3}},{name:'uniride_return_exclusion_v12',args:{p_student:id,p_date:'2026-12-23',p_excluded:true}}]);
 for(const [error,status] of [[{code:'PGRST202'},503],[{code:'P0001',message:'تعارض'},409]]) await assert.rejects(executeAction({rpc:async()=>({error})},{id,role:'admin'},{action:'admin-notes-save',payload:{body:'x',version:0}}),e=>e.status===status);
});

test('v12 setup errors remain actionable through server and client response adapters', async()=>{
 const { apiError } = await import('../src/lib/server/auth.js'); const { readApiResponse } = await import('../src/lib/api-response.mjs');
 const response=apiError(Object.assign(new Error('private'),{status:503,code:'EXPERIENCE_SETUP_REQUIRED'}));
 await assert.rejects(readApiResponse(response),e=>e.status===503&&e.code==='EXPERIENCE_SETUP_REQUIRED'&&e.message.includes('v12')&&!e.message.includes('private'));
 const denied=new Response(JSON.stringify({error:'يغلق عند 18:00 للطالب ٢'}),{status:409});
 await assert.rejects(readApiResponse(denied),e=>e.message==='يغلق عند 6:00 مساءً للطالب 2');
});
