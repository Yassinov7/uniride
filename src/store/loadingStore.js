import { create } from 'zustand';

export const useLoadingStore = create(set => {
    let timer;
    return {
        isLoading: false, slow: false,
        setLoading: value => {
            clearTimeout(timer);
            set({ isLoading: value, slow: false });
            // A slow operation is not a completed or cancelled operation.
            if (value) timer = setTimeout(() => set({ slow: true }), 15000);
        },
    };
});
