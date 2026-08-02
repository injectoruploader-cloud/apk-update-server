// supabase/functions/update-api/index.ts
//
// Replaces api/update.php. Deploy with:
//   supabase functions deploy update-api --no-verify-jwt
//
// Netlify's netlify.toml proxies /api/update.php -> this function, so the
// AndLua client can keep calling the exact same path it always did.
//
// Required Edge Function secrets (supabase secrets set ...):
//   PUBLIC_SITE_URL   e.g. https://your-app.netlify.app  (used to build the
//                     "download" field in the JSON response)
//
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are auto-injected by Supabase.

import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-token",
};

function humanSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let b = bytes;
  while (b >= 1024 && i < units.length - 1) {
    b /= 1024;
    i++;
  }
  return `${b.toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  const url = new URL(req.url);
  const jsonHeaders = { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" };

  // ---- Rate limiting (fixed 60s window per IP, mirrors the PHP limiter) ----
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const { data: rateLimitSetting } = await supabase
    .from("settings")
    .select("setting_value")
    .eq("setting_key", "rate_limit_per_minute")
    .maybeSingle();
  const limitPerMinute = parseInt(rateLimitSetting?.setting_value ?? "30", 10);

  const rlKey = `api_update:${ip}`;
  const now = new Date();
  const { data: rl } = await supabase.from("rate_limits").select("*").eq("rl_key", rlKey).maybeSingle();

  if (rl) {
    const windowAge = (now.getTime() - new Date(rl.window_start).getTime()) / 1000;
    if (windowAge < 60) {
      if (rl.request_count >= limitPerMinute) {
        return new Response(
          JSON.stringify({ success: false, error: "Rate limit exceeded. Try again later." }),
          { status: 429, headers: jsonHeaders }
        );
      }
      await supabase.from("rate_limits").update({ request_count: rl.request_count + 1 }).eq("rl_key", rlKey);
    } else {
      await supabase.from("rate_limits").update({ request_count: 1, window_start: now.toISOString() }).eq("rl_key", rlKey);
    }
  } else {
    await supabase.from("rate_limits").insert({ rl_key: rlKey, window_start: now.toISOString(), request_count: 1 });
  }

  // ---- Optional API token ----
  const { data: tokenSetting } = await supabase
    .from("settings")
    .select("setting_value")
    .eq("setting_key", "api_token")
    .maybeSingle();
  const configuredToken = tokenSetting?.setting_value ?? "";
  if (configuredToken) {
    const sentToken = url.searchParams.get("token") ?? req.headers.get("x-api-token") ?? "";
    if (sentToken !== configuredToken) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid or missing API token." }),
        { status: 401, headers: jsonHeaders }
      );
    }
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
    return new Response(
      JSON.stringify({ success: false, maintenance: true, message: msgSetting?.setting_value ?? "Server under maintenance." }),
      { headers: jsonHeaders }
    );
  }

  // ---- Inputs ----
  const currentVersionCode = parseInt(url.searchParams.get("version_code") ?? "0", 10) || 0;
  let channel = url.searchParams.get("channel");
  if (!channel) {
    const { data: chSetting } = await supabase
      .from("settings")
      .select("setting_value")
      .eq("setting_key", "active_channel_default")
      .maybeSingle();
    channel = chSetting?.setting_value ?? "stable";
  }
  if (channel !== "stable" && channel !== "beta") channel = "stable";

  // ---- Latest published+active row for the requested channel ----
  const { data: latest } = await supabase
    .from("updates")
    .select("*")
    .eq("published", true)
    .eq("active", true)
    .eq("channel", channel)
    .order("version_code", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!latest) {
    return new Response(
      JSON.stringify({ success: false, error: "No published version available." }),
      { headers: jsonHeaders }
    );
  }

  const hasUpdate = currentVersionCode < latest.version_code;
  const forceUpdate = hasUpdate && (latest.force_update === true || currentVersionCode < latest.minimum_version);
  const notes = (latest.release_notes ?? "").split("\n").map((s: string) => s.trim()).filter(Boolean);

  const siteUrl = Deno.env.get("PUBLIC_SITE_URL") ?? `${url.protocol}//${url.host}`;
  const downloadUrl = `${siteUrl}/download.php?id=${latest.id}`;

  return new Response(
    JSON.stringify({
      success: true,
      update_available: hasUpdate,
      latest_version: latest.version_name,
      version_code: latest.version_code,
      force_update: forceUpdate,
      apk_size: humanSize(latest.apk_size),
      apk_size_bytes: latest.apk_size,
      sha256: latest.sha256,
      package_name: latest.package_name,
      channel: latest.channel,
      download: downloadUrl,
      mirror: latest.mirror_url ?? null,
      release_notes: notes,
    }),
    { headers: jsonHeaders }
  );
});
