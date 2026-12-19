import { create } from 'zustand';
import { apiData } from '@/lib/api';
import toast from 'react-hot-toast';
export const useProfileStore = create(set => ({
    universities: [], locations: [], loading: false,
    fetchOptions: async () => {
        set({ loading: true });
        try {
            const { universities, locations } = await apiData('options');
            set({ universities, locations });
        } catch (error) { toast.error(error.message); }
        finally { set({ loading: false }); }
    },
}));
