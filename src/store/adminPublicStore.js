import { create } from 'zustand';
import { apiData } from '@/lib/api';
import toast from 'react-hot-toast';
// Reference lists are loaded on demand. Student PII is not persisted.
let inFlight;
export const useAdminPublicStore = create((set) => {
    const load = async () => {
        if (inFlight) return inFlight;
        set({ loading: true });
        inFlight = apiData('options').then(result => set({ ...result, loading: false }))
            .catch(error => { set({ loading: false }); toast.error(error.message); })
            .finally(() => { inFlight = null; });
        return inFlight;
    };
    return { buses: [], locations: [], universities: [], loading: false, fetchBuses: load, fetchLocations: load, fetchUniversities: load };
});
