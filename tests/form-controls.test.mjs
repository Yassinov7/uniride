import test from 'node:test';
import assert from 'node:assert/strict';
import { validDate, availableDate, calendarInput, monthGrid, moveDate, moveMonth, nextEnabled } from '../src/lib/form-controls.mjs';

test('calendar values remain strict date-only ISO strings including leap years', () => {
    assert.equal(validDate('2028-02-29'), true);
    for (const value of ['2026-02-29', '2026-04-31', '0000-01-01', '', '2026-2-3', '2026-12-20T00:00:00Z']) assert.equal(validDate(value), false);
    assert.equal(calendarInput('٢٠٢٦/٢/٣'), '2026-02-03');
    assert.equal(calendarInput('۲۰۲۶-۱۲-۲۰'), '2026-12-20');
    assert.equal(availableDate('2026-12-20', '2026-12-20', '2026-12-20'), true);
    assert.equal(availableDate('2026-12-19', '2026-12-20'), false);
    assert.equal(availableDate('2026-12-21', undefined, '2026-12-20'), false);
});
test('calendar grid is Saturday-first, contains 42 consecutive dates and handles year/month transitions', () => {
    const days = monthGrid('2027-01');
    assert.equal(days.length, 42);
    assert.equal(new Date(`${days[0]}T12:00Z`).getUTCDay(), 6);
    assert.ok(days.includes('2027-01-01')); assert.ok(days.includes('2027-01-31'));
    days.slice(1).forEach((date, index) => assert.equal(date, moveDate(days[index], 1)));
    assert.equal(moveMonth('2026-12', 1), '2027-01');
    assert.equal(moveMonth('2027-01', -1), '2026-12');
    assert.deepEqual(monthGrid('2027-99'), []);
});
test('dropdown keyboard movement skips disabled options and wraps in both directions', () => {
    const options = [{ disabled: true }, { value: 'a' }, { disabled: true }, { value: 'b' }];
    assert.equal(nextEnabled(options, -1, 1), 1);
    assert.equal(nextEnabled(options, -1, -1), 3);
    assert.equal(nextEnabled(options, 1, 1), 3);
    assert.equal(nextEnabled(options, 3, 1), 1);
    assert.equal(nextEnabled(options, 1, -1), 3);
    assert.equal(nextEnabled([], -1, 1), -1);
    assert.equal(nextEnabled([{ disabled: true }], 0, 1), -1);
});
