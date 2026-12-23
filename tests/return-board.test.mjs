import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { confirmationLabel, confirmationTime, filterReturnBoard, returnBoardStatus } from '../src/lib/return-board.mjs';

const person = (id, ready, assigned, confirmed_at, university = 'a') => ({ student_id: id, ready, assigned, confirmed_at, profiles: { full_name: id, university_id: university } });
const students = [
    person('unknown', true, false, null),
    person('later', true, false, '2026-12-21T11:30:00+03:00'),
    person('campus', false, false, null),
    person('early', true, false, '2026-12-21T08:00:00Z'),
    person('assigned-offline', false, true, null),
    person('assigned-confirmed', true, true, '2026-12-21T07:00:00Z', 'b'),
];

test('confirmed filter sorts by the actual instant oldest first, excludes already assigned students and puts unknown history last', () => {
    const snapshot = JSON.stringify(students);
    assert.deepEqual(filterReturnBoard(students, { status: 'confirmed' }).map(student => student.student_id), ['early', 'later', 'unknown']);
    assert.equal(JSON.stringify(students), snapshot);
});

test('campus filter excludes confirmed and already assigned passengers without turning absence of confirmation into attendance', () => {
    assert.deepEqual(filterReturnBoard(students, { status: 'campus' }).map(student => student.student_id), ['campus']);
    assert.equal(filterReturnBoard(students).length, students.length);
});

test('search and university filters compose with status and ties use stable student IDs', () => {
    assert.deepEqual(filterReturnBoard(students, { status: 'confirmed', university: 'a', q: ' EAR ' }).map(student => student.student_id), ['early']);
    const tied = [person('b', true, false, '2026-12-21T08:00:00Z'), person('a', true, false, '2026-12-21T11:00:00+03:00')].map(student => ({ ...student, profiles: { ...student.profiles, full_name: 'محمد' } }));
    assert.deepEqual(filterReturnBoard(tied, { status: 'confirmed' }).map(student => student.student_id), ['a', 'b']);
});

test('timestamps require an explicit zone and labels always show Damascus time without inventing unknown dates', () => {
    for (const value of [null, '', 'not a date', '2026-12-21T11:00:00']) {
        assert.equal(confirmationTime(value), null);
        assert.equal(confirmationLabel(value), 'وقت التأكيد غير متوفر');
    }
    const time = '2026-12-21T08:00:00Z';
    const expected = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { hour12: true, timeZone: 'Asia/Damascus', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(new Date(time));
    assert.equal(confirmationLabel(time), expected);
});

test('v8 preserves v5 confirmation guards and replay behavior while recording server time only for a new confirmation', () => {
    const original = readFileSync(new URL('../supabase/manual/20261221_experience_policy_v5.sql', import.meta.url), 'utf8');
    const migration = readFileSync(new URL('../supabase/manual/20261221_return_confirmation_time_v8.sql', import.meta.url), 'utf8');
    const extract = source => {
        const start = source.indexOf('CREATE OR REPLACE FUNCTION public.uniride_confirm_return_v2(');
        return source.slice(start, source.indexOf('END $$;', start) + 'END $$;'.length).replace(/--[^\r\n]*/g, '').replace(/\s+/g, ' ').trim();
    };
    const expected = extract(original).replace('INSERT INTO public.return_candidates(student_id,date,assigned) VALUES(actor,p_date,false);', 'INSERT INTO public.return_candidates(student_id,date,assigned,confirmed_at) VALUES(actor,p_date,false,clock_timestamp());');
    assert.notEqual(expected, extract(original));
    assert.equal(extract(migration), expected);
    assert.doesNotMatch(migration, /UPDATE public\.return_candidates|DEFAULT now\(|DEFAULT clock_timestamp\(/i);
});

test('current status chips form disjoint lists and compose with university and search', () => {
    const items = [...students, { ...person('outside-ready', true, false, null), excluded: true }, { ...person('outside-offline', false, false, null), excluded: true }];
    const states = ['confirmed', 'campus', 'assigned', 'excluded'];
    const lists = states.map(status => filterReturnBoard(items, { status }));
    const ids = lists.flat().map(item => item.student_id);
    assert.equal(ids.length, items.length); assert.equal(new Set(ids).size, items.length);
    assert.deepEqual(filterReturnBoard(items, { status: 'assigned' }).map(item => item.student_id).sort(), ['assigned-confirmed', 'assigned-offline']);
    assert.deepEqual(filterReturnBoard(items, { status: 'assigned', university: 'b', q: 'confirmed' }).map(item => item.student_id), ['assigned-confirmed']);
    assert.equal(filterReturnBoard(items, { status: 'all' }).length, items.length);
    assert.equal(returnBoardStatus({ ready: true, assigned: true, excluded: true }), 'assigned');
});
