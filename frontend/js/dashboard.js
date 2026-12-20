const API_BASE_URL = "/api";

let monitors = [];
let analyticsSummary = {};
let chart;
let chartHistory = [];
let incidents = [];

async function fetchIncidents() {
    try {
        const response = await fetch(`${API_BASE_URL}/incidents`);

        if (!response.ok) {
            throw new Error("Failed to fetch incident history");
        }

        const data = await response.json();
        incidents = data.incidents || [];

        renderIncidentHistory();

    } catch (error) {
        console.error("Incident History API Error:", error);
    }
}
function renderIncidentHistory() {
    const incidentList = document.getElementById("incidentList");

    if (!incidentList) return;

    document.getElementById("incidentCount").textContent =
        `${incidents.length} recorded`;

    if (incidents.length === 0) {
        incidentList.innerHTML = `
            <div class="incident-item">
                <div class="incident-copy">
                    <strong>No incident history yet</strong>
                    <p>No DOWN or RECOVERY events have been recorded.</p>
                </div>
            </div>
        `;
        return;
    }

    incidentList.innerHTML = incidents.map(incident => {
        const isDown = incident.event_type === "DOWN";

        const eventLabel = isDown ? "Service DOWN" : "Service RECOVERED";

        const emailStatus = incident.email_status || "pending";

        return `
            <div class="incident-item">
                <div class="incident-mark">${isDown ? "!" : "✓"}</div>

                <div class="incident-copy">
                    <strong>${escapeHtml(incident.monitor_name || "Unknown monitor")} — ${eventLabel}</strong>
                    <p>
                        ${escapeHtml(incident.monitor_url || "")}
                        · ${escapeHtml(incident.created_at || "")}
                    </p>
                    <p>Email: ${escapeHtml(emailStatus)}</p>
                </div>

                <span class="incident-state ${isDown ? "" : "resolved"}">
                    ${eventLabel}
                </span>
            </div>
        `;
    }).join("");
}
async function fetchMonitors() {
    try {
        const response = await fetch(`${API_BASE_URL}/analytics`);

        if (!response.ok) {
            throw new Error("Failed to fetch analytics");
        }

        const data = await response.json();

        analyticsSummary = data.summary;
        chartHistory = data.history || [];

        monitors = data.monitors.map(m => ({
            ...m,
            uptime: Number(m.total_checks) > 0
                ? (Number(m.successful_checks) / Number(m.total_checks)) * 100
                : 0,
            response: m.response_time !== null
                ? Number(m.response_time)
                : null,
            checked: m.last_checked
                ? new Date(m.last_checked).toLocaleString()
                : "Not checked yet",
            icon: m.name.charAt(0).toUpperCase(),
            color: "purple"
        }));

        renderMonitors();
        updateChart();

    } catch (error) {
        console.error("API Error:", error);
        showToast("Unable to connect to CloudPulse API.");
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
  document.getElementById("navIncidentCount").textContent = downCount;
const average = Number(analyticsSummary.avg_response || 0);
document.getElementById("avgResponse").textContent =
    average.toFixed(2);

document.getElementById("chartCurrent").textContent =
    `${average.toFixed(2)} ms`;
}

function buildChart() {
    const canvas = document.getElementById("responseChart");

    if (!canvas || typeof Chart === "undefined") {
        canvas?.parentElement.insertAdjacentHTML(
            "beforeend",
            '<p class="muted">Chart library could not load.</p>'
        );
        return;
    }

    const ctx = canvas.getContext("2d");

    const gradient = ctx.createLinearGradient(0, 0, 0, 240);
    gradient.addColorStop(0, "rgba(109, 92, 232, 0.18)");
    gradient.addColorStop(1, "rgba(109, 92, 232, 0.00)");

    chart = new Chart(ctx, {
        type: "line",

        data: {
            labels: [],
            datasets: [{
                label: "Response time",
                data: [],
                borderColor: "#7565eb",
                backgroundColor: gradient,
                fill: true,
                borderWidth: 2.5,
                tension: 0.4,
                pointRadius: 3,
                pointHoverRadius: 5
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            interaction: {
                intersect: false,
                mode: "index"
            },

            plugins: {
                legend: {
                    display: false
                },

                tooltip: {
                    backgroundColor: "#252840",
                    padding: 10,
                    displayColors: false,
                    callbacks: {
                        label: item => ` ${item.parsed.y} ms`
                    }
                }
            },

            scales: {
                x: {
                    grid: {
                        display: false
                    },
                    border: {
                        display: false
                    },
                    ticks: {
                        color: "#a1a5b5",
                        maxRotation: 0
                    }
                },

                y: {
                    beginAtZero: true,
                    ticks: {
                        color: "#a1a5b5",
                        callback: value => `${value} ms`
                    },
                    grid: {
                        color: "#f0f1f6"
                    },
                    border: {
                        display: false
                    }
                }
            }
        }
    });

    document.getElementById("chartRange")
        .addEventListener("change", updateChart);
}


function updateChart() {
    if (!chart) return;

    const range = document.getElementById("chartRange").value;

    const now = Date.now();

    const duration = range === "7"
        ? 7 * 24 * 60 * 60 * 1000
        : 24 * 60 * 60 * 1000;

    const filteredHistory = chartHistory.filter(item => {
        const checkedAt = new Date(item.checked_at).getTime();

        return checkedAt >= now - duration;
    });

    chart.data.labels = filteredHistory.map(item => {
        const date = new Date(item.checked_at);

        return `${item.name} · ${date.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
        })}`;
    });

    chart.data.datasets[0].data = filteredHistory.map(
        item => Number(item.response_time)
    );

    chart.update();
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

buildChart();

fetchMonitors();
fetchIncidents();

// Refresh dashboard every 30 seconds
setInterval(fetchMonitors, 30000);
setInterval(fetchIncidents, 30000);
