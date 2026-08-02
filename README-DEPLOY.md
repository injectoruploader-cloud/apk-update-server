# APK Update Server — Static HTML + Supabase + Netlify

This is a rewrite of the original PHP+MySQL server as a static site
(deployable on Netlify) backed entirely by **Supabase** (Postgres DB +
Storage + Auth). No Firebase — mixing Firebase and Supabase would mean
managing two auth systems and two configs for no real benefit, since
Supabase alone covers everything the original PHP app did.

UI is intentionally kept as close as possible to the original: same
Bootstrap 5 layout, same cards/tables/badges/buttons, same page names.
**The one unavoidable UI change:** the login field is now an email address
instead of a username, because Supabase Auth is email/password-based.

## 1. Create the Supabase project

1. Go to supabase.com → New project.
2. SQL Editor → paste and run `supabase/schema.sql`. This creates the
   `updates`, `settings`, `download_logs`, `rate_limits` tables, RLS
   policies, and the private `apks` storage bucket.
3. Authentication → Users → **Add user** → create your admin account
   (email + password). This replaces `install.php`'s admin-account step.

## 2. Deploy the Edge Functions

Requires the [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
supabase login
supabase link --project-ref YOUR-PROJECT-REF
supabase secrets set PUBLIC_SITE_URL=https://your-app.netlify.app
supabase functions deploy update-api --no-verify-jwt
supabase functions deploy download --no-verify-jwt
```

`--no-verify-jwt` is required because the AndLua client and public
downloads call these anonymously, the same way `api/update.php` and
`download.php` were public before.

## 3. Fill in your project credentials

Edit **`assets/js/supabase-client.js`**:

```js
const SUPABASE_URL = "https://YOUR-PROJECT-REF.supabase.co";
const SUPABASE_ANON_KEY = "YOUR-ANON-PUBLIC-KEY";
```

Both values are in Supabase Dashboard → Project Settings → API. The anon
key is safe to expose client-side — everything it can do is governed by
the RLS policies in `schema.sql`.

Edit **`netlify.toml`** and replace `YOUR-PROJECT-REF` in all 4 redirect
rules with your actual project ref.

## 4. Deploy to Netlify

Drag-and-drop the whole folder into Netlify, or connect the repo — either
way, no build command is needed, this is a static site (`publish = "."`).

## 5. Point your AndLua app at it

Because of the `netlify.toml` redirects, you can keep
`Online_Update_API.lua` exactly as it was:

```lua
local API_URL = "https://your-app.netlify.app/api/update.php"
```

Downloads (`download.php?id=NN`) work the same way too — no Lua changes
needed at all.

## What's functionally different from the PHP version

- **Chunked upload → resumable upload.** Instead of custom 5MB chunk
  merging in PHP, uploads now go straight to Supabase Storage over the
  TUS resumable-upload protocol (`assets/js/upload.js`). SHA256 is
  computed client-side in streamed 64MB slices before upload (via
  `hash-wasm`), so nothing needs to fit in memory even for a 10GB file.
- **Download counting.** The old `download.php` streamed bytes itself and
  only counted a download once it had actually sent the whole file. The
  edge function version issues a redirect to a short-lived signed Storage
  URL instead (so it never sees the actual transferred bytes) — it
  approximates "completed" as "not a Range/resume request." Good enough
  for stats, not byte-exact.
- **Rate limiting.** Reimplemented as a small Postgres table
  (`rate_limits`) instead of temp files on disk — same fixed-window logic.
- **CSRF protection.** Not applicable anymore: there's no server-rendered
  form to protect. Supabase Auth issues short-lived JWTs and every write
  is gated by RLS policies instead.
- **Admin login field.** Email instead of username (Supabase Auth
  requirement).

## Files you can ignore/delete now

Everything under the original PHP app (`admin/*.php`, `api/`, `includes/`,
`install.php`, `config/`, `sql/`, `.htaccess`) is not used by this version.
