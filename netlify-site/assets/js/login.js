/**
 * assets/js/login.js — replaces admin/login.php's POST handling.
 * Supabase Auth is email/password based (no separate "username" table),
 * so the login field takes an email address instead of a username.
 */
(async function () {
  // already logged in? bounce straight to dashboard, like login.php did.
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    window.location.href = "index.html";
    return;
  }

  const form = document.getElementById("loginForm");
  const errorBox = document.getElementById("loginError");
  const btn = document.getElementById("loginBtn");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.classList.add("d-none");
    btn.disabled = true;
    btn.textContent = "Logging in…";

    const email = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    const { error } = await sb.auth.signInWithPassword({ email, password });

    if (error) {
      // Supabase itself rate-limits repeated failed attempts per project.
      errorBox.textContent = "Invalid email or password.";
      errorBox.classList.remove("d-none");
      btn.disabled = false;
      btn.textContent = "Login";
      return;
    }

    window.location.href = "index.html";
  });
})();
