import test from 'node:test';
import assert from 'node:assert/strict';
import { numberedReturns,returnProgress } from '../src/lib/return-schedule.mjs';
const rides=[{id:'three',time:'15:00',bus_name:'Third'},{id:'one',time:'13:00',bus_name:'First'},{id:'two',time:'14:00',bus_name:'Second'}];
const fixture=minute=>({schedule:{expected:3,rides},clock:{minute},queue:{finished_count:12,waiting_count:5}});
test('before confirmation the current second trip, next third trip and waiting counts are distinct',()=>{
 const data=fixture(14*60+15),before=structuredClone(data),board=returnProgress(data);
 assert.equal(board.departedCount,2);assert.equal(board.current.number,2);assert.equal(board.next.number,3);assert.equal(board.next.last,true);
 assert.equal(board.finishedCount,12);assert.equal(board.waitingCount,5);assert.deepEqual(data,before);
});
test('at the scheduled boundary the third and last trip becomes current',()=>{
 const board=returnProgress(fixture(15*60));assert.equal(board.current.number,3);assert.equal(board.current.last,true);assert.equal(board.departedCount,3);assert.equal(board.next,null);
});
test('before the first departure no trip is claimed to have left',()=>{
 const board=returnProgress(fixture(12*60));assert.equal(board.current,null);assert.equal(board.departedCount,0);assert.equal(board.next.number,1);assert.equal(board.next.last,false);
});
test('unannounced trips remain expected and do not mislabel the latest created trip as last',()=>{
 const board=returnProgress({...fixture(14*60+30),schedule:{expected:4,rides:rides.slice(1)}});
 assert.equal(board.total,4);assert.equal(board.remaining,2);assert.equal(board.current.number,2);assert.equal(board.current.last,false);assert.equal(board.next,null);
});
test('missing queue counts stay unknown while genuine zero is displayed as zero',()=>{
 assert.equal(returnProgress({...fixture(0),queue:null}).waitingCount,null);
 assert.equal(returnProgress({...fixture(0),queue:{finished_count:0,waiting_count:0}}).waitingCount,0);
 assert.equal(returnProgress({...fixture(0),queue:{finished_count:-1,waiting_count:'5'}}).waitingCount,null);
});
test('no announced trips can still show the students waiting without inventing a schedule',()=>{
 const board=returnProgress({...fixture(900),schedule:{expected:3,rides:[]}});assert.equal(board.total,3);assert.equal(board.current,null);assert.equal(board.next,null);assert.equal(board.remaining,3);assert.equal(board.waitingCount,5);
});
test('own trip and simultaneous departures keep deterministic numbering',()=>{
 const board=numberedReturns({expected:1,rides:[{id:'b',time:'14:00'},{id:'a',time:'14:00'}]},840,'b');assert.deepEqual(board.rides.map(r=>r.id),['a','b']);assert.equal(board.total,2);assert.equal(board.rides[1].own,true);assert.equal(board.rides[1].last,true);
});
test('invalid times and absent server clock cannot become invented departures',()=>{
 const schedule={rides:[{id:'bad',time:'25:00'},{id:'unknown'},{id:'good',time:'14:00'}]};
 assert.equal(numberedReturns(schedule,900).rides.find(r=>r.id==='bad').departed,false);
 assert.equal(numberedReturns(schedule,undefined).rides.some(r=>r.departed),false);
 assert.equal(numberedReturns(null,0).total,0);
});
