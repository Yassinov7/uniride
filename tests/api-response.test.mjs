import test from 'node:test';
import assert from 'node:assert/strict';
import { readApiResponse } from '../src/lib/api-response.mjs';
test('plain text 500 is friendly', async () => {
 await assert.rejects(readApiResponse(new Response('Internal Server Error', {status:500})), e => e.status === 500 && !e.message.includes('JSON') && !e.message.includes('Internal'));
});
test('invalid successful response is friendly', async () => {
 await assert.rejects(readApiResponse(new Response('<html>proxy</html>')), e => !e.message.includes('JSON') && !e.message.includes('proxy'));
});
test('hide server details and preserve business errors', async () => {
 await assert.rejects(readApiResponse(Response.json({error:'private SQL'}, {status:500})), e => !e.message.includes('SQL'));
 await assert.rejects(readApiResponse(Response.json({error:'ride missing'}, {status:409})), /ride missing/);
 assert.deepEqual(await readApiResponse(Response.json({data:[]})), {data:[]});
});
