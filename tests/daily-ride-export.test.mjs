import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { dailyGoSheets } from '../src/lib/daily-ride-export.mjs';
test('daily export isolates date/direction and puts each complete ride in a unique ordered sheet',()=>{
 const ride=(id,date,type,time)=>({id,date,route_type:type,time,buses:{name:'تجريبي'},ride_students:[{profiles:{full_name:'=1+1'}}]});
 const sheets=dailyGoSheets([ride('b','2030-01-01','go','08:00'),ride('a','2030-01-01','go','07:00'),ride('c','2030-01-02','go','06:00'),ride('d','2030-01-01','return','13:00')],'2030-01-01');
 assert.equal(sheets.length,2);assert.equal(sheets[0].rows[0][2],'07:00');assert.notEqual(sheets[0].name,sheets[1].name);
 const workbook=XLSX.utils.book_new();for(const sheet of sheets)XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet(sheet.rows),sheet.name);
 const restored=XLSX.read(XLSX.write(workbook,{type:'buffer',bookType:'xlsx'}),{type:'buffer'});
 assert.equal(restored.SheetNames.length,2);assert.equal(restored.Sheets[sheets[0].name].B4.t,'s');assert.equal(restored.Sheets[sheets[0].name].B4.f,undefined);
});
test('daily export handles an empty day without inventing rides',()=>assert.deepEqual(dailyGoSheets([],'2030-01-01'),[]));
