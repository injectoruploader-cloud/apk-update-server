/**
 * assets/js/dashboard.js — replaces admin/index.php's queries.
 */
(async function () {
  const user = await requireLogin("index.html");
  if (!user) return;

  const { data: latest } = await sb
    .from("updates")
    .select("*")
    .eq("published", true)
    .eq("active", true)
    .order("version_code", { ascending: false })
    .limit(1)
    .maybeSingle();

  document.getElementById("statLatestName").textContent = latest ? latest.version_name : "—";
  document.getElementById("statLatestCode").textContent = `code ${latest ? latest.version_code : 0}`;

  const { data: allUpdates } = await sb.from("updates").select("downloads,apk_size");
  const totalDownloads = (allUpdates || []).reduce((sum, r) => sum + (r.downloads || 0), 0);
  const totalStorage = (allUpdates || []).reduce((sum, r) => sum + (r.apk_size || 0), 0);
  document.getElementById("statDownloads").textContent = totalDownloads.toLocaleString();
  document.getElementById("statVersions").textContent = (allUpdates || []).length;
  document.getElementById("statStorage").textContent = humanSize(totalStorage);

  const { data: history } = await sb
    .from("updates")
    .select("id,version_name,version_code,published,active,downloads,created_at")
    .order("created_at", { ascending: false })
    .limit(10);

  const body = document.getElementById("historyBody");
  if (!history || !history.length) {
    body.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-4">No versions uploaded yet.</td></tr>`;
    return;
  }

  body.innerHTML = history
    .map((h) => {
      let badge;
      if (!h.active) badge = `<span class="badge bg-secondary">Rolled back</span>`;
      else if (h.published) badge = `<span class="badge bg-success">Published</span>`;
      else badge = `<span class="badge bg-warning text-dark">Draft</span>`;

      return `
        <tr>
          <td>${h.version_name}</td>
          <td>${h.version_code}</td>
          <td>${badge}</td>
          <td>${(h.downloads || 0).toLocaleString()}</td>
          <td>${new Date(h.created_at).toLocaleString()}</td>
        </tr>`;
    })
    .join("");
})();
