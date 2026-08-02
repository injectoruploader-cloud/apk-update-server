/**
 * assets/js/settings.js — replaces admin/settings.php's GET render + POST
 * handlers (save / regen_token). Settings live as key/value rows in the
 * "settings" table (RLS: authenticated-only, see supabase/schema.sql).
 */
(async function () {
  const user = await requireLogin("settings.html");
  if (!user) return;
  consumeFlash();

  const KEYS = [
    "site_name",
    "maintenance_mode",
    "maintenance_message",
    "rate_limit_per_minute",
    "active_channel_default",
    "api_token",
  ];

  async function getSetting(key, fallback) {
    const { data } = await sb.from("settings").select("setting_value").eq("setting_key", key).maybeSingle();
    return data?.setting_value ?? fallback;
  }

  async function setSetting(key, value) {
    await sb.from("settings").upsert({ setting_key: key, setting_value: value });
  }

  async function loadForm() {
    document.getElementById("site_name").value = await getSetting("site_name", "APK Update Server");
    document.getElementById("maintenance_mode").checked = (await getSetting("maintenance_mode", "0")) === "1";
    document.getElementById("maintenance_message").value = await getSetting("maintenance_message", "");
    document.getElementById("rate_limit_per_minute").value = await getSetting("rate_limit_per_minute", "30");
    document.getElementById("active_channel_default").value = await getSetting("active_channel_default", "stable");

    const token = await getSetting("api_token", "");
    document.getElementById("apiTokenDisplay").value = token || "(no token set — API is public)";
  }

  document.getElementById("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    await setSetting("site_name", document.getElementById("site_name").value.trim() || "APK Update Server");
    await setSetting("maintenance_mode", document.getElementById("maintenance_mode").checked ? "1" : "0");
    await setSetting("maintenance_message", document.getElementById("maintenance_message").value.trim());
    await setSetting(
      "rate_limit_per_minute",
      String(Math.max(1, parseInt(document.getElementById("rate_limit_per_minute").value, 10) || 30))
    );
    const channel = document.getElementById("active_channel_default").value;
    await setSetting("active_channel_default", ["stable", "beta"].includes(channel) ? channel : "stable");

    showFlash("success", "Settings saved.");
    loadForm();
  });

  document.getElementById("regenTokenBtn").addEventListener("click", async () => {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    await setSetting("api_token", token);
    showFlash("success", "New API token generated.");
    loadForm();
  });

  loadForm();
})();
