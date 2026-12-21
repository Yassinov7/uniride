const serverMessage = 'تعذّر الاتصال بالخدمة حاليًا. حاول مجددًا بعد قليل.';
export async function readApiResponse(response) {
 let result;
 try { result = await response.json(); }
 catch { throw Object.assign(new Error(response.status >= 500 ? serverMessage : 'وصل رد غير متوقع من الخدمة. حدّث الصفحة وحاول مجددًا.'), { status: response.status }); }
 if (!response.ok) {
 if (result?.code === 'BUS_SETUP_REQUIRED') throw Object.assign(new Error('معلومات وصور الباصات غير متاحة حاليًا. تواصل مع المشرف لتفعيلها.'), { status: response.status, code: result.code });
 if (result?.code === 'NOTIFICATIONS_SETUP_REQUIRED') throw Object.assign(new Error('الإشعارات غير مفعّلة على الخادم بعد. يمكنك متابعة استخدام التطبيق.'), { status: response.status, code: result.code });
 if (result?.code === 'RETURN_PLANNING_SETUP_REQUIRED') throw Object.assign(new Error('التخطيط المسبق غير مفعّل بعد. يمكنك استخدام عودة اليوم.'), { status: response.status, code: result.code });
 if (result?.code === 'RETURN_SETUP_REQUIRED') throw Object.assign(new Error('ميزة العودة ومواعيد الجامعات غير جاهزة بعد. يحتاج المشرف تطبيق الترحيل الجديد.'), { status: response.status, code: result.code });
 if (result?.code === 'FINANCIAL_SETUP_REQUIRED') throw Object.assign(new Error('العمليات المالية غير مفعّلة بعد. يلزم إكمال إعدادها قبل الاستخدام.'), { status: response.status, code: result.code });
 const fallback = response.status === 401 ? 'انتهت الجلسة. سجّل الدخول مجددًا.' : response.status === 403 ? 'ليس لديك صلاحية لإجراء هذه العملية.' : serverMessage;
 throw Object.assign(new Error(response.status < 500 && typeof result?.error === 'string' ? result.error : fallback), { status: response.status });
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
