// ===== UI elements =====
const messagesEl = document.getElementById("messages");
const form = document.getElementById("chatForm");
const input = document.getElementById("input");
const sendBtn = document.getElementById("sendBtn");
const stopBtn = document.getElementById("stopBtn");
const statusEl = document.getElementById("status");
const welcome = document.getElementById("welcome");
const themeBtn = document.getElementById("themeBtn");
const menuBtn = document.getElementById("menuBtn");
const sidebar = document.getElementById("sidebar");
const newChatBtn = document.getElementById("newChatBtn");
const statusDot = document.getElementById("statusDot");
const attachBtn = document.getElementById("attachBtn");
const fileInput = document.getElementById("fileInput");
const attachmentsEl = document.getElementById("attachments");
const historyListEl = document.getElementById("historyList");
const chatTitleEl = document.getElementById("chatTitle");
const dropOverlay = document.getElementById("dropOverlay");
const searchInput = document.getElementById("searchInput");
const scrollBottomBtn = document.getElementById("scrollBottomBtn");

// ===== State =====
let pendingFiles = [];
let history = [];
let chats = {};
let currentChatId = null;
let abortController = null;
let searchQuery = "";

// Risk-level word -> badge color class (used by highlightRiskLevels, defined
// later). Declared up here because loadChat() below can call it immediately
// while restoring saved chats, before the rest of the script has run.
const RISK_BADGE_MAP = { "حرجة": "critical", "مرتفعة": "high", "متوسطة": "medium", "منخفضة": "low" };

// ===== marked setup =====
marked.setOptions({
  breaks: true, gfm: true,
  highlight(code, lang) {
    if (lang && hljs.getLanguage(lang)) { try { return hljs.highlight(code, { language: lang }).value; } catch {} }
    return hljs.highlightAuto(code).value;
  },
});

// ===== Apply settings =====
applyTheme(); applyLanguage(); applyFontSize();
document.getElementById("modelName").textContent = settings.model;

// ===== Load chats =====
chats = JSON.parse(localStorage.getItem("farmbot_chats") || "{}");
currentChatId = localStorage.getItem("farmbot_current") || null;
if (!currentChatId || !chats[currentChatId]) newChat();
else loadChat(currentChatId);
renderHistoryList();

// ===== Theme quick toggle =====
themeBtn.addEventListener("click", () => {
  settings.theme = settings.theme === "dark" ? "light" : "dark";
  applyTheme(); saveSettings();
});

// ===== Settings modal =====
const settingsBtn = document.getElementById("settingsBtn");
const settingsModal = document.getElementById("settingsModal");
const setTemp = document.getElementById("setTemp");
const tempVal = document.getElementById("tempVal");
const setFont = document.getElementById("setFont");
const fontVal = document.getElementById("fontVal");
const setModelSel = document.getElementById("setModel");

setTemp.addEventListener("input", () => tempVal.textContent = setTemp.value);
setFont.addEventListener("input", () => fontVal.textContent = setFont.value);

// الموديل متحكم فيه من app.py (متغير البيئة GEMINI_MODEL) — هنا بس أسماء للعرض.
// لو عايز موديل مختلف، غيّر GEMINI_MODEL في السيرفر مش هنا.
const AVAILABLE_MODELS = ["gemini-3.1-flash-lite", "gemini-2.5-flash-lite", "gemini-3.5-flash"];
async function loadModelOptions(selected) {
  setModelSel.innerHTML = "";
  let names = [...AVAILABLE_MODELS];
  if (!names.includes(selected)) names.unshift(selected);
  names.forEach((n) => {
    const opt = document.createElement("option");
    opt.value = n; opt.textContent = n; if (n === selected) opt.selected = true;
    setModelSel.appendChild(opt);
  });
}

async function openSettings() {
  document.getElementById("setLang").value = settings.lang;
  document.getElementById("setTheme").value = settings.theme;
  document.getElementById("setSystem").value = settings.systemPrompt;
  document.getElementById("setAutoSpeak").value = settings.autoSpeak;
  setTemp.value = settings.temperature; tempVal.textContent = settings.temperature;
  document.getElementById("setMaxTokens").value = settings.maxTokens;
  setFont.value = settings.fontSize; fontVal.textContent = settings.fontSize;
  await loadModelOptions(settings.model);
  settingsModal.hidden = false;
}
function closeSettings() { settingsModal.hidden = true; }
settingsBtn.addEventListener("click", openSettings);
document.getElementById("closeSettings").addEventListener("click", closeSettings);
document.getElementById("cancelSettings").addEventListener("click", closeSettings);
document.getElementById("refreshModels").addEventListener("click", () => loadModelOptions(setModelSel.value || settings.model));
settingsModal.addEventListener("click", (e) => { if (e.target === settingsModal) closeSettings(); });
document.getElementById("saveSettings").addEventListener("click", () => {
  settings.lang = document.getElementById("setLang").value;
  settings.model = setModelSel.value || CONFIG.MODEL;
  settings.theme = document.getElementById("setTheme").value;
  settings.systemPrompt = document.getElementById("setSystem").value.trim() || CONFIG.SYSTEM_PROMPT;
  settings.temperature = parseFloat(setTemp.value);
  settings.maxTokens = parseInt(document.getElementById("setMaxTokens").value) || 0;
  settings.fontSize = parseInt(setFont.value) || 15;
  settings.autoSpeak = document.getElementById("setAutoSpeak").value;
  saveSettings();
  applyTheme(); applyLanguage(); applyFontSize();
  document.getElementById("modelName").textContent = settings.model;
  if (chats[currentChatId] && (chats[currentChatId].title === "New chat" || chats[currentChatId].title === "محادثة جديدة"))
    chatTitleEl.textContent = t("newChatTitle");
  closeSettings();
});

// ===== Sidebar tools: export / import / clear =====
newChatBtn.addEventListener("click", () => { newChat(); renderHistoryList(); sidebar.classList.remove("open"); });
menuBtn?.addEventListener("click", () => sidebar.classList.toggle("open"));

document.getElementById("exportBtn").addEventListener("click", () => {
  const data = JSON.stringify(chats[currentChatId] || {}, null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = (chats[currentChatId]?.title || "chat") + ".json";
  a.click(); URL.revokeObjectURL(a.href);
});
const importFile = document.getElementById("importFile");
document.getElementById("importBtn").addEventListener("click", () => importFile.click());
importFile.addEventListener("change", async (e) => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const obj = JSON.parse(await file.text());
    if (!obj.messages) throw new Error();
    const id = "c_" + Date.now();
    chats[id] = { title: obj.title || "Imported chat", messages: obj.messages };
    persist(); loadChat(id); renderHistoryList();
  } catch { alert("Invalid chat file."); }
  importFile.value = "";
});
document.getElementById("clearAllBtn").addEventListener("click", () => {
  if (!confirm(t("confirmClear"))) return;
  chats = {}; localStorage.removeItem("farmbot_chats");
  newChat(); renderHistoryList();
});

// ===== Search =====
searchInput.addEventListener("input", () => { searchQuery = searchInput.value.toLowerCase(); renderHistoryList(); });

// ===== Rename chat (double-click title) =====
chatTitleEl.addEventListener("dblclick", () => {
  const cur = chats[currentChatId]; if (!cur) return;
  const inp = document.createElement("input");
  inp.value = cur.title; chatTitleEl.textContent = ""; chatTitleEl.appendChild(inp); inp.focus(); inp.select();
  const done = () => {
    cur.title = inp.value.trim() || cur.title;
    chatTitleEl.textContent = cur.title; persist(); renderHistoryList();
  };
  inp.addEventListener("blur", done);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") inp.blur(); });
});

// ===== Suggestions =====
document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => { input.value = chip.textContent; form.requestSubmit(); });
});

// ===== Voice input (Speech-to-Text) =====
const micBtn = document.getElementById("micBtn");
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null, recording = false;
if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.onstart = () => { recording = true; micBtn.classList.add("recording"); micBtn.textContent = "⏺"; };
  recognition.onend = () => { recording = false; micBtn.classList.remove("recording"); micBtn.textContent = "🎤"; };
  recognition.onerror = () => { recording = false; micBtn.classList.remove("recording"); micBtn.textContent = "🎤"; };
  recognition.onresult = (e) => {
    let transcript = "";
    for (let i = e.resultIndex; i < e.results.length; i++) transcript += e.results[i][0].transcript;
    input.value = transcript;
    input.style.height = "auto"; input.style.height = input.scrollHeight + "px";
  };
  micBtn.addEventListener("click", () => {
    if (recording) { recognition.stop(); return; }
    recognition.lang = speechLocale();
    try { recognition.start(); } catch {}
  });
} else {
  micBtn.addEventListener("click", () => alert(t("micUnsupported")));
}

// ===== Text-to-Speech =====
let speakingBtn = null;
function speak(text, btn) {
  if (!("speechSynthesis" in window)) return;
  if (speechSynthesis.speaking) {
    speechSynthesis.cancel();
    if (speakingBtn) { speakingBtn.textContent = t("speak"); speakingBtn.classList.remove("speaking"); }
    if (speakingBtn === btn) { speakingBtn = null; return; }
  }
  const u = new SpeechSynthesisUtterance(stripMarkdown(text));
  u.lang = speechLocale();
  u.onend = () => { if (btn) { btn.textContent = t("speak"); btn.classList.remove("speaking"); } speakingBtn = null; };
  if (btn) { btn.textContent = t("stopSpeak"); btn.classList.add("speaking"); speakingBtn = btn; }
  speechSynthesis.speak(u);
}
function stripMarkdown(md) {
  return (md || "")
    .replace(/```[\s\S]*?```/g, " code block ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[#*_>~\-]/g, " ")
    .replace(/\[(.*?)\]\(.*?\)/g, "$1")
    .replace(/\s+/g, " ").trim();
}

// ===== Keyboard shortcuts =====
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "k") { e.preventDefault(); newChat(); renderHistoryList(); }
  if (e.key === "Escape") {
    if (!settingsModal.hidden) closeSettings();
    else if (abortController && !stopBtn.hidden) abortController.abort();
  }
});

// ===== Connection check (باك إند Flask بتاعنا: /api/health) =====
async function checkStatus() {
  try {
    const res = await fetch(`${CONFIG.BASE_URL}/api/health`);
    const data = await res.json();
    if (!res.ok || !data.key_configured) throw new Error("no-key");
    statusEl.textContent = t("connected"); statusEl.className = "status online"; statusDot.className = "dot online";
    if (data.model) document.getElementById("modelName").textContent = data.model;
  } catch (err) {
    const msg = err?.message === "no-key" ? "GEMINI_API_KEY not set" : t("disconnected");
    statusEl.textContent = msg; statusEl.className = "status offline"; statusDot.className = "dot offline";
  }
}
checkStatus();

// ===== Textarea =====
input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = input.scrollHeight + "px"; });
input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });

// ===== Scroll to bottom button =====
messagesEl.addEventListener("scroll", () => {
  const nearBottom = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 120;
  scrollBottomBtn.hidden = nearBottom;
});
scrollBottomBtn.addEventListener("click", () => { messagesEl.scrollTop = messagesEl.scrollHeight; });
function scrollDown() { messagesEl.scrollTop = messagesEl.scrollHeight; }

// ===== Files: button + paste + drag =====
attachBtn.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async (e) => { for (const f of e.target.files) await addFile(f); fileInput.value = ""; renderAttachments(); });
input.addEventListener("paste", async (e) => {
  for (const item of e.clipboardData.items) {
    if (item.type.startsWith("image/")) { const f = item.getAsFile(); if (f) { await addFile(f); renderAttachments(); } }
  }
});
let dragDepth = 0;
window.addEventListener("dragenter", (e) => { e.preventDefault(); dragDepth++; dropOverlay.classList.add("active"); });
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("dragleave", (e) => { e.preventDefault(); if (--dragDepth <= 0) dropOverlay.classList.remove("active"); });
window.addEventListener("drop", async (e) => {
  e.preventDefault(); dragDepth = 0; dropOverlay.classList.remove("active");
  for (const f of e.dataTransfer.files) await addFile(f);
  renderAttachments();
});

async function addFile(file) {
  const sizeMB = file.size / (1024 * 1024);
  if (sizeMB > CONFIG.MAX_FILE_MB) { alert(`"${file.name}" is larger than ${CONFIG.MAX_FILE_MB}MB`); return; }
  const ext = file.name.split(".").pop().toLowerCase();
  const isImage = file.type.startsWith("image/");
  const isText = CONFIG.TEXT_EXTENSIONS.includes(ext) || file.type.startsWith("text/");
  if (isImage) {
    const dataUrl = await readAs(file, "dataURL");
    // keep full data URL for OpenAI image_url format
    pendingFiles.push({ name: file.name, kind: "image", dataUrl, ext });
  } else if (isText) {
    const text = await readAs(file, "text");
    pendingFiles.push({ name: file.name, kind: "text", text, ext });
  } else { alert(`File type of "${file.name}" is not supported.`); }
}
function readAs(file, type) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result); r.onerror = reject;
    type === "dataURL" ? r.readAsDataURL(file) : r.readAsText(file);
  });
}
function renderAttachments() {
  attachmentsEl.innerHTML = "";
  pendingFiles.forEach((f, i) => {
    const chip = document.createElement("div");
    chip.className = "attach-chip";
    chip.innerHTML = f.kind === "image"
      ? `<img src="${f.dataUrl}" alt=""><span class="name">${f.name}</span><button type="button" class="remove">×</button>`
      : `<span class="ico">📄</span><span class="name">${f.name}</span><button type="button" class="remove">×</button>`;
    chip.querySelector(".remove").addEventListener("click", () => { pendingFiles.splice(i, 1); renderAttachments(); });
    attachmentsEl.appendChild(chip);
  });
}

// ===== Submit =====
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text && pendingFiles.length === 0) return;

  const files = [...pendingFiles]; pendingFiles = []; renderAttachments();
  renderUserMessage(text, files);

  // Images stored as full data URLs (OpenAI image_url format)
  const images = files.filter((f) => f.kind === "image").map((f) => f.dataUrl);
  let content = text;
  const textFiles = files.filter((f) => f.kind === "text");
  if (textFiles.length) {
    content += "\n\n" + textFiles.map((f) => `Content of file \`${f.name}\`:\n\`\`\`${f.ext}\n${f.text}\n\`\`\``).join("\n\n");
  }
  const userMsg = { role: "user", content: content.trim() };
  if (images.length) userMsg.images = images;
  history.push(userMsg);

  const cur = chats[currentChatId];
  if ((cur.title === "New chat" || cur.title === "محادثة جديدة") && (text || files.length)) {
    const title = (text || files[0]?.name || "Chat").slice(0, 40);
    cur.title = title; chatTitleEl.textContent = title; renderHistoryList();
  }
  persist();

  input.value = ""; input.style.height = "auto";
  await generate();
});

async function generate() {
  setGenerating(true);
  const bubble = renderMessage("assistant", "");
  bubble.classList.add("typing");
  try {
    await fetchReply(bubble);
  } catch (err) {
    bubble.classList.remove("typing");
    if (err.name === "AbortError") bubble.innerHTML = renderMarkdown("_Stopped._");
    else { bubble.textContent = "Connection failed. Make sure app.py is running."; console.error(err); }
  } finally {
    bubble.classList.remove("typing");
    setGenerating(false);
    input.focus();
  }
}
function setGenerating(on) { sendBtn.hidden = on; stopBtn.hidden = !on; sendBtn.disabled = on; }
stopBtn.addEventListener("click", () => abortController?.abort());

// ===== Type out text word-by-word (ChatGPT-style reveal), skippable =====
async function typeOutText(bubble, text) {
  const words = text.split(/(\s+)/); // keep whitespace tokens for natural spacing
  let shown = "";
  let skip = false;
  const skipHandler = () => { skip = true; };
  stopBtn.addEventListener("click", skipHandler, { once: true });
  // keep total reveal time reasonable even for long answers
  const perWordDelay = Math.max(6, Math.min(28, 1800 / Math.max(words.length, 1)));
  for (let i = 0; i < words.length; i++) {
    if (skip) { shown = text; bubble.textContent = shown; break; }
    shown += words[i];
    bubble.textContent = shown;
    scrollDown();
    await new Promise((r) => setTimeout(r, perWordDelay));
  }
  stopBtn.removeEventListener("click", skipHandler);
}

// ===== Talking to our own backend (Flask -> Gemini + Function Calling) =====
async function fetchReply(bubble) {
  abortController = new AbortController();

  // We only send plain text history (no images); the backend adds its own
  // system prompt if we don't send one, and handles Function Calling itself.
  const msgs = history
    .filter((m) => typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content }));

  const res = await fetch(`${CONFIG.BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: msgs, system: settings.systemPrompt }),
    signal: abortController.signal,
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  const full = data.reply || "";

  bubble.classList.remove("typing");
  await typeOutText(bubble, full);
  bubble.innerHTML = renderMarkdown(full);
  enhanceCodeBlocks(bubble);
  highlightRiskLevels(bubble);
  addMessageActions(bubble.closest(".row"), "assistant", full);
  history.push({ role: "assistant", content: full });
  persist();
  scrollDown();
  checkStatus();
  if (settings.autoSpeak === "on") speak(full, null);
}

// ===== Markdown + code =====
function renderMarkdown(text) { return DOMPurify.sanitize(marked.parse(text || "")); }
function enhanceCodeBlocks(container) {
  container.querySelectorAll("pre > code").forEach((code) => {
    const pre = code.parentElement;
    if (pre.dataset.enhanced) return; pre.dataset.enhanced = "1";
    const langClass = [...code.classList].find((c) => c.startsWith("language-"));
    const lang = langClass ? langClass.replace("language-", "") : "code";
    const bar = document.createElement("div");
    bar.className = "code-bar";
    bar.innerHTML = `<span class="code-lang">${lang}</span><button class="copy-btn">Copy</button>`;
    bar.querySelector(".copy-btn").addEventListener("click", (e) => {
      navigator.clipboard.writeText(code.textContent);
      e.target.textContent = "Copied ✓"; setTimeout(() => (e.target.textContent = "Copy"), 1500);
    });
    pre.parentNode.insertBefore(bar, pre);
  });
}

// 4 Genetics risk levels (from get_risk_ranking / get_cow_data) get turned into
// small colored status badges instead of sitting as plain text, so the
// highest-signal word in a reply ("حرجة", "مرتفعة"...) is visually obvious.
function highlightRiskLevels(root) {
  const words = Object.keys(RISK_BADGE_MAP);
  const pattern = new RegExp(`(${words.join("|")})`, "g");
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const tag = node.parentElement?.tagName;
      if (tag === "PRE" || tag === "CODE" || tag === "A" || tag === "SPAN") return NodeFilter.FILTER_REJECT;
      return pattern.test(node.textContent) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const targets = [];
  let node;
  while ((node = walker.nextNode())) targets.push(node);

  for (const textNode of targets) {
    const text = textNode.textContent;
    const frag = document.createDocumentFragment();
    let lastIndex = 0, match;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(text))) {
      if (match.index > lastIndex) frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      const span = document.createElement("span");
      span.className = `risk-badge risk-${RISK_BADGE_MAP[match[1]]}`;
      span.textContent = match[1];
      frag.appendChild(span);
      lastIndex = pattern.lastIndex;
    }
    if (lastIndex < text.length) frag.appendChild(document.createTextNode(text.slice(lastIndex)));
    textNode.parentNode.replaceChild(frag, textNode);
  }
}

// ===== Render messages =====
function renderMessage(role, content, isRestore = false) {
  hideWelcome();
  const isUser = role === "user";
  const row = document.createElement("div");
  row.className = "row " + (isUser ? "user" : "bot");
  row.innerHTML = `<div class="row-inner">
      <div class="avatar ${isUser ? "user" : "bot"}">${isUser ? "🧑" : '<img src="logo.jpg" alt="4 Genetics">'}</div>
      <div class="msg-col"><div class="bubble"></div></div>
    </div>`;
  const bubble = row.querySelector(".bubble");
  if (isUser) { bubble.classList.add("plain"); bubble.textContent = content; }
  else { bubble.innerHTML = renderMarkdown(content); highlightRiskLevels(bubble); if (isRestore) { enhanceCodeBlocks(bubble); addMessageActions(row, "assistant", content); } }
  messagesEl.appendChild(row);
  scrollDown();
  return bubble;
}
function renderUserMessage(text, files, isRestore = false) {
  hideWelcome();
  const row = document.createElement("div");
  row.className = "row user";
  row.innerHTML = `<div class="row-inner">
      <div class="avatar user">🧑</div>
      <div class="msg-col"><div class="bubble plain"></div></div>
    </div>`;
  const bubble = row.querySelector(".bubble");
  if (files && files.length) {
    const wrap = document.createElement("div");
    wrap.className = "msg-files";
    files.forEach((f) => {
      if (f.kind === "image") { const img = document.createElement("img"); img.src = f.dataUrl; wrap.appendChild(img); }
      else { const el = document.createElement("span"); el.className = "f"; el.textContent = "📄 " + f.name; wrap.appendChild(el); }
    });
    bubble.appendChild(wrap);
  }
  if (text) { const p = document.createElement("div"); p.textContent = text; bubble.appendChild(p); }
  if (!isRestore) addMessageActions(row, "user", text);
  messagesEl.appendChild(row);
  scrollDown();
}

function addMessageActions(row, role, content) {
  if (!row || row.querySelector(".msg-actions")) return;
  const col = row.querySelector(".msg-col");
  const bar = document.createElement("div");
  bar.className = "msg-actions";
  const copyBtn = document.createElement("button");
  copyBtn.textContent = t("copy");
  copyBtn.addEventListener("click", () => {
    navigator.clipboard.writeText(content);
    copyBtn.textContent = t("copied"); setTimeout(() => (copyBtn.textContent = t("copy")), 1500);
  });
  bar.appendChild(copyBtn);
  if (role === "assistant") {
    const regen = document.createElement("button");
    regen.textContent = t("regen");
    regen.addEventListener("click", () => regenerate(row));
    bar.appendChild(regen);

    const speakBtn = document.createElement("button");
    speakBtn.textContent = t("speak");
    speakBtn.addEventListener("click", () => speak(content, speakBtn));
    bar.appendChild(speakBtn);
  } else {
    const edit = document.createElement("button");
    edit.textContent = t("edit");
    edit.addEventListener("click", () => editUserMessage(row, content));
    bar.appendChild(edit);
  }
  col.appendChild(bar);
}

async function regenerate(row) {
  if (history.length && history[history.length - 1].role === "assistant") history.pop();
  row.remove(); persist();
  await generate();
}
function editUserMessage(row, content) {
  const rows = [...messagesEl.querySelectorAll(".row")];
  const idx = rows.indexOf(row);
  let userCount = 0;
  for (let i = 0; i <= idx; i++) if (rows[i].classList.contains("user")) userCount++;
  let seen = 0, cut = history.length;
  for (let i = 0; i < history.length; i++) {
    if (history[i].role === "user") { seen++; if (seen === userCount) { cut = i; break; } }
  }
  history = history.slice(0, cut);
  for (let i = rows.length - 1; i >= idx; i--) rows[i].remove();
  input.value = content; input.focus();
  input.style.height = "auto"; input.style.height = input.scrollHeight + "px";
  persist();
}

// ===== Chats management =====
function newChat() {
  currentChatId = "c_" + Date.now();
  chats[currentChatId] = { title: "New chat", messages: [] };
  history = chats[currentChatId].messages;
  chatTitleEl.textContent = t("newChatTitle");
  messagesEl.querySelectorAll(".row").forEach((r) => r.remove());
  if (welcome) welcome.style.display = "";
  persist();
}
function loadChat(id) {
  currentChatId = id;
  history = chats[id].messages;
  chatTitleEl.textContent = chats[id].title;
  messagesEl.querySelectorAll(".row").forEach((r) => r.remove());
  if (welcome) welcome.style.display = history.length ? "none" : "";
  history.forEach((m) => {
    if (m.role === "user") renderUserMessage(m.content, null, true);
    else renderMessage("assistant", m.content, true);
  });
  localStorage.setItem("farmbot_current", id);
}
function deleteChat(id) {
  if (!confirm(t("confirmDelete"))) return;
  delete chats[id];
  if (id === currentChatId) {
    const ids = Object.keys(chats);
    if (ids.length) loadChat(ids[0]); else newChat();
  }
  persist(); renderHistoryList();
}
function renderHistoryList() {
  historyListEl.innerHTML = "";
  let entries = Object.entries(chats).reverse();
  if (searchQuery) {
    entries = entries.filter(([, c]) =>
      c.title.toLowerCase().includes(searchQuery) ||
      c.messages.some((m) => (typeof m.content === "string" ? m.content : "").toLowerCase().includes(searchQuery)));
  }
  if (!entries.length) {
    const note = document.createElement("div");
    note.className = "empty-note"; note.textContent = t("noChats");
    historyListEl.appendChild(note); return;
  }
  entries.forEach(([id, c]) => {
    const item = document.createElement("div");
    item.className = "history-item" + (id === currentChatId ? " active" : "");
    item.innerHTML = `<span class="title">${escapeHtml(c.title)}</span><button class="del" title="Delete">🗑</button>`;
    item.querySelector(".title").addEventListener("click", () => { loadChat(id); renderHistoryList(); sidebar.classList.remove("open"); });
    item.querySelector(".del").addEventListener("click", (e) => { e.stopPropagation(); deleteChat(id); });
    historyListEl.appendChild(item);
  });
}

// ===== Helpers =====
function hideWelcome() { if (welcome) welcome.style.display = "none"; }
function escapeHtml(s) { return s.replace(/[&<>"]/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c])); }
function persist() {
  if (chats[currentChatId]) chats[currentChatId].messages = history;
  try { localStorage.setItem("farmbot_chats", JSON.stringify(chats)); localStorage.setItem("farmbot_current", currentChatId); }
  catch { console.warn("localStorage full - delete old chats"); }
}