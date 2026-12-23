import { driverRpc, executeDriverAction } from './drivers.mjs';
import { dailyBookingRpc } from './daily-booking.mjs';
import { bookingPolicyRpc } from './booking-policy.mjs';
import { bookingPolicyError } from '../booking-policy.mjs';
import { notesRpc } from './admin-notes.mjs';
import { experienceRpc } from './experience-v12.mjs';
import { executeOperation, operationActions } from './operations.mjs';
import { saveBus } from './buses.mjs';
import { readExperiencePolicy } from './experience-policy.mjs';
import { experiencePolicyError } from '../experience-policy.mjs';
import { badRequest, dateValue } from './data.mjs';
import { profileError, passwordError } from '../student-profile.mjs';
import { stopsError } from '../return-rides.mjs';
import { requireReturnSetup, returnSetupError } from './return-data.mjs';
import { PLANNING_ACTIONS, executePlanningAction } from './planning-actions.mjs';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FINANCIAL = new Set(['create-go', 'create-return', 'add-student', 'remove-student', 'transfer-student', 'adjust-wallet', 'delete-ride', 'update-ride', 'set-ride-stops']);

function text(value, max = 200) {
    if (typeof value !== 'string' || !value.trim() || value.length > max) throw badRequest('قيمة نصية غير صالحة');
    return value.trim();
}

export async function executeAction(db, user, { action, payload: p, key }, { changePassword } = {}) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw badRequest('الطلب غير صالح');
    if (user.role === 'driver' && action !== 'driver-trip-complete') throw Object.assign(new Error('غير مسموح.'), { status: 403 });
    if (action === 'profile-extra-save') return driverRpc(db,'uniride_profile_extras_v20',{p_save:true,p_payload:p});
    if (action === 'birthday-card') return driverRpc(db,'uniride_birthday_card_v20',{});
    const admin = user.role === 'admin';
    if (['driver-trip-complete','driver-link','driver-wage-set','driver-fine','driver-payout'].includes(action)) return executeDriverAction(db, user, action, p, key);
    if (action === 'booking-policy-activate') {
        if (!admin) throw Object.assign(new Error('غير مسموح.'), { status: 403 });
        if (Object.keys(p).some(k => !['enabled','version'].includes(k)) || typeof p.enabled !== 'boolean' || !Number.isSafeInteger(p.version) || p.version < 1) throw badRequest('بيانات تفعيل السياسة غير صالحة.');
        return dailyBookingRpc(db,'uniride_booking_control_v15',{p_activate:p.enabled,p_version:p.version});
    }
    if (action === 'request-cancel') {
        if (!['student','admin'].includes(user.role) || Object.keys(p).some(k => !['request_id','scope','expected_refund'].includes(k)) || !UUID.test(p.request_id || '') || !['single','following'].includes(p.scope) || !['number','string'].includes(typeof p.expected_refund) || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(String(p.expected_refund)) || !UUID.test(key || '')) throw badRequest('راجع معاينة الإلغاء قبل التأكيد.');
        return dailyBookingRpc(db,'uniride_booking_action_v15',{p_action:action,p_payload:p,p_key:key});
    }
    if (action === 'booking-policy-draft-save') {
        if (!admin) throw Object.assign(new Error('غير مسموح.'), { status: 403 });
        if (Object.keys(p).some(k => !['policy','version'].includes(k)) || !Number.isSafeInteger(p.version) || p.version < 1 || bookingPolicyError(p.policy)) throw badRequest(bookingPolicyError(p.policy) || 'إصدار المسودة غير صالح.');
        return bookingPolicyRpc(db,p.policy,p.version);
    }
    if (['admin-note-save','admin-note-archive'].includes(action)) {
        if (!admin) throw Object.assign(new Error('غير مسموح.'), { status: 403 });
        const allowed = action === 'admin-note-save' ? ['id','title','body','version'] : ['id','version'];
        if (Object.keys(p).some(k => !allowed.includes(k)) || !UUID.test(p.id || '') || !Number.isSafeInteger(p.version) || p.version < 0 || p.version > 999999999) throw badRequest('بيانات الملاحظة غير صالحة.');
        if (action === 'admin-note-save' && (typeof p.title !== 'string' || !p.title.trim() || p.title.trim().length > 120 || typeof p.body !== 'string' || p.body.length > 5000)) throw badRequest('أدخل عنوانًا حتى 120 حرفًا ومحتوى حتى 5000 حرف.');
        return notesRpc(db, action === 'admin-note-save' ? 'save' : 'archive', action === 'admin-note-save' ? { ...p, title: p.title.trim() } : p);
    }
    if (['admin-notes-save','return-exclusion-set'].includes(action)) {
        if (!admin) throw Object.assign(new Error('غير مسموح.'), { status: 403 });
        if (action === 'admin-notes-save') {
            if (Object.keys(p).some(k => !['body','version'].includes(k)) || typeof p.body !== 'string' || p.body.length > 5000 || !Number.isSafeInteger(p.version) || p.version < 0) throw badRequest('بيانات المفكرة غير صالحة.');
            return experienceRpc(db, 'uniride_admin_notes_v12', { p_body: p.body, p_version: p.version });
        }
        if (Object.keys(p).some(k => !['student_id','date','excluded'].includes(k)) || !UUID.test(p.student_id || '') || typeof p.excluded !== 'boolean') throw badRequest('بيانات حالة العودة غير صالحة.');
        return experienceRpc(db, 'uniride_return_exclusion_v12', { p_student: p.student_id, p_date: dateValue(p.date,true), p_excluded: p.excluded });
    }
    if (operationActions.has(action)) return executeOperation(db, user, { action, payload: p, key });
    if (action === 'experience-policy-save') {
        if (!admin) throw Object.assign(new Error('Forbidden'), { status: 403 });
        if (Object.keys(p).some(k => !['policy','version'].includes(k)) || !Number.isSafeInteger(p.version) || p.version < 1 || experiencePolicyError(p.policy)) throw badRequest(experiencePolicyError(p.policy) || 'Invalid version');
        return { data: await readExperiencePolicy(db,p.policy,p.version) };
    }
    if (PLANNING_ACTIONS.has(action)) return executePlanningAction(db, user, { action, payload: p, key });

    if (FINANCIAL.has(action)) {
        if (!admin) throw Object.assign(new Error('غير مصرح'), { status: 403 });
        if (action === 'adjust-wallet' && (!UUID.test(p.student_id || '') || typeof p.amount !== 'number' || !Number.isFinite(p.amount) || p.amount === 0 || Math.abs(p.amount) > 1000000000 || (p.description !== undefined && (typeof p.description !== 'string' || p.description.length > 500)))) throw badRequest('بيانات العملية المالية غير صحيحة. راجع الطالب والمبلغ والوصف.');
        if (!UUID.test(key || '')) throw badRequest('معرّف العملية غير صالح');
        if (action === 'create-return' || action === 'set-ride-stops') {
            const error = stopsError(p.stops === undefined ? [] : p.stops, action === 'create-return' ? p.time : undefined);
            if (error) throw badRequest(error);
            if (action === 'set-ride-stops' && (!UUID.test(p.ride_id || '') || !Array.isArray(p.stops))) throw badRequest('بيانات مواعيد الجامعات غير صالحة.');
            await requireReturnSetup(db);
        }
        if (['add-student', 'remove-student', 'transfer-student', 'update-ride'].includes(action)) {
            const { data: ride, error } = await db.from('rides').select('route_type').eq('id', p.ride_id).limit(1);
            if (error) throw error;
            if (ride?.[0]?.route_type === 'return') {
                await requireReturnSetup(db);
                if (p.charge || p.refund) throw badRequest('العودة تعتمد سياسة الحجز؛ لا تختَر خصمًا أو استردادًا يدويًا هنا.');
            }
        }
        const { data, error } = await db.rpc('uniride_admin_action_v1', { p_action: action, p_payload: p, p_key: key });
        if (error) {
            if (['PGRST202', '42883'].includes(error.code)) throw Object.assign(new Error('يلزم تثبيت ترقية العمليات الآمنة قبل تنفيذ هذه العملية.'), { status: 503, expose: true, code: 'FINANCIAL_SETUP_REQUIRED' });
            if (error.code === 'P0001') throw Object.assign(new Error(error.message), { status: 409 });
            if (error.code === '23505') throw Object.assign(new Error('يوجد سجل مطابق مسبقًا؛ حدّث البيانات قبل إعادة المحاولة.'), { status: 409 });
            throw error;
        }
        return { data };
    }

    if (action === 'password-change') {
        if (Object.keys(p).some(key => key !== 'password')) throw badRequest('حقول غير مسموحة.');
        const error = passwordError(p.password);
        if (error) throw badRequest(error);
        if (!changePassword) throw Object.assign(new Error('خدمة تغيير كلمة المرور غير متاحة حالياً.'), { status: 503 });
        return changePassword(p.password);
    }
    if (action === 'confirm-return') {
        if (user.role !== 'student' || Object.keys(p).some(key => key !== 'date')) throw badRequest('طلب تأكيد العودة غير صالح.');
        const date = dateValue(p.date, true);
        const { data, error } = await db.rpc('uniride_confirm_return_v2', { p_date: date });
        if (error) {
            if (error.code === 'P0001') throw Object.assign(new Error(error.message), { status: 409 });
            throw returnSetupError(error);
        }
        return { data };
    }
    let query;
    if (action === 'request-create') {
        if (Object.keys(p).some(k => !['group_id','dates','repeat','policy_version','experience_version','expected_fare'].includes(k)) || user.role !== 'student' || !UUID.test(p.group_id || '') || !Array.isArray(p.dates) || !p.dates.length || p.dates.length > 7) throw badRequest('طلب الحجز غير صالح');
        const dates = [...new Set(p.dates.map(d => dateValue(d, true)))].sort();
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        if (dates.some(d => d <= today) || Date.parse(dates.at(-1)) - Date.parse(dates[0]) > 6 * 86400000) throw badRequest('اختر أيامًا قادمة ضمن أسبوع واحد');
        const repeat = p.repeat ?? 1;
        if (p.expected_fare != null && (typeof p.expected_fare !== 'string' || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(p.expected_fare))) throw badRequest('الأجرة المعروضة غير صالحة. أعد تحميل السياسة.');
        if (!Number.isInteger(repeat) || repeat < 1 || repeat > 4 || !Number.isSafeInteger(p.policy_version) || p.policy_version < 0 || !Number.isSafeInteger(p.experience_version) || p.experience_version < 1 || !UUID.test(key || '') || dates.length !== p.dates.length) throw badRequest('الحجز أو التكرار غير صالح. حدّث سياسة الحجز.');
        return dailyBookingRpc(db,'uniride_booking_action_v15',{p_action:action,p_payload:{group_id:p.group_id,dates,repeat,policy_version:p.policy_version,experience_version:p.experience_version,expected_fare:p.expected_fare??null},p_key:key});
    } else if (action === 'timings-save') {
        if (user.role !== 'student' || !Array.isArray(p.timings) || !p.timings.length || p.timings.length > 7) throw badRequest('التوقيتات غير صالحة');
        const time = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
        if (p.timings.some(t => !UUID.test(t.request_id || '') || !time.test(t.go_time) || !time.test(t.return_time))) throw badRequest('التوقيتات غير صالحة');
        const ids = [...new Set(p.timings.map(t => t.request_id))];
        const { data: own, error: ownError } = await db.from('ride_requests').select('id').in('id', ids).eq('student_id', user.id).eq('status', 'approved');
        if (ownError) throw ownError;
        if (own.length !== ids.length) throw Object.assign(new Error('بعض الطلبات غير متاحة للتعديل'), { status: 403 });
        query = db.from('ride_request_timings').upsert(p.timings.map(t => ({ request_id: t.request_id, go_time: t.go_time, return_time: t.return_time })), { onConflict: 'request_id' }).select('request_id');
    } else if (action === 'request-status') {
        if (!admin) throw Object.assign(new Error('غير مصرح'), { status: 403 });
        if (!UUID.test(p.group_id || '') || !['approved', 'rejected'].includes(p.status)) throw badRequest('حالة الطلب غير صالحة');
        if (!UUID.test(p.student_id || '')) throw badRequest('تعذّر تحديد صاحب الطلب. حدّث القائمة وحاول مجددًا.');
        if (Object.keys(p).some(k => !['group_id','student_id','status'].includes(k)) || !UUID.test(key || '')) throw badRequest('بيانات القرار غير صالحة.');
        return dailyBookingRpc(db,'uniride_booking_action_v15',{p_action:action,p_payload:p,p_key:key});
    } else if (action === 'profile-update') {
        const allowed = ['full_name', 'gender', 'phone', 'university_id', 'location_id'];
        if (Object.keys(p).some(k => !allowed.includes(k))) throw badRequest('حقول غير مسموحة');
        const error = profileError(p);
        if (error) throw badRequest(error);
        query = db.from('profiles').update({ full_name: text(p.full_name), phone: p.phone.trim(), gender: p.gender, university_id: p.university_id, location_id: p.location_id }).eq('id', user.id).select('id,full_name,phone,gender,university_id,location_id');
    } else if (action === 'reference-save' || action === 'reference-delete') {
        if (!admin) throw Object.assign(new Error('غير مصرح'), { status: 403 });
        if (!['buses', 'universities', 'locations'].includes(p.table)) throw badRequest('الجدول غير صالح');
        if (action === 'reference-delete') {
            // Existing bus FK cascades into trips. Deletion is deliberately
            // refused here; use deactivation/archive in a separately reviewed change.
            throw badRequest('حذف البيانات المرجعية غير متاح لحماية السجلات المرتبطة. يمكنك تعديلها.');
        }
        if (p.table === 'buses') return saveBus(db, user, { payload: p, key });
        const record = { name: text(p.record?.name) };
        if (p.table === 'locations') {
            if (!Number.isFinite(Number(p.record.fare)) || Number(p.record.fare) < 0) throw badRequest('الأجرة غير صالحة');
            record.fare = Number(p.record.fare);
        }
        if (p.table === 'universities') {
            const days = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
            if (!Array.isArray(p.record.working_days) || !p.record.working_days.length || p.record.working_days.some(d => !days.includes(d))) throw badRequest('أيام الدوام غير صالحة');
            record.working_days = [...new Set(p.record.working_days)];
        }
        query = p.id ? db.from(p.table).update(record).eq('id', p.id).select('id') : db.from(p.table).insert(record).select('id');
    } else {
        throw badRequest('العملية غير معروفة');
    }
    const { data, error } = await query;
    if (error) throw error;
    if (action === 'request-status' && !data?.length) throw Object.assign(new Error('لم تعد هناك أيام معلقة لهذا الطلب، أو لا تتوفر صلاحية تعديله. حدّث القائمة.'), { status: 409 });
    if (!data?.length) throw Object.assign(new Error('لم يتم تعديل أي سجل؛ حدّث البيانات وتحقق من الصلاحيات.'), { status: 409 });
    return { data };
}
