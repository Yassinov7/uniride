import { driverRpc } from './drivers.mjs';
import { attachBookingDetails } from './booking-details.mjs';
import { dailyBookingRpc } from './daily-booking.mjs';
import { bookingPolicyRpc } from './booking-policy.mjs';
import { notesRpc } from './admin-notes.mjs';
import { operationsRpc } from './operations.mjs';
import { readBus } from './buses.mjs';
import { readExperiencePolicy } from './experience-policy.mjs';
// Queries use the caller's JWT and existing RLS. No service-role credentials.
export const PAGE_SIZE = 50;
import { readReturnData } from './return-data.mjs';
import { readPlanningData } from './return-planning-data.mjs';

export function badRequest(message) {
    return Object.assign(new Error(message), { status: 400 });
}

export function dateValue(value, required = false) {
    if (!value && !required) return '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '') || !Number.isFinite(Date.parse(`${value}T00:00:00Z`)) ||
        new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
        throw badRequest('التاريخ غير صالح');
    }
    return value;
}

export function pageValue(value = '0') {
    if (!/^\d+$/.test(String(value)) || Number(value) > 100000) throw badRequest('رقم الصفحة غير صالح');
    return Number(value);
}

export async function rows(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

// Advance by the actual response size: works even when API Max Rows is lower
// than the requested batch size. An empty response terminates the scan.
export async function allRows(makeQuery) {
    const result = [];
    for (let offset = 0; offset < 100000;) {
        const batch = await rows(makeQuery().range(offset, offset + 199));
        if (!batch.length) return result;
        result.push(...batch);
        offset += batch.length;
    }
    throw new Error('النتائج كثيرة جدًا، يرجى تضييق الفترة أو الفلاتر');
}

export async function paged(makeQuery, page) {
    const query = makeQuery();
    const { data, count, error } = await query.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    if (error) throw error;
    // Never silently skip records when the configured API cap is too small.
    if ((data?.length || 0) < Math.min(PAGE_SIZE, Math.max(0, (count || 0) - page * PAGE_SIZE))) {
        throw new Error('حد نتائج API أقل من حجم الصفحة المطلوب');
    }
    return { data: data || [], count: count || 0, page, pageSize: PAGE_SIZE };
}

function dateRange(query, params, column) {
    const start = dateValue(params.get('start'));
    const end = dateValue(params.get('end'));
    if (start && end && start > end) throw badRequest('بداية الفترة بعد نهايتها');
    if (start) query = query.gte(column, column === 'created_at' ? `${start}T00:00:00+03:00` : start);
    if (end) query = column === 'created_at'
        ? query.lt(column, `${new Date(Date.parse(`${end}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)}T00:00:00+03:00`)
        : query.lte(column, end);
    return query;
}

function searchText(params) {
    const q = (params.get('q') || '').trim();
    if (q.length > 100) throw badRequest('نص البحث طويل');
    return q.replace(/[\\%_]/g, '\\$&');
}

export async function readData(db, user, resource, params) {
    if(resource==='admin-driver-photo') {
        if(user.role!=='admin')throw Object.assign(new Error('غير مسموح'),{status:403});
        const ride=params.get('ride');
        if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ride||''))throw badRequest('الرحلة غير صالحة.');
        const result=await driverRpc(db,'uniride_arrival_photo_v20',{p_ride:ride});
        const signed=await db.storage.from('driver-arrivals').createSignedUrl(result.data.photo_path,300);
        if(signed.error||!signed.data?.signedUrl)throw Object.assign(new Error('تعذر فتح صورة الوصول. أعد المحاولة.'),{status:503,expose:true});
        return {data:{url:signed.data.signedUrl}};
    }
    if (resource === 'profile-extra') return driverRpc(db,'uniride_profile_extras_v20',{});
    if (user.role === 'driver' && !['driver-dashboard','profile-extra'].includes(resource)) throw Object.assign(new Error('غير مسموح'), { status: 403 });
    if (['driver-dashboard','admin-driver-pay','admin-driver-links'].includes(resource)) {
        if ((resource === 'driver-dashboard' ? user.role !== 'driver' : user.role !== 'admin')) throw Object.assign(new Error('غير مسموح'), { status: 403 });
        const result = await driverRpc(db, resource === 'admin-driver-links' ? 'uniride_driver_admin_list_v20' : 'uniride_driver_read_v20', resource === 'admin-driver-links' ? {} : { p_admin: resource === 'admin-driver-pay' });
        if(resource==='admin-driver-pay') result.data.completions=(result.data.completions||[]).map(({photo_path,...record})=>({...record,has_photo:!!photo_path}));
        return result;
    }
    if(resource==='admin-booking-day-context') {
        const student=params.get('student'),date=dateValue(params.get('date'),true);
        if(user.role!=='admin')throw Object.assign(new Error('غير مسموح'),{status:403});
        if(!/^[0-9a-f-]{36}$/i.test(student||''))throw badRequest('معرف الطالب غير صالح');
        return {data:await rows(db.from('uniride_daily_bookings_v15').select('request_id,active').eq('student_id',student).eq('service_date',date).limit(1))};
    }
    if (resource === 'booking-policy-live') return dailyBookingRpc(db,'uniride_booking_control_v15',{});
    if (resource === 'booking-cancel-preview') {
        const request = params.get('request'), scope = params.get('scope');
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(request || '') || !['single','following'].includes(scope)) throw badRequest('نطاق الإلغاء غير صالح.');
        return dailyBookingRpc(db,'uniride_booking_action_v15',{p_action:'cancel-preview',p_payload:{request_id:request,scope}});
    }
    if (resource === 'bus-details') return readBus(db, user, params.get('id'));
    if (resource === 'experience-policy') return readExperiencePolicy(db);
    const admin = user.role === 'admin';
    if (resource === 'private-requests') return operationsRpc(db, 'private-list', { page: pageValue(params.get('page') || '0') });
    if (resource.startsWith('admin-') && !admin) throw Object.assign(new Error('غير مصرح'), { status: 403 });
    if (resource === 'admin-booking-policy-draft') return bookingPolicyRpc(db);
    if (resource === 'admin-notepad') { const q = params.get('q') || ''; if (q.length > 100) throw badRequest('نص البحث طويل.'); const page = pageValue(params.get('page') || '0'); if (page > 99999) throw badRequest('رقم الصفحة غير صالح.'); return notesRpc(db, 'list', { page, q }); }
    if (resource === 'admin-push-health') {
        const { data, error } = await db.rpc('uniride_push_health_v11');
        if (error) {
            if (['PGRST202','42883'].includes(error.code)) throw Object.assign(new Error('متابعة طابور الإشعارات تنتظر تفعيل التحديث الجديد.'), { status: 409 });
            throw error;
        }
        return { data };
    }
    const page = pageValue(params.get('page') || '0');
    if (['my-return-plans', 'admin-return-planning'].includes(resource)) return readPlanningData(db, user, resource, params);
    if (['my-return', 'admin-return-board', 'admin-ride-stops', 'my-ride-stops'].includes(resource)) return readReturnData(db, user, resource, params);

    if (resource === 'options') {
        const [universities, locations, buses, busDetails] = await Promise.all([
            allRows(() => db.from('universities').select('*').order('id')),
            allRows(() => db.from('locations').select('*').order('id')),
            admin ? allRows(() => db.from('buses').select('*').order('id')) : [],
            admin ? allRows(() => db.from('uniride_bus_details').select('bus_id,plate_number,phone,photo_path').order('bus_id')).catch(error => { if (['PGRST205','42P01'].includes(error?.code)) return []; throw error; }) : [],
        ]);
        return { universities, locations, buses: buses.map(bus => { const meta = busDetails.find(item => item.bus_id === bus.id); return { ...bus, plate_number: meta?.plate_number || null, phone: meta?.phone || null, photo_path: meta?.photo_path || null }; }) };
    }

    if (resource === 'admin-available-buses') {
        const date = dateValue(params.get('date'));
        const type = params.get('type');
        if (!['go', 'return'].includes(type)) throw badRequest('نوع الرحلة غير صالح');
        const [buses, used] = await Promise.all([
            allRows(() => db.from('buses').select('*').order('id')),
            date ? allRows(() => db.from('rides').select('id,bus_id').eq('date', date).eq('route_type', type).order('id')) : [],
        ]);
        const ids = new Set(used.map(r => r.bus_id));
        return { data: buses.map(b => ({ ...b, isUnavailable: ids.has(b.id) })) };
    }

    if (resource === 'my-wallet') {
        const data = await rows(db.from('wallets').select('balance').eq('student_id', user.id).limit(1));
        return { data: data[0] || null };
    }

    if (resource === 'my-request-days') {
        const group = params.get('group');
        if (!/^[0-9a-f-]{36}$/i.test(group || '')) throw badRequest('الطلب غير صالح');
        return { data: await allRows(() => db.from('ride_requests').select('id,date,ride_request_timings(go_time,return_time)')
            .eq('group_id', group).eq('student_id', user.id).eq('status', 'approved').order('date').order('id')) };
    }

    if (resource === 'my-return-confirmation') {
        const date = dateValue(params.get('date'), true);
        return { data: await rows(db.from('return_candidates').select('id').eq('student_id', user.id).eq('date', date).limit(1)) };
    }

    if (resource === 'admin-rides') {
        const date = dateValue(params.get('date'), true);
        const type = params.get('type');
        if (!['go', 'return'].includes(type)) throw badRequest('نوع الرحلة غير صالح');
        const rides = await allRows(() => db.from('rides')
            .select('id,date,time,route_type,bus_id,buses(id,name)').eq('date', date).eq('route_type', type).order('time').order('id'));
        const links = [];
        for (let i = 0; i < rides.length; i += 100) {
            links.push(...await allRows(() => db.from('ride_students')
                .select('ride_id,student_id,profiles(full_name,gender,locations(name),universities(name))')
                .in('ride_id', rides.slice(i, i + 100).map(r => r.id)).order('ride_id').order('student_id')));
        }
        const grouped = new Map();
        for (const link of links) {
            if (!grouped.has(link.ride_id)) grouped.set(link.ride_id, []);
            grouped.get(link.ride_id).push(link);
        }
        return { data: rides.map(r => ({ ...r, ride_students: grouped.get(r.id) || [] })) };
    }

    if (resource === 'admin-go-candidates' || resource === 'admin-return-candidates') {
        const date = dateValue(params.get('date'), true);
        if (resource === 'admin-return-candidates') {
            const board = await readReturnData(db, user, 'admin-return-board', params);
            return { data: date === board.clock.date ? board.data.filter(item => !item.assigned && !item.excluded) : [] };
        }
        const requests = await allRows(() => db.from('ride_requests')
            .select('id,student_id,date,profiles(full_name,gender,universities(name),locations(name,fare)),ride_request_timings(go_time)')
            .eq('date', date).eq('status', 'approved').order('id'));
        const assigned = await allRows(() => db.from('ride_students')
            .select('student_id,ride_id,rides!inner(date,route_type)')
            .eq('rides.date', date).eq('rides.route_type', 'go').order('ride_id').order('student_id'));
        const ids = new Set(assigned.map(r => r.student_id));
        return { data: await attachBookingDetails(db,requests.filter(r => !ids.has(r.student_id))) };
    }

    if (resource === 'admin-students') {
        return paged(() => {
            let q = db.from('profiles').select('id,full_name,gender,phone,university_id,location_id,universities(name),locations(name)', { count: 'exact' }).eq('role', 'student');
            if (params.get('university')) q = q.eq('university_id', params.get('university'));
            if (params.get('location')) q = q.eq('location_id', params.get('location'));
            if (params.get('gender')) q = q.eq('gender', params.get('gender'));
            if (searchText(params)) q = q.ilike('full_name', `%${searchText(params)}%`);
            return q.order('full_name').order('id');
        }, page);
    }

    if (resource === 'admin-wallets') {
        // Aggregate on the server; the browser receives only one page of names
        // and balances. No new DB views/functions or data changes required.
        const profiles = await allRows(() => db.from('profiles').select('id,full_name,role').neq('role', 'admin').order('id'));
        const wallets = await allRows(() => db.from('wallets').select('student_id,balance').order('student_id'));
        if (wallets.some(wallet => wallet.balance == null || !Number.isFinite(Number(wallet.balance)))) throw new Error('تعذّر قراءة بعض الأرصدة. راجع البيانات قبل تنفيذ عمليات مالية.');
        const balances = new Map(wallets.map(w => [w.student_id, Number(w.balance)]));
        const students = profiles.map(p => ({ ...p, balance: balances.get(p.id) ?? 0, has_wallet: balances.has(p.id) }));
        const summary = students.reduce((a, s) => {
            a.net += s.balance;
            a[s.balance < 0 ? 'negative' : 'positive'] += s.balance;
            return a;
        }, { positive: 0, negative: 0, net: 0 });
        const text = (params.get('q') || '').trim().toLowerCase();
        const filtered = students.filter(s => (s.full_name || '').toLowerCase().includes(text) &&
            (params.get('balance') === 'negative' ? s.has_wallet && s.balance < 0
                : params.get('balance') === 'positive' ? s.has_wallet && s.balance > 0
                : params.get('balance') === 'zero' ? s.has_wallet && s.balance === 0
                : params.get('balance') === 'missing' ? !s.has_wallet : true))
            .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '') || a.id.localeCompare(b.id));
        // Match the existing SQL RPC's financial operator restriction; no new grant.
        return { data: filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), count: filtered.length, page, pageSize: PAGE_SIZE, summary, permissions: { canAdjust: user.id === 'fb17df96-81ef-4b10-80d4-99521abf3e62' } };
    }

    if (resource === 'admin-transactions' || resource === 'my-transactions') {
        const isAdmin = resource === 'admin-transactions';
        // Name search is resolved server-side; OR only contains UUIDs returned
        // by our query and escaped literal text, never raw filter syntax.
        const text = searchText(params);
        let ids = [];
        if (isAdmin && text) ids = (await allRows(() => db.from('profiles').select('id').ilike('full_name', `%${text}%`).order('id'))).map(p => p.id);
        return paged(() => {
            let q = db.from('wallet_transactions').select(isAdmin
                ? 'id,amount,description,created_at,profiles:student_id(full_name),admin:created_by(full_name)'
                : 'id,amount,description,created_at', { count: 'exact' });
            if (!isAdmin) q = q.eq('student_id', user.id);
            if (text) {
                const literal = JSON.stringify(`%${text}%`);
                q = q.or(`description.ilike.${literal}${ids.length ? `,student_id.in.(${ids.join(',')})` : ''}`);
            }
            return dateRange(q, params, 'created_at').order('created_at', { ascending: false }).order('id', { ascending: false });
        }, page);
    }

    if (resource === 'my-rides' || resource === 'my-upcoming') {
        const upcoming = resource === 'my-upcoming';
        const type = params.get('type') || '';
        const when = upcoming ? '' : params.get('when') || '';
        if (type && !['go', 'return'].includes(type)) throw badRequest('نوع الرحلة غير صالح');
        if (when && !['past', 'today', 'future'].includes(when)) throw badRequest('تصفية الموعد غير صالحة');
        const today = when ? dateValue(params.get('date'), true) : '';
        const make = () => {
            let q = db.from('ride_students').select('ride_id,ride:rides!inner(id,date,time,route_type,bus_id,buses(id,name))', { count: 'exact' }).eq('student_id', user.id);
            if (upcoming) q = q.gte('ride.date', dateValue(params.get('date'), true));
            else q = dateRange(q, params, 'ride.date');
            if (type) q = q.eq('ride.route_type', type);
            if (when === 'past') q = q.lt('ride.date', today);
            if (when === 'today') q = q.eq('ride.date', today);
            if (when === 'future') q = q.gt('ride.date', today);
            return q.order('date', { referencedTable: 'ride', ascending: upcoming })
                .order('time', { referencedTable: 'ride', ascending: upcoming })
                .order('ride(date)', { ascending: upcoming }).order('ride(time)', { ascending: upcoming }).order('ride_id');
        };
        if (upcoming) return { data: (await allRows(make)).map(r => r.ride) };
        const result = await paged(make, page);
        return { ...result, data: result.data.map(r => r.ride) };
    }

    if (resource === 'admin-requests' || resource === 'my-requests') {
        const isAdmin = resource === 'admin-requests';
        // Fetch a bounded creation period, then hydrate selected groups so a
        // multi-day booking is never silently split at a pagination boundary.
        const start = dateValue(params.get('start'), true);
        const end = dateValue(params.get('end'), true);
        if (start > end || Date.parse(end) - Date.parse(start) > 93 * 86400000) throw badRequest('اختر فترة لا تتجاوز 93 يومًا');
        const select = isAdmin ? 'id,date,group_id,status,created_at,student_id,profiles(full_name,gender,universities(name),locations(name))' : 'id,date,group_id,status,created_at';
        const seed = await allRows(() => {
            let q = dateRange(db.from('ride_requests').select(isAdmin ? 'id,group_id,student_id,profiles!inner(full_name,university_id,location_id,gender)' : 'id,group_id'), params, 'created_at');
            if (!isAdmin) q = q.eq('student_id', user.id);
            if (params.get('status')) q = q.eq('status', params.get('status'));
            if (isAdmin && params.get('university')) q = q.eq('profiles.university_id', params.get('university'));
            if (isAdmin && params.get('location')) q = q.eq('profiles.location_id', params.get('location'));
            if (isAdmin && params.get('gender')) q = q.eq('profiles.gender', params.get('gender'));
            if (isAdmin && searchText(params)) q = q.ilike('profiles.full_name', `%${searchText(params)}%`);
            return q.order('created_at', { ascending: false }).order('id');
        });
        const groupKey = r => r.group_id ? (isAdmin ? `${r.student_id}:${r.group_id}` : r.group_id) : r.id;
        const allGroups = [...new Set(seed.map(groupKey))];
        const selected = new Set(allGroups.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE));
        const groups = [...new Set(seed.filter(r => selected.has(groupKey(r))).map(r => r.group_id).filter(Boolean))];
        const result = [];
        for (let i = 0; i < groups.length; i += 100) result.push(...await allRows(() => {
            let q = db.from('ride_requests').select(select).in('group_id', groups.slice(i, i + 100));
            if (!isAdmin) q = q.eq('student_id', user.id);
            return q.order('created_at', { ascending: false }).order('id');
        }));
        // Older rows can have NULL group_id; retain each as an independent group.
        for (const item of seed.filter(r => !r.group_id && selected.has(r.id))) result.push(...await rows(db.from('ride_requests').select(select).eq('id', item.id).eq(isAdmin ? 'id' : 'student_id', isAdmin ? item.id : user.id)));
        return { data: (await attachBookingDetails(db,result.filter(r => selected.has(groupKey(r))))).sort((a, b) => b.created_at?.localeCompare(a.created_at) || a.id.localeCompare(b.id)), count: allGroups.length, page, pageSize: PAGE_SIZE };
    }
    throw Object.assign(new Error('المسار غير موجود'), { status: 404 });
}
