const API_BASE_URL = "http://127.0.0.1:5000/api";

let monitors = [];

async function fetchMonitors() {
    try {
        const response = await fetch(
            `${API_BASE_URL}/monitors`
        );

        if (!response.ok) {
            throw new Error("Failed to fetch monitors");
        }

        const data = await response.json();

        monitors = data.monitors.map(m => ({
            ...m,
            uptime: 100,
            response: null,
            checked: "Not checked yet",
            icon: m.name.charAt(0).toUpperCase(),
            color: "purple"
        }));

        renderMonitors();

    } catch (error) {
        console.error("API Error:", error);

        showToast(
            "Unable to connect to CloudPulse API."
        );
    }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}

function renderMonitors() {
  const search = document.getElementById("monitorSearch").value.trim().toLowerCase();
  const filter = document.getElementById("statusFilter").value;
  const filtered = monitors.filter(m => {
    const matchesSearch = `${m.name} ${m.url}`.toLowerCase().includes(search);
    const matchesStatus = filter === "all" || m.status === filter;
    return matchesSearch && matchesStatus;
  });

  const body = document.getElementById("monitorTableBody");
  body.innerHTML = filtered.map(m => {
    const isUp = m.status === "up";
    const isDown = m.status === "down";

    const statusLabel = isUp
      ? "Operational"
      : isDown
        ? "Down"
        : "Pending check";

    const statusClass = isUp
      ? "up"
      : isDown
        ? "down"
        : "unknown";
    const uptimeWidth = Math.max(0, Math.min(100, m.uptime));
    return `<tr>
      <td><div class="monitor-name">
        <span class="site-favicon ${m.color}-bg">${escapeHtml(m.icon)}</span>
        <span class="monitor-copy"><strong>${escapeHtml(m.name)}</strong><small>${escapeHtml(m.url)}</small></span>
      </div></td>
      <td><span class="status-pill ${statusClass}">${statusLabel}</span></td>
      <td><div class="uptime-cell"><span>${Number(m.uptime).toFixed(2)}%</span><span class="mini-bar"><span class="${isUp ? "" : "low"}" style="width:${uptimeWidth}%"></span></span></div></td>
      <td class="response-cell">${isUp && m.response !== null
        ? `${m.response} <small>ms</small>`
        : isDown
            ? '<span style="color:#dc5267">Timeout</span>'
            : '—'
          }
      </td>
      <td>${escapeHtml(m.checked)}</td>
      <td><button class="row-menu" data-remove="${m.id}" title="Remove monitor" aria-label="Remove ${escapeHtml(m.name)}">⋯</button></td>
    </tr>`;
  }).join("");

  document.getElementById("emptyState").hidden = filtered.length > 0;
  document.getElementById("tableShowing").textContent = `Showing ${filtered.length} of ${monitors.length} monitors`;
  document.getElementById("monitorTableCount").textContent = monitors.length;
  document.getElementById("navMonitorCount").textContent = monitors.length;
  document.getElementById("totalMonitors").textContent = monitors.length;
  const upCount = monitors.filter(
      m => m.status === "up"
  ).length;

  const downCount = monitors.filter(
      m => m.status === "down"
  ).length;
  document.getElementById("operationalCount").textContent = upCount;
  document.getElementById("downCount").textContent = downCount;
  document.getElementById("uptimeOperational").textContent = `${upCount} monitor${upCount === 1 ? "" : "s"}`;
  document.getElementById("uptimeDown").textContent = `${downCount} monitor${downCount === 1 ? "" : "s"}`;
  document.getElementById("incidentCount").textContent = `${downCount} active`;
  document.getElementById("navIncidentCount").textContent = downCount;
  document.getElementById("incidentList").innerHTML = monitors.filter(m => m.status === "down").map(m => `
    <div class="incident-item">
      <div class="incident-mark">!</div>
      <div class="incident-copy"><strong>${escapeHtml(m.name)} is not responding</strong><p>${escapeHtml(m.url)} · Detected during the latest check · Investigating</p></div>
      <span class="incident-state">Investigating</span>
    </div>`).join("") || `<div class="incident-item"><div class="incident-mark" style="background:#e7f8f1;color:#159b72">✓</div><div class="incident-copy"><strong>No active incidents</strong><p>All monitored endpoints are currently operational.</p></div><span class="incident-state resolved">All clear</span></div>`;

  const operational = monitors.filter(m => m.status === "up" && Number.isFinite(Number(m.response)));
  const average = operational.length ? Math.round(operational.reduce((sum, m) => sum + Number(m.response), 0) / operational.length) : 0;
  document.getElementById("avgResponse").textContent = average;
  document.getElementById("chartCurrent").textContent = `${average} ms`;
}

function buildChart() {
  const canvas = document.getElementById("responseChart");
  if (!canvas || typeof Chart === "undefined") {
    canvas?.parentElement.insertAdjacentHTML("beforeend", '<p class="muted">Chart library could not load. Check your internet connection.</p>');
    return;
  }
  const labels24 = ["12 AM", "2 AM", "4 AM", "6 AM", "8 AM", "10 AM", "12 PM", "2 PM", "4 PM", "6 PM", "8 PM", "10 PM"];
  const data24 = [276, 258, 265, 242, 251, 232, 248, 226, 240, 219, 231, 248];
  const labels7 = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const data7 = [286, 271, 255, 267, 238, 229, 248];
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 0, 240);
  gradient.addColorStop(0, "rgba(109, 92, 232, 0.18)");
  gradient.addColorStop(1, "rgba(109, 92, 232, 0.00)");

  chart = new Chart(ctx, {
    type: "line",
    data: { labels: labels24, datasets: [{ label: "Response time", data: data24, borderColor: "#7565eb", backgroundColor: gradient, fill: true, borderWidth: 2.5, tension: .4, pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: "#7565eb" }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { intersect: false, mode: "index" },
      plugins: { legend: { display: false }, tooltip: { backgroundColor: "#252840", padding: 10, displayColors: false, callbacks: { label: item => ` ${item.parsed.y} ms` } } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: "#a1a5b5", font: { family: "DM Sans", size: 9 }, maxRotation: 0 } },
        y: { min: 150, max: 350, ticks: { stepSize: 50, color: "#a1a5b5", font: { family: "DM Sans", size: 9 }, callback: value => `${value} ms`, padding: 8 }, grid: { color: "#f0f1f6", drawTicks: false }, border: { display: false } }
      }
    }
  });

  document.getElementById("chartRange").addEventListener("change", event => {
    const weekly = event.target.value === "7";
    chart.data.labels = weekly ? labels7 : labels24;
    chart.data.datasets[0].data = weekly ? data7 : data24;
    chart.update();
  });
}

const modalBackdrop = document.getElementById("modalBackdrop");
function openModal() {
  modalBackdrop.hidden = false;
  document.getElementById("monitorName").focus();
}
function closeModal() { modalBackdrop.hidden = true; }

document.getElementById("openModal").addEventListener("click", openModal);
document.getElementById("closeModal").addEventListener("click", closeModal);
document.getElementById("cancelModal").addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", event => { if (event.target === modalBackdrop) closeModal(); });
document.addEventListener("keydown", event => { if (event.key === "Escape") closeModal(); });

document.getElementById("monitorForm")
    .addEventListener("submit", async (event) => {

    event.preventDefault();

    const name = document.getElementById(
        "monitorName"
    ).value.trim();

    const url = document.getElementById(
        "monitorUrl"
    ).value.trim();

    try {

        const response = await fetch(
            `${API_BASE_URL}/monitors`,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    name: name,
                    url: url
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.error || "Unable to add monitor"
            );
        }

        event.target.reset();

        closeModal();

        await fetchMonitors();

        showToast("Monitor added successfully!");

    } catch (error) {

        showToast(error.message);

        console.error(error);
    }
});

document.getElementById("monitorSearch").addEventListener("input", renderMonitors);
document.getElementById("statusFilter").addEventListener("change", renderMonitors);
document.getElementById("monitorTableBody")
    .addEventListener("click", async (event) => {

    const button = event.target.closest("[data-remove]");

    if (!button) return;

    const id = button.dataset.remove;

    if (!confirm("Are you sure you want to remove this monitor?")) {
        return;
    }

    try {

        const response = await fetch(
            `${API_BASE_URL}/monitors/${id}`,
            {
                method: "DELETE"
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Delete failed");
        }

        await fetchMonitors();

        showToast("Monitor deleted successfully!");

    } catch (error) {

        showToast(error.message);

        console.error(error);
    }
});

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 3500);
}

document.getElementById("menuToggle").addEventListener("click", () => {
  document.getElementById("sidebar").classList.toggle("open");
});
document.querySelectorAll(".main-nav a").forEach(link => link.addEventListener("click", () => {
  document.getElementById("sidebar").classList.remove("open");
}));

fetchMonitors();
buildChart();
