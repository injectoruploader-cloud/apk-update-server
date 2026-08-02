/**
 * assets/js/versions.js — replaces admin/versions.php (both the GET list
 * view and the POST action handlers).
 */
(async function () {
  const user = await requireLogin("versions.html");
  if (!user) return;
  consumeFlash();

  const body = document.getElementById("versionsBody");
  const searchForm = document.getElementById("searchForm");
  const searchInput = document.getElementById("searchInput");

  async function loadVersions(search) {
    body.innerHTML = `<tr><td colspan="9" class="text-center text-muted py-4">Loading…</td></tr>`;

    let query = sb.from("updates").select("*").order("version_code", { ascending: false });
    if (search) {
      query = query.or(`version_name.ilike.%${search}%,version_code.eq.${isNaN(search) ? -1 : search}`);
    }
    const { data: versions, error } = await query;

    if (error) {
      body.innerHTML = `<tr><td colspan="9" class="text-center text-danger py-4">${error.message}</td></tr>`;
      return;
    }
    if (!versions || !versions.length) {
      body.innerHTML = `<tr><td colspan="9" class="text-center text-muted py-4">No versions found.</td></tr>`;
      return;
    }

    body.innerHTML = versions.map(rowHtml).join("");
    attachHandlers(versions);
  }

  function rowHtml(v) {
    let badge;
    if (!v.active) badge = `<span class="badge bg-secondary">Rolled back</span>`;
    else if (v.published) badge = `<span class="badge bg-success">Published</span>`;
    else badge = `<span class="badge bg-warning text-dark">Draft</span>`;

    return `
      <tr data-id="${v.id}">
        <td>${v.version_name}${v.force_update ? ' <span class="badge bg-danger">Forced</span>' : ""}</td>
        <td>${v.version_code}</td>
        <td><span class="badge bg-secondary">${v.channel}</span></td>
        <td>${humanSize(v.apk_size)}</td>
        <td><code class="small">${(v.sha256 || "").substring(0, 12)}&hellip;</code></td>
        <td>${badge}</td>
        <td>${(v.downloads || 0).toLocaleString()}</td>
        <td class="small">${new Date(v.created_at).toLocaleString()}</td>
        <td>
          <div class="d-flex flex-wrap gap-1">
            ${v.active && !v.published ? `<button class="btn btn-sm btn-success" data-action="publish">Publish</button>` : ""}
            ${v.active && v.published ? `<button class="btn btn-sm btn-outline-warning" data-action="unpublish">Unpublish</button>` : ""}
            ${v.active ? `<button class="btn btn-sm btn-outline-secondary" data-action="rollback">Rollback</button>` : `<button class="btn btn-sm btn-outline-success" data-action="reactivate">Reactivate</button>`}
            <a class="btn btn-sm btn-outline-info" href="/download.php?id=${v.id}" target="_blank" title="Test download (only works if published)"><i class="bi bi-download"></i></a>
            <button class="btn btn-sm btn-outline-danger" data-action="delete">Delete</button>
          </div>
        </td>
      </tr>`;
  }

  function attachHandlers(versions) {
    body.querySelectorAll("button[data-action]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const tr = btn.closest("tr");
        const id = Number(tr.dataset.id);
        const action = btn.dataset.action;
        const version = versions.find((v) => v.id === id);

        if (action === "publish") {
          await sb.from("updates").update({ published: true }).eq("id", id);
          showFlash("success", "Version published.");
        } else if (action === "unpublish") {
          await sb.from("updates").update({ published: false }).eq("id", id);
          showFlash("success", "Version unpublished.");
        } else if (action === "rollback") {
          if (!confirm("Rollback this version?")) return;
          await sb.from("updates").update({ active: false, published: false }).eq("id", id);
          showFlash("warning", "Version rolled back (deactivated).");
        } else if (action === "reactivate") {
          await sb.from("updates").update({ active: true }).eq("id", id);
          showFlash("success", "Version reactivated.");
        } else if (action === "delete") {
          if (!confirm("Permanently delete this APK and its record?")) return;
          if (version?.apk_file) {
            await sb.storage.from("apks").remove([version.apk_file]);
          }
          await sb.from("updates").delete().eq("id", id);
          showFlash("danger", "Version deleted permanently.");
        }

        loadVersions(searchInput.value.trim());
      });
    });
  }

  searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    loadVersions(searchInput.value.trim());
  });

  loadVersions("");
})();
