'use client';
import { latinDigits, clock12 } from '@/lib/ui-format.mjs';
import TimePicker from '@/components/ui/TimePicker';

import BusName from '@/components/BusName';
import DailyGoExport from '@/components/DailyGoExport';
import { rideStudentHeaders, rideStudentRows } from '@/lib/daily-ride-export.mjs';
import ModernSelect from '@/components/ui/ModernSelect';

import { useEffect, useRef, useState } from 'react';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import dayjs from 'dayjs';
import toast from 'react-hot-toast';
import 'dayjs/locale/ar';
import {
    Download, CalendarDays, Route, ListTree, X, PlusSquare, UserPlus, Plus,
    Clock10Icon, BusFront, Users, User, Trash2, Repeat, XCircle, MoveRight,
    Edit, Save, X as CloseIcon, Pencil
} from 'lucide-react';
import { useLoadingStore } from '@/store/loadingStore';
import { useManageRideStore } from '@/store/useManageRides';
import { useAdminPublicStore } from '@/store/adminPublicStore';
import Swal from 'sweetalert2';
import ManageRideFilters from '@/components/ManageRideFilters';
import RideDetailsModal from '@/components/RideDetailsModal';
import { AlertCircle, RefreshCw } from 'lucide-react';

dayjs.locale('ar');

export default function RidesManagement() {

    const {
        date,
        routeType,
        setDate,
        setRouteType,
        fetchRides,
        rides, isLoading: ridesLoading, error: ridesError
    } = useManageRideStore();

    const { buses, fetchBuses } = useAdminPublicStore();

    const [selectedRide, setSelectedRide] = useState(null);
    const [studentToMove, setStudentToMove] = useState(null);
    const [availableRides, setAvailableRides] = useState([]);
    const [showAddModal, setShowAddModal] = useState(false);
    const [availableStudents, setAvailableStudents] = useState([]);
    const [studentsLoading, setStudentsLoading] = useState(false);
    const [studentsError, setStudentsError] = useState('');
    const studentsRequest = useRef(0);
    const [editingRide, setEditingRide] = useState(null);
    const [editForm, setEditForm] = useState({ time: '', bus_id: '' });
    const { setLoading } = useLoadingStore();

    useEffect(() => {
        fetchBuses();
    }, [fetchBuses]);

    useEffect(() => {
        studentsRequest.current += 1;
        setSelectedRide(null);
        setStudentToMove(null);
        setShowAddModal(false);
        setEditingRide(null);
        fetchRides();
    }, [date, routeType, fetchRides]);

    const refreshRides = async () => {
        const ok = await fetchRides();
        if (ok) toast.success('تم تحديث الرحلات', { id: 'manage-rides-refresh' });
        else toast.error('تعذّر تحديث الرحلات. حاول مجددًا.', { id: 'manage-rides-refresh' });
    };

    const filteredRides = rides.filter(
        (ride) => ride.date === date && ride.route_type === routeType
    );

    const handleRemoveStudent = async (student) => {
        let managed;
        try { const context=await apiData('admin-booking-day-context',{student:student.student_id,date:selectedRide.date}); managed=context.data.length>0; }
        catch(error){toast.error(error.message);return;}
        const result = await Swal.fire({
            title: 'تأكيد الإزالة',
            text: managed ? 'إزالة من التوزيع فقط؛ يبقى الحجز ورصيده محفوظين. للإلغاء والاسترداد افتح طلبات الحجز وراجع معاينة الإلغاء.' : `هل تريد إزالة ${student.profiles?.full_name} من الرحلة؟`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'نعم، احذف',
            cancelButtonText: 'إلغاء',
            input: !managed && selectedRide.route_type === 'go' ? 'checkbox' : undefined,
            inputPlaceholder: 'استرجاع الرصيد تلقائيًا للطالب',
        });

        if (!result.isConfirmed) return;
        setLoading(true);

        const shouldRefund = selectedRide.route_type === 'go' && result.value === 1;

        try {
            await toast.promise(mutate('remove-student', { ride_id: selectedRide.id, student_id: student.student_id, refund: shouldRefund }), { loading: 'جارٍ تنفيذ العملية…', success: 'تمت إزالة الطالب', error: error => error.message || 'تعذّر إتمام العملية. حاول مجددًا.' }, { id: 'manage-ride-action', duration: 4000 });

            fetchRides();
            setSelectedRide(null);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const fetchAddableStudents = async () => {
        if (!selectedRide) return;
        const request = ++studentsRequest.current;

        setAvailableStudents([]);
        setStudentsLoading(true);
        setStudentsError('');
        const existingIds = selectedRide.ride_students.map(s => s.student_id);

        const getUniqueStudents = (data) => {
            const map = new Map();
            for (const s of data || []) {
                if (!map.has(s.student_id)) {
                    map.set(s.student_id, s);
                }
            }
            return Array.from(map.values()).filter(s => !existingIds.includes(s.student_id));
        };

        try {
            const { data } = await apiData(selectedRide.route_type === 'go' ? 'admin-go-candidates' : 'admin-return-candidates', { date: selectedRide.date });
            if (request === studentsRequest.current) setAvailableStudents(getUniqueStudents(data));
        } catch (error) { if (request === studentsRequest.current) setStudentsError(error.message); }
        finally { if (request === studentsRequest.current) setStudentsLoading(false); }
    };

    const fetchAvailableRides = async () => {
        setAvailableRides(rides.filter(ride => ride.id !== selectedRide.id));
    };

    const handleTransferStudent = async (toRideId) => {
        setLoading(true);
        try {
            await toast.promise(mutate('transfer-student', { ride_id: selectedRide.id, student_id: studentToMove.student_id, to_ride_id: toRideId }), { loading: 'جارٍ تنفيذ العملية…', success: 'تم نقل الطالب', error: error => error.message || 'تعذّر إتمام العملية. حاول مجددًا.' }, { id: 'manage-ride-action', duration: 4000 });
            await fetchRides();
            setSelectedRide(null); setStudentToMove(null);
        } catch (error) { console.error(error); }
        finally { setLoading(false); }
    };

    const handleAddStudentToRide = async (studentId, shouldCharge = false) => {
        setLoading(true);
        try {
            await toast.promise(mutate('add-student', { ride_id: selectedRide.id, student_id: studentId, charge: selectedRide.route_type === 'go' && shouldCharge }), { loading: 'جارٍ تنفيذ العملية…', success: 'تمت إضافة الطالب', error: error => error.message || 'تعذّر إتمام العملية. حاول مجددًا.' }, { id: 'manage-ride-action', duration: 4000 });

            fetchRides();
            setShowAddModal(false);
            setSelectedRide(null);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const exportExcel = async (ride) => {
        const XLSX = await import('xlsx');
        const rideInfoRow = [
            `نوع الرحلة: ${ride.route_type === 'go' ? 'ذهاب' : 'عودة'}`,
            `التاريخ: ${ride.date}`,
            `الساعة: ${clock12(ride.time)}`,
            `اسم الباص: ${ride.buses?.name || ''}`
        ];

        const sheetData = [
            rideInfoRow,
            [],
            [...rideStudentHeaders],
            ...rideStudentRows(ride)
        ];

        const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
        worksheet['!cols'] = [{wch:22},{wch:36},{wch:28},{wch:32}];
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'الرحلة');
        XLSX.writeFile(workbook, `ride-${ride.route_type}-${ride.date}.xlsx`);
    };

    const exportRide = async ride => {
        const notification = toast.loading('جارٍ تجهيز ملف الرحلة…');
        try {
            await exportExcel(ride);
            toast.success('تم تجهيز ملف الرحلة', { id: notification });
        } catch {
            toast.error('تعذّر تصدير الملف. حاول مجددًا.', { id: notification });
        }
    };

    // Delete ride function
    const handleDeleteRide = async (ride) => {
        // Check if ride has students
        if (ride.ride_students.length > 0) {
            toast.error('❌ لا يمكن حذف الرحلة لأنها تحتوي على طلاب');
            return;
        }

        const result = await Swal.fire({
            title: 'تأكيد الحذف',
            text: 'هل أنت متأكد من حذف هذه الرحلة؟',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'نعم، احذف',
            cancelButtonText: 'إلغاء'
        });

        if (!result.isConfirmed) return;

        setLoading(true);
        try {
            await toast.promise(mutate('delete-ride', { ride_id: ride.id }), { loading: 'جارٍ تنفيذ العملية…', success: 'تم حذف الرحلة', error: error => error.message || 'تعذّر إتمام العملية. حاول مجددًا.' }, { id: 'manage-ride-action', duration: 4000 });
            await fetchRides();
        } catch (err) {
            console.error('Unexpected error:', err);
        } finally {
            setLoading(false);
        }
    };

    // Start editing ride
    const startEditingRide = (ride) => {
        setEditingRide(ride);
        setEditForm({
            time: ride.time,
            bus_id: ride.bus_id
        });
    };

    // Save edited ride
    const saveEditedRide = async () => {
        if (!editForm.time || !editForm.bus_id) {
            toast.error('❌ يرجى تعبئة جميع الحقول');
            return;
        }

        setLoading(true);
        try {
            await toast.promise(mutate('update-ride', { ride_id: editingRide.id, time: editForm.time, bus_id: editForm.bus_id }), { loading: 'جارٍ تنفيذ العملية…', success: 'تم حفظ تعديلات الرحلة', error: error => error.message || 'تعذّر إتمام العملية. حاول مجددًا.' }, { id: 'manage-ride-action', duration: 4000 });

            setEditingRide(null);
            fetchRides();
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="max-w-5xl mx-auto mb-60 p-4 space-y-6 text-right" dir="rtl">
            <header className="flex items-center gap-3">
                <div className="rounded-2xl bg-blue-600 p-3 text-white"><ListTree size={24} /></div>
                <div><h1 className="text-xl font-bold text-slate-900">إدارة الرحلات</h1><p className="mt-1 text-sm text-slate-500">تابع الرحلات والطلاب حسب اليوم والاتجاه</p></div>
            </header>
            <ManageRideFilters date={date} routeType={routeType} setDate={setDate} setRouteType={setRouteType} loading={ridesLoading} onRefresh={refreshRides} />
            <DailyGoExport date={date} />
            <section aria-label="نتائج الرحلات" aria-busy={ridesLoading} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-semibold text-slate-800">رحلات {routeType === 'go' ? 'الذهاب' : 'العودة'}</h2>
                    <span role="status" className="text-sm text-slate-500">{ridesLoading ? 'جارٍ تحميل الرحلات…' : ridesError ? 'تعذّر تحميل النتائج' : filteredRides.length + ' رحلة · ' + filteredRides.reduce((sum, ride) => sum + ride.ride_students.length, 0) + ' طالب'}</span>
                </div>
                {ridesLoading ? <div className="grid gap-4 sm:grid-cols-2" aria-hidden="true">{[0,1,2,3].map(i => <div key={i} className="motion-safe:animate-pulse space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><div className="h-5 w-24 rounded bg-slate-200" /><div className="h-8 w-32 rounded bg-slate-100" /><div className="h-4 w-3/4 rounded bg-slate-100" /></div>)}</div>
                : ridesError ? <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-6 text-center"><AlertCircle className="mx-auto mb-3 text-red-500" size={28} /><h3 className="font-semibold text-slate-900">لم نتمكن من تحميل الرحلات</h3><p className="mt-2 text-sm text-slate-600">{ridesError}</p><button type="button" onClick={refreshRides} className="mx-auto mt-4 flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-red-700 shadow-sm"><RefreshCw size={16} />إعادة المحاولة</button></div>
                : !filteredRides.length ? <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-12 text-center"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-blue-500 shadow-sm"><BusFront size={26} /></div><h3 className="font-semibold text-slate-900">لا توجد رحلات لهذا اليوم</h3><p className="mt-2 text-sm text-slate-500">جرّب يومًا آخر أو بدّل اتجاه الرحلة من الفلاتر أعلاه.</p></div>
                : <div className="grid gap-4 sm:grid-cols-2">{filteredRides.map(ride => <article key={ride.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-blue-300 hover:shadow-md">
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{routeType === 'go' ? 'ذهاب' : 'عودة'}</span><div className="flex gap-1"><button type="button" onClick={() => startEditingRide(ride)} aria-label="تعديل الرحلة" title="تعديل الرحلة" className="rounded-lg p-3 text-slate-500 hover:bg-blue-50 hover:text-blue-600"><Pencil size={17} /></button><button type="button" onClick={() => handleDeleteRide(ride)} disabled={ride.ride_students.length > 0} aria-label="حذف الرحلة" title={ride.ride_students.length ? 'يمكن حذف الرحلات الفارغة فقط' : 'حذف الرحلة'} className="rounded-lg p-3 text-red-500 hover:bg-red-50 disabled:cursor-not-allowed disabled:text-slate-300"><Trash2 size={17} /></button></div></div>
                    <button type="button" onClick={() => setSelectedRide(ride)} className="w-full space-y-4 p-5 text-right focus-visible:outline-2 focus-visible:outline-blue-500"><div className="flex items-center justify-between"><span dir="ltr" className="text-2xl font-bold tabular-nums text-slate-900">{clock12(ride.time)}</span><span className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600"><Users size={16} />{ride.ride_students.length} طالب</span></div><div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs"><span className="text-slate-400">{ride.date}</span><span className="font-semibold text-blue-600">عرض الطلاب والتفاصيل ←</span></div></button><div className="flex items-center gap-2 px-5 pb-4 text-sm text-slate-600"><BusFront size={17} /><BusName busId={ride.bus_id || ride.buses?.id} name={ride.buses?.name || 'باص غير محدد'} /></div>
                </article>)}</div>}
            </section>

            {/* Edit Ride Modal */}
            {editingRide && (
                <div className="fixed inset-0 bg-black/30 flex justify-center items-center z-50">
                    <div className="bg-white rounded-xl w-full max-w-md p-6 relative text-right border-2 border-blue-300 shadow-lg">
                        <button
                            className="absolute top-3 left-3 text-gray-400 hover:text-red-500 transition"
                            onClick={() => setEditingRide(null)}
                        >
                            <CloseIcon size={22} />
                        </button>

                        <h2 className="text-xl font-bold text-blue-700 mb-4 flex items-center gap-2">
                            <Edit size={20} /> تعديل الرحلة
                        </h2>

                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">الساعة</label>
                                <TimePicker 
                                    value={editForm.time}
                                    onChange={(e) => setEditForm({ ...editForm, time: e.target.value })}
                                    className="w-full border border-gray-300 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">الباص</label>
                                <ModernSelect
                                    value={editForm.bus_id || ''}
                                    onChange={(e) => setEditForm({ ...editForm, bus_id: e.target.value })}
                                    className="w-full border border-gray-300 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value="">اختر باص</option>
                                    {buses.map((bus) => (
                                        <option key={bus.id} value={bus.id}>
                                            {latinDigits(bus.name)}
                                        </option>
                                    ))}
                                </ModernSelect>
                                {editForm.bus_id && <p className="mt-2 text-xs text-blue-700"><BusName busId={editForm.bus_id} name={buses.find(bus => bus.id === editForm.bus_id)?.name} /></p>}
                            </div>

                            <div className="flex justify-end gap-3 pt-4">
                                <button
                                    onClick={() => setEditingRide(null)}
                                    className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100"
                                >
                                    إلغاء
                                </button>
                                <button
                                    onClick={saveEditedRide}
                                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2"
                                >
                                    <Save size={16} /> حفظ
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {selectedRide && !studentToMove && !showAddModal && (
                <RideDetailsModal
                    key={selectedRide.id}
                    ride={selectedRide}
                    onClose={() => setSelectedRide(null)}
                    onAdd={() => { setShowAddModal(true); fetchAddableStudents(); }}
                    onTransfer={async student => { setStudentToMove(student); await fetchAvailableRides(); }}
                    onRemove={handleRemoveStudent}
                    onExport={exportRide}
                />
            )}

            {studentToMove && (
                <div className="fixed inset-0 bg-black/40 flex justify-center items-center z-50">
                    <div className="bg-white rounded-xl p-6 w-full max-w-md space-y-5 text-right shadow-xl">
                        <h2 className="text-lg font-bold text-blue-700 flex items-center gap-2">
                            <MoveRight size={20} /> اختر الرحلة الجديدة لـ {latinDigits(studentToMove.profiles?.full_name)}
                        </h2>

                        <ul className="space-y-3 max-h-72 overflow-y-auto">
                            {availableRides.length === 0 ? (
                                <p className="text-sm text-gray-500">لا توجد رحلات متاحة لهذا التاريخ</p>
                            ) : (
                                availableRides.map((ride) => (
                                    <li key={ride.id} className="flex justify-between items-center bg-gray-50 border rounded px-3 py-2">
                                        <span className="text-sm font-medium text-gray-800">
                                            {clock12(ride.time)} - <BusName busId={ride.bus_id || ride.buses?.id} name={ride.buses?.name} />
                                        </span>
                                        <button
                                            onClick={() => handleTransferStudent(ride.id)}
                                            className="flex items-center gap-1 bg-green-600 hover:bg-green-700 text-white px-3 py-1 rounded text-sm font-medium transition"
                                        >
                                            <MoveRight size={14} /> نقل إلى هنا
                                        </button>
                                    </li>
                                ))
                            )}
                        </ul>

                        <button
                            onClick={() => setStudentToMove(null)}
                            className="flex items-center gap-1 text-sm text-gray-500 hover:text-red-500 transition"
                        >
                            <XCircle size={16} /> إلغاء
                        </button>
                    </div>
                </div>
            )}

            {showAddModal && (
                <div className="fixed inset-0 bg-black/40 flex justify-center items-center z-50">
                    <div className="bg-white rounded-xl p-6 w-full max-w-md space-y-5 text-right shadow-xl">
                        <h2 className="text-lg font-bold text-blue-700 flex items-center gap-2">
                            <UserPlus size={20} /> اختر الطالب لإضافته
                        </h2>

                        <ul className="space-y-3 max-h-72 overflow-y-auto">
                            {studentsLoading ? <li role="status" className="rounded-xl bg-blue-50 p-4 text-sm text-blue-700">جارٍ تحميل الطلاب المتاحين…</li> : studentsError ? <li role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{studentsError}<button type="button" onClick={fetchAddableStudents} className="mt-2 block underline">إعادة المحاولة</button></li> : availableStudents.length === 0 ? (
                                <p className="text-sm text-gray-500">لا يوجد طلاب متاحين للإضافة</p>
                            ) : (
                                availableStudents.map((student) => (
                                    <li
                                        key={student.student_id}
                                        className="flex justify-between items-center bg-gray-50 border rounded px-3 py-2"
                                    >
                                        <span className="text-sm font-medium text-gray-800">
                                            {latinDigits(student.profiles?.full_name)}
                                            {selectedRide.route_type === 'return' && <span className={`mt-1 block text-xs ${student.ready ? 'text-emerald-700' : 'text-amber-700'}`}>{student.ready ? 'أكد انتهاء دوامه' : 'لم يؤكد انتهاء دوامه — يمكنك إضافته بعد التواصل معه'}</span>}
                                        </span>
                                        <div className="flex gap-2">
                                            <button
                                                onClick={() => handleAddStudentToRide(student.student_id)}
                                                className="flex items-center gap-1 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-sm font-medium transition"
                                            >
                                                <Plus size={14} /> إضافة فقط
                                            </button>
                                            {selectedRide.route_type === 'go' && (<button
                                                onClick={() => handleAddStudentToRide(student.student_id, true)}
                                                className="flex items-center gap-1 bg-orange-500 hover:bg-orange-600 text-white px-3 py-1 rounded text-sm font-medium transition"
                                            >
                                                <Plus size={14} /> إضافة مع خصم
                                            </button>)}
                                        </div>
                                    </li>
                                ))
                            )}
                        </ul>

                        <button
                            onClick={() => setShowAddModal(false)}
                            className="flex items-center gap-1 text-sm text-gray-500 hover:text-red-500 transition"
                        >
                            <XCircle size={16} /> إلغاء
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
