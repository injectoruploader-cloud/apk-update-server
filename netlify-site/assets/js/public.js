/**
 * assets/js/public.js — renders index.html, replaces index.php's logic.
 * Reads only come from RLS-public rows (published+active updates,
 * public_settings view), so the anon key is safe to use here.
 */
(async function () {
  const contentEl = document.getElementById("content");

  // site name (from the public_settings view — see supabase/schema.sql)
  const { data: settingsRows } = await sb
    .from("public_settings")
    .select("setting_key,setting_value")
    .in("setting_key", ["site_name"]);
  const siteName =
    settingsRows?.find((r) => r.setting_key === "site_name")?.setting_value ||
    "APK Update Server";
  document.getElementById("pageTitle").textContent = siteName;
  document.getElementById("siteBrand").textContent = `📦 ${siteName}`;

  // latest published + active version (public RLS policy allows this)
  const { data: latest } = await sb
    .from("updates")
    .select("*")
    .eq("published", true)
    .eq("active", true)
    .order("version_code", { ascending: false })
    .limit(1)
    .maybeSingle();

  let releaseCard;
  if (latest) {
    const notes = (latest.release_notes || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const notesHtml = notes.length
      ? `<ul>${notes.map((n) => `<li>${escapeHtml(n)}</li>`).join("")}</ul>`
      : "";
    releaseCard = `
      <div class="card shadow-sm mb-4">
        <div class="card-body">
          <h4>Latest Release: ${escapeHtml(latest.version_name)}</h4>
          <p class="text-muted">Version code ${latest.version_code} · ${humanSize(latest.apk_size)}</p>
          ${notesHtml}
          <a href="/download.php?id=${latest.id}" class="btn btn-primary">Download APK</a>
        </div>
      </div>`;
  } else {
    releaseCard = `<div class="alert alert-info">No version has been published yet.</div>`;
  }

  contentEl.innerHTML = `
    ${releaseCard}
    <div class="card shadow-sm">
      <div class="card-body">
        <h5>REST API</h5>
        <p class="text-muted">Point your AndLua app at this endpoint instead of Pastebin:</p>
        <pre class="bg-dark text-light p-3 rounded small">GET /api/update.php?version_code=CURRENT&amp;channel=stable</pre>
        <p class="text-muted small mb-0">If an API token is configured in Admin &rarr; Settings, add <code>&amp;token=YOUR_TOKEN</code>.</p>
      </div>
    </div>`;

  function escapeHtml(s) {
    const d = document.createElement("div");
    d.textContent = s;
    return d.innerHTML;
  }
})();
