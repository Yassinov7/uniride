import { latinDigits } from './ui-format.mjs';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUUID = value => typeof value === 'string' && UUID.test(value);
export function safeNotificationHref(value, role) {
    const root = role === 'admin' ? '/admin' : role === 'driver' ? '/driver' : '/student';
    if (typeof value !== 'string' || !value.startsWith('/') || /[\\\u0000-\u0020]/.test(value)) return `${root}/notifications`;
    try { const url = new URL(value, 'https://uniride.invalid'); return url.origin === 'https://uniride.invalid' && (url.pathname === root || url.pathname.startsWith(`${root}/`)) ? `${url.pathname}${url.search}${url.hash}` : `${root}/notifications`; } catch { return `${root}/notifications`; }
}
const clean = value => typeof value === 'string' ? value.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 500) : '';
function day(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '') || !Number.isFinite(Date.parse(`${value}T12:00:00Z`))) return '';
    return new Intl.DateTimeFormat('ar-SY-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC', calendar: 'gregory' }).format(new Date(`${value}T12:00:00Z`));
}
function time(value) {
    if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value || '')) return '';
    const hour = Number(value.slice(0, 2)); return `${hour % 12 || 12}:${value.slice(3, 5)} ${hour < 12 ? 'صباحًا' : 'مساءً'}`;
}
export function formatNotification(event) {
    const c = event.context || {}; const admin = c.audience === 'admin'; const role = admin ? 'admin' : c.audience === 'driver' ? 'driver' : 'student';
    const date = day(c.service_date); const departure = time(c.departure); const eta = time(c.eta);
    const bus = clean(c.bus); const student = clean(c.student); const university = clean(c.university);
    const schedule = [date && `يوم ${date}.`, bus && `الباص: ${bus}.`, departure && `موعد الانطلاق: ${departure}.`, university && `الجامعة: ${university}.`, eta && `الوصول المتوقع إلى جامعتك: ${eta}.`, clean(c.driver) && `السائق: ${clean(c.driver)}.`, clean(c.note) && `ملاحظة: ${clean(c.note)}.`].filter(Boolean).join(' ');
    let title = 'تحديث من UniRide', body = 'لديك تحديث جديد. افتح التطبيق للاطلاع على التفاصيل.', href = `/${role}/notifications`;
    switch (event.kind) {
        case 'birthday': title = 'كل عام وأنت بخير 🎂'; body = admin ? 'اليوم عيد ميلاد '+(student||'أحد الطلاب')+'. شاركه التهنئة.' : 'عائلة UniRide تتمنى لك عامًا مليئًا بالفرح والنجاح 🌷'; href = admin ? '/admin/users' : '/student'; break;
        case 'driver_trip': title = 'تحديث رحلات الباص'; body = 'رحلة '+(c.route_type==='go'?'ذهاب':'عودة')+(date?' يوم '+date:'')+(departure?' الساعة '+departure:'')+'. راجع الطلاب والجامعات ومواعيد الوصول.'; href = '/driver/trips'; break;
        case 'driver_money': title = c.kind==='fine'?'تم تسجيل مخالفة':c.kind==='payout'?'تم توثيق صرف أجورك':'أُضيفت أجرة العودة'; body = 'المبلغ: '+Math.abs(Number(c.amount)).toLocaleString('ar-SY-u-nu-latn')+' ل.س. '+clean(c.note); href = '/driver/transactions'; break;
        case 'driver_completed': title = c.route_type==='go'?'وصل السائق في رحلة الذهاب':'أكمل السائق رحلة العودة'; body = (bus||'الباص')+' · '+(date||'')+'. راجع وقت التأكيد وصورة الوصول في صفحة الأجور.'; href = '/admin/driver-pay'; break;

        case 'wallet_debt_reminder': {
            const balance = Number(c.balance);
            const amount = Number.isFinite(balance) && balance < 0 ? Math.abs(balance) : null;
            const text = amount === null ? '' : amount < 1e-20 ? String(amount) : amount.toLocaleString('ar-SY-u-nu-latn', { maximumFractionDigits: 20 });
            title = 'تذكير بتسديد رصيدك المستحق';
            body = `${text ? `عليك دفع مبلغ ${text} ل.س بحسب رصيدك وقت التذكير. ` : 'يرجى مراجعة المبلغ المستحق في محفظتك. '}اشحن حسابك وسدّد المستحقات قبل نهاية يوم ${day(c.deadline_date) || 'الخميس'}. بعد الدفع، أرسل إثبات الدفع للمشرف لتأكيد الشحن وتحديث الرصيد.`;
            href = '/student/wallet/payment'; break;
        }
        case 'announcement': title = clean(c.title) || 'تنويه من إدارة النقل'; body = typeof c.body === 'string' ? c.body.slice(0,1000) : 'افتح مركز الإشعارات للاطلاع على التنويه.'; break;
        case 'private_new': title = 'طلب نقل خاص جديد'; body = `${student || 'أحد الطلاب'} طلب ${c.vehicle === 'taxi' ? 'تكسيًا خاصًا' : 'فانًا خاصًا'}${date ? ` يوم ${date}` : ''}. افتح الطلب لمراجعة التفاصيل والتواصل معه.`; href = '/admin/private-requests'; break;
        case 'private_changed': title = 'تحديث طلب النقل الخاص'; body = `حالة طلبك${date ? ` ليوم ${date}` : ''}: ${{accepted:'تم قبول الطلب',rejected:'تعذّر قبول الطلب',completed:'مكتمل'}[c.status] || 'تم التحديث'}.${clean(c.note) ? ` رسالة المشرف: ${clean(c.note)}` : ''} افتح الطلب لعرض التفاصيل.`; href = '/student/private-request'; break;
        case 'test': title = 'إشعارات UniRide تعمل بنجاح'; body = 'وصل الإشعار التجريبي إلى جهازك. ستصلك تحديثات الحجز والباص والمواعيد والعودة والمحفظة هنا، مع حفظ التفاصيل الكاملة داخل التطبيق.'; break;
        case 'ride_reminder': title = c.route_type === 'return' ? 'اقترب موعد رحلة عودتك' : 'اقترب موعد رحلة الذهاب'; body = `تذكير بموعد رحلتك. ${schedule} تأكد من التفاصيل الحالية واستعد للموعد.`; href = c.route_type === 'return' ? '/student/return' : '/student/next'; break;
        case 'finish_reminder': title = 'هل أنهيت دوامك؟'; body = `بلغنا وقت انتهاء دوامك المتوقع${date ? ` يوم ${date}` : ''}${time(c.expected_finish) ? `، الساعة ${time(c.expected_finish)}` : ''}. إذا انتهيت فعلًا، افتح التطبيق واضغط «أنهيت دوامي» لتأكيد جاهزيتك للعودة. هذا التذكير لا يؤكد جاهزيتك تلقائيًا.`; href = '/student/return'; break;
        case 'ride_assigned': title = c.route_type === 'return' ? 'تم تحديد باص عودتك' : 'تم توزيعك على رحلة الذهاب'; body = `تم توزيعك${bus ? ` على باص ${bus}` : ' على رحلة'}. ${schedule} اضغط لعرض تفاصيل الرحلة.`; href = c.route_type === 'return' ? '/student/return' : '/student/next'; break;
        case 'ride_changed': title = 'تم تحديث تفاصيل رحلتك'; body = `${clean(c.old_bus) && c.old_bus !== c.bus ? `الباص السابق: ${clean(c.old_bus)}. ` : ''}${time(c.old_departure) && c.old_departure !== c.departure ? `موعد الانطلاق السابق: ${time(c.old_departure)}. ` : ''}${schedule} راجع التفاصيل الجديدة قبل التوجه.`; href = c.route_type === 'return' ? '/student/return' : '/student/next'; break;
        case 'ride_removed': title = 'تم إلغاء توزيعك على الرحلة'; body = `لم تعد ضمن الرحلة التالية: ${schedule} افتح التطبيق للاطلاع على وضع رحلتك الحالي.`; href = c.route_type === 'return' ? '/student/return' : '/student/next'; break;
        case 'request_cancelled': title = admin ? 'أُلغي حجز طالب' : 'تم إلغاء حجزك'; body = `${admin && student ? student + ' — ' : ''}أُلغي حجز يوم ${date || 'اليوم المحدد'}. ${Number(c.refunded)>0 ? 'أُعيد إلى المحفظة ' + clean(String(c.refunded)) + ' ل.س من الخصم الفعلي المسموح.' : 'لا يوجد مبلغ مسترد لهذا اليوم، وفق المهلة والخصم الفعلي.'} حجوزات أخرى لا يشملها الطلب لم تتغير.`; href = admin ? '/admin/requests' : '/student/request'; break;
        case 'request_approved': title = 'تمت الموافقة على حجزك'; body = `تمت الموافقة على حجزك للأيام: ${(c.dates || []).map(day).filter(Boolean).join('، ')}. تابع رحلاتك القادمة لمعرفة الباص والموعد عند التوزيع الفعلي. وفي يوم الرحلة يمكنك تأكيد انتهاء دوامك خلال الفترة التي يحددها المشرف.`; href = '/student/next'; break;
        case 'request_rejected': title = 'تم تحديث حالة حجزك'; body = `تعذّر قبول حجزك للأيام: ${(c.dates || []).map(day).filter(Boolean).join('، ')}. راجع طلباتك أو تواصل مع المشرف عند الحاجة.`; href = '/student/request'; break;
        case 'request_new': title = 'طلب حجز جديد'; body = `${student || 'أحد الطلاب'} أرسل طلب حجز للأيام: ${(c.dates || []).map(day).filter(Boolean).join('، ')}. افتح الطلبات لمراجعته.`; href = '/admin/requests'; break;
        case 'return_ready': title = admin ? 'طالب جاهز للعودة' : 'تم تأكيد جاهزيتك للعودة'; body = admin ? `${student || 'أحد الطلاب'} أكد انتهاء دوامه${university ? ` في ${university}` : ''}${date ? ` يوم ${date}` : ''}. افتح لوحة العودة لتوزيعه على رحلة.` : `تم تسجيل أنك أنهيت دوامك${date ? ` يوم ${date}` : ''}. أنت بانتظار التوزيع؛ سنرسل لك تفاصيل الباص عند اعتماده.`; href = admin ? '/admin/rides/createreturn' : '/student/return'; break;
        case 'finish_changed': title = 'تحديث وقت انتهاء الدوام المتوقع'; body = `${student || 'أحد الطلاب'} حدد وقت انتهاء دوامه المتوقع${date ? ` يوم ${date}` : ''}${time(c.expected_finish) ? ` الساعة ${time(c.expected_finish)}` : ''}${university ? ` في ${university}` : ''}. هذا وقت للتخطيط وليس تأكيد جاهزية للعودة.`; href = '/admin/rides/returnplanning'; break;
        case 'wallet_changed': {
            const amount = Number(c.amount); title = amount > 0 ? 'تمت إضافة مبلغ إلى محفظتك' : 'تم تسجيل خصم من محفظتك';
            body = `${Number.isFinite(amount) ? `المبلغ: ${Math.abs(amount).toLocaleString('ar-SY-u-nu-latn', { maximumFractionDigits: 8 })}. ` : ''}${clean(c.description) ? `البيان: ${clean(c.description)}. ` : ''}افتح الحركات المالية للاطلاع على العملية ورصيدك الحالي.`; href = '/student/wallet/history'; break;
        }
    }
    return { title: latinDigits(title), body: latinDigits(body), href: safeNotificationHref(href, role) };
}
export function validateSubscription(input) {
    if (!input || !isUUID(input.device_id) || typeof input.endpoint !== 'string' || input.endpoint.length > 2048) return false;
    try {
        const url = new URL(input.endpoint);
        if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return false;
        if (!['fcm.googleapis.com', 'updates.push.services.mozilla.com'].includes(url.hostname) && !url.hostname.endsWith('.push.apple.com') && !url.hostname.endsWith('.notify.windows.com')) return false;
    } catch { return false; }
    return /^[A-Za-z0-9_-]{87}=$|^[A-Za-z0-9_-]{87}$/.test(input.keys?.p256dh || '') && /^[A-Za-z0-9_-]{22}(==)?$/.test(input.keys?.auth || '');
}
export function pushPayload(event, detailed = true) {
    const full = formatNotification(event);
    // Keep UTF-8 payload below common Web Push limits, including Arabic text.
    let body = detailed ? full.body : 'لديك تحديث جديد في UniRide. افتح التطبيق لعرض التفاصيل.';
    while (new TextEncoder().encode(body).length > 2200) body = body.slice(0, -20);
    return { title: detailed ? full.title : 'إشعار جديد من UniRide', body, recipient_id: event.recipient_id, notification_id: event.id, tag: event.scope_key, href: full.href, expires_at: event.expires_at };
}
