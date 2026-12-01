(()=>{
  const $ = id => document.getElementById(id);
  const relative = time => {
    const diff = Math.max(0, Date.now() - Number(time || 0));
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return mins + "m ago";
    const hours = Math.floor(mins / 60);
    if (hours < 24) return hours + "h ago";
    return Math.floor(hours / 24) + "d ago";
  };
  const label = value => ({
    operational:"Operational", degraded:"Degraded", outage:"Major outage", unknown:"Monitoring not configured",
    scheduled:"Scheduled", investigating:"Investigating", identified:"Identified", monitoring:"Monitoring", resolved:"Resolved",
    maintenance:"Maintenance", minor:"Minor", major:"Major", critical:"Critical"
  }[value] || value || "Update");

  function renderEntry(entry) {
    const article = document.createElement("article");
    article.className = "incident-entry";
    const top = document.createElement("div"); top.className = "incident-entry-top";
    const title = document.createElement("h3"); title.textContent = entry.title || "Service update";
    const time = document.createElement("time");
    time.dateTime = new Date(entry.timestamp).toISOString();
    time.textContent = relative(entry.timestamp);
    top.append(title, time);
    const chips = document.createElement("div"); chips.className = "incident-chips";
    [entry.status, entry.impact].filter(Boolean).forEach(value => {
      const chip = document.createElement("span"); chip.className = "incident-chip " + value; chip.textContent = label(value); chips.append(chip);
    });
    const message = document.createElement("p"); message.textContent = entry.message || "";
    article.append(top, chips, message);
    return article;
  }

  async function load() {
    try {
      const response = await fetch("/api/incidents", {cache:"no-store"});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load incidents");
      const status = data.status || "unknown";
      const banner = $("serviceStatus");
      banner.className = "status-banner " + status;
      banner.querySelector("strong").textContent = label(status);
      banner.querySelector("p").textContent = status === "operational"
        ? "The latest scheduled check reached the Lavalink statistics endpoint."
        : status === "degraded"
          ? "The node is reachable, but elevated resource load was detected."
          : status === "outage"
            ? "The latest scheduled check could not reach the Lavalink statistics endpoint."
            : "The monitor has not stored a status sample yet.";
      $("lastChecked").textContent = data.lastCheckedAt ? "Last check " + relative(data.lastCheckedAt) : "Last check —";
      const list = $("incidentList"); list.replaceChildren();
      if (!data.incidents || !data.incidents.length) {
        const empty = document.createElement("div"); empty.className = "empty-state";
        empty.innerHTML = "<strong>No incident updates yet</strong><span>Monitoring and operator announcements will appear here.</span>";
        list.append(empty);
      } else {
        data.incidents.forEach(entry => list.append(renderEntry(entry)));
      }
    } catch (error) {
      $("serviceStatus").className = "status-banner unknown";
      $("serviceStatus").querySelector("strong").textContent = "Status unavailable";
      $("serviceStatus").querySelector("p").textContent = error.message;
      $("incidentList").textContent = "Incident history is not available right now.";
    }
  }

  $("incidentForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const token = String(values.get("token") || "");
    const button = form.querySelector("button[type=submit]");
    const message = $("formMessage");
    button.disabled = true; button.textContent = "Publishing…"; message.textContent = "";
    try {
      const response = await fetch("/api/incidents", {
        method:"POST",
        headers: {"Content-Type":"application/json", "Authorization":"Bearer " + token},
        body: JSON.stringify({
          title: values.get("title"), message: values.get("message"),
          status: values.get("status"), impact: values.get("impact")
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not publish update");
      form.elements.title.value = ""; form.elements.message.value = "";
      message.textContent = "Update published.";
      await load();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      button.disabled = false; button.textContent = "Publish update";
    }
  });

  load();
  setInterval(load, 60000);
})();