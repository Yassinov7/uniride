import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';

// Fictional workbooks only; no downloads, filesystem writes or live data.
test('Excel export API preserves Arabic student names and numeric wallet balances', () => {
    const records = [{ name: 'طالب تجريبي', balance: -10.5 }, { name: 'طالبة تجريبية', balance: 0 }];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(records), 'المحافظ');
    const bytes = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
    const result = XLSX.read(bytes, { type: 'buffer' });
    assert.deepEqual(XLSX.utils.sheet_to_json(result.Sheets['المحافظ']), records);
    assert.equal(typeof XLSX.writeFile, 'function', 'Browser export entry point remains available');
});

test('Excel ride export keeps the heading, blank separator and names as text', () => {
    const data = [['رحلة ذهاب', '2030-01-01', '07:00'], [], ['أسماء الطلاب'], ['=1+1'], ['طالب تجريبي']];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(data), 'الرحلة');
    const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
    const result = XLSX.read(bytes, { type: 'array' }).Sheets['الرحلة'];
    assert.equal(result.A1.v, 'رحلة ذهاب');
    assert.equal(result.B1.v, '2030-01-01');
    assert.equal(result.A4.t, 's');
    assert.equal(result.A4.v, '=1+1');
    assert.equal(result.A4.f, undefined);
    assert.equal(result.A5.v, 'طالب تجريبي');
});
