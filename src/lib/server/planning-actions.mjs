import { badRequest, dateValue } from './data.mjs';
import { stopsError, validClockTime } from '../return-rides.mjs';
import { planningSetupError } from './return-planning-data.mjs';
const uuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || '');
export const PLANNING_ACTIONS = new Set(['return-finish-save', 'return-plan-save', 'return-plan-cancel', 'return-plan-dispatch']);
export async function executePlanningAction(db, user, { action, payload: p, key }) {
    if (action === 'return-finish-save' ? user.role !== 'student' : user.role !== 'admin') throw Object.assign(new Error('غير مسموح.'), { status: 403 });
    if (!uuid(key)) throw badRequest('معرّف العملية غير صالح.');
    const fields = action === 'return-finish-save' ? ['date', 'expected_finish'] : action === 'return-plan-save' ? ['plan_id', 'version', 'date', 'bus_id', 'time', 'students', 'stops'] : action === 'return-plan-cancel' ? ['plan_id', 'version'] : ['plan_id', 'version', 'students'];
    if (Object.keys(p).some(key => !fields.includes(key))) throw badRequest('حقول غير مسموحة.');
    if (action === 'return-finish-save') {
        dateValue(p.date, true);
        if (!validClockTime(p.expected_finish)) throw badRequest('وقت انتهاء الدوام غير صالح.');
    } else {
        if (p.plan_id != null && !uuid(p.plan_id) || action !== 'return-plan-save' && !uuid(p.plan_id) || p.plan_id && (!Number.isSafeInteger(p.version) || p.version < 1)) throw badRequest('الخطة أو إصدارها غير صالح. حدّث القائمة.');
        if (action !== 'return-plan-cancel' && (!Array.isArray(p.students) || !p.students.length || p.students.length > 1000 || p.students.some(id => !uuid(id)) || new Set(p.students).size !== p.students.length)) throw badRequest('قائمة الطلاب غير صالحة.');
        if (action === 'return-plan-save') {
            dateValue(p.date, true);
            if (!uuid(p.bus_id) || !validClockTime(p.time)) throw badRequest('الباص أو وقت الانطلاق غير صالح.');
            const error = stopsError(p.stops, p.time); if (error) throw badRequest(error);
        }
    }
    const { data, error } = await db.rpc('uniride_return_planning_v3', { p_action: action, p_payload: p, p_key: key });
    if (error) {
        if (error.code === 'P0001') throw Object.assign(new Error(error.message), { status: 409 });
        if (error.code === '23505') throw Object.assign(new Error('تغيّرت حجوزات الباص أو الطلاب. حدّث القائمة.'), { status: 409 });
        throw planningSetupError(error);
    }
    return { data };
}
