import { create } from 'zustand';
import dayjs from 'dayjs';
import { apiData } from '@/lib/api';
let requestNumber = 0;
export const useManageRideStore = create((set, get) => ({
    date: dayjs().format('YYYY-MM-DD'), routeType: 'go', rides: [], isLoading: false, error: '',
    setDate: date => { if (date && date !== get().date) set({ date, rides: [], error: '', isLoading: true }); },
    setRouteType: routeType => { if (routeType !== get().routeType) set({ routeType, rides: [], error: '', isLoading: true }); },
    fetchRides: async () => {
        const id = ++requestNumber;
        const { date, routeType } = get();
        if (!date) return;
        set({ isLoading: true, error: '' });
        try {
            const result = await apiData('admin-rides', { date, type: routeType });
            if (id === requestNumber && get().date === date && get().routeType === routeType) set({ rides: result.data, isLoading: false });
            return id === requestNumber;
        } catch (error) {
            if (id === requestNumber) set({ rides: [], isLoading: false, error: error.message });
            return false;
        }
    },
}));
