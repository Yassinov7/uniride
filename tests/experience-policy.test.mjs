import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultExperiencePolicy, experiencePolicyError } from '../src/lib/experience-policy.mjs';
import { returnState } from '../src/lib/return-rides.mjs';
import { executeAction } from '../src/lib/server/actions.mjs';
test('policy validates same-day confirmation window and bounded reminder/cancellation input',()=>{
 assert.equal(experiencePolicyError(defaultExperiencePolicy),'');
 for(const minutes of [1,2,3,4,5,180]) assert.equal(experiencePolicyError({...defaultExperiencePolicy,ride_reminder_minutes:minutes}),'');
 for(const change of [{return_open:'18:00'},{return_close:'07:00'},{return_close:'24:00'},{cancellation_days_before:-1},{ride_reminder_minutes:0},{ride_reminder_minutes:1.5},{ride_reminder_minutes:181},{extra:true}]) assert.ok(experiencePolicyError({...defaultExperiencePolicy,...change}));
});
test('confirmation respects configured inclusive opening and exclusive closing',()=>{
 const policy={...defaultExperiencePolicy,return_open:'09:15',return_close:'17:45'};
 const state=minute=>returnState({clock:{minute},eligible:true,confirmed:false,ride:null,policy});
 assert.equal(state(554).canConfirm,false);assert.equal(state(555).canConfirm,true);assert.equal(state(1064).canConfirm,true);assert.equal(state(1065).canConfirm,false);
});
test('student cannot write experience settings and invalid admin payload never reaches database',async()=>{
 let calls=0;const db={rpc:async()=>{calls++;return{};}};
 await assert.rejects(executeAction(db,{role:'student'},{action:'experience-policy-save',payload:{policy:defaultExperiencePolicy,version:1}}),e=>e.status===403);
 await assert.rejects(executeAction(db,{role:'admin'},{action:'experience-policy-save',payload:{policy:{...defaultExperiencePolicy,return_close:'07:00'},version:1}}));assert.equal(calls,0);
});
