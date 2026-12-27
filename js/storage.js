(function () {
  "use strict";

  const STORAGE_KEY = "sahitya.static.library.v1";

  const FORM_TYPES = [
    ["swarajathi", "Swarajathi"],
    ["kriti", "Kriti"],
    ["varnam", "Varnam"],
    ["geetham", "Geetham"],
    ["tillana", "Tillana"],
    ["padam", "Padam"],
    ["javali", "Javali"],
    ["keerthanam", "Keerthanam"],
    ["thiruppugazh", "Thiruppugazh"],
    ["film-song", "Film Song"],
    ["other", "Other"],
  ];

  const STANZA_KINDS = [
    ["pallavi", "Pallavi"],
    ["anupallavi", "Anupallavi"],
    ["charanam", "Charanam"],
    ["chittaswaram", "Chittaswaram"],
    ["mukthayi_swaram", "Mukthayi Swaram"],
    ["charana_swaram", "Charana Swaram"],
    ["madhyamakala", "Madhyamakala Sahityam"],
    ["geetham", "Geetham"],
    ["sahityam", "Sahityam"],
    ["other", "Section"],
  ];

  const STANZA_MODES = [
    ["both", "Swaram & Sahityam"],
    ["swaras", "Swaram only"],
    ["sahityam", "Sahityam only"],
  ];

  function sortByTitle(list) {
    return [...list].sort((a, b) =>
      String(a.title || "").localeCompare(String(b.title || ""), undefined, {
        sensitivity: "base",
      }),
    );
  }

  function loadLocal() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return null;
      return sortByTitle(parsed.map(normalizeComposition).filter(Boolean));
    } catch {
      return null;
    }
  }

  function cleanLibrary(compositions) {
    return sortByTitle((compositions || []).map(normalizeComposition).filter(Boolean));
  }

  function saveLocal(compositions) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanLibrary(compositions)));
    } catch {
      // ignore quota errors
    }
  }

  function clearLocal() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  function inferKind(name) {
    const n = String(name || "").toLowerCase();
    if (n.includes("anupallavi")) return "anupallavi";
    if (n.includes("pallavi")) return "pallavi";
    if (n.includes("mukthayi") || n.includes("muktayi")) return "mukthayi_swaram";
    if (n.includes("chitta")) return "chittaswaram";
    if (n.includes("charana swaram") || n.includes("ettugada")) return "charana_swaram";
    if (n.includes("charanam")) return "charanam";
    if (n.includes("madhyamakala")) return "madhyamakala";
    if (n.includes("geetham")) return "geetham";
    if (n.includes("sahityam")) return "sahityam";
    return "other";
  }

  function cleanStanza(raw, fallbackKind) {
    const { uid, inferStanzaMode } = window.Sahitya.notation;
    const s = raw || {};
    const validKinds = new Set(STANZA_KINDS.map((x) => x[0]));
    const kind = validKinds.has(s.kind) ? s.kind : fallbackKind || inferKind(s.name);
    const base = {
      id: typeof s.id === "string" && s.id ? s.id : uid(),
      kind,
      name: typeof s.name === "string" ? s.name : "Section",
      mode:
        s.mode === "both" || s.mode === "swaras" || s.mode === "sahityam"
          ? s.mode
          : inferStanzaMode(s),
    };

    const hasRows =
      Array.isArray(s.alignedRows) &&
      s.alignedRows.some((r) =>
        (r.cells || []).some((c) => (c.swara || "").trim() || (c.sahitya || "").trim()),
      );
    const hasAlignText = typeof s.alignmentText === "string" && s.alignmentText.trim().length > 0;
    const hasLyrics = typeof s.lyrics === "string" && s.lyrics.trim().length > 0;
    const hasLines =
      Array.isArray(s.lines) &&
      s.lines.some((l) => (l.cells || []).some((c) => String(c || "").trim()));
    const hasSwaram = typeof s.swaram === "string" && s.swaram.trim().length > 0;
    const hasNotes = typeof s.notes === "string" && s.notes.trim().length > 0;

    if (base.mode === "both") {
      if (hasRows) base.alignedRows = s.alignedRows;
      else if (hasAlignText) base.alignmentText = s.alignmentText;
      else base.alignedRows = Array.isArray(s.alignedRows) ? s.alignedRows : [];
    } else if (base.mode === "swaras") {
      if (hasRows) base.alignedRows = s.alignedRows;
      else if (hasAlignText) base.alignmentText = s.alignmentText;
      if (hasSwaram) base.swaram = s.swaram;
    } else {
      base.lyrics = hasLyrics ? s.lyrics : "";
      if (hasLines) base.lines = s.lines;
    }

    if (hasNotes) base.notes = s.notes.trim();
    return base;
  }

  function slugifyId(title, existingIds) {
    const base =
      String(title || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "composition";
    if (!existingIds) return base;
    const taken = existingIds instanceof Set ? existingIds : new Set(existingIds);
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}-${n}`)) n += 1;
    return `${base}-${n}`;
  }

  function normalizeComposition(value) {
    if (!value || typeof value !== "object") return null;
    const { uid, parseAlignedTextToRows } = window.Sahitya.notation;
    const { getTala, matchTalaId } = window.Sahitya.talas;

    const title = typeof value.title === "string" ? value.title : "";
    const id = typeof value.id === "string" && value.id.trim() ? value.id.trim() : slugifyId(title);
    if (!title && !Array.isArray(value.stanzas) && !Array.isArray(value.sections)) {
      return null;
    }

    const now = new Date().toISOString();
    const thalam =
      typeof value.thalam === "string"
        ? value.thalam
        : typeof value.talam === "string"
          ? value.talam
          : "Adi";
    const talaId = matchTalaId(thalam, typeof value.talaId === "string" ? value.talaId : undefined);
    const tala = getTala(talaId);

    const validForms = new Set(FORM_TYPES.map((x) => x[0]));
    const type = validForms.has(value.type) ? value.type : "kriti";

    let stanzas = [];
    if (Array.isArray(value.stanzas)) {
      stanzas = value.stanzas.map((s) => cleanStanza(s));
    } else if (Array.isArray(value.sections)) {
      stanzas = value.sections.map((s) => {
        s = s || {};
        const name = typeof s.name === "string" ? s.name : "Section";
        const lyrics = typeof s.lyrics === "string" ? s.lyrics : "";
        const notation = typeof s.notation === "string" ? s.notation : "";
        const alignmentText =
          typeof s.alignmentText === "string"
            ? s.alignmentText.replace(/\\n/g, "\n").replace(/\\r/g, "")
            : "";
        const parsed = alignmentText.trim()
          ? parseAlignedTextToRows(alignmentText, tala, "both")
          : { rows: [] };
        const hasSw = Boolean(notation.trim()) || parsed.rows.length > 0;
        const hasSa = Boolean(lyrics.trim()) || parsed.rows.length > 0;
        const mode = hasSw && hasSa ? "both" : hasSw ? "swaras" : "sahityam";
        return cleanStanza(
          {
            id: typeof s.id === "string" && s.id ? s.id : uid(),
            kind: inferKind(name),
            name,
            mode,
            lyrics,
            swaram: notation,
            alignedRows: parsed.rows,
            alignmentText,
            notes: typeof s.notes === "string" ? s.notes : "",
          },
          inferKind(name),
        );
      });
    }

    const comp = {
      id,
      title: title || "Untitled composition",
      composer: typeof value.composer === "string" ? value.composer : "",
      type,
      ragam: typeof value.ragam === "string" ? value.ragam : "",
      melakarta: typeof value.melakarta === "string" ? value.melakarta : "",
      arohanam: typeof value.arohanam === "string" ? value.arohanam : "",
      avarohanam: typeof value.avarohanam === "string" ? value.avarohanam : "",
      thalam: thalam || tala.name,
      talaId,
      jati: typeof value.jati === "string" ? value.jati : "",
      nadai: typeof value.nadai === "string" ? value.nadai : "",
      eduppu: typeof value.eduppu === "string" ? value.eduppu : "Sama",
      source: typeof value.source === "string" ? value.source : "",
      language: typeof value.language === "string" && value.language ? value.language : "Telugu",
      deity:
        typeof value.deity === "string"
          ? value.deity
          : typeof value.dedication === "string"
            ? value.dedication
            : "",
      stanzas,
      createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
      updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    };
    if (typeof value.sruti === "string" && value.sruti.trim()) comp.sruti = value.sruti.trim();
    if (typeof value.meaning === "string" && value.meaning.trim()) comp.meaning = value.meaning;
    if (typeof value.notes === "string" && value.notes.trim()) comp.notes = value.notes;
    return comp;
  }

  function parseImportedJson(raw) {
    if (Array.isArray(raw)) {
      return raw.map(normalizeComposition).filter(Boolean);
    }
    if (raw && typeof raw === "object") {
      if (Array.isArray(raw.compositions)) {
        return raw.compositions.map(normalizeComposition).filter(Boolean);
      }
      const single = normalizeComposition(raw);
      if (single) return [single];
    }
    return [];
  }

  function downloadJson(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function supportsFilePicker() {
    return (
      typeof window.showOpenFilePicker === "function" &&
      typeof window.showSaveFilePicker === "function"
    );
  }

  async function openLibraryFile() {
    const [handle] = await window.showOpenFilePicker({
      multiple: false,
      types: [{ description: "JSON library", accept: { "application/json": [".json"] } }],
    });
    const file = await handle.getFile();
    const raw = JSON.parse(await file.text());
    const items = parseImportedJson(raw);
    if (items.length === 0) {
      throw new Error("No compositions found in that JSON file.");
    }
    return { handle, name: file.name, items };
  }

  async function saveLibraryFile(handle, suggestedName, compositions) {
    const payload = {
      format: "music-library",
      version: 2,
      exportedAt: new Date().toISOString(),
      compositions: cleanLibrary(compositions),
    };
    const text = JSON.stringify(payload, null, 2);

    if (handle) {
      const writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
      return { handle, name: handle.name || suggestedName, via: "handle" };
    }
    if (typeof window.showSaveFilePicker === "function") {
      const nextHandle = await window.showSaveFilePicker({
        suggestedName,
        types: [{ description: "JSON library", accept: { "application/json": [".json"] } }],
      });
      const writable = await nextHandle.createWritable();
      await writable.write(text);
      await writable.close();
      return { handle: nextHandle, name: nextHandle.name || suggestedName, via: "handle" };
    }
    downloadJson(suggestedName, payload);
    return { handle: null, name: suggestedName, via: "download" };
  }

  function driveApiUrl() {
    const cfg = window.Sahitya && window.Sahitya.config;
    return cfg && typeof cfg.DRIVE_API_URL === "string" ? cfg.DRIVE_API_URL.trim() : "";
  }

  function hasDriveBackend() {
    return Boolean(driveApiUrl());
  }

  async function fetchDriveLibrary() {
    const url = driveApiUrl();
    if (!url) throw new Error("ERR_CFG");
    const res = await fetch(url, { method: "GET", cache: "no-store" });
    if (!res.ok) throw new Error(`ERR_HTTP_${res.status}`);
    const data = await res.json();
    if (data && data.ok === false) {
      throw new Error(data.error || "ERR_READ");
    }
    return sortByTitle(parseImportedJson(data));
  }

  async function postDrive(payload) {
    const url = driveApiUrl();
    if (!url) throw new Error("ERR_CFG");
    // Send as text/plain so browsers skip the CORS OPTIONS preflight (GAS rejects OPTIONS).
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`ERR_HTTP_${res.status}`);
    const data = await res.json();
    if (!data || data.ok !== true) {
      throw new Error((data && data.error) || "ERR_REQ");
    }
    return data;
  }

  async function verifyDriveSecret(secretHash) {
    return postDrive({
      action: "verify",
      secretHash: String(secretHash || "").trim().toLowerCase(),
    });
  }

  async function saveDriveLibrary(secretHash, compositions) {
    return postDrive({
      action: "save",
      secretHash: String(secretHash || "").trim().toLowerCase(),
      compositions: cleanLibrary(compositions),
    });
  }

  window.Sahitya = window.Sahitya || {};
  window.Sahitya.storage = {
    FORM_TYPES,
    STANZA_KINDS,
    STANZA_MODES,
    sortByTitle,
    slugifyId,
    loadLocal,
    saveLocal,
    clearLocal,
    cleanStanza,
    normalizeComposition,
    parseImportedJson,
    downloadJson,
    supportsFilePicker,
    openLibraryFile,
    saveLibraryFile,
    hasDriveBackend,
    fetchDriveLibrary,
    verifyDriveSecret,
    saveDriveLibrary,
  };
})();
