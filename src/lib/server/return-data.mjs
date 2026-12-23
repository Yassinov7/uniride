import { experienceRpc } from './experience-v12.mjs';
import { allRows, rows, badRequest } from './data.mjs';
import { damascusClock, returnState } from '../return-rides.mjs';
import { readExperiencePolicy } from './experience-policy.mjs';
import { confirmationTime } from '../return-board.mjs';
const one = value => Array.isArray(value) ? value[0] : value;
export function returnSetupError(error) {
    if (['PGRST205', 'PGRST202', '42P01', '42883'].includes(error?.code)) return Object.assign(new Error('ميزة العودة ومواعيد الجامعات تحتاج تطبيق الترحيل الجديد أولاً.'), { status: 503, code: 'RETURN_SETUP_REQUIRED' });
    return error;
}
export async function requireReturnSetup(db) {
    try { await rows(db.from('ride_university_stops').select('ride_id').limit(1)); } catch (error) { throw returnSetupError(error); }
}
export async function readReturnData(db, user, resource, params, now = new Date()) {
    if (resource.startsWith('admin-') && user.role !== 'admin') throw Object.assign(new Error('غير مسموح.'), { status: 403 });
    const clock = damascusClock(now);
    await requireReturnSetup(db);
    if (resource === 'my-return') {
        const { policy } = await readExperiencePolicy(db, null, null, true);
        if (user.role !== 'student') throw Object.assign(new Error('هذه الصفحة للطالب فقط.'), { status: 403 });
        const [links, candidates, profile, schedule, position] = await Promise.all([
            allRows(() => db.from('ride_students').select('ride_id,ride:rides!inner(id,date,time,route_type,bus_id,buses(id,name))').eq('student_id', user.id).eq('ride.date', clock.date).order('ride_id')),
            rows(db.from('return_candidates').select('id,assigned').eq('student_id', user.id).eq('date', clock.date).limit(1)),
            rows(db.from('profiles').select('university_id,universities(name)').eq('id', user.id).limit(1)),
            db.rpc('uniride_student_return_schedule_v16').then(({data,error})=>{if(error){if(['PGRST202','42883'].includes(error.code))return null;throw error;}return data;}),
            experienceRpc(db, 'uniride_return_position_v12', {}).then(result => result.data).catch(error => { if (error.code === 'EXPERIENCE_SETUP_REQUIRED') return null; throw error; }),
        ]);
        const rides = links.map(link => one(link.ride)).filter(Boolean);
        const ride = rides.filter(ride => ride.route_type === 'return').sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id))[0] || null;
        const university = profile[0];
        const stops = ride ? await rows(db.from('ride_university_stops').select('university_id,eta,note,position').eq('ride_id', ride.id).eq('university_id', university?.university_id || '00000000-0000-0000-0000-000000000000').order('position')) : [];
        const bookings = await rows(db.from('ride_requests').select('id').eq('student_id', user.id).eq('date', clock.date).in('status', ['approved', 'assigned']).limit(1));
        return { data: { clock, policy, ...returnState({ clock, policy, eligible: rides.some(ride => ride.route_type === 'go') || bookings.length > 0, confirmed: candidates.length > 0, ride }), ...(position?.excluded && !ride ? { state: 'excluded', canConfirm: false } : {}), queue: position, schedule, ride, stop: stops[0] || null, university: one(university?.universities)?.name || null } };
    }
    if (resource === 'admin-return-board') {
        const [candidates, links, buses, used, exclusions] = await Promise.all([
            // '*' tolerates deployment before v8; absent timestamps stay unknown.
            allRows(() => db.from('return_candidates').select('*,profiles(full_name,gender,university_id,universities(name),locations(name))').eq('date', clock.date).order('id')),
            allRows(() => db.from('ride_students').select('student_id,ride_id,profiles(full_name,gender,university_id,universities(name),locations(name)),ride:rides!inner(date,route_type)').eq('ride.date', clock.date).order('ride_id').order('student_id')),
            allRows(() => db.from('buses').select('id,name,capacity').order('name').order('id')),
            allRows(() => db.from('rides').select('id,bus_id').eq('date', clock.date).eq('route_type', 'return').order('id')),
            allRows(() => db.from('uniride_return_exclusions').select('student_id').eq('service_date', clock.date).order('student_id')).catch(error => { if (['PGRST205','42P01'].includes(error.code)) return []; throw error; }),
        ]);
        const go = new Set(links.filter(link => one(link.ride)?.route_type === 'go').map(link => link.student_id));
        const assigned = new Set(links.filter(link => one(link.ride)?.route_type === 'return').map(link => link.student_id));
        const ready = new Map();
        for (const candidate of candidates) {
            const previous = ready.get(candidate.student_id);
            const time = confirmationTime(candidate.confirmed_at);
            const previousTime = confirmationTime(previous?.confirmed_at);
            if (!previous || time !== null && (previousTime === null || time < previousTime)) ready.set(candidate.student_id, candidate);
        }
        const data = [...go].map(student_id => {
            const candidate = ready.get(student_id);
            const link = links.find(item => item.student_id === student_id && one(item.ride)?.route_type === 'go');
            return { id: student_id, student_id, profiles: one(link?.profiles) || one(candidate?.profiles), ready: !!candidate, confirmed_at: confirmationTime(candidate?.confirmed_at) === null ? null : candidate.confirmed_at, excluded: exclusions.some(item => item.student_id === student_id), assigned: assigned.has(student_id) };
        });
        return { data, clock, buses: buses.map(bus => ({ ...bus, isUnavailable: used.some(ride => ride.bus_id === bus.id) })) };
    }
    const rideId = params.get('ride');
    if (!/^[0-9a-f-]{36}$/i.test(rideId || '')) throw badRequest('معرّف الرحلة غير صالح.');
    if (user.role !== 'admin') {
        const own = await rows(db.from('ride_students').select('ride_id').eq('ride_id', rideId).eq('student_id', user.id).limit(1));
        if (!own.length) throw Object.assign(new Error('هذه الرحلة غير مسجّلة لحسابك.'), { status: 403 });
    }
    const stops = await allRows(() => db.from('ride_university_stops').select('university_id,eta,note,position,universities(name)').eq('ride_id', rideId).order('position'));
    if (resource === 'my-ride-stops') return { data: stops, clock };
    const students = await allRows(() => db.from('ride_students').select('student_id,profiles(university_id,universities(name))').eq('ride_id', rideId).order('student_id'));
    const universities = new Map();
    for (const student of students) { const profile = one(student.profiles); if (profile?.university_id) universities.set(profile.university_id, { id: profile.university_id, name: one(profile.universities)?.name || 'جامعة غير مسماة' }); }
    return { data: stops, universities: [...universities.values()].sort((a, b) => a.name.localeCompare(b.name)), clock };
}
