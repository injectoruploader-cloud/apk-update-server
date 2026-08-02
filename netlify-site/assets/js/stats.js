/**
 * assets/js/stats.js — replaces admin/stats.php's queries + Chart.js block.
 */
(async function () {
  const user = await requireLogin("stats.html");
  if (!user) return;

  const since = new Date();
  since.setDate(since.getDate() - 14);

  const { data: logs } = await sb
    .from("download_logs")
    .select("created_at")
    .gte("created_at", since.toISOString());

  // group by day, same as PHP's GROUP BY DATE(created_at)
  const counts = {};
  (logs || []).forEach((l) => {
    const day = l.created_at.substring(0, 10);
    counts[day] = (counts[day] || 0) + 1;
  });
  const labels = Object.keys(counts).sort();
  const data = labels.map((d) => counts[d]);

  new Chart(document.getElementById("dailyChart"), {
    type: "bar",
    data: {
      labels: labels,
      datasets: [{ label: "Downloads", data: data, backgroundColor: "rgba(51,51,255,0.6)" }],
    },
    options: { responsive: true, scales: { y: { beginAtZero: true, precision: 0 } } },
  });

  const { data: topVersions } = await sb
    .from("updates")
    .select("version_name,version_code,downloads")
    .order("downloads", { ascending: false })
    .limit(10);

  const body = document.getElementById("topVersionsBody");
  if (!topVersions || !topVersions.length) {
    body.innerHTML = `<tr><td colspan="3" class="text-center text-muted py-4">No data yet.</td></tr>`;
    return;
  }
  body.innerHTML = topVersions
    .map(
      (t) => `
      <tr>
        <td>${t.version_name}</td>
        <td>${t.version_code}</td>
        <td>${(t.downloads || 0).toLocaleString()}</td>
      </tr>`
    )
    .join("");
})();
