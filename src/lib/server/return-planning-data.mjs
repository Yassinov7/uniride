import { allRows, dateValue, badRequest } from './data.mjs';
import { damascusClock } from '../return-rides.mjs';
import { shiftRequestDate } from '../student-request.mjs';
import { expectedFinish, planMemberStatus, relationOne } from '../return-planning.mjs';

export function planningSetupError(error) {
    if (['PGRST205', 'PGRST202', '42P01', '42883'].includes(error?.code)) return Object.assign(new Error('التخطيط المسبق يحتاج تطبيق ترحيله الجديد.'), { status: 503, code: 'RETURN_PLANNING_SETUP_REQUIRED' });
    return error;
}
export async function readPlanningData(db, user, resource, params, now = new Date()) {
    const admin = resource === 'admin-return-planning';
    if (admin ? user.role !== 'admin' : user.role !== 'student') throw Object.assign(new Error('غير مسموح.'), { status: 403 });
    const clock = damascusClock(now);
    const maxDate = shiftRequestDate(clock.date, 30);
    const requestedDate = admin ? dateValue(params.get('date') || clock.date, true) : clock.date;
    const date = requestedDate < clock.date ? clock.date : requestedDate;
    if (date > maxDate) throw badRequest('اختر يوماً من اليوم وحتى 30 يوماً قادمة بتوقيت دمشق.');
    const end = admin ? date : maxDate;
    const scoped = query => admin ? query : query.eq('student_id', user.id);
    let preferences, members;
    try {
        [preferences, members] = await Promise.all([
            allRows(() => scoped(db.from('return_preferences').select('student_id,service_date,expected_finish').gte('service_date', date).lte('service_date', end)).order('service_date').order('student_id')),
            allRows(() => scoped(db.from('return_plan_members').select('plan_id,student_id,service_date,expected_finish,university_id,active,included,assigned').gte('service_date', date).lte('service_date', end)).order('plan_id').order('student_id')),
        ]);
    } catch (error) { throw planningSetupError(error); }
    const [requests, links, confirmed] = await Promise.all([
        allRows(() => scoped(db.from('ride_requests').select('id,student_id,date,status,created_at,ride_request_timings(return_time)').gte('date', date).lte('date', end).in('status', ['approved', 'assigned'])).order('created_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false })),
        allRows(() => scoped(db.from('ride_students').select('student_id,ride_id,ride:rides!inner(date,route_type)').gte('ride.date', date).lte('ride.date', end)).order('ride_id').order('student_id')),
        allRows(() => scoped(db.from('return_candidates').select('id,student_id,date').eq('date', clock.date).eq('assigned', false)).order('id')),
    ]);
    let plans;
    if (admin) plans = await allRows(() => db.from('return_plans').select('id,service_date,bus_id,departure,stops,status,version,ride_id,buses(name,capacity)').eq('service_date', date).order('departure').order('id'));
    else {
        plans = [];
        const ids = [...new Set(members.filter(member => member.active).map(member => member.plan_id))];
        for (let i = 0; i < ids.length; i += 100) plans.push(...await allRows(() => db.from('return_plans').select('id,service_date,bus_id,departure,stops,status,version,buses(name)').in('id', ids.slice(i, i + 100)).order('id')));
    }
    const studentIds = admin ? [...new Set([...requests.map(item => item.student_id), ...links.map(item => item.student_id), ...members.filter(item => item.active).map(item => item.student_id)])] : [user.id];
    const profiles = [];
    for (let i = 0; i < studentIds.length; i += 100) profiles.push(...await allRows(() => db.from('profiles').select('id,role,full_name,university_id,universities(name),locations(name)').in('id', studentIds.slice(i, i + 100)).order('id')));
    const profileMap = new Map(profiles.map(profile => [profile.id, profile]));
    const keys = new Map();
    const add = (day, id) => keys.set(`${day}:${id}`, { date: day, student_id: id });
    requests.forEach(item => add(item.date, item.student_id));
    links.forEach(item => { const ride = relationOne(item.ride); if (ride) add(ride.date, item.student_id); });
    members.filter(item => item.active).forEach(item => add(item.service_date, item.student_id));
    const candidates = [...keys.values()].map(item => {
        const profile = profileMap.get(item.student_id);
        const booking = requests.filter(request => request.date === item.date && request.student_id === item.student_id);
        const rides = links.filter(link => link.student_id === item.student_id && relationOne(link.ride)?.date === item.date);
        const go = rides.some(link => relationOne(link.ride)?.route_type === 'go');
        const assigned = rides.some(link => relationOne(link.ride)?.route_type === 'return');
        const preference = preferences.find(value => value.student_id === item.student_id && value.service_date === item.date);
        return { ...item, full_name: profile?.full_name || 'اسم غير متاح', university_id: profile?.university_id || null, university: relationOne(profile?.universities)?.name || 'جامعة غير محددة', location: relationOne(profile?.locations)?.name || 'منطقة غير محددة', expected_finish: expectedFinish(booking, preference), source: preference ? 'preference' : 'booking', eligible: profile?.role === 'student' && (booking.length > 0 || go), assigned, ready: go && !assigned && item.date === clock.date && confirmed.some(value => value.student_id === item.student_id), plan_id: members.find(member => member.active && member.service_date === item.date && member.student_id === item.student_id)?.plan_id || null };
    }).sort((a, b) => a.date.localeCompare(b.date) || (a.expected_finish || '99').localeCompare(b.expected_finish || '99') || a.full_name.localeCompare(b.full_name) || a.student_id.localeCompare(b.student_id));
    if (!admin) return { clock, maxDate, data: candidates.filter(item => item.student_id === user.id).map(item => {
        const member = members.find(member => member.active && member.service_date === item.date);
        const plan = member ? plans.find(plan => plan.id === member.plan_id && plan.status === 'draft') : null;
        const stop = plan?.stops.find(stop => stop.university_id === member.university_id);
        return { date: item.date, expected_finish: item.expected_finish, source: item.source, university: item.university, eligible: item.eligible, assigned: item.assigned, plan: plan ? { id: plan.id, time: plan.departure, bus: relationOne(plan.buses)?.name || 'باص غير مسمى', pickup: stop?.eta || null, note: stop?.note || '', needsReview: planMemberStatus(member, item) === 'review' } : null };
    }) };
    const [buses, universities, actual] = await Promise.all([
        allRows(() => db.from('buses').select('id,name,capacity').order('name').order('id')),
        allRows(() => db.from('universities').select('id,name').order('name').order('id')),
        allRows(() => db.from('rides').select('id,bus_id').eq('date', date).eq('route_type', 'return').order('id')),
    ]);
    return { clock, maxDate, date, data: candidates, universities, buses: buses.map(bus => ({ ...bus, actual: actual.some(ride => ride.bus_id === bus.id), reserved_plan: plans.find(plan => plan.status === 'draft' && plan.bus_id === bus.id)?.id || null })), plans: plans.map(plan => ({ ...plan, buses: relationOne(plan.buses), members: members.filter(member => member.plan_id === plan.id && member.included !== false).map(member => ({ ...member, full_name: profileMap.get(member.student_id)?.full_name || 'اسم غير متاح', state: plan.status === 'draft' ? planMemberStatus(member, candidates.find(candidate => candidate.student_id === member.student_id)) : member.assigned ? 'assigned' : 'expected' })) })) };
}
