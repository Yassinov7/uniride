import { fetchApi } from './api-response.mjs';
import { supabase } from './supabase';
import { createMutationRunner } from './mutation-runner.mjs';

export const mutate = createMutationRunner({
    getSession: () => supabase.auth.getSession(),
    send: ({ action, payload, key, token }) => fetchApi('/api/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, payload, key }),
    }),
});

export async function mutationResult(action, payload) {
    try { return { data: await mutate(action, payload), error: null }; }
    catch (error) { return { data: null, error }; }
}
