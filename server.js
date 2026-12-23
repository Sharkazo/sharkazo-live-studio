import express from "express";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promises as fs } from "node:fs";
import { spawn } from "node:child_process";
import { Server } from "socket.io";
import { TikTokLiveConnection, WebcastEvent } from "tiktok-live-connector";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const VERSION = "0.5.0";
const UPDATE_BASE = "https://raw.githubusercontent.com/Sharkazo/sharkazo-live-studio/main";
const STATS_FILE = path.join(ROOT, "data", "stats.json");
const FOLLOWER_STATE_FILE = path.join(ROOT, "data", "follower-state.json");

app.use(express.static(path.join(ROOT, "public")));
app.use(express.json({ limit: "20kb" }));

let connection = null;
let connectedUsername = null;
let status = "disconnected";
let liveFollowers = 0;
let totalFollowersBase = null;
let profile = null;
const seenFollowIds = new Set();

function snapshot() {
  return {
    version: VERSION,
    status,
    username: connectedUsername,
    profile,
    liveFollowers,
    totalFollowers: Number.isFinite(totalFollowersBase) ? totalFollowersBase + liveFollowers : null
  };
}
function publish() { io.emit("dashboard:update", snapshot()); }
function setStatus(nextStatus) { status = nextStatus; publish(); }

function findProfileData(root) {
  const stack = [root];
  const visited = new Set();
  while (stack.length) {
    const item = stack.pop();
    if (!item || typeof item !== "object" || visited.has(item)) continue;
    visited.add(item);
    const stats = item.stats || item.userStats || item.statsV2;
    const user = item.user || item.userInfo?.user || item;
    if (stats && typeof stats === "object") {
      const rawCount = stats.followerCount ?? stats.follower_count ?? stats.followers;
      const count = Number(rawCount);
      if (Number.isFinite(count) && count >= 0) {
        return {
          followerCount: Math.floor(count),
          nickname: user.nickname || item.nickname || "",
          uniqueId: user.uniqueId || user.unique_id || item.uniqueId || "",
          avatar: user.avatarLarger || user.avatarMedium || user.avatarThumb || ""
        };
      }
    }
    for (const value of Object.values(item)) {
      if (value && typeof value === "object") stack.push(value);
    }
  }
  return null;
}

async function fetchPublicProfile(username) {
  const response = await fetch("https://www.tiktok.com/@" + encodeURIComponent(username), {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml"
    },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("Profil TikTok inaccessible (HTTP " + response.status + ")");
  const html = await response.text();
  const candidates = [
    /<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application\/json">([\s\S]*?)<\/script>/,
    /<script id="SIGI_STATE" type="application\/json">([\s\S]*?)<\/script>/
  ];
  for (const pattern of candidates) {
    const match = html.match(pattern);
    if (!match) continue;
    try {
      const parsed = JSON.parse(match[1]);
      const result = findProfileData(parsed);
      if (result) return result;
    } catch {}
  }
  throw new Error("TikTok ne fournit pas les statistiques publiques de ce profil.");
}

function validUsername(value) {
  const username = String(value || "").trim().replace(/^@/, "");
  if (!/^[a-zA-Z0-9._]{2,30}$/.test(username)) throw new Error("Entre un pseudo TikTok valide, sans URL.");
  return username;
}

async function recordFollowerSnapshot(username, count) {
  let previous = null;
  try {
    const saved = JSON.parse(await fs.readFile(FOLLOWER_STATE_FILE, "utf8"));
    if (saved.username === username && Number.isFinite(Number(saved.count))) previous = Number(saved.count);
  } catch {}
  if (previous !== null && count > previous) {
    const all = await readStats();
    const now = new Date();
    const day = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    all[day] = all[day] || { followersGained: 0, views: null, revenue: null };
    all[day].followersGained = Number(all[day].followersGained || 0) + (count - previous);
    all[day].updatedAt = now.toISOString();
    await fs.mkdir(path.dirname(STATS_FILE), { recursive: true });
    await fs.writeFile(STATS_FILE, JSON.stringify(all, null, 2), "utf8");
  }
  await fs.mkdir(path.dirname(FOLLOWER_STATE_FILE), { recursive: true });
  await fs.writeFile(FOLLOWER_STATE_FILE, JSON.stringify({ username, count, checkedAt: new Date().toISOString() }, null, 2), "utf8");
}

async function loadProfile(username) {
  const data = await fetchPublicProfile(username);
  await recordFollowerSnapshot(username, data.followerCount);
  connectedUsername = username;
  profile = {
    nickname: data.nickname || username,
    uniqueId: data.uniqueId || username,
    avatar: data.avatar || ""
  };
  totalFollowersBase = data.followerCount;
  if (!connection) status = "profile";
  publish();
  return snapshot();
}

app.get("/api/status", (_req, res) => res.json(snapshot()));
async function readStats() {
  try { const raw = await fs.readFile(STATS_FILE, "utf8"); const data = JSON.parse(raw); return data && typeof data === "object" ? data : {}; }
  catch { return {}; }
}
app.get("/api/stats", async (_req, res) => res.json(await readStats()));
app.put("/api/stats", async (req, res) => {
  const { date, followersGained, followersLost, views, revenue } = req.body || {};
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return res.status(400).json({ error: "Date invalide." });
  const values = { followersGained, followersLost, views, revenue };
  for (const [key, value] of Object.entries(values)) if (String(value).trim() === "" || !Number.isFinite(Number(value)) || Number(value) < 0) return res.status(400).json({ error: "Les statistiques doivent être des nombres positifs ou nuls." });
  try {
    const all = await readStats();
    all[date] = { followersGained: Math.floor(Number(followersGained)), followersLost: Math.floor(Number(followersLost)), views: Math.floor(Number(views)), revenue: Math.round(Number(revenue) * 100) / 100, updatedAt: new Date().toISOString() };
    await fs.mkdir(path.dirname(STATS_FILE), { recursive: true });
    await fs.writeFile(STATS_FILE, JSON.stringify(all, null, 2), "utf8");
    res.json({ success: true, stats: all });
  } catch { res.status(500).json({ error: "Impossible d'enregistrer les statistiques." }); }
});

// Récupère les infos publiques du profil sans essayer de rejoindre un LIVE.
app.post("/api/profile", async (req, res) => {
  let username;
  try {
    username = validUsername(req.body.username);
    const result = await loadProfile(username);
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      error: err.message || "Impossible de récupérer ce profil. Vérifie le pseudo et réessaie."
    });
  }
});

app.post("/api/connect", async (req, res) => {
  let username;
  try {
    username = validUsername(req.body.username);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  try {
    if (connection) {
      await connection.disconnect().catch(() => {});
      connection = null;
    }

    connectedUsername = username;
    liveFollowers = 0;
    seenFollowIds.clear();
    setStatus("connecting");

    // On garde le profil déjà chargé si le pseudo est identique.
    if (!profile || profile.uniqueId?.toLowerCase() !== username.toLowerCase()) {
      try {
        await loadProfile(username);
      } catch (profileError) {
        console.warn("Public profile stats unavailable:", profileError.message);
        profile = null;
        totalFollowersBase = null;
      }
    }

    const nextConnection = new TikTokLiveConnection(username);
    connection = nextConnection;
    nextConnection.on("connected", () => setStatus("connected"));
    nextConnection.on("disconnected", () => {
      if (connection === nextConnection) {
        connection = null;
        setStatus(profile ? "profile" : "disconnected");
      }
    });
    nextConnection.on("streamEnd", () => setStatus("offline"));
    nextConnection.on("error", (err) => {
      console.error("TikTok connection error:", err?.message || err);
      setStatus("error");
    });

    const countFollow = (data) => {
      const user = data?.user || data;
      const id = String(user?.userId || user?.user_id || user?.uniqueId || user?.displayId || "");
      if (!id || seenFollowIds.has(id)) return;
      seenFollowIds.add(id);
      liveFollowers += 1;
      publish();
      io.emit("live:event", {
        type: "follow",
        username: user?.nickname || user?.uniqueId || "Nouvel abonné",
        at: Date.now()
      });
    };
    nextConnection.on("follow", countFollow);
    if (WebcastEvent?.SOCIAL) {
      nextConnection.on(WebcastEvent.SOCIAL, (data) => {
        const label = String(data?.displayType || data?.label || data?.action || "").toLowerCase();
        if (label.includes("follow") || label.includes("abonn")) countFollow(data);
      });
    }

    await nextConnection.connect();
    setStatus("connected");
    const result = snapshot();
    if (!Number.isFinite(totalFollowersBase)) {
      result.profileNotice = "LIVE connecté, mais TikTok ne rend pas le nombre total public pour le moment.";
    }
    return res.json(result);
  } catch (err) {
    console.error("Connection failed:", err?.message || err);
    if (connection) {
      await connection.disconnect().catch(() => {});
      connection = null;
    }
    setStatus(profile ? "profile" : "error");
    return res.status(500).json({
      error: "Connexion au LIVE impossible. Tu peux quand même consulter le profil avec le bouton « Récupérer le profil »."
    });
  }
});

app.post("/api/disconnect", async (_req, res) => {
  if (connection) {
    await connection.disconnect().catch(() => {});
    connection = null;
  }
  liveFollowers = 0;
  seenFollowIds.clear();
  setStatus(profile ? "profile" : "disconnected");
  res.json(snapshot());
});

app.get("/api/update-check", async (_req, res) => {
  try {
    const response = await fetch(UPDATE_BASE + "/version.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Manifest indisponible");
    const latest = await response.json();
    res.json({
      currentVersion: VERSION,
      latestVersion: String(latest.version || VERSION),
      updateAvailable: String(latest.version || VERSION) !== VERSION
    });
  } catch {
    res.status(502).json({ error: "Impossible de vérifier GitHub pour le moment." });
  }
});

app.post("/api/update", async (_req, res) => {
  try {
    const manifestResponse = await fetch(UPDATE_BASE + "/version.json", { cache: "no-store" });
    if (!manifestResponse.ok) throw new Error("Manifest indisponible");
    const manifest = await manifestResponse.json();
    if (!manifest.version || manifest.version === VERSION || !Array.isArray(manifest.files)) {
      return res.json({ updated: false, message: "Aucune mise à jour disponible." });
    }
    const allowed = new Set(["server.js", "package.json", "public/index.html", "public/style.css", "public/app.js"]);
    for (const file of manifest.files) {
      if (!allowed.has(file)) throw new Error("Fichier de mise à jour non autorisé.");
      const download = await fetch(UPDATE_BASE + "/" + file);
      if (!download.ok) throw new Error("Téléchargement impossible : " + file);
      const content = await download.text();
      const destination = path.join(ROOT, file);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, content, "utf8");
    }
    res.json({ updated: true, message: "Mise à jour installée. Redémarrage de l'application…" });
    setTimeout(() => {
      server.close(() => {
        const child = spawn(process.execPath, [path.join(ROOT, "server.js")], {
          cwd: ROOT,
          detached: true,
          stdio: "ignore",
          windowsHide: true
        });
        child.unref();
        process.exit(0);
      });
    }, 700);
  } catch (err) {
    console.error("Update failed:", err?.message || err);
    res.status(500).json({ error: "La mise à jour a échoué : " + err.message });
  }
});

// Actualise le compteur public toutes les 30 minutes tant que l'application reste ouverte.
setInterval(async () => {
  if (!connectedUsername) return;
  try { await loadProfile(connectedUsername); }
  catch (err) { console.warn("Automatic follower refresh failed:", err.message); }
}, 30 * 60 * 1000);

io.on("connection", (socket) => socket.emit("dashboard:update", snapshot()));
server.listen(PORT, "127.0.0.1", () => {
  console.log("Sharkazo Live Studio v" + VERSION + " ouvert sur http://127.0.0.1:" + PORT);
});
