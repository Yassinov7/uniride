export async function dailyBookingRpc(db, name, args) {
    const { data, error } = await db.rpc(name,args);
    if (error) {
        if (['PGRST202','PGRST205','42P01','42883'].includes(error.code)) throw Object.assign(new Error('يلزم تطبيق ترحيل الحجز اليومي v15 قبل استخدام هذه العملية.'), { status: 503, code: 'DAILY_BOOKING_SETUP_REQUIRED' });
        if (['P0001','23505','23514','23502','22P02','22007','22008'].includes(error.code)) throw Object.assign(new Error(error.code === 'P0001' ? error.message : 'تعارض أو بيانات حجز غير صالحة. حدّث القائمة وراجع الأيام.'), { status: 409 });
        throw error;
    }
    return { data };
}
