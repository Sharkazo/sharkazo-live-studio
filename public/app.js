const socket = io();
const statusEl = document.getElementById("status");
const totalEl = document.getElementById("totalFollowers");
const liveEl = document.getElementById("liveFollowers");
const messageEl = document.getElementById("message");
const eventsEl = document.getElementById("events");
const profileCard = document.getElementById("profileCard");
const updateMessage = document.getElementById("updateMessage");
const updateBtn = document.getElementById("updateBtn");

function fmt(n) { return Number(n || 0).toLocaleString("fr-FR"); }
function render(data) {
  const labels = { connected:"Connecté au LIVE", connecting:"Connexion…", disconnected:"Déconnecté", offline:"LIVE terminé", error:"Erreur de connexion" };
  statusEl.className = "status-pill " + (data.status || "");
  statusEl.querySelector("span:last-child").textContent = labels[data.status] || data.status || "—";
  totalEl.textContent = data.username && Number.isFinite(data.totalFollowers) ? fmt(data.totalFollowers) : "—";
  liveEl.textContent = "+" + fmt(data.liveFollowers);
  if (data.profile) {
    profileCard.hidden = false;
    document.getElementById("profileName").textContent = data.profile.nickname || data.username;
    document.getElementById("profileHandle").textContent = "@" + (data.profile.uniqueId || data.username);
    const avatar = document.getElementById("profileAvatar");
    avatar.textContent = "S";
    if (data.profile.avatar) {
      const img = document.createElement("img");
      img.src = data.profile.avatar;
      img.alt = "";
      img.onerror = () => { img.remove(); avatar.textContent = "S"; };
      avatar.replaceChildren(img);
    } else avatar.textContent = "S";
  } else profileCard.hidden = true;
  document.getElementById("totalHint").textContent = Number.isFinite(data.totalFollowers)
    ? "Nombre public au démarrage + abonnés détectés"
    : "Statistiques publiques indisponibles";
}
socket.on("dashboard:update", render);
socket.on("live:event", (event) => {
  if (eventsEl.classList.contains("events-empty")) eventsEl.textContent = "";
  eventsEl.classList.remove("events-empty");
  const row = document.createElement("div");
  row.className = "event-row";
  const avatar = document.createElement("div");
  avatar.className = "event-avatar";
  avatar.textContent = "＋";
  const name = document.createElement("strong");
  name.textContent = event.username;
  const desc = document.createElement("span");
  desc.textContent = " vient de s'abonner";
  const time = document.createElement("time");
  time.textContent = new Date(event.at).toLocaleTimeString("fr-FR");
  row.append(avatar, name, desc, time);
  eventsEl.prepend(row);
  while (eventsEl.children.length > 12) eventsEl.lastElementChild.remove();
});

document.getElementById("connectForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = document.getElementById("username").value.trim();
  const btn = document.getElementById("connectBtn");
  btn.disabled = true;
  messageEl.textContent = "Récupération du profil et connexion au LIVE…";
  try {
    const response = await fetch("/api/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Erreur inconnue");
    render(data);
    messageEl.textContent = data.profileNotice || (Number.isFinite(data.totalFollowers)
      ? "Profil récupéré. En attente des événements du LIVE."
      : "LIVE connecté. TikTok ne rend pas le total public pour le moment ; les nouveaux abonnés détectés seront comptés.");
  } catch (err) {
    messageEl.textContent = err.message;
  } finally { btn.disabled = false; }
});

document.getElementById("disconnectBtn").addEventListener("click", async () => {
  try {
    await fetch("/api/disconnect", { method: "POST" });
    messageEl.textContent = "Déconnecté.";
  } catch { messageEl.textContent = "Impossible de contacter l'application."; }
});

async function checkUpdates() {
  updateBtn.disabled = true;
  updateMessage.textContent = "Vérification de GitHub…";
  try {
    const response = await fetch("/api/update-check", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Vérification impossible.");
    updateMessage.textContent = data.updateAvailable
      ? "Nouvelle version disponible : " + data.latestVersion
      : "Tu utilises la dernière version (" + data.currentVersion + ").";
    updateBtn.textContent = data.updateAvailable ? "Installer la mise à jour" : "Vérifier à nouveau";
    updateBtn.dataset.available = data.updateAvailable ? "true" : "false";
  } catch (err) { updateMessage.textContent = err.message; }
  finally { updateBtn.disabled = false; }
}
updateBtn.addEventListener("click", async () => {
  if (updateBtn.dataset.available !== "true") return checkUpdates();
  updateBtn.disabled = true;
  updateMessage.textContent = "Téléchargement et installation…";
  try {
    const response = await fetch("/api/update", { method: "POST" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Installation impossible.");
    updateMessage.textContent = data.message;
    setTimeout(() => location.reload(), 3500);
  } catch (err) {
    updateMessage.textContent = err.message;
    updateBtn.disabled = false;
  }
});
fetch("/api/status").then(r => r.json()).then(render).catch(() => {});
checkUpdates();