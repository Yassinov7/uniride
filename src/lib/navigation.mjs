export const navigation = {
    admin: [
        { href: '/admin/profile', name: 'ملفي الشخصي', icon: 'users', group: 'مساحتك', description: 'أمان الحساب وتغيير كلمة المرور' },
        { href: '/admin/notes', name: 'مفكرتي', icon: 'create', group: 'مساحتك', description: 'ملاحظات خاصة بالمشرف' },
        { href: '/admin', name: 'الرئيسية', icon: 'home', group: 'مساحتك', description: 'اختصارات العمل اليومي' },
        { href: '/admin/requests', name: 'طلبات الحجز', icon: 'requests', group: 'الرحلات', description: 'مراجعة الطلبات واعتمادها' },
        { href: '/admin/manage', name: 'إدارة الرحلات', icon: 'bus', group: 'الرحلات', description: 'الرحلات والطلاب حسب اليوم' },
        { href: '/admin/rides/creatego', name: 'إنشاء رحلة ذهاب', icon: 'create', group: 'الرحلات', description: 'اختيار الباص وتوزيع الطلاب' },
        { href: '/admin/rides/createreturn', name: 'توزيع العودة', icon: 'bus', group: 'الرحلات', description: 'توزيع الطلاب الجاهزين لعودة اليوم' },
        { href: '/admin/users', name: 'الطلاب', icon: 'users', group: 'البيانات', description: 'بيانات الطلاب والبحث عنها' },
        { href: '/admin/buses', name: 'الباصات', icon: 'bus', group: 'البيانات', description: 'الباصات والسائقون' },
        { href: '/admin/drivers', name: 'ربط السائقين بالباصات', icon: 'bus', group: 'البيانات', description: 'ربط حسابات السائقين بالباصات' },
        { href: '/admin/driver-pay', name: 'أجور ومحافظ السائقين', icon: 'wallet', group: 'المالية', description: 'تحديد الأجرة وصرفها وتسجيل المخالفات' },
        { href: '/admin/locations', name: 'المناطق والأجور', icon: 'location', group: 'البيانات', description: 'مناطق الخدمة وأسعارها' },
        { href: '/admin/universities', name: 'الجامعات', icon: 'university', group: 'البيانات', description: 'إدارة الجامعات وأيام الدوام' },
        { href: '/admin/wallets', name: 'محافظ الطلاب', icon: 'wallet', group: 'المالية', description: 'متابعة الأرصدة' },
        { href: '/admin/wallets/history', name: 'سجل الحركات', icon: 'history', group: 'المالية', description: 'تفاصيل الحركات المالية' },
    ],
    student: [
        { href: '/student', name: 'الرئيسية', icon: 'home', group: 'مساحتك', description: 'كل ما تحتاجه في مكان واحد' },
        { href: '/student/request', name: 'حجز رحلة', icon: 'create', group: 'رحلاتي', description: 'إرسال طلب حجز جديد' },
        { href: '/student/next', name: 'رحلاتي القادمة', icon: 'bus', group: 'رحلاتي', description: 'المواعيد والحجوزات القادمة' },
        { href: '/student/return', name: 'عودة اليوم', icon: 'bus', group: 'رحلاتي', description: 'تأكيد انتهاء الدوام وموعد باص العودة' },
        { href: '/student/history', name: 'سجل الرحلات', icon: 'history', group: 'رحلاتي', description: 'استعراض الرحلات السابقة' },
        { href: '/student/wallet', name: 'محفظتي', icon: 'wallet', group: 'حسابي', description: 'الرصيد الحالي' },
        { href: '/student/wallet/history', name: 'الحركات المالية', icon: 'history', group: 'حسابي', description: 'الدفعات وأجور الرحلات' },
        { href: '/student/wallet/payment', name: 'الدفع الإلكتروني', icon: 'payment', group: 'حسابي', description: 'شحن المحفظة عبر شام كاش' },
        { href: '/student/profile', name: 'الملف الشخصي', icon: 'users', group: 'حسابي', description: 'مراجعة بيانات حسابك' },
    ],
    driver: [
        { href: '/driver', name: 'الرئيسية', icon: 'home', group: 'مساحتك', description: 'ملخص رحلاتك ومحفظتك' },
        { href: '/driver/trips', name: 'رحلاتي', icon: 'bus', group: 'رحلاتي', description: 'متابعة الرحلات وتأكيد إكمالها' },
        { href: '/driver/transactions', name: 'الحركات المالية', icon: 'history', group: 'حسابي', description: 'سجل الأجور والمدفوعات والغرامات' },
        { href: '/driver/notifications', name: 'الإشعارات', icon: 'notifications', group: 'المساعدة', description: 'تحديثات الرحلات والمحفظة' },
        { href: '/driver/wallet', name: 'محفظتي', icon: 'wallet', group: 'حسابي', description: 'الأجور والمدفوعات والمخالفات' },
    ],
};

for (const role of ['admin', 'student']) navigation[role].push(
    { href: `/${role}/guide`, name: 'دليل الاستخدام', icon: 'help', group: 'المساعدة', description: 'خطوات استخدام التطبيق' },
    { href: `/${role}/about`, name: 'عن التطبيق', icon: 'info', group: 'المساعدة', description: 'UniRide وتطوير وصلة' },
);
for (const role of ['admin', 'student']) navigation[role].push(
    { href: `/${role}/notifications`, name: 'الإشعارات', icon: 'notifications', group: 'المساعدة', description: 'تحديثاتك وتفعيل إشعارات الجهاز' },
);
navigation.admin.push({ href: '/admin/settings', name: 'إعدادات الحجز والمواعيد', icon: 'settings', group: 'الإعدادات', description: 'سياسة الخصم والإلغاء والمواعيد والتذكيرات' });
navigation.admin.push({ href: '/admin/private-requests', name: 'طلبات النقل الخاص', icon: 'bus', group: 'الطلبات', description: 'طلبات الفان والتكسي الخاص' });
navigation.student.push({ href: '/student/private-request', name: 'فان أو تكسي خاص', icon: 'bus', group: 'رحلاتي', description: 'طلب مستقل للتنسيق مع المشرف' });

export function activeNavigation(role, pathname) {
    return (navigation[role] || []).filter(item => pathname === item.href || pathname.startsWith(item.href + '/'))
        .sort((a, b) => b.href.length - a.href.length)[0];
}
