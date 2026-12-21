import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { dailyGoSheets } from '../src/lib/daily-ride-export.mjs';
test('daily export isolates date/direction and stacks complete rides in one ordered sheet',()=>{
 const ride=(id,date,type,time)=>({id,date,route_type:type,time,buses:{name:'تجريبي'},ride_students:[{profiles:{full_name:'=1+1'}}]});
 const sheets=dailyGoSheets([ride('b','2030-01-01','go','08:00'),ride('a','2030-01-01','go','07:00'),ride('c','2030-01-02','go','06:00'),ride('d','2030-01-01','return','13:00')],'2030-01-01');
 assert.equal(sheets.length,1);assert.equal(sheets[0].rows[0][2],'07:00');
 assert.deepEqual(sheets[0].rows.slice(4,6),[[],[]]);
 assert.equal(sheets[0].rows[6][2],'08:00');
 assert.equal(sheets[0].rows[9][0],1);
 const workbook=XLSX.utils.book_new();for(const sheet of sheets)XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet(sheet.rows),sheet.name);
 const restored=XLSX.read(XLSX.write(workbook,{type:'buffer',bookType:'xlsx'}),{type:'buffer'});
 assert.equal(restored.SheetNames.length,1);assert.equal(restored.Sheets[sheets[0].name].B4.t,'s');assert.equal(restored.Sheets[sheets[0].name].B4.f,undefined);
 assert.equal(restored.Sheets[sheets[0].name].B10.v,'=1+1');
});
test('daily export handles an empty day without inventing rides',()=>assert.deepEqual(dailyGoSheets([],'2030-01-01'),[]));

test('stacked daily export retains all names, empty rides and Arabic without resetting the next heading incorrectly',()=>{
 const records=Array.from({length:1201},(_,i)=>({profiles:{full_name:i===1200?'محمد ياسر':`student ${i}`}}));
 const sheets=dailyGoSheets([
  {id:'a',date:'2030-01-01',route_type:'go',time:'07:00',ride_students:[]},
  {id:'b',date:'2030-01-01',route_type:'go',time:'08:00',ride_students:records},
 ],'2030-01-01');
 assert.equal(sheets.length,1);
 assert.equal(sheets[0].rows[5][2],'08:00');
 assert.deepEqual(sheets[0].rows.at(-1),[1201,'محمد ياسر']);
 assert.equal(sheets[0].rows.filter(row=>typeof row[0]==='number').length,1201);
});
