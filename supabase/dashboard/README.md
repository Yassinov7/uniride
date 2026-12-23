# Deploy push-dispatch through the dashboard

`push-dispatch.ts` is a generated single-file version of the current function,
including its local worker and notification helpers. It contains no secret values.

1. Open the existing `push-dispatch` function in the intended Supabase project.
2. Open **Code** and replace `index.ts` with the contents of `push-dispatch.ts`.
3. Click **Deploy updates**. Preserve the existing function settings and secrets.

This does not deploy automatically. The normal project configuration uses the
function's `x-push-secret` check and `verify_jwt = false` in `supabase/config.toml`.

After changing source code, regenerate with:

```powershell
node scripts/build-push-dashboard.mjs
```
