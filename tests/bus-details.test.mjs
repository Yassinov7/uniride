import test from 'node:test';
import assert from 'node:assert/strict';
import { BUS_PHOTO_BUCKET, BUS_PHOTO_MAX_BYTES, busPhone, busRecordError, busPhotoExtension, validBusPhotoPath } from '../src/lib/bus-details.mjs';
import { readBus, saveBus, uploadBusPhoto } from '../src/lib/server/buses.mjs';
import { executeAction } from '../src/lib/server/actions.mjs';
import { POST } from '../src/app/api/bus-photo/route.js';
import { apiError } from '../src/lib/server/auth.js';
import { readApiResponse } from '../src/lib/api-response.mjs';
const id = '00000000-0000-4000-8000-000000000001';
const key = '00000000-0000-4000-8000-000000000002';
const admin = { id, role: 'admin' };
const path = `${id}/${key}.jpg`;
const record = { name: 'باص الجامعة', capacity: 14, driver_name: 'محمد', plate_number: 'دمشق 12345', phone: '+963 999 123456', photo_path: path };

test('optional bus metadata validates Arabic phone digits and rejects URL/path injection or malformed optional values', () => {
    assert.equal(busPhone('+٩٦٣ ٩٩٩ ١٢٣٤٥٦'), '+963 999 123456');
    assert.equal(busRecordError({ name: 'باص', capacity: 1 }), '');
    assert.equal(busRecordError(record), '');
    for (const change of [{ name: '' }, { capacity: 1.5 }, { phone: 'javascript:alert(1)' }, { photo_path: 'https://other.test/x.jpg' }, { photo_path: '../other.jpg' }, { plate_number: 'a'.repeat(41) }, { role: 'admin' }]) assert.ok(busRecordError({ ...record, ...change }));
    assert.equal(validBusPhotoPath(path), true);
});

test('bus save performs one caller-scoped idempotent RPC and validates acknowledgement', async () => {
    const calls = [];
    const db = { rpc: async (name, args) => { calls.push({ name, args }); return { data: [{ id }] }; } };
    const result = await executeAction(db, admin, { action: 'reference-save', payload: { table: 'buses', id, record: { ...record, phone: '+٩٦٣ ٩٩٩ ١٢٣٤٥٦' } }, key });
    assert.deepEqual(result, { data: [{ id }] });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, 'uniride_bus_save_v9');
    assert.equal(calls[0].args.p_key, key);
    assert.equal(calls[0].args.p_record.phone, '+963 999 123456');
    await assert.rejects(() => saveBus({ rpc: async () => ({ data: [] }) }, admin, { payload: { table: 'buses', record }, key }), { status: 503 });
});

test('students cannot save bus details or upload photos and invalid requests never reach storage or RPC', async () => {
    const db = { rpc: () => assert.fail('Unexpected RPC'), storage: { from: () => assert.fail('Unexpected storage') } };
    await assert.rejects(() => executeAction(db, { id, role: 'student' }, { action: 'reference-save', payload: { table: 'buses', record }, key }), { status: 403 });
    await assert.rejects(() => uploadBusPhoto(db, { id, role: 'student' }, new Request('https://uniride.test/api/bus-photo')), { status: 403 });
    for (const input of [{ record, key: 'bad' }, { record: { ...record, photo_path: 'https://other.test/img.png' }, key }]) await assert.rejects(() => saveBus(db, admin, { payload: { table: 'buses', record: input.record }, key: input.key }), { status: 400 });
});

test('an older basic bus edit leaves optional metadata absent for SQL to preserve', async () => {
    const db = { rpc: async (_name, args) => { assert.equal('phone' in args.p_record, false); assert.equal('photo_path' in args.p_record, false); assert.equal('plate_number' in args.p_record, false); return { data: [{ id }] }; } };
    await saveBus(db, admin, { payload: { table: 'buses', id, record: { name: 'Updated', capacity: 14, driver_name: 'محمد' } }, key });
});

test('missing bus migration fails closed with a friendly setup message across API and client', async () => {
    let failure;
    try { await saveBus({ rpc: async () => ({ error: { code: 'PGRST202' } }) }, admin, { payload: { table: 'buses', record }, key }); } catch (error) { failure = error; }
    assert.equal(failure.code, 'BUS_SETUP_REQUIRED');
    await assert.rejects(() => readApiResponse(apiError(failure)), { code: 'BUS_SETUP_REQUIRED', status: 503 });
});

function busDb({ photo = path, storageError = null } = {}) {
    const calls = [];
    return { calls, from(table) {
        return { select() { return this; }, eq(field, value) { calls.push({ table, field, value }); return this; }, limit: async () => ({ data: table === 'buses' ? [{ id, name: record.name, capacity: 14, driver_name: 'محمد' }] : [{ plate_number: record.plate_number, phone: record.phone, photo_path: photo }] }) };
    }, storage: { from(bucket) { assert.equal(bucket, BUS_PHOTO_BUCKET); return { createSignedUrl: async (file, seconds) => { assert.equal(file, path); assert.equal(seconds, 900); return { data: storageError ? null : { signedUrl: 'https://storage.example.test/signed-test-photo' }, error: storageError }; } }; } } };
}
test('bus read uses requested bus, returns a short-lived signed photo and omits the internal object path', async () => {
    const db = busDb();
    const { data } = await readBus(db, { role: 'student' }, id);
    assert.equal(data.plate_number, record.plate_number);
    assert.equal(data.phone, record.phone);
    assert.equal(typeof data.photo_url, 'string');
    assert.equal('photo_path' in data, false);
    assert.deepEqual(db.calls, [{ table: 'buses', field: 'id', value: id }, { table: 'uniride_bus_details', field: 'bus_id', value: id }]);
    await assert.rejects(() => readBus({}, { role: 'anon' }, id), { status: 403 });
    await assert.rejects(() => readBus({}, admin, 'bad'), { status: 400 });
});

test('a missing picture does not hide plate, driver or phone', async () => {
    const { data } = await readBus(busDb({ storageError: { message: 'not found' } }), admin, id);
    assert.equal(data.photo_url, null);
    assert.equal(data.photo_unavailable, true);
    assert.equal(data.driver_name, 'محمد');
    assert.equal((await readBus(busDb({ photo: null }), admin, id)).data.photo_unavailable, false);
    const db = busDb(); db.storage.from = () => ({ createSignedUrl: async () => { throw new Error('offline'); } });
    const offline = (await readBus(db, admin, id)).data;
    assert.equal(offline.photo_unavailable, true); assert.equal(offline.phone, record.phone);
});

test('photo signatures and stream size reject disguised SVG or oversized input before storage', async () => {
    assert.equal(busPhotoExtension(new Uint8Array([255,216,255,0,0,0,0,0,0,0,0,0]), 'image/jpeg'), 'jpg');
    const bytes = new TextEncoder().encode('<svg>not a photograph</svg>');
    assert.equal(busPhotoExtension(bytes, 'image/jpeg'), null);
    const db = { storage: { from: () => assert.fail('Unexpected storage write') } };
    await assert.rejects(() => uploadBusPhoto(db, admin, new Request('https://uniride.test/upload', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: bytes })), { status: 400 });
    await assert.rejects(() => uploadBusPhoto(db, admin, new Request('https://uniride.test/upload', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: new Uint8Array(BUS_PHOTO_MAX_BYTES + 1) })), { status: 413 });
});

test('admin upload chooses its own filename, preserves private bucket and never overwrites an object', async () => {
    const db = { storage: { from(bucket) { assert.equal(bucket, BUS_PHOTO_BUCKET); return { upload: async (file, bytes, options) => {
        assert.ok(validBusPhotoPath(file)); assert.ok(file.startsWith(`${id}/`)); assert.equal(bytes.length, 12); assert.equal(options.upsert, false); assert.equal(options.contentType, 'image/jpeg'); return { data: { path: file } };
    } }; } } };
    const result = await uploadBusPhoto(db, admin, new Request('https://uniride.test/upload', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: new Uint8Array([255,216,255,0,0,0,0,0,0,0,0,0]) }));
    assert.ok(validBusPhotoPath(result.photo_path));
});

test('photo endpoint rejects cross-origin and unauthenticated writes before any database connection', async () => {
    assert.equal((await POST(new Request('https://uniride.test/api/bus-photo', { method: 'POST', headers: { Origin: 'https://other.test' } }))).status, 403);
    assert.equal((await POST(new Request('https://uniride.test/api/bus-photo', { method: 'POST' }))).status, 401);
});
