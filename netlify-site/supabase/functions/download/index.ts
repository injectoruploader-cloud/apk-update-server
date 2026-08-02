// supabase/functions/download/index.ts
//
// Replaces download.php. Deploy with:
//   supabase functions deploy download --no-verify-jwt
//
// Netlify's netlify.toml proxies /download.php -> this function.
//
// Behavior vs. the PHP version:
// - The PHP version streamed bytes itself and counted a download as
//   "completed" once it had actually sent the whole file.
// - This function instead issues a 302 redirect to a short-lived signed
//   Supabase Storage URL; the actual bytes are then served directly by
//   Supabase Storage (which honors the client's Range header for resume,
//   same as before). Because the edge function itself never sees how many
//   bytes were actually transferred, the download counter here increments
//   as soon as a *non-Range* (i.e. fresh, not resumed) request is issued,
//   which is a close approximation of the original "completed" logic.

import { createClient } from "jsr:@supabase/supabase-js@2";

Deno.serve(async (req) => {
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  const url = new URL(req.url);

  // ---- Rate limiting (reuses the same table as update-api) ----
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const { data: rateLimitSetting } = await supabase
    .from("settings")
    .select("setting_value")
    .eq("setting_key", "rate_limit_per_minute")
    .maybeSingle();
  const limitPerMinute = Math.max(parseInt(rateLimitSetting?.setting_value ?? "30", 10), 60);

  const rlKey = `download:${ip}`;
  const now = new Date();
  const { data: rl } = await supabase.from("rate_limits").select("*").eq("rl_key", rlKey).maybeSingle();
  if (rl) {
    const windowAge = (now.getTime() - new Date(rl.window_start).getTime()) / 1000;
    if (windowAge < 60) {
      if (rl.request_count >= limitPerMinute) {
        return new Response("Rate limit exceeded.", { status: 429 });
      }
      await supabase.from("rate_limits").update({ request_count: rl.request_count + 1 }).eq("rl_key", rlKey);
    } else {
      await supabase.from("rate_limits").update({ request_count: 1, window_start: now.toISOString() }).eq("rl_key", rlKey);
    }
  } else {
    await supabase.from("rate_limits").insert({ rl_key: rlKey, window_start: now.toISOString(), request_count: 1 });
  }

  // ---- Maintenance mode ----
  const { data: maintSetting } = await supabase
    .from("settings")
    .select("setting_value")
    .eq("setting_key", "maintenance_mode")
    .maybeSingle();
  if (maintSetting?.setting_value === "1") {
    const { data: msgSetting } = await supabase
      .from("settings")
      .select("setting_value")
      .eq("setting_key", "maintenance_message")
      .maybeSingle();
    return new Response(msgSetting?.setting_value ?? "Server under maintenance.", { status: 503 });
  }

  // ---- Validate id ----
  const id = parseInt(url.searchParams.get("id") ?? "0", 10);
  if (!id || id <= 0) {
    return new Response("Missing or invalid id.", { status: 400 });
  }

  const { data: row } = await supabase
    .from("updates")
    .select("*")
    .eq("id", id)
    .eq("published", true)
    .eq("active", true)
    .maybeSingle();

  if (!row) {
    return new Response("Version not found.", { status: 404 });
  }

  // ---- Signed URL from private storage (service role bypasses RLS) ----
  const { data: signed, error: signError } = await supabase.storage
    .from("apks")
    .createSignedUrl(row.apk_file, 300, {
      download: `update-${row.version_name}.apk`,
    });

  if (signError || !signed) {
    return new Response("File missing on server.", { status: 404 });
  }

  // ---- Logging + counters ----
  const isRange = !!req.headers.get("range");
  try {
    await supabase.from("download_logs").insert({
      update_id: id,
      ip_address: ip,
      user_agent: (req.headers.get("user-agent") ?? "").substring(0, 250),
      bytes_sent: 0, // not observable from a redirect-based download
      completed: !isRange,
    });
    if (!isRange) {
      await supabase.from("updates").update({ downloads: row.downloads + 1 }).eq("id", id);
    }
  } catch {
    // logging failures should never break the download itself
  }

  return new Response(null, {
    status: 302,
    headers: { Location: signed.signedUrl },
  });
});
