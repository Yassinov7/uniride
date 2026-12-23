import { clock12, latinDigits } from './ui-format.mjs';
const serverMessage = 'تعذّر الاتصال بالخدمة حاليًا. حاول مجددًا بعد قليل.';
export async function readApiResponse(response) {
 let result;
 try { result = await response.json(); }
 catch { throw Object.assign(new Error(response.status >= 500 ? serverMessage : 'وصل رد غير متوقع من الخدمة. حدّث الصفحة وحاول مجددًا.'), { status: response.status }); }
 if (!response.ok) {
 if (result?.code === 'ANNOUNCEMENT_SETUP_REQUIRED') throw Object.assign(new Error('يلزم تطبيق ترحيل جمهور التنويهات v21.'), { status: response.status, code: result.code });
 if (result?.code === 'DRIVER_SETUP_REQUIRED') throw Object.assign(new Error('يلزم تطبيق ترحيل الخدمة v20 بعد ترحيلات السائقين السابقة.'), { status: response.status, code: result.code });
 if (['NOTES_SETUP_REQUIRED','BOOKING_POLICY_SETUP_REQUIRED'].includes(result?.code)) throw Object.assign(new Error(result.code === 'NOTES_SETUP_REQUIRED' ? 'يلزم تطبيق ترحيل الملاحظات المنفصلة v13 أولًا.' : 'مسودة سياسة الحجز تحتاج الترحيل v14.'), { status: response.status, code: result.code });
 if (result?.code === 'DAILY_BOOKING_SETUP_REQUIRED') throw Object.assign(new Error('الحجز اليومي يحتاج إكمال ترحيل v15. تواصل مع المشرف.'), { status: response.status, code: result.code });
 if (result?.code === 'EXPERIENCE_SETUP_REQUIRED') throw Object.assign(new Error('يلزم تطبيق ترحيل تجربة الطالب v12 لاستخدام هذه الميزة.'), { status: response.status, code: result.code });
 if (result?.code === 'BUS_SETUP_REQUIRED') throw Object.assign(new Error('معلومات وصور الباصات غير متاحة حاليًا. تواصل مع المشرف لتفعيلها.'), { status: response.status, code: result.code });
 if (result?.code === 'NOTIFICATIONS_SETUP_REQUIRED') throw Object.assign(new Error('الإشعارات غير مفعّلة على الخادم بعد. يمكنك متابعة استخدام التطبيق.'), { status: response.status, code: result.code });
 if (result?.code === 'RETURN_PLANNING_SETUP_REQUIRED') throw Object.assign(new Error('التخطيط المسبق غير مفعّل بعد. يمكنك استخدام عودة اليوم.'), { status: response.status, code: result.code });
 if (result?.code === 'RETURN_SETUP_REQUIRED') throw Object.assign(new Error('ميزة العودة ومواعيد الجامعات غير جاهزة بعد. يحتاج المشرف تطبيق الترحيل الجديد.'), { status: response.status, code: result.code });
 if (result?.code === 'FINANCIAL_SETUP_REQUIRED') throw Object.assign(new Error('العمليات المالية غير مفعّلة بعد. يلزم إكمال إعدادها قبل الاستخدام.'), { status: response.status, code: result.code });
 const fallback = response.status === 401 ? 'انتهت الجلسة. سجّل الدخول مجددًا.' : response.status === 403 ? 'ليس لديك صلاحية لإجراء هذه العملية.' : serverMessage;
 throw Object.assign(new Error(response.status < 500 && typeof result?.error === 'string' ? latinDigits(result.error).replace(/\b(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b/g, clock12) : fallback), { status: response.status });
 }
 if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('وصل رد غير متوقع من الخدمة. حدّث الصفحة وحاول مجددًا.');
 return result;
}
export async function fetchApi(url, options) {
 let response;
 try { response = await fetch(url, options); }
 catch (error) {
 if (error.name === 'AbortError') throw error;
 throw new Error('تعذّر الاتصال بالخدمة. تحقق من اتصال الإنترنت وحاول مجددًا.');
 }
 return readApiResponse(response);
}
