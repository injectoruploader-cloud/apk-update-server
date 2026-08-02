/**
 * assets/js/auth-guard.js
 * Shared across every admin/*.html page. Replaces admin/_header.php +
 * admin/_footer.php + includes/auth.php's require_login().
 */

// ---- format bytes like PHP's human_size() ----
function humanSize(bytes) {
  bytes = Number(bytes) || 0;
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return `${bytes.toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// ---- simple flash message rendered into #flash ----
function showFlash(type, message) {
  const el = document.getElementById("flash");
  if (!el) return;
  el.innerHTML = `
    <div class="alert alert-${type} alert-dismissible fade show">
      ${message}
      <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
    </div>`;
}

// ---- renders the same navbar as admin/_header.php into #admin-nav ----
function renderAdminNav(activePage, email) {
  const links = [
    ["index.html", "bi-speedometer2", "Dashboard"],
    ["upload.html", "bi-cloud-upload", "Upload APK"],
    ["versions.html", "bi-collection", "Versions"],
    ["stats.html", "bi-graph-up", "Statistics"],
    ["settings.html", "bi-gear", "Settings"],
  ];
  const items = links
    .map(
      ([href, icon, label]) => `
      <li class="nav-item">
        <a class="nav-link ${activePage === href ? "active" : ""}" href="${href}">
          <i class="bi ${icon}"></i> ${label}
        </a>
      </li>`
    )
    .join("");

  document.getElementById("admin-nav").innerHTML = `
    <nav class="navbar navbar-expand-lg navbar-dark bg-dark px-3">
      <a class="navbar-brand" href="index.html">📦 APK Update Server</a>
      <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#nav">
        <span class="navbar-toggler-icon"></span>
      </button>
      <div class="collapse navbar-collapse" id="nav">
        <ul class="navbar-nav me-auto">${items}</ul>
        <span class="navbar-text me-3">👤 ${email || ""}</span>
        <a href="#" id="logoutBtn" class="btn btn-outline-light btn-sm">Logout</a>
      </div>
    </nav>`;

  document.getElementById("logoutBtn").addEventListener("click", async (e) => {
    e.preventDefault();
    await sb.auth.signOut();
    window.location.href = "login.html";
  });
}

// ---- reads + clears a one-shot flash message set via sessionStorage ----
// (equivalent to PHP's flash_set()/flash_get() session-based flash)
function consumeFlash() {
  const raw = sessionStorage.getItem("flash");
  if (!raw) return;
  sessionStorage.removeItem("flash");
  try {
    const { type, message } = JSON.parse(raw);
    showFlash(type, message);
  } catch (e) {
    /* ignore malformed flash */
  }
}

/**
 * Call at the top of every protected admin page.
 * Redirects to login.html if there's no session (client-side gate — the
 * real enforcement is Supabase RLS, this is just UX like require_login()).
 * Resolves with the logged-in user once confirmed.
 */
async function requireLogin(activePage) {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    window.location.href = "login.html";
    return null;
  }
  renderAdminNav(activePage, session.user.email);
  return session.user;
}
