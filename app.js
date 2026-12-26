
const CONFIG = {
  SUPABASE_URL: "https://mgncdvlbdpncrpyijugt.supabase.co",
  SUPABASE_KEY: "sb_publishable_fHxc5bsunsaPlEPInb4-CQ_55e6SNXZ",
};
let supabaseClient = null;
try {
  if (typeof supabase !== "undefined" && CONFIG.SUPABASE_KEY && !CONFIG.SUPABASE_KEY.includes("PASTE")) {
    supabaseClient = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY);
  }
} catch (e) {
  supabaseClient = null;
}
let uwUser = null;
let uwUsers = loadJSON("uw_users_v3", []);
let uwPosts = loadJSON("uw_posts_v3", []);
let uwVideos = loadJSON("uw_videos_v3", []);
let uwStories = loadJSON("uw_stories_v3", []);
let uwFiles = loadJSON("uw_files_v3", []);
let uwCoins = parseInt(localStorage.getItem("uw_coins_v3") || "500", 10) || 500;
let uwMood = "🔥 Fire";
let menuFilterType = "all";
let shortsFilter = "all";
let shortsIndex = 0;
let selectedFilter = "None";
let selectedMusic = "None";
let selectedFilterForUpload = "None";
let selectedMusicForUpload = "None";
let currentUserEmail = localStorage.getItem("uw_email") || "";
let isAdmin = false;
let tempVideoURL = "";
const FILTERS = [
  { name: "None", css: "none" },
  { name: "Vivid", css: "saturate(1.6) contrast(1.1)" },
  { name: "Warm", css: "sepia(0.35) saturate(1.3)" },
  { name: "Cool", css: "hue-rotate(180deg) saturate(1.2)" },
  { name: "B&W", css: "grayscale(1)" },
  { name: "Neon", css: "contrast(1.3) brightness(1.15) saturate(1.8)" },
];
const MUSICS = ["None", "Gengetone Hype", "Amapiano Vibes", "Afrobeat", "Drill", "Gospel"];
const SONGS = [
  { name: "Gengetone Hype", artist: "UW Beats", plays: 12400 },
  { name: "Amapiano Vibes", artist: "UW Beats", plays: 9800 },
  { name: "Afrobeat", artist: "UW Beats", plays: 8700 },
  { name: "Drill", artist: "UW Beats", plays: 6200 },
];
const RULES = [
  "1. Respect everyone - No bullying, no hate, no tribalism.",
  "2. No porn / nudes / sexual content. Instant block.",
  "3. No drugs, no violence, no scams.",
  "4. No spamming links or fake giveaways.",
  "5. Admin decision is final 👑",
];
function loadJSON(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function saveLocal() {
  try {
    localStorage.setItem("uw_users_v3", JSON.stringify(uwUsers));
    localStorage.setItem("uw_posts_v3", JSON.stringify(uwPosts));
    localStorage.setItem("uw_videos_v3", JSON.stringify(uwVideos));
    localStorage.setItem("uw_stories_v3", JSON.stringify(uwStories));
    localStorage.setItem("uw_files_v3", JSON.stringify(uwFiles));
    localStorage.setItem("uw_coins_v3", String(uwCoins));
    if (currentUserEmail) localStorage.setItem("uw_email", currentUserEmail);
  } catch (e) {}
}
function mediaDB(mode, fn) {
  return new Promise((res, rej) => {
    const o = indexedDB.open("uw_media", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("m");
    o.onerror = () => rej(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction("m", mode), q = fn(t.objectStore("m"));
      t.oncomplete = () => { o.result.close(); res(q.result); };
      t.onerror = t.onabort = () => { o.result.close(); rej(t.error); };
    };
  });
}
const putMedia = (id, blob) => mediaDB("readwrite", st => st.put(blob, id)).then(() => true, () => false);
const getMedia = id => mediaDB("readonly", st => st.get(id)).catch(() => null);
async function restoreVideos() {
  for (const v of uwVideos) { const b = await getMedia(v.id); if (b) v.url = URL.createObjectURL(b); }
  renderVideos(); renderShorts();
}
function esc(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function $(id) { return document.getElementById(id); }
function showError(id, msg) { const el = $(id); if (el) el.textContent = msg || ""; }
async function hashPass(pass) {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(pass)));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  } catch { return "hash_" + String(pass).length + "_" + String(pass).slice(0, 3); }
}
async function safeCloud(fn) {
  if (!supabaseClient) return null;
  try { return await fn(); } catch (e) { return null; }
}
function showTab(id) {
  document.querySelectorAll("video").forEach(v => v.pause());
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  const el = $(id);
  if (el) el.classList.add("active");
  document.querySelectorAll("#mainTabs button").forEach(b => b.classList.remove("active"));
  const btn = document.querySelector(`#mainTabs button[data-tab="${id}"]`);
  if (btn) btn.classList.add("active");
  if (id === "menu") renderFeed();
  if (id === "shorts") renderShorts();
  if (id === "videos") renderVideos();
  if (id === "uwmusic") renderMusic();
  if (id === "files") renderFiles();
  if (id === "profile") renderProfile();
  if (id === "rules") renderRules();
  if (id === "admin") { renderAdmin(); loadCloudAdmin(); }
  if (id === "world") renderWorld();
  window.scrollTo(0, 0);
}
function showLogin() { $("signupForm").style.display = "none"; $("loginForm").style.display = "block"; }
function showSignup() { $("signupForm").style.display = "block"; $("loginForm").style.display = "none"; }
const OFFLINE = "Can't reach the server. Check your internet and reload.";
// Coins are decided by the database, which also enforces the daily limits
async function earn(reward) {
  const before = uwCoins;
  const res = await safeCloud(() => supabaseClient.rpc("uw_earn", { reward }));
  if (!res || res.error || res.data == null) return false;
  uwCoins = res.data; if (uwUser) uwUser.coins = uwCoins; saveLocal(); updateCoinsUI();
  return uwCoins > before;
}
async function claimDaily() { alert((await earn("daily")) ? "🎁 +100 Coins! Come back tomorrow!" : "Already claimed today, or you're offline."); }
function updateCoinsUI() {
  const els = [$("coinDisplay"), $("statCoins")];
  els.forEach(e => { if (e) e.textContent = "💰 " + uwCoins + " Coins"; });
}
async function cloudEnter(authUser) {
  const email = authUser.email;
  const row = (await supabaseClient.from("uw_users").select("*").eq("email", email).maybeSingle()).data;
  if (row?.blocked) { await supabaseClient.auth.signOut(); showLogin(); showError("authError", "⛔ You are blocked. Contact Admin."); return false; }
  let user = uwUsers.find(u => u.email === email);
  if (!user) { user = { email, level: 1, streak: 1, warnings: 0 }; uwUsers.push(user); }
  user.name = row?.username || authUser.user_metadata?.username || user.name || email.split("@")[0];
  user.coins = row?.coins ?? user.coins ?? 500; user.blocked = false; delete user.passHash; delete user.pass;
  user.isAdmin = !!(await supabaseClient.rpc("is_admin")).data;
  myId = authUser.id; uwUser = user; currentUserEmail = email; uwCoins = user.coins; isAdmin = user.isAdmin;
  saveLocal(); await syncUserToCloud(); enterApp(); loadCloudAnnouncement();
  return true;
}
async function loadCloudAnnouncement() {
  const res = await safeCloud(() => supabaseClient.from("uw_announce").select("content").order("id", { ascending: false }).limit(1));
  const text = res?.data?.[0]?.content; if (!text) return;
  localStorage.setItem("uw_announce", text);
  const ab = $("announceBanner"); ab.style.display = "block"; ab.innerHTML = `<h3>📢 Announcement 👑</h3><p>${esc(text)}</p>`;
}
async function doSignUp() {
  const name = $("suName").value.trim();
  const email = $("suEmail").value.trim().toLowerCase();
  const pass = $("suPass").value;
  const phone = $("suPhone").value.trim();
  const agree = $("agreeRules").checked;
  if (!name || !email || !pass) { showError("signupError", "Fill name, email, password!"); return; }
  if (!email.includes("@")) { showError("signupError", "Enter a valid email!"); return; }
  if (pass.length < 8) { showError("signupError", "Password must be 8+ chars!"); return; }
  if (!agree) { showError("signupError", "Tick I agree to UW Rules ✅"); return; }
  if (!supabaseClient) { showError("signupError", OFFLINE); return; }
  const btn = $("signupBtn"); btn.disabled = true;
  const { data, error } = await supabaseClient.auth.signUp({ email, password: pass, options: { data: { username: name }, emailRedirectTo: location.origin + location.pathname } });
  btn.disabled = false;
  if (error) { showError("signupError", error.message); return; }
  if (data.session) await cloudEnter(data.user);
  else { showLogin(); showError("authError", "Check your email to confirm, then login."); }
}
async function doLogin() {
  const email = $("liEmail").value.trim().toLowerCase();
  const pass = $("liPass").value;
  if (!email || !pass) { showError("authError", "Fill email + password!"); return; }
  if (!supabaseClient) { showError("authError", OFFLINE); return; }
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password: pass });
  if (error) { showError("authError", error.message); return; }
  showError("authError", ""); await cloudEnter(data.user);
}
function enterApp() {
  $("authScreen").style.display = "none";
  $("mainApp").style.display = "block";
  const adminBtn = $("adminTabBtn");
  if (adminBtn) adminBtn.style.display = isAdmin ? "block" : "none";
  $("myNameLabel").textContent = uwUser ? uwUser.name : "You";
  $("myAvatar").textContent = uwUser ? uwUser.name.charAt(0).toUpperCase() : "J";
  $("menuGreet").textContent = "Wassup " + (uwUser ? uwUser.name : "Boss") + " 🔥";
  updateCoinsUI(); renderFeed(); renderStories(); renderVideos(); renderShorts(); renderMusic(); renderProfile(); renderRules(); renderWorld();
  loadCloud();
  const h = location.hash.slice(1);
  if (["menu", "shorts", "ai"].includes(h)) showTab(h);
  if (isAdmin) renderAdmin();
}
async function doLogout(scope) {
  const all = scope === "global";
  await safeCloud(() => supabaseClient.auth.signOut({ scope: all ? "global" : "local" }));
  try { ["uw_email", "uw_users_v3", "uw_reports"].forEach(k => localStorage.removeItem(k)); } catch {}
  if (all) alert("🚪 Logged out from all devices!");
  location.reload(); // clears the previous account (and any admin lists) from the screen
}
function loadUserFromAccount() {
  if (!currentUserEmail) return false;
  const user = uwUsers.find(u => u.email === currentUserEmail);
  if (user && !user.blocked) {
    uwUser = user; uwCoins = user.coins || 500; isAdmin = !!user.isAdmin;
    enterApp(); return true;
  }
  return false;
}
// The database only lets the app write email and username; coins are read back
async function syncUserToCloud() {
  if (!uwUser) return;
  const res = await safeCloud(() => supabaseClient.from("uw_users").upsert([{ email: uwUser.email, username: uwUser.name }], { onConflict: "email" }).select("username,coins").single());
  if (!res || res.error) return;
  uwUser.name = res.data.username; uwCoins = uwUser.coins = res.data.coins; saveLocal(); updateCoinsUI();
}
let myId = "";
async function loadCloud() {
  if (!supabaseClient || !uwUser) return;
  const newest = (table, cols) => supabaseClient.from(table).select(cols).order("created_at", { ascending: false }).limit(50);
  const [p, v, st] = await Promise.all([
    newest("uw_posts", "id,username,content,mood,likes,created_at,user_id"),
    newest("uw_videos", "*"),
    newest("uw_stories", "*").gte("created_at", new Date(Date.now() - 864e5).toISOString()),
  ]);
  const base = x => ({ ...x, user: x.username || "UW user", email: x.user_id === myId ? currentUserEmail : "", time: new Date(x.created_at).getTime() });
  if (p.data) uwPosts = p.data.map(x => ({ ...base(x), text: x.content }));
  if (st.data) uwStories = st.data.map(x => ({ ...base(x), text: x.content }));
  if (v.data) {
    const urls = v.data.length ? (await supabaseClient.storage.from("uw-videos").createSignedUrls(v.data.map(x => x.path), 3600)).data || [] : [];
    uwVideos = v.data.map((x, i) => ({ ...base(x), desc: x.descr, url: urls[i]?.signedUrl || "" }));
  }
  saveLocal(); renderFeed(); renderStories(); renderVideos(); renderShorts();
}
async function cloudLike(kind, id) {
  const res = await safeCloud(() => supabaseClient.rpc("uw_like", { kind, item: String(id) }));
  if (!res || res.error) { alert(res?.error?.message || OFFLINE); return; }
  const table = kind === "post" ? "uw_posts" : "uw_videos";
  const row = (await supabaseClient.from(table).select("likes").eq("id", id).maybeSingle()).data;
  if (!row) return;
  const item = (kind === "post" ? uwPosts : uwVideos).find(x => x.id == id); if (item) item.likes = row.likes;
  // update the numbers only, so videos keep playing
  const sel = kind === "post" ? `[data-like="${id}"]` : `[data-vlike="${id}"], [data-slike="${id}"] small`;
  document.querySelectorAll(sel).forEach(el => el.textContent = el.tagName === "SMALL" ? row.likes : "❤️ " + row.likes);
  saveLocal();
}
async function loadCloudAdmin() {
  if (!supabaseClient || !isAdmin) return;
  const u = await supabaseClient.from("uw_users").select("*");
  if (u.data) uwUsers = u.data.map(x => ({ email: x.email, name: x.username || x.email, coins: x.coins, blocked: x.blocked, isAdmin: x.email === currentUserEmail }));
  renderAdmin();
  const rep = await supabaseClient.from("uw_reports").select("*").order("id", { ascending: false }).limit(50);
  if (rep.data) $("adminReports").innerHTML = rep.data.map(x => `<p>🚨 ${esc(x.post_id)} reported by ${esc(x.reporter)}</p>`).join("") || "<p>No reports ✅</p>";
}
async function savePostToCloud(text, mood) {
  const res = await safeCloud(() => supabaseClient.from("uw_posts").insert([{ user_email: currentUserEmail, username: uwUser ? uwUser.name : "You", content: text, mood }]));
  if (!res || res.error) { alert("Not saved: " + (res?.error?.message || OFFLINE)); return false; }
  return true;
}
function setMood(m) { uwMood = m; const l = $("moodLabel"); if (l) l.textContent = m; }
function menuFilter(t) { menuFilterType = t; renderFeed(); }
async function doPost() {
  const inp = $("postInput"); const text = inp.value.trim();
  if (!text) { alert("Type something first!"); return; }
  if (!uwUser) { alert("Login first!"); return; }
  const post = { id: Date.now(), user: uwUser.name, email: currentUserEmail, text, mood: uwMood, likes: 0, time: Date.now() };
  uwPosts.unshift(post); inp.value = ""; saveLocal(); renderFeed();
  if (await savePostToCloud(text, uwMood)) await earn("post");
  await loadCloud();
}
function likePost(id) { if (supabaseClient) return cloudLike("post", id); const p = uwPosts.find(x => x.id == id); if (p) { p.likes = (p.likes || 0) + 1; saveLocal(); renderFeed(); } }
function reportPost(id) {
  const reports = loadJSON("uw_reports", []);
  reports.push({ postId: id, by: currentUserEmail, time: Date.now() });
  try { localStorage.setItem("uw_reports", JSON.stringify(reports)); } catch {}
  safeCloud(() => supabaseClient.from("uw_reports").insert([{ post_id: String(id), reporter: currentUserEmail }]));
  alert("🚨 Reported! Admin will check.");
}
function renderFeed() {
  const list = $("feedList"); if (!list) return;
  let posts = [...uwPosts];
  if (menuFilterType === "trending") posts = posts.sort((a, b) => (b.likes || 0) - (a.likes || 0));
  if (posts.length === 0) { list.innerHTML = `<div class="card" style="text-align:center"><p>No posts yet! Be the first 🔥</p></div>`; return; }
  list.innerHTML = posts.slice(0, 50).map(p => `
    <div class="card"><div style="display:flex;gap:10px;align-items:center"><div class="avatar">${esc(p.user.charAt(0).toUpperCase())}</div><div><b>${esc(p.user)}</b> <span style="font-size:11px;opacity:.6">${new Date(p.time).toLocaleString()}</span><br><small>${esc(p.mood || "")}</small></div></div>
    <p style="margin:10px 0;white-space:pre-wrap">${esc(p.text)}</p>
    <div style="display:flex;gap:6px"><button class="btn2" data-like="${p.id}">❤️ ${p.likes || 0}</button><button class="btn2" data-report="${p.id}">🚨 Report</button>${isAdmin ? `<button class="btnDanger" data-pdel="${p.id}">🗑️</button>` : ""}</div></div>`).join("");
  list.querySelectorAll("[data-pdel]").forEach(b => b.addEventListener("click", async () => {
    if (!confirm("Delete post?")) return;
    await safeCloud(() => supabaseClient.from("uw_posts").delete().eq("id", b.dataset.pdel));
    uwPosts = uwPosts.filter(x => x.id != b.dataset.pdel); saveLocal(); renderFeed();
  }));
  list.querySelectorAll("[data-like]").forEach(b => b.addEventListener("click", () => likePost(b.dataset.like)));
  list.querySelectorAll("[data-report]").forEach(b => b.addEventListener("click", () => reportPost(b.dataset.report)));
}
function addStory() {
  const inp = $("storyInput"); const text = inp.value.trim(); if (!text) return;
  uwStories.unshift({ id: Date.now(), user: uwUser ? uwUser.name : "You", text, time: Date.now() });
  inp.value = ""; saveLocal(); renderStories();
  safeCloud(() => supabaseClient.from("uw_stories").insert([{ username: uwUser.name, content: text }])).then(loadCloud);
}
function renderStories() {
  const row = $("storyRow"); if (!row) return;
  if (uwStories.length === 0) { row.innerHTML = `<div class="story">➕</div>`; return; }
  row.innerHTML = uwStories.slice(0, 20).map(s => `<div class="story" title="${esc(s.text)}">${esc(s.user.charAt(0).toUpperCase())}</div>`).join("");
  [...row.children].forEach((el, i) => el.addEventListener("click", () => alert(uwStories[i].user + ": " + uwStories[i].text)));
}function getFilterCss(name) { const f = FILTERS.find(x => x.name === name); return f ? f.css : "none"; }
function previewVideo(e) {
  const file = e.target.files[0]; if (!file) return;
  if (file.size > 50 * 1024 * 1024) { alert("Video too big! Max 50MB"); e.target.value = ""; tempVideoURL = ""; $("videoPreview").style.display = "none"; return; }
  tempVideoURL = URL.createObjectURL(file);
  const vid = $("videoPreview"); vid.src = tempVideoURL; vid.style.display = "block";
  vid.style.filter = getFilterCss(selectedFilterForUpload);
  const fn = $("videoFileName"); if (fn) fn.textContent = "Selected: " + file.name;
}
async function uploadVideo() {
  let title = $("videoTitleInput").value.trim();
  const desc = $("videoDescInput").value.trim();
  const cat = $("videoCategoryInput").value;
  if (!tempVideoURL) { alert("Choose a video first! Tap the box above."); return; }
  if (!title) title = "My UW Video 🔥";
  if (!uwUser) { alert("Login first!"); return; }
  const upBtn = $("uploadVideoBtn"); upBtn.disabled = true;
  const prog = $("uploadProgress"), bar = $("uploadBar"), txt = $("uploadText");
  if (prog) prog.style.display = "block";
  for (let i = 0; i <= 100; i += 20) { if (bar) bar.style.width = i + "%"; if (txt) txt.textContent = "Uploading... " + i + "%"; await new Promise(r => setTimeout(r, 80)); }
  const vid = { id: Date.now(), user: uwUser.name, email: currentUserEmail, title, desc, category: cat, url: tempVideoURL, filter: selectedFilterForUpload, music: selectedMusicForUpload, likes: 0, views: Math.floor(Math.random() * 50) + 10, time: Date.now() };
  const file = $("videoInput").files[0];
  if (supabaseClient) {
    const path = myId + "/" + vid.id;
    let res = await supabaseClient.storage.from("uw-videos").upload(path, file, { contentType: file.type });
    if (!res.error) res = await supabaseClient.from("uw_videos").insert([{ username: uwUser.name, title, descr: desc, category: cat, filter: vid.filter, music: vid.music, path }]);
    if (res.error) { alert("Upload failed: " + res.error.message); prog.style.display = "none"; upBtn.disabled = false; return; }
  } else if (file && !(await putMedia(vid.id, file))) alert("Not enough storage: this video will disappear after reload.");
  uwVideos.unshift(vid); await earn("video"); upBtn.disabled = false; saveLocal(); renderVideos(); renderShorts();
  if (prog) prog.style.display = "none";
  $("videoTitleInput").value = ""; $("videoDescInput").value = ""; tempVideoURL = ""; $("videoInput").value = ""; $("videoFileName").textContent = "";
  const pv = $("videoPreview"); if (pv) pv.style.display = "none";
  alert("🚀 Video Posted! +25 Coins! It is now in Shorts too!");
  await savePostToCloud("🎬 New Video: " + title, cat); await loadCloud();
}
function likeVideo(id) { if (supabaseClient) return cloudLike("video", id); const v = uwVideos.find(x => x.id == id); if (v) { v.likes = (v.likes || 0) + 1; saveLocal(); renderVideos(); renderShorts(); } }
function deleteVideo(id) { if (!confirm("Delete video?")) return;
  const v = uwVideos.find(x => x.id == id);
  if (supabaseClient && v?.path) {
    safeCloud(async () => { await supabaseClient.storage.from("uw-videos").remove([v.path]); await supabaseClient.from("uw_videos").delete().eq("id", v.id); }).then(loadCloud);
    return;
  }
  uwVideos = uwVideos.filter(x => x.id != id); mediaDB("readwrite", st => st.delete(Number(id))).catch(() => {}); saveLocal(); renderVideos(); renderShorts(); }
function renderVideos() {
  const list = $("videoList"); if (!list) return;
  renderFilterPickers();
  const q = ($("videoSearch")?.value || "").toLowerCase();
  let vids = [...uwVideos];
  if (q) vids = vids.filter(v => (v.title + v.desc + v.category).toLowerCase().includes(q));
  if (vids.length === 0) { list.innerHTML = `<div class="card" style="text-align:center"><p>No videos yet! Upload your first one 🔥</p></div>`; return; }
  list.innerHTML = vids.map(v => `<div class="card"><video src="${esc(v.url)}" controls playsinline preload="metadata" style="width:100%;border-radius:14px;max-height:300px;background:#000;filter:${getFilterCss(v.filter)}"></video><h3 style="margin-top:8px">${esc(v.title)}</h3><p style="font-size:13px;opacity:.8">${esc(v.desc)} • ${esc(v.category)} • 👁️ ${v.views || 0}</p><p style="font-size:12px">By ${esc(v.user)} • 🎵 ${esc(v.music || "None")}</p><div style="display:flex;gap:6px;margin-top:8px"><button class="btn2" data-vlike="${v.id}">❤️ ${v.likes || 0}</button>${v.email === currentUserEmail || isAdmin ? `<button class="btn2" data-vdel="${v.id}">🗑️ Delete</button>` : ""}<button class="btn2" data-vrep="${v.id}">🚨 Report</button></div></div>`).join("");
  list.querySelectorAll("[data-vlike]").forEach(b => b.addEventListener("click", () => likeVideo(b.dataset.vlike)));
  list.querySelectorAll("[data-vrep]").forEach(b => b.addEventListener("click", () => reportPost("video " + b.dataset.vrep)));
  list.querySelectorAll("[data-vdel]").forEach(b => b.addEventListener("click", () => deleteVideo(b.dataset.vdel)));
}
function renderShorts() {
  const cont = $("shortsContainer"); if (!cont) return;
  let vids = [...uwVideos];
  if (shortsFilter === "trending") vids = vids.sort((a, b) => (b.likes || 0) - (a.likes || 0));
  if (shortsFilter === "mine") vids = vids.filter(v => v.email === currentUserEmail);
  if (shortsFilter !== "all" && shortsFilter !== "trending" && shortsFilter !== "mine") vids = vids.filter(v => (v.category || "").toLowerCase().includes(shortsFilter));
  if (vids.length === 0) { cont.innerHTML = `<div class="shortSlide"><div style="text-align:center;padding:20px"><div style="font-size:50px">▶️</div><p>No Shorts yet! Upload a vertical video 🔥</p></div></div>`; $("shortsCounter").textContent = "0 / 0"; return; }
  if (shortsIndex >= vids.length) shortsIndex = 0;
  if (shortsIndex < 0) shortsIndex = vids.length - 1;
  const v = vids[shortsIndex];
  cont.innerHTML = `<div class="shortSlide"><video src="${esc(v.url)}" controls ${$("shorts").classList.contains("active") ? "autoplay" : ""} loop playsinline style="filter:${getFilterCss(v.filter)}"></video><div style="position:absolute;left:12px;bottom:16px;right:70px;z-index:5"><b>${esc(v.user)}</b><p style="font-size:13px">${esc(v.title)}</p><p style="font-size:12px;opacity:.8">${esc(v.category)} • 🎵 ${esc(v.music || "None")}</p></div><div style="position:absolute;right:10px;bottom:90px;display:flex;flex-direction:column;gap:14px;z-index:5"><button class="btn2" data-slike="${v.id}" style="border-radius:50%;width:52px;height:52px">❤️<br><small>${v.likes || 0}</small></button></div></div>`;
  cont.querySelector("[data-slike]")?.addEventListener("click", () => likeVideo(v.id));
  $("shortsCounter").textContent = (shortsIndex + 1) + " / " + vids.length;
}
function nextShort() { shortsIndex++; renderShorts(); }
function prevShort() { shortsIndex--; renderShorts(); }
function renderFilterPickers() {
  const fp = $("filterPicker"); if (fp) fp.innerHTML = FILTERS.map(f => `<span class="chip" data-sfilter="${f.name}" style="${selectedFilter === f.name ? 'background:linear-gradient(90deg,#7c3aed,#db2777);border:none' : ''}">${f.name}</span>`).join("");
  const mp = $("musicPicker"); if (mp) mp.innerHTML = MUSICS.map(m => `<span class="chip" data-music="${m}" style="${selectedMusic === m ? 'background:linear-gradient(90deg,#f59e0b,#ef4444);border:none' : ''}">🎵 ${m}</span>`).join("");
  const up = $("uploadFilterPicker"); if (up) up.innerHTML = FILTERS.map(f => `<span class="chip" data-ufilter="${f.name}" style="${selectedFilterForUpload === f.name ? 'background:linear-gradient(90deg,#7c3aed,#db2777);border:none' : ''}">${f.name}</span>`).join("");
  document.querySelectorAll("[data-sfilter]").forEach(el => el.addEventListener("click", () => { selectedFilter = el.dataset.sfilter; renderFilterPickers(); }));
  document.querySelectorAll("[data-music]").forEach(el => el.addEventListener("click", () => { selectedMusic = el.dataset.music; renderFilterPickers(); }));
  document.querySelectorAll("[data-ufilter]").forEach(el => el.addEventListener("click", () => { selectedFilterForUpload = el.dataset.ufilter; renderFilterPickers(); }));
  const ss = $("selectedStyle"); if (ss) ss.textContent = "Selected: " + selectedFilter + " + " + selectedMusic;
}
function playSong(name) {
  const np = $("nowPlaying"); if (np) np.textContent = "▶️ Playing: " + name + " 🎵";
  alert("🎵 Playing " + name + " for you! Enjoy Boss 🔥");
}
function renderMusic() {
  const list = $("musicList"); if (!list) return;
  list.innerHTML = SONGS.map(s => `<div class="card"><b>${esc(s.name)}</b><p style="font-size:12px;opacity:.7">${esc(s.artist)} • ${s.plays.toLocaleString()} plays</p><button class="btn2" data-play="${esc(s.name)}" style="margin-top:8px">▶️ Play</button></div>`).join("");
  list.querySelectorAll("[data-play]").forEach(b => b.addEventListener("click", () => playSong(b.dataset.play)));
}
async function uploadFile() {
  const fi = $("fileInput"); if (!fi.files[0]) { alert("Choose a file first!"); return; }
  const name = $("fileNameInput").value.trim() || fi.files[0].name;
  const desc = $("fileDescInput").value.trim();
  const id = Date.now();
  if (!(await putMedia(id, fi.files[0]))) { alert("Not enough storage for this file."); return; }
  uwFiles.unshift({ id, name, desc, fileName: fi.files[0].name, user: uwUser ? uwUser.name : "You", time: Date.now() });
  saveLocal(); renderFiles(); alert("📤 File saved!");
}
function renderFiles() {
  const list = $("fileList"); if (!list) return;
  if (uwFiles.length === 0) { list.innerHTML = `<div class="card"><p>No files yet.</p></div>`; return; }
  list.innerHTML = uwFiles.map(f => `<div class="card"><b>${esc(f.name)}</b><p style="font-size:12px">${esc(f.desc)} • By ${esc(f.user)}</p><button class="btn2" data-dl="${f.id}">⬇️ Download</button></div>`).join("");
  list.querySelectorAll("[data-dl]").forEach(b => b.addEventListener("click", async () => {
    const f = uwFiles.find(x => x.id == b.dataset.dl), blob = await getMedia(f.id);
    if (!blob) { alert("File not on this device. Upload it again."); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = f.fileName; a.click();
  }));
}
async function enterPortal(name) {
  const got = await earn("portal"); alert("🌍 Entering " + name + (got ? "! +20 Coins!" : "!"));
  if (name === "Neon Nairobi") showTab("shorts");
  if (name === "Candy Land") showTab("uwmusic");
  if (name === "Space") showTab("world");
  if (name === "Dream") showTab("ai");
}
function renderWorld() {
  const ii = $("islandInfo"); if (ii) ii.textContent = "Neon Nairobi 🌃";
  const qi = $("questInfo"); if (qi) qi.textContent = "Post 3 times + Upload 1 video";
}
function aiAddMsg(text, who) {
  const box = $("aiBox"); if (!box) return;
  const d = document.createElement("div"); d.className = "msg " + (who === "me" ? "me" : "ai"); d.textContent = text;
  box.appendChild(d); box.scrollTop = box.scrollHeight;
}
async function sendAI() {
  const inp = $("aiInput"); const q = inp.value.trim(); if (!q) return;
  aiAddMsg(q, "me"); inp.value = "";
  const typing = $("aiTyping"); if (typing) typing.style.display = "block";
  const reply = await juliDo(q);
  if (typing) typing.style.display = "none";
  aiAddMsg(reply, "ai");
}
async function juliDo(q) {
  const lower = q.toLowerCase();
  if (/suicid|kill myself|want to die|end my life|hurt myself|self.?harm|cutting myself/.test(lower)) return "I'm really sorry you're hurting. You matter, and you don't have to face this alone. Please tell a trusted adult now, or call Childline Kenya on 116 (free, for under 18s) or the Kenya Red Cross on 1199. If you're in danger right now, call 999 or 112.";
  const cmd = /^\s*(juli[,:]?\s+)?post\b/i; // only post when asked to
  if (cmd.test(q)) {
    const text = q.replace(cmd, "").trim() || "Hello UW from JULI 🔥";
    if (!(await savePostToCloud("🤖 JULI: " + text, "🧠 AI"))) return "I couldn't post that. Try again.";
    await earn("post"); await loadCloud();
    return "✅ Posted to MENU: '" + text + "'";
  }
  if (lower.includes("play") || lower.includes("music") || lower.includes("song")) {
    let song = "Gengetone Hype";
    if (lower.includes("amapiano")) song = "Amapiano Vibes";
    if (lower.includes("afro")) song = "Afrobeat";
    if (lower.includes("drill")) song = "Drill";
    playSong(song); return "🎵 Playing " + song + " for you! Enjoy Boss 🔥";
  }
  if (lower.includes("quest")) { return (await earn("quest")) ? "🎮 New Quest: Post 3 times + Upload 1 video! I gave you +150 Coins! Go slay!" : "🎮 You already got today's quest. Come back tomorrow!"; }
  if (lower.includes("short") || lower.includes("video")) { showTab("shorts"); return "▶️ Opening Shorts for you! Swipe up for next video!"; }
  if (lower.includes("coin")) return "💰 You have " + uwCoins + " Coins! Post = +10, Video = +25, Daily = +100, Quest = +150.";
  if (/\b(hello|hi|wassup)\b/.test(lower)) return "Wassup Boss 🔥 I'm JULI, your UW bestie! Try: 'JULI post Hello UW' or 'JULI play Amapiano'";
  if (lower.includes("who are you") || lower.includes("your name")) return "I'm JULI 🤖 - UW's AI bestie, made by Boss Juliz 👑.";
  if (lower.includes("help")) return "I can do: Post, Play Music, Give Quest, Show Shorts, Check Coins, Chat. Try 'JULI give me a quest' 🔥";
  if (lower.includes("love") || lower.includes("sad") || lower.includes("lonely")) return "Hey, I got you 💜 You are not alone in UW. Post your vibe in MENU, someone will vibe with you. You are loved, Boss!";
  return "Nice! 🔥 Tell me more — I can post, play music, give quests, or show shorts. Try 'JULI give me a quest'";
}
function renderProfile() {
  if (!uwUser) return;
  $("profileAvatar").textContent = uwUser.name.charAt(0).toUpperCase();
  $("profileName").textContent = uwUser.name;
  $("profileSub").textContent = "Level " + (uwUser.level || 1);
  $("statPosts").textContent = uwPosts.filter(p => p.email === currentUserEmail).length + " Posts";
  $("statCoins").textContent = uwCoins + " Coins";
  $("statStreak").textContent = (uwUser.streak || 1) + " Day 🔥";
  $("statLevel").textContent = "Lv " + (uwUser.level || 1);
  $("loggedEmail").textContent = currentUserEmail;
  $("securityInfo").textContent = "✅ Email: " + currentUserEmail + " • Coins: " + uwCoins;
  $("vibeStats").textContent = `Posts: ${uwPosts.filter(p => p.email === currentUserEmail).length} • Videos: ${uwVideos.filter(v => v.email === currentUserEmail).length} • Coins: ${uwCoins}`;
  $("myWarnings").textContent = uwUser.warnings ? `⚠️ Warnings: ${uwUser.warnings}/3` : "";
  updateCoinsUI();
}
async function changePassword() {
  const oldP = $("oldPassInput").value; const newP = $("newPassInput").value;
  if (!oldP || !newP) { alert("Fill old + new password!"); return; }
  if (newP.length < 8) { alert("New password must be 8+ chars!"); return; }
  if (supabaseClient) {
    const check = await supabaseClient.auth.signInWithPassword({ email: currentUserEmail, password: oldP });
    if (check.error) { alert("Wrong old password!"); return; }
    const { error } = await supabaseClient.auth.updateUser({ password: newP });
    alert(error ? error.message : "✅ Password changed!"); return;
  }
  const oldHash = await hashPass(oldP);
  if (uwUser.passHash && uwUser.passHash !== oldHash) { alert("Wrong old password!"); return; }
  uwUser.passHash = await hashPass(newP); delete uwUser.pass;
  saveLocal(); alert("✅ Password changed!"); $("oldPassInput").value = ""; $("newPassInput").value = "";
}
function saveName() {
  const v = $("nameInput").value.trim(); if (!v || !uwUser) return;
  uwUser.name = v.slice(0, 20); saveLocal(); syncUserToCloud().then(() => { $("myNameLabel").textContent = uwUser.name; renderProfile(); });
  $("myNameLabel").textContent = v; $("myAvatar").textContent = v.charAt(0).toUpperCase(); $("menuGreet").textContent = "Wassup " + v + " 🔥"; renderProfile(); renderFeed(); alert("✅ Username saved: " + v);
}
function renderRules() {
  const el = $("rulesList"); if (!el) return;
  el.innerHTML = RULES.map(r => `<div class="card" style="border-left:4px solid #f59e0b"><p>${esc(r)}</p></div>`).join("");
}
function renderAdmin() {
  if (!isAdmin) return;
  $("adminStats").textContent = `Users: ${uwUsers.length} • Posts: ${uwPosts.length} • Videos: ${uwVideos.length}`;
  const q = ($("adminSearch")?.value || "").toLowerCase();
  let users = [...uwUsers]; if (q) users = users.filter(u => (u.name + u.email).toLowerCase().includes(q));
  $("userCount").textContent = users.length;
  $("adminUserList").innerHTML = users.length === 0 ? "<p>No users.</p>" : users.map((u, idx) => {
    const realIdx = uwUsers.indexOf(u);
    return `<div class="card"><b>${esc(u.name)}</b> ${u.isAdmin ? "👑" : ""} ${u.blocked ? "⛔ BLOCKED" : ""}<br><small>${esc(u.email)} • 💰 ${u.coins} • ⚠️ ${u.warnings || 0}/3</small><div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap"><button class="btn2" data-warn="${realIdx}">⚠️ Warn</button><button class="btn2" data-block="${realIdx}">${u.blocked ? "✅ Unblock" : "⛔ Block"}</button><button class="btnDanger" data-del="${realIdx}">🗑️ Delete</button><button class="btn2" data-madmin="${realIdx}">👑 Admin</button></div></div>`;
  }).join("");
  $("adminUserList").querySelectorAll("[data-warn]").forEach(b => b.addEventListener("click", () => warnUser(+b.dataset.warn)));
  $("adminUserList").querySelectorAll("[data-block]").forEach(b => b.addEventListener("click", () => blockUser(+b.dataset.block)));
  $("adminUserList").querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => deleteUser(+b.dataset.del)));
  $("adminUserList").querySelectorAll("[data-madmin]").forEach(b => b.addEventListener("click", () => makeAdmin(+b.dataset.madmin)));
  if (supabaseClient) $("adminUserList").querySelectorAll("[data-warn],[data-del],[data-madmin]").forEach(b => b.remove());
  const rep = $("adminReports");
  if (supabaseClient) $("clearReportsBtn").style.display = "none";
  else if (rep) {
    const reports = loadJSON("uw_reports", []);
    rep.innerHTML = reports.length === 0 ? `<p style="opacity:.7">No reports. UW is clean ✅</p>` : reports.map(r => `<p>🚨 Post ${esc(r.postId)} reported by ${esc(r.by)} • ${new Date(r.time).toLocaleString()}</p>`).join("");
  }
  const logs = $("adminSecurityLogs");
  if (logs) logs.innerHTML = `<p>✅ Last login: ${esc(currentUserEmail)}</p><p>✅ Users: ${uwUsers.length} • Posts: ${uwPosts.length}</p><p>✅ Cloud: ${supabaseClient ? "Supabase Connected ☁️" : "Local Mode"}</p>`;
  const ann = localStorage.getItem("uw_announce") || "";
  const ca = $("currentAnnouncement"); if (ca) ca.textContent = ann ? "Current: " + ann : "";
  const ab = $("announceBanner"); if (ab) { if (ann) { ab.style.display = "block"; ab.innerHTML = `<h3>📢 Announcement 👑</h3><p>${esc(ann)}</p>`; } else ab.style.display = "none"; }
}
function warnUser(idx) {
  const u = uwUsers[idx]; if (!u) return;
  u.warnings = (u.warnings || 0) + 1;
  if (u.warnings >= 3) { u.blocked = true; alert(`⛔ ${u.name} got 3 warnings → AUTO BLOCKED!`); }
  else alert(`⚠️ Warned ${u.name} - Now ${u.warnings}/3 warnings`);
  if (uwUser && uwUser.email === u.email) uwUser.warnings = u.warnings;
  saveLocal(); renderAdmin(); renderProfile();
}
async function blockUser(idx) {
  const u = uwUsers[idx]; if (!u) return;
  if (u.email === currentUserEmail) { alert("Can't block yourself Boss! 👑"); return; }
  if (supabaseClient) {
    const { error } = await supabaseClient.rpc("set_blocked", { target: u.email, value: !u.blocked });
    if (error) { alert(error.message); return; }
  }
  u.blocked = !u.blocked; alert(u.blocked ? `⛔ Blocked ${u.name}` : `✅ Unblocked ${u.name}`); saveLocal(); renderAdmin();
}
function deleteUser(idx) {
  const u = uwUsers[idx]; if (!u) return;
  if (u.email === currentUserEmail) { alert("Can't delete Boss! 👑"); return; }
  if (!confirm("Delete " + u.name + " forever?")) return;
  uwUsers.splice(idx, 1); uwPosts = uwPosts.filter(p => p.email !== u.email); saveLocal(); renderAdmin(); renderFeed(); alert("🗑️ Deleted " + u.name);
}
function makeAdmin(idx) {
  const u = uwUsers[idx]; if (!u) return;
  u.isAdmin = !u.isAdmin; alert(u.isAdmin ? `👑 ${u.name} is now Admin!` : `Removed Admin from ${u.name}`); saveLocal(); renderAdmin();
}
async function sendAnnouncement() {
  const txt = $("adminAnnounceInput").value.trim(); if (!txt) { alert("Type announcement first!"); return; }
  if (supabaseClient) {
    const { error } = await supabaseClient.from("uw_announce").insert([{ content: txt }]);
    if (error) { alert(error.message); return; }
  }
  localStorage.setItem("uw_announce", txt); $("adminAnnounceInput").value = ""; renderAdmin(); alert("📢 Announcement sent to all!");
}
document.addEventListener("DOMContentLoaded", () => {
  renderFilterPickers(); renderRules();
  const announce = localStorage.getItem("uw_announce");
  if (announce) { const ab = $("announceBanner"); if (ab) { ab.style.display = "block"; ab.innerHTML = `<h3>📢 Announcement 👑</h3><p>${esc(announce)}</p>`; } }
  $("signupBtn")?.addEventListener("click", doSignUp);
  $("loginBtn")?.addEventListener("click", doLogin);
  $("toLoginLink")?.addEventListener("click", showLogin);
  $("toSignupLink")?.addEventListener("click", showSignup);
  document.querySelectorAll("#mainTabs button[data-tab]").forEach(b => b.addEventListener("click", () => showTab(b.dataset.tab)));
  document.querySelectorAll("[data-tab-link]").forEach(el => el.addEventListener("click", () => showTab(el.dataset.tabLink)));
  document.querySelectorAll("[data-filter]").forEach(el => el.addEventListener("click", () => menuFilter(el.dataset.filter)));
  $("claimDailyBtn")?.addEventListener("click", claimDaily);
  $("addStoryBtn")?.addEventListener("click", addStory);
  $("postBtn")?.addEventListener("click", doPost);
  document.querySelectorAll("[data-mood]").forEach(el => el.addEventListener("click", () => setMood(el.dataset.mood)));
  document.querySelectorAll("[data-shorts-filter]").forEach(b => b.addEventListener("click", () => { shortsFilter = b.dataset.shortsFilter; shortsIndex = 0; renderShorts(); }));
  $("prevShortBtn")?.addEventListener("click", prevShort);
  $("nextShortBtn")?.addEventListener("click", nextShort);
  $("applyStyleBtn")?.addEventListener("click", () => { selectedFilterForUpload = selectedFilter; selectedMusicForUpload = selectedMusic; alert("✅ Style saved! Now upload in Videos tab - it will use: " + selectedFilter + " + " + selectedMusic); showTab("videos"); });
  $("videoDropZone")?.addEventListener("click", () => $("videoInput").click());
  $("videoInput")?.addEventListener("change", previewVideo);
  $("uploadVideoBtn")?.addEventListener("click", uploadVideo);
  $("videoSearch")?.addEventListener("input", renderVideos);
  document.querySelectorAll("[data-song]").forEach(b => b.addEventListener("click", () => playSong(b.dataset.song)));
  $("uploadFileBtn")?.addEventListener("click", uploadFile);
  $("questBtn")?.addEventListener("click", () => juliDo("give_quest").then(r => alert(r)));
  document.querySelectorAll("[data-portal]").forEach(el => el.addEventListener("click", () => enterPortal(el.dataset.portal)));
  $("sendAiBtn")?.addEventListener("click", sendAI);
  $("aiInput")?.addEventListener("keydown", e => { if (e.key === "Enter") sendAI(); });
  document.querySelectorAll("[data-quick]").forEach(el => el.addEventListener("click", () => { showTab("ai"); $("aiInput").value = el.dataset.quick; sendAI(); }));
  $("changePassBtn")?.addEventListener("click", changePassword);
  $("logoutAllBtn")?.addEventListener("click", () => { doLogout("global"); });
  $("saveNameBtn")?.addEventListener("click", saveName);
  $("claim100Btn")?.addEventListener("click", claimDaily);
  $("logoutBtn")?.addEventListener("click", doLogout);
  $("agreeRulesBtn")?.addEventListener("click", () => alert("✅ Thanks for agreeing to UW Rules!"));
  $("adminSearch")?.addEventListener("input", renderAdmin);
  $("announceBtn")?.addEventListener("click", sendAnnouncement);
  $("clearReportsBtn")?.addEventListener("click", () => { try { localStorage.setItem("uw_reports", "[]"); } catch {} renderAdmin(); });
  $("exportUsersBtn")?.addEventListener("click", () => {
    const data = JSON.stringify(uwUsers, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "uw-users.json"; a.click();
    alert("📥 Exported " + uwUsers.length + " users!");
  });
  $("refillCoinsBtn")?.addEventListener("click", () => { if (!isAdmin) return; earn("refill").then(() => alert("💰 Refilled!")); });
  document.addEventListener("input", e => {
    if (e.target && e.target.id === "suPass") {
      const v = e.target.value; const el = $("passStrength"); if (!el) return;
      if (v.length < 4) el.textContent = "❌ Too short";
      else if (v.length < 8) el.textContent = "⚠️ Weak - need 8+";
      else if (v.length < 12) el.textContent = "✅ Good";
      else el.textContent = "🔥 Strong!";
    }
  });
  let startY = 0;
  document.addEventListener("touchstart", e => { startY = $("shortsContainer").contains(e.target) ? e.touches[0].clientY : null; }, { passive: true });
  document.addEventListener("touchend", e => {
    if (startY === null) return;
    const endY = e.changedTouches[0].clientY; const diff = startY - endY;
    const shortsPage = $("shorts");
    if (shortsPage && shortsPage.classList.contains("active") && Math.abs(diff) > 60) {
      if (diff > 0) nextShort(); else prevShort();
    }
  }, { passive: true });
  $("shortsContainer").addEventListener("dblclick", () => $("shortsContainer").querySelector("[data-slike]")?.click());
  restoreVideos();
  $("liPass").addEventListener("keydown", e => { if (e.key === "Enter") doLogin(); });
  const linkError = new URLSearchParams(location.hash.slice(1)).get("error_description");
  if (linkError) setTimeout(() => { showLogin(); showError("authError", linkError); });
  const showAuth = () => { $("authScreen").style.display = "flex"; $("mainApp").style.display = "none"; };
  if (supabaseClient) {
    showAuth();
    supabaseClient.auth.getSession().then(({ data }) => { if (data.session) cloudEnter(data.session.user); });
  } else if (!loadUserFromAccount()) showAuth();
});
window.doSignUp = doSignUp;
window.doLogin = doLogin;
window.showTab = showTab;if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}