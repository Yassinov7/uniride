'use client';
import { useEffect, useRef, useState } from 'react';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { Bus, Clock, Share2 } from 'lucide-react';
import toast from 'react-hot-toast';
import dayjs from 'dayjs';
import 'dayjs/locale/ar';
import { useLoadingStore } from '@/store/loadingStore';

dayjs.locale('ar');

export default function CreateReturnRidePage() {
    const [date, setDate] = useState('');
    const dateRef = useRef(date); dateRef.current = date;
    const [students, setStudents] = useState([]);
    const [selected, setSelected] = useState([]);
    const [buses, setBuses] = useState([]);
    const [busId, setBusId] = useState('');
    const [time, setTime] = useState('13:30');
    const { isLoading, setLoading } = useLoadingStore();

    // تعيين تاريخ اليوم تلقائيًا
    useEffect(() => {
        const today = dayjs().format('YYYY-MM-DD');
        setDate(today);
    }, []);

    const fetchBuses = async () => {
        try {
            const { data } = await apiData('admin-available-buses', { date, type: 'return' });
            if (dateRef.current === date) setBuses(data);
        } catch (error) { toast.error(error.message); }
    };
    useEffect(() => { if (date) { setBusId(''); fetchBuses(); } }, [date]);

    // جلب الطلاب بمجرد تعيين التاريخ
    useEffect(() => {
        if (date) fetchCandidates();
    }, [date]);

    const fetchCandidates = async () => {
        setStudents([]); setSelected([]);
        try {
            const { data } = await apiData('admin-return-candidates', { date });
            if (dateRef.current === date) setStudents(data);
        } catch (error) { toast.error(error.message); }
    };

    const toggleStudent = (student_id) => {
        setSelected((prev) =>
            prev.includes(student_id)
                ? prev.filter((id) => id !== student_id)
                : [...prev, student_id]
        );
    };

    const handleCreateReturnRide = async () => {
        if (!date || !busId || !time || selected.length === 0) {
            toast.error('❌ يرجى تعبئة جميع الحقول واختيار الطلاب');
            return;
        }

        setLoading(true);
        try {
            await mutate('create-return', { date, time, bus_id: busId, students: selected });
            toast.success('✅ تم إنشاء رحلة العودة بنجاح');
            setSelected([]);
            await fetchCandidates();
            await fetchBuses();
        } catch (err) {
            console.error(err);
            toast.error(err.message || 'تعذر إنشاء الرحلة');
        } finally {
            setLoading(false); // ← مهم
        }
    };


    return (
        <div className="max-w-5xl mx-auto mb-60 p-4 space-y-6 text-right" dir="rtl">
            <h1 className="text-xl font-bold text-blue-600 flex items-center gap-2">
                <Share2 size={22} /> توزيع طلاب رحلة العودة - {dayjs(date).format('dddd - YYYY/MM/DD')}
            </h1>

            <div className="grid sm:grid-cols-3 gap-4">
                <div>
                    <label className="text-blue-700 font-semibold flex items-center gap-1"><Bus size={16} /> الباص</label>
                    <select
                        className="w-full border rounded p-2"
                        value={busId}
                        onChange={(e) => setBusId(e.target.value)}
                    >
                        <option value="">اختر باص</option>
                        {buses.map((b) => (
                            <option
                                key={b.id}
                                value={b.isUnavailable ? '' : b.id}
                                disabled={b.isUnavailable}
                                className={b.isUnavailable ? 'line-through text-gray-400' : ''}
                            >
                                {b.name} {b.isUnavailable ? ' (غير متاح)' : ''}
                            </option>
                        ))}
                    </select>

                </div>
                <div>
                    <label className="text-blue-700 font-semibold flex items-center gap-1"><Clock size={16} /> الساعة</label>
                    <input
                        type="time"
                        value={time}
                        onChange={(e) => setTime(e.target.value)}
                        className="w-full border rounded p-2"
                    />
                </div>
            </div>

            {students.length > 0 ? (
                <div className="overflow-x-auto border rounded mt-4">
                    <table className="min-w-full text-sm text-right">
                        <thead className="bg-blue-100 text-blue-800">
                            <tr>
                                <th className="p-2">الطالب</th>
                                <th className="p-2 hidden sm:table-cell">الجامعة</th>
                                <th className="p-2 hidden sm:table-cell">المنطقة</th>
                                <th className="p-2 hidden sm:table-cell">الجنس</th>
                                <th className="p-2">اختيار</th>
                            </tr>
                        </thead>
                        <tbody>
                            {students.map((s) => (
                                <tr key={s.student_id} className="border-b hover:bg-blue-50">
                                    <td className="p-2 font-medium">{s.profiles.full_name}</td>
                                    <td className="p-2 hidden sm:table-cell">{s.profiles.universities?.name}</td>
                                    <td className="p-2 hidden sm:table-cell">{s.profiles.locations?.name}</td>
                                    <td className="p-2 hidden sm:table-cell">{s.profiles.gender === 'male' ? 'ذكر' : 'أنثى'}</td>
                                    <td className="p-2">
                                        <input
                                            type="checkbox"
                                            checked={selected.includes(s.student_id)}
                                            onChange={() => toggleStudent(s.student_id)}
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <p className="text-center text-gray-600 mt-6">لا يوجد طلاب لإنشاء رحلة عودة اليوم</p>
            )}

            {students.length > 0 && (
                <button
                    onClick={handleCreateReturnRide}
                    disabled={isLoading}
                    className="w-full sm:w-auto mt-6 bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700"
                >
                    {isLoading ? 'جاري الإنشاء...' : 'إنشاء رحلة العودة'}
                </button>
            )}
        </div>
    );
}
