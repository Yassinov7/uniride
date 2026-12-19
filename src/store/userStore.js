import { create } from 'zustand';
export const useUserStore = create(set => ({
    user: null, status: 'checking', sessionError: '', sessionRevision: 0,
    setUser: user => set({ user }),
    clearUser: () => set({ user: null, status: 'anonymous', sessionError: '' }),
    retrySession: () => set(state => ({ sessionRevision: state.sessionRevision + 1 })),
}));
