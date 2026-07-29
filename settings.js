// ===== Default settings =====
const DEFAULT_SETTINGS = {
  lang: "en",
  model: CONFIG.MODEL,
  theme: "light",
  systemPrompt: CONFIG.SYSTEM_PROMPT,
  temperature: 0.7,
  maxTokens: 0,
  fontSize: 15,
  autoSpeak: "off",
};

let settings = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem("farmbot_settings") || "{}") };
function saveSettings() { localStorage.setItem("farmbot_settings", JSON.stringify(settings)); }

// ===== RTL + speech locale maps =====
const RTL_LANGS = ["ar"];
const SPEECH_LOCALE = { en:"en-US", ar:"ar-SA", fr:"fr-FR", es:"es-ES", de:"de-DE" };
function speechLocale() { return SPEECH_LOCALE[settings.lang] || "en-US"; }

// ===== Translations =====
const I18N = {
  en: {
    settings:"Settings", language:"Language", model:"Model", theme:"Theme",
    light:"Light", dark:"Dark", systemPrompt:"System Prompt",
    temperature:"Creativity (temperature)", maxTokens:"Max tokens (0 = unlimited)",
    fontSize:"Font size", cancel:"Cancel", save:"Save", newChat:"New chat",
    placeholder:"Type your message… (Enter to send)", you:"You",
    disclaimer:"The model may make mistakes. Verify important info.",
    welcomeTitle:"Hi! I'm the 4 Genetics assistant", welcomeText:"Ask me anything about the farm animals — health, milk yield, pregnancy, feeding.",
    connected:"Connected", disconnected:"Ollama offline", checking:"Checking…",
    dropHere:"📂 Drop files here", copy:"📋 Copy", regen:"🔄 Regenerate", edit:"✏️ Edit",
    copied:"Copied ✓", newChatTitle:"New chat",
    search:"Search chats…", exportChat:"Export", importChat:"Import", clearAll:"Clear all chats",
    refreshModels:"↻", confirmClear:"Delete ALL chats? This cannot be undone.",
    confirmDelete:"Delete this chat?", noChats:"No chats found",
    autoSpeak:"Auto-read replies aloud", off:"Off", on:"On",
    listening:"Listening…", speak:"🔊 Read aloud", stopSpeak:"⏹ Stop",
    micUnsupported:"Voice input not supported in this browser.",
  },
  ar: {
    settings:"الإعدادات", language:"اللغة", model:"الموديل", theme:"الوضع",
    light:"فاتح", dark:"غامق", systemPrompt:"تعليمات النظام",
    temperature:"الإبداع (temperature)", maxTokens:"أقصى عدد توكنز (0 = بلا حد)",
    fontSize:"حجم الخط", cancel:"إلغاء", save:"حفظ", newChat:"محادثة جديدة",
    placeholder:"اكتب رسالتك هنا… (Enter للإرسال)", you:"أنت",
    disclaimer:"قد يرتكب الموديل أخطاء. تحقّق من المعلومات المهمة.",
    welcomeTitle:"إزيك! أنا مساعد 4 Genetics", welcomeText:"اسألني عن أي حيوان في المزرعة — الصحة، إنتاج اللبن، الحمل، أو الأكل.",
    connected:"متصل", disconnected:"Ollama غير متصل", checking:"يتحقق…",
    dropHere:"📂 أفلت الملفات هنا", copy:"📋 نسخ", regen:"🔄 إعادة توليد", edit:"✏️ تعديل",
    copied:"تم ✓", newChatTitle:"محادثة جديدة",
    search:"بحث في المحادثات…", exportChat:"تصدير", importChat:"استيراد", clearAll:"مسح كل المحادثات",
    refreshModels:"↻", confirmClear:"مسح كل المحادثات؟ لا يمكن التراجع.",
    confirmDelete:"حذف هذه المحادثة؟", noChats:"لا توجد محادثات",
    autoSpeak:"قراءة الردود بصوت تلقائياً", off:"إيقاف", on:"تشغيل",
    listening:"يستمع…", speak:"🔊 اقرأ بصوت", stopSpeak:"⏹ إيقاف",
    micUnsupported:"الإدخال الصوتي غير مدعوم في هذا المتصفح.",
  },
  fr: {
    settings:"Paramètres", language:"Langue", model:"Modèle", theme:"Thème",
    light:"Clair", dark:"Sombre", systemPrompt:"Invite système",
    temperature:"Créativité (température)", maxTokens:"Tokens max (0 = illimité)",
    fontSize:"Taille de police", cancel:"Annuler", save:"Enregistrer", newChat:"Nouveau chat",
    placeholder:"Tapez votre message… (Entrée pour envoyer)", you:"Vous",
    disclaimer:"Le modèle peut se tromper. Vérifiez les infos importantes.",
    welcomeTitle:"Salut ! Je suis l’assistant 4 Genetics", welcomeText:"Posez-moi des questions sur les animaux de la ferme.",
    connected:"Connecté", disconnected:"Ollama hors ligne", checking:"Vérification…",
    dropHere:"📂 Déposez les fichiers ici", copy:"📋 Copier", regen:"🔄 Régénérer", edit:"✏️ Modifier",
    copied:"Copié ✓", newChatTitle:"Nouveau chat",
    search:"Rechercher…", exportChat:"Exporter", importChat:"Importer", clearAll:"Tout effacer",
    refreshModels:"↻", confirmClear:"Supprimer TOUS les chats ? Irréversible.",
    confirmDelete:"Supprimer ce chat ?", noChats:"Aucun chat trouvé",
    autoSpeak:"Lire les réponses à voix haute", off:"Off", on:"On",
    listening:"Écoute…", speak:"🔊 Lire", stopSpeak:"⏹ Stop",
    micUnsupported:"Entrée vocale non prise en charge par ce navigateur.",
  },
  es: {
    settings:"Ajustes", language:"Idioma", model:"Modelo", theme:"Tema",
    light:"Claro", dark:"Oscuro", systemPrompt:"Instrucción del sistema",
    temperature:"Creatividad (temperatura)", maxTokens:"Tokens máx (0 = ilimitado)",
    fontSize:"Tamaño de fuente", cancel:"Cancelar", save:"Guardar", newChat:"Nuevo chat",
    placeholder:"Escribe tu mensaje… (Enter para enviar)", you:"Tú",
    disclaimer:"El modelo puede cometer errores. Verifica la información importante.",
    welcomeTitle:"¡Hola! Soy el asistente de 4 Genetics", welcomeText:"Pregúntame sobre los animales de la granja.",
    connected:"Conectado", disconnected:"Ollama desconectado", checking:"Comprobando…",
    dropHere:"📂 Suelta los archivos aquí", copy:"📋 Copiar", regen:"🔄 Regenerar", edit:"✏️ Editar",
    copied:"Copiado ✓", newChatTitle:"Nuevo chat",
    search:"Buscar chats…", exportChat:"Exportar", importChat:"Importar", clearAll:"Borrar todo",
    refreshModels:"↻", confirmClear:"¿Borrar TODOS los chats? No se puede deshacer.",
    confirmDelete:"¿Eliminar este chat?", noChats:"No se encontraron chats",
    autoSpeak:"Leer respuestas en voz alta", off:"Off", on:"On",
    listening:"Escuchando…", speak:"🔊 Leer", stopSpeak:"⏹ Parar",
    micUnsupported:"Entrada de voz no compatible con este navegador.",
  },
  de: {
    settings:"Einstellungen", language:"Sprache", model:"Modell", theme:"Design",
    light:"Hell", dark:"Dunkel", systemPrompt:"System-Prompt",
    temperature:"Kreativität (Temperatur)", maxTokens:"Max. Tokens (0 = unbegrenzt)",
    fontSize:"Schriftgröße", cancel:"Abbrechen", save:"Speichern", newChat:"Neuer Chat",
    placeholder:"Nachricht eingeben… (Enter zum Senden)", you:"Du",
    disclaimer:"Das Modell kann Fehler machen. Wichtige Infos prüfen.",
    welcomeTitle:"Hi! Ich bin der 4-Genetics-Assistent", welcomeText:"Frag mich alles über die Tiere auf der Farm.",
    connected:"Verbunden", disconnected:"Ollama offline", checking:"Prüfe…",
    dropHere:"📂 Dateien hier ablegen", copy:"📋 Kopieren", regen:"🔄 Neu generieren", edit:"✏️ Bearbeiten",
    copied:"Kopiert ✓", newChatTitle:"Neuer Chat",
    search:"Chats suchen…", exportChat:"Export", importChat:"Import", clearAll:"Alle löschen",
    refreshModels:"↻", confirmClear:"ALLE Chats löschen? Nicht umkehrbar.",
    confirmDelete:"Diesen Chat löschen?", noChats:"Keine Chats gefunden",
    autoSpeak:"Antworten vorlesen", off:"Aus", on:"An",
    listening:"Höre zu…", speak:"🔊 Vorlesen", stopSpeak:"⏹ Stopp",
    micUnsupported:"Spracheingabe wird von diesem Browser nicht unterstützt.",
  },
};
function t(key) { return (I18N[settings.lang] && I18N[settings.lang][key]) || I18N.en[key] || key; }

function applyLanguage() {
  document.documentElement.lang = settings.lang;
  document.documentElement.dir = RTL_LANGS.includes(settings.lang) ? "rtl" : "ltr";
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
}
function applyTheme() {
  document.documentElement.dataset.theme = settings.theme;
  const tb = document.getElementById("themeBtn");
  if (tb) tb.textContent = settings.theme === "dark" ? "☀️" : "🌙";
}
function applyFontSize() { document.documentElement.style.setProperty("--chat-font", settings.fontSize + "px"); }
