export async function notesRpc(db, action, payload) {
    const { data, error } = await db.rpc('uniride_note_entries_v13', { p_action: action, p_payload: payload });
    if (error) {
        if (['PGRST202','42883'].includes(error.code)) throw Object.assign(new Error('يلزم تطبيق ترحيل الملاحظات المنفصلة v13 أولًا.'), { status: 503, expose: true, code: 'NOTES_SETUP_REQUIRED' });
        if (error.code === 'P0001') throw Object.assign(new Error(error.message), { status: 409 });
        throw error;
    }
    return { data };
}
