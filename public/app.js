const socket = io();
const statusEl = document.getElementById("status");
const totalEl = document.getElementById("totalFollowers");
const liveEl = document.getElementById("liveFollowers");
const messageEl = document.getElementById("message");
const eventsEl = document.getElementById("events");
const profileCard = document.getElementById("profileCard");
const updateMessage = document.getElementById("updateMessage");
const updateBtn = document.getElementById("updateBtn");
const profileBtn = document.getElementById("profileBtn");

function fmt(n) { return Number(n || 0).toLocaleString("fr-FR"); }
function render(data) {
  const labels = {
    connected:"Connecté au LIVE",
    connecting:"Connexion…",
    disconnected:"Déconnecté",
    profile:"Profil chargé · hors LIVE",
    offline:"LIVE terminé",
    error:"Erreur de connexion"
  };
  statusEl.className = "status-pill " + (data.status || "");
  statusEl.querySelector("span:last-child").textContent = labels[data.status] || data.status || "—";
  totalEl.textContent = Number.isFinite(data.totalFollowers) ? fmt(data.totalFollowers) : "—";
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
    ? "Nombre d'abonnés public récupéré sur TikTok"
    : "TikTok ne rend pas cette statistique accessible";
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

async function postUsername(endpoint) {
  const username = document.getElementById("username").value.trim();
  if (!username) throw new Error("Entre ton pseudo TikTok.");
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Erreur inconnue");
  render(data);
  return data;
}

profileBtn.addEventListener("click", async () => {
  profileBtn.disabled = true;
  messageEl.textContent = "Récupération du profil public… (aucun LIVE nécessaire)";
  try {
    const data = await postUsername("/api/profile");
    messageEl.textContent = Number.isFinite(data.totalFollowers)
      ? "Profil récupéré ! Tu peux consulter ton nombre d'abonnés même hors LIVE."
      : "Profil trouvé, mais TikTok ne rend pas le nombre d'abonnés accessible actuellement.";
  } catch (err) {
    messageEl.textContent = err.message;
  } finally { profileBtn.disabled = false; }
});

document.getElementById("connectForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("connectBtn");
  btn.disabled = true;
  messageEl.textContent = "Connexion au LIVE TikTok…";
  try {
    const data = await postUsername("/api/connect");
    messageEl.textContent = data.profileNotice || (Number.isFinite(data.totalFollowers)
      ? "Connecté au LIVE. Le compteur suivra les nouveaux abonnés détectés."
      : "LIVE connecté. Le nombre total n'est pas accessible, mais les événements détectés seront comptés.");
  } catch (err) {
    messageEl.textContent = err.message;
  } finally { btn.disabled = false; }
});

document.getElementById("disconnectBtn").addEventListener("click", async () => {
  try {
    const response = await fetch("/api/disconnect", { method: "POST" });
    const data = await response.json();
    render(data);
    messageEl.textContent = data.profile
      ? "Déconnecté du LIVE. Ton profil et son nombre d'abonnés restent affichés."
      : "Déconnecté.";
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
