(function () {
  "use strict";

  const { talas, notation, storage, seed, config } = window.Sahitya;
  const ADMIN_SESSION_KEY = "sahitya.admin.unlocked";
  const ADMIN_SECRET_HASH_KEY = "sahitya.admin.secretHash";
  const {
    uid,
    esc,
    renderSwaraHtml,
    renderSahityaHtml,
    parseAlignedTextToRows,
    rowsToAlignedText,
    inferStanzaMode,
    compositionContentSummary,
    SWARA_PALETTE_UPPER,
    SWARA_PALETTE_LOWER,
    SWARA_PALETTE_MARKS,
  } = notation;
  const { TALAS, getTala, getDisplayLines, splitLyricsToLines, linesToLyrics } = talas;
  const {
    FORM_TYPES,
    STANZA_KINDS,
    STANZA_MODES,
    sortByTitle,
    slugifyId,
    loadLocal,
    saveLocal,
    clearLocal,
    cleanStanza,
    parseImportedJson,
    downloadJson,
    supportsFilePicker,
    openLibraryFile,
    saveLibraryFile,
    hasDriveBackend,
    fetchDriveLibrary,
    verifyDriveSecret,
    saveDriveLibrary,
  } = storage;

  const FORM_LABEL = Object.fromEntries(FORM_TYPES);
  const KIND_LABEL = Object.fromEntries(STANZA_KINDS);
  const MODE_LABEL = Object.fromEntries(STANZA_MODES);
  const LANGUAGES = ["Telugu", "Sanskrit", "Tamil", "Kannada", "Malayalam", "Hindi", "Manipravalam", "Instrumental", "Other"];
  const EDUPPUS = ["Sama", "Ateeta", "Anagata"];
  const NADAIS = ["Chatusra", "Tisra", "Khanda", "Misra", "Sankeerna"];

  const state = {
    compositions: [],
    selectedId: null,
    mode: "view", // "view" | "edit"
    draft: null,
    isNewDraft: false,
    draftDirty: false,
    // Reader toggles
    layer: "both", // "both" | "swaras" | "sahityam"
    wrapLines: false,
    showBeats: false,
    // Editor per-stanza UI state
    stanzaSubMode: {}, // { [stanzaId]: "grid" | "text" }
    stanzaPreview: {}, // { [stanzaId]: boolean }
    stanzaPaste: {}, // { [stanzaId]: string }
    activeInput: null, // { stanzaId, rowIdx, cellIdx, field, el }
    // File handle sync
    fileHandle: null,
    fileName: null,
    dirtySinceFileSave: false,
    // Access mode (default read-only; switch via #admin / #user hash)
    isAdmin: false,
    adminSecretHash: "",
    // Drive sync status
    driveSaving: false,
    dirtySinceDriveSave: false,
    // Filters
    query: "",
    filterMode: "all",
    filterRagam: "all",
  };

  const $ = (id) => document.getElementById(id);

  function readAdminSession() {
    try {
      const unlocked = window.sessionStorage.getItem(ADMIN_SESSION_KEY) === "1";
      const secretHash = window.sessionStorage.getItem(ADMIN_SECRET_HASH_KEY) || "";
      if (hasDriveBackend() && !secretHash) return { unlocked: false, secretHash: "" };
      return { unlocked, secretHash };
    } catch {
      return { unlocked: false, secretHash: "" };
    }
  }

  function writeAdminSession(enabled, secretHash) {
    try {
      if (enabled) {
        window.sessionStorage.setItem(ADMIN_SESSION_KEY, "1");
        if (secretHash) window.sessionStorage.setItem(ADMIN_SECRET_HASH_KEY, secretHash);
      } else {
        window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
        window.sessionStorage.removeItem(ADMIN_SECRET_HASH_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }

  function applyAdminUi() {
    document.body.classList.toggle("is-admin", state.isAdmin);
    updateStorageUi();
  }

  function stripModeHashFromUrl() {
    if (window.location.hash === "#admin" || window.location.hash === "#user") {
      const nextHash = state.selectedId ? `#c/${encodeURIComponent(state.selectedId)}` : "";
      window.history.replaceState(null, "", window.location.pathname + window.location.search + nextHash);
    }
  }

  function openAdminModal() {
    const modal = $("adminModal");
    const input = $("adminPassphrase");
    const err = $("adminError");
    input.value = "";
    err.classList.add("hidden");
    modal.classList.remove("hidden");
    setTimeout(() => input.focus(), 20);
  }

  function closeAdminModal() {
    $("adminModal").classList.add("hidden");
    $("adminPassphrase").value = "";
    $("adminError").classList.add("hidden");
    stripModeHashFromUrl();
  }

  function requestUserMode() {
    stripModeHashFromUrl();
    if (!state.isAdmin) {
      closeAdminModal();
      return;
    }
    if (state.draftDirty) {
      confirmDialog({
        title: "Discard unsaved edits?",
        body: "Switching to read-only mode will discard unsaved changes in the editor.",
        okLabel: "Switch & discard",
        danger: true,
      }).then((ok) => {
        if (ok) lockAdminMode();
      });
    } else {
      lockAdminMode();
    }
  }

  function lockAdminMode() {
    state.isAdmin = false;
    state.adminSecretHash = "";
    state.mode = "view";
    state.draft = null;
    state.draftDirty = false;
    state.fileHandle = null;
    state.fileName = null;
    state.dirtySinceFileSave = false;
    state.dirtySinceDriveSave = false;
    writeAdminSession(false, "");
    applyAdminUi();
    renderAll();
    toast("Returned to read-only mode");
  }

  async function loadFromDriveIfConfigured() {
    if (!hasDriveBackend()) return;
    try {
      const items = await fetchDriveLibrary();
      if (items.length > 0) {
        state.compositions = items;
        saveLocal(items);
        if (!state.compositions.some((c) => c.id === state.selectedId)) {
          const rr = state.compositions.find((c) => c.id === "raravenu");
          state.selectedId = (rr || state.compositions[0] || {}).id || null;
        }
        state.dirtySinceDriveSave = false;
        renderAll();
      }
    } catch (err) {
      if (state.isAdmin) {
        toast(err && err.message ? err.message : "Could not load from Drive.", "error");
      }
    }
  }

  async function syncToDrive({ silent = false } = {}) {
    if (!hasDriveBackend() || !state.isAdmin) return false;
    if (!state.adminSecretHash) {
      toast("Unlock #admin again to save to Drive.", "error");
      return false;
    }
    state.driveSaving = true;
    updateStorageUi();
    try {
      await saveDriveLibrary(state.adminSecretHash, state.compositions);
      state.dirtySinceDriveSave = false;
      if (!silent) toast("Saved to Google Drive");
      return true;
    } catch (err) {
      state.dirtySinceDriveSave = true;
      toast(err && err.message ? err.message : "Failed to save to Drive.", "error");
      return false;
    } finally {
      state.driveSaving = false;
      updateStorageUi();
    }
  }

  function init() {
    const sess = readAdminSession();
    state.isAdmin = sess.unlocked;
    state.adminSecretHash = sess.secretHash;
    const local = loadLocal();
    state.compositions = local && local.length > 0 ? local : sortByTitle(seed);
    // Default open Raravenu so users immediately see the VeenaGana format!
    const raravenu = state.compositions.find((c) => c.id === "raravenu");
    state.selectedId = (raravenu || state.compositions[0] || {}).id || null;

    applyAdminUi();
    bindShellEvents();
    renderAll();
    void loadFromDriveIfConfigured();

    // Sync hash routes (#c/id, #admin, #user)
    window.addEventListener("hashchange", applyHash);
    if (window.location.hash) applyHash();

    window.addEventListener("beforeunload", (e) => {
      if (state.draftDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
  }

  function applyHash() {
    if (window.location.hash === "#admin") {
      if (state.isAdmin) stripModeHashFromUrl();
      else openAdminModal();
      return;
    }
    if (window.location.hash === "#user") {
      requestUserMode();
      return;
    }
    const m = window.location.hash.match(/^#c\/([^/]+)$/);
    if (!m) return;
    const id = decodeURIComponent(m[1]);
    if (state.compositions.some((c) => c.id === id)) {
      state.selectedId = id;
      state.mode = "view";
      state.draft = null;
      state.draftDirty = false;
      renderAll();
    }
  }

  function current() {
    return state.compositions.find((c) => c.id === state.selectedId) || null;
  }

  function toast(msg, type) {
    const host = $("toastHost");
    const el = document.createElement("div");
    el.className = "toast" + (type === "error" ? " error" : "");
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function confirmDialog({ title, body, okLabel = "Confirm", danger = true }) {
    return new Promise((resolve) => {
      const modal = $("confirmModal");
      $("confirmTitle").textContent = title;
      $("confirmBody").textContent = body;
      const okBtn = $("confirmOk");
      const cancelBtn = $("confirmCancel");
      okBtn.textContent = okLabel;
      okBtn.className = danger ? "btn danger" : "btn primary";
      modal.classList.remove("hidden");

      const done = (result) => {
        modal.classList.add("hidden");
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        modal.onclick = null;
        resolve(result);
      };
      okBtn.onclick = () => done(true);
      cancelBtn.onclick = () => done(false);
      modal.onclick = (e) => {
        if (e.target === modal) done(false);
      };
    });
  }

  function persist() {
    saveLocal(state.compositions);
    state.dirtySinceFileSave = true;
    state.dirtySinceDriveSave = true;
    updateStorageUi();
    if (hasDriveBackend() && state.isAdmin && state.adminSecretHash) {
      void syncToDrive({ silent: false });
    }
  }

  function updateStorageUi() {
    const label = $("saveFileLabel");
    const note = $("storageStatus");
    const foot = $("sidebarFoot");
    if (!state.isAdmin) {
      note.textContent = "";
      foot.textContent = "";
      return;
    }
    if (hasDriveBackend()) {
      if (state.driveSaving) {
        label.textContent = "Saving…";
        note.textContent = "Syncing to Google Drive…";
        foot.innerHTML = "Admin mode · <strong>syncing to Drive…</strong>";
      } else if (state.dirtySinceDriveSave) {
        label.textContent = "Save Drive*";
        note.textContent = "Drive sync pending — click Save Drive*";
        foot.innerHTML = "Admin mode · <strong>unsaved to Drive</strong>.";
      } else {
        label.textContent = "Save Drive";
        note.textContent = "Admin mode · synced with Drive";
        foot.innerHTML = "Admin mode · <strong>synced with Drive</strong>.";
      }
      return;
    }
    if (state.fileName) {
      label.textContent = state.dirtySinceFileSave ? "Save file*" : state.fileName;
      note.textContent = `Linked: ${state.fileName}${state.dirtySinceFileSave ? " (unsaved changes)" : ""}`;
      foot.innerHTML = `Linked to <strong>${esc(state.fileName)}</strong>${state.dirtySinceFileSave ? " · unsaved changes" : " · synced"}.`;
    } else {
      label.textContent = "Save JSON";
      note.textContent = "Admin mode · auto-saved locally";
      foot.innerHTML = "Admin mode. Use <strong>Open / Save JSON</strong> for a portable file.";
    }
  }

  function setSidebarOpen(open) {
    $("sidebar").classList.toggle("open", open);
    $("sidebarBackdrop").classList.toggle("hidden", !open);
  }

  function bindShellEvents() {
    $("toggleSidebar").onclick = () => setSidebarOpen(!$("sidebar").classList.contains("open"));
    $("sidebarBackdrop").onclick = () => setSidebarOpen(false);
    $("brandLink").onclick = (e) => {
      e.preventDefault();
      state.mode = "view";
      state.draft = null;
      state.draftDirty = false;
      renderAll();
    };

    $("searchInput").oninput = (e) => {
      state.query = e.target.value;
      renderSidebar();
    };
    $("filterMode").onchange = (e) => {
      state.filterMode = e.target.value;
      renderSidebar();
    };
    $("filterRagam").onchange = (e) => {
      state.filterRagam = e.target.value;
      renderSidebar();
    };

    $("adminCancel").onclick = closeAdminModal;
    $("adminModal").onclick = (e) => {
      if (e.target === $("adminModal")) closeAdminModal();
    };
    $("adminForm").onsubmit = async (e) => {
      e.preventDefault();
      const input = $("adminPassphrase");
      const errEl = $("adminError");
      const submitBtn = $("adminForm").querySelector('button[type="submit"]');
      const value = input.value.trim();
      if (!value) return;

      errEl.classList.add("hidden");
      submitBtn.disabled = true;
      const origLabel = submitBtn.textContent;
      submitBtn.textContent = "Checking…";

      try {
        const secretHash = await config.sha256Hex(value);
        if (hasDriveBackend()) {
          await verifyDriveSecret(secretHash);
          state.isAdmin = true;
          state.adminSecretHash = secretHash;
          writeAdminSession(true, secretHash);
        } else {
          if (secretHash !== config.ADMIN_PASSPHRASE_HASH) {
            throw new Error("Incorrect passphrase.");
          }
          state.isAdmin = true;
          state.adminSecretHash = "";
          writeAdminSession(true, "");
        }
        applyAdminUi();
        closeAdminModal();
        renderAll();
        toast(hasDriveBackend() ? "Admin mode enabled (Drive verified)" : "Admin mode enabled for this tab");
      } catch (err) {
        errEl.textContent = (err && err.message) || "Incorrect passphrase.";
        errEl.classList.remove("hidden");
        input.select();
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = origLabel;
      }
    };

    $("newSongBtn").onclick = () => startNewComposition();
    $("openFileBtn").onclick = () => handleOpenFile();
    $("saveFileBtn").onclick = () => {
      if (hasDriveBackend()) void syncToDrive({ silent: false });
      else handleSaveFile();
    };

    // Dropdown menu
    const menuBtn = $("menuBtn");
    const dropdown = $("menuDropdown");
    menuBtn.onclick = (e) => {
      e.stopPropagation();
      const willOpen = dropdown.classList.contains("hidden");
      dropdown.classList.toggle("hidden", !willOpen);
      menuBtn.setAttribute("aria-expanded", String(willOpen));
    };
    document.addEventListener("click", () => {
      dropdown.classList.add("hidden");
      menuBtn.setAttribute("aria-expanded", "false");
    });
    dropdown.onclick = (e) => {
      const btn = e.target.closest("[data-menu]");
      if (!btn) return;
      dropdown.classList.add("hidden");
      menuBtn.setAttribute("aria-expanded", "false");
      const action = btn.dataset.menu;
      if (!state.isAdmin) return;
      if (action === "export") {
        downloadJson("compositions.json", {
          format: "music-library",
          version: 2,
          exportedAt: new Date().toISOString(),
          compositions: state.compositions,
        });
        toast("Exported library JSON");
        return;
      }
      if (action === "open") handleOpenFile();
      else if (action === "save") handleSaveFile();
      else if (action === "import") $("fileInput").click();
      else if (action === "lock") {
        if (state.draftDirty) {
          confirmDialog({
            title: "Discard unsaved edits?",
            body: "Exiting admin mode will discard unsaved changes in the editor.",
            okLabel: "Exit & discard",
            danger: true,
          }).then((ok) => {
            if (ok) lockAdminMode();
          });
        } else {
          lockAdminMode();
        }
      } else if (action === "reset") {
        confirmDialog({
          title: "Reset sample library?",
          body: "This restores the default sample compositions (including Raravenu) and clears browser-only changes.",
          okLabel: "Reset library",
          danger: true,
        }).then((ok) => {
          if (!ok) return;
          clearLocal();
          state.compositions = sortByTitle(seed);
          state.selectedId = "raravenu";
          state.fileHandle = null;
          state.fileName = null;
          state.dirtySinceFileSave = false;
          state.mode = "view";
          state.draft = null;
          state.draftDirty = false;
          if (hasDriveBackend() && state.isAdmin) {
            persist();
          }
          renderAll();
          toast("Restored sample library");
        });
      }
    };

    $("fileInput").onchange = async (e) => {
      if (!state.isAdmin) {
        e.target.value = "";
        return;
      }
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const raw = JSON.parse(await file.text());
        const items = parseImportedJson(raw);
        if (items.length === 0) {
          toast("No compositions found in that JSON file.", "error");
          return;
        }
        mergeIncoming(items);
        toast(`Imported ${items.length} composition${items.length === 1 ? "" : "s"}`);
      } catch {
        toast("Could not read that JSON file.", "error");
      }
    };
  }

  function mergeIncoming(items) {
    const byId = new Map(state.compositions.map((c) => [c.id, c]));
    for (const item of items) byId.set(item.id, item);
    state.compositions = sortByTitle([...byId.values()]);
    if (!state.selectedId && state.compositions[0]) {
      state.selectedId = state.compositions[0].id;
    }
    persist();
    renderAll();
  }

  async function handleOpenFile() {
    if (!state.isAdmin) return;
    if (!supportsFilePicker()) {
      $("fileInput").click();
      return;
    }
    try {
      const result = await openLibraryFile();
      state.fileHandle = result.handle;
      state.fileName = result.name;
      mergeIncoming(result.items);
      state.dirtySinceFileSave = false;
      updateStorageUi();
      toast(`Opened ${result.name} (${result.items.length})`);
    } catch (err) {
      if (err && err.name === "AbortError") return;
      toast(err.message || "Could not open JSON file.", "error");
    }
  }

  async function handleSaveFile() {
    if (!state.isAdmin) return;
    try {
      const result = await saveLibraryFile(
        state.fileHandle,
        state.fileName || "compositions.json",
        state.compositions,
      );
      if (result.via === "handle") {
        state.fileHandle = result.handle;
        state.fileName = result.name;
        state.dirtySinceFileSave = false;
        toast(`Saved to ${result.name}`);
      } else {
        toast(`Downloaded ${result.name}`);
      }
      updateStorageUi();
    } catch (err) {
      if (err && err.name === "AbortError") return;
      toast("Could not save JSON file.", "error");
    }
  }

  function startNewComposition() {
    if (!state.isAdmin) return;
    const now = new Date().toISOString();
    state.draft = {
      id: "",
      title: "",
      composer: "",
      type: "swarajathi",
      ragam: "",
      melakarta: "",
      arohanam: "",
      avarohanam: "",
      thalam: "Adi",
      talaId: "adi",
      jati: "Chatusra",
      nadai: "Chatusra",
      eduppu: "Sama",
      sruti: "",
      source: "",
      language: "Telugu",
      deity: "",
      stanzas: [
        {
          id: uid(),
          kind: "pallavi",
          name: "Pallavi",
          mode: "both",
          lyrics: "",
          lines: [],
          swaram: "",
          alignedRows: [emptyAlignedRow(8)],
          alignmentText: "",
          notes: "",
        },
      ],
      meaning: "",
      notes: "",
      createdAt: now,
      updatedAt: now,
    };
    state.isNewDraft = true;
    state.draftDirty = false;
    state.mode = "edit";
    setSidebarOpen(false);
    renderAll();
  }

  function startEditComposition(comp) {
    if (!state.isAdmin) return;
    state.draft = JSON.parse(JSON.stringify(comp));
    state.isNewDraft = false;
    state.draftDirty = false;
    state.mode = "edit";
    state.stanzaSubMode = {};
    state.stanzaPreview = {};
    state.stanzaPaste = {};
    renderAll();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function emptyAlignedRow(aksharas) {
    return {
      id: uid(),
      cells: Array.from({ length: aksharas }, () => ({ swara: "", sahitya: "" })),
    };
  }

  function renderAll() {
    updateStorageUi();
    renderRagamFilter();
    renderSidebar();
    const isEdit = state.mode === "edit" && state.draft;
    $("readerView").classList.toggle("hidden", isEdit);
    $("editorView").classList.toggle("hidden", !isEdit);
    if (isEdit) {
      renderEditor();
    } else {
      renderReader();
    }
  }

  function renderRagamFilter() {
    const sel = $("filterRagam");
    const prev = state.filterRagam;
    const ragams = [...new Set(state.compositions.map((c) => c.ragam).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b),
    );
    sel.innerHTML =
      '<option value="all">All ragams</option>' +
      ragams.map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join("");
    sel.value = ragams.includes(prev) ? prev : "all";
    state.filterRagam = sel.value;
  }

  function renderSidebar() {
    const q = state.query.trim().toLowerCase();
    const filtered = state.compositions.filter((c) => {
      if (state.filterRagam !== "all" && c.ragam !== state.filterRagam) return false;
      const summary = compositionContentSummary(c);
      if (state.filterMode !== "all" && summary !== state.filterMode) return false;
      if (!q) return true;
      const hay = [
        c.title,
        c.composer,
        c.ragam,
        c.thalam,
        c.language,
        c.deity,
        c.source,
        ...(c.stanzas || []).map((s) => s.lyrics || ""),
        ...(c.stanzas || []).map((s) => s.swaram || ""),
        ...(c.stanzas || []).map((s) => s.alignmentText || ""),
        ...(c.stanzas || []).flatMap((s) =>
          (s.alignedRows || []).flatMap((r) =>
            (r.cells || []).map((cell) => `${cell.swara || ""} ${cell.sahitya || ""}`),
          ),
        ),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });

    $("songCount").textContent = `${filtered.length}`;
    const list = $("songList");
    if (filtered.length === 0) {
      list.innerHTML = '<div style="padding:18px 8px;text-align:center;color:var(--muted);font-size:13px;">No matching compositions.</div>';
      return;
    }

    list.innerHTML = filtered
      .map((c) => {
        const active = c.id === state.selectedId;
        const summary = compositionContentSummary(c);
        const modeText = summary === "both" ? "Swaram + Sahityam" : summary === "swaras" ? "Swaram" : "Sahityam";
        const hasAligned = (c.stanzas || []).some((s) => (s.alignedRows || []).length > 0);
        return `
          <button type="button" class="song-item ${active ? "active" : ""}" data-select="${esc(c.id)}">
            <span class="song-item-title">${esc(c.title || "Untitled")}</span>
            <span class="song-item-meta">${esc(c.ragam || "Ragam unset")} · ${esc(c.thalam || "Talam unset")}</span>
            <span class="song-item-badges">
              <span class="badge">${esc(FORM_LABEL[c.type] || c.type)}</span>
              <span class="badge ${hasAligned ? "accent" : ""}">${esc(modeText)}</span>
            </span>
          </button>`;
      })
      .join("");

    list.querySelectorAll("[data-select]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.select;
        if (state.draftDirty && state.mode === "edit") {
          confirmDialog({
            title: "Discard unsaved edits?",
            body: "You have unsaved changes in the editor. Switching compositions will discard them.",
            okLabel: "Discard",
            danger: true,
          }).then((ok) => {
            if (!ok) return;
            selectComposition(id);
          });
          return;
        }
        selectComposition(id);
      };
    });
  }

  function selectComposition(id) {
    state.selectedId = id;
    state.mode = "view";
    state.draft = null;
    state.draftDirty = false;
    state.layer = "both";
    setSidebarOpen(false);
    window.history.replaceState(null, "", `#c/${encodeURIComponent(id)}`);
    renderAll();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ---- Reader Rendering ----
  function splitTokens(str) {
    return String(str || "").trim().split(/\s+/).filter(Boolean);
  }

  function renderBeatCellHtml(cell, layer) {
    if (layer === "swaras") {
      return `<div class="beat-cell"><div class="swara-row">${renderSwaraHtml(cell.swara)}</div></div>`;
    }
    if (layer === "sahityam") {
      return `<div class="beat-cell"><div class="sahitya-row solo">${renderSahityaHtml(cell.sahitya)}</div></div>`;
    }
    const swTokens = splitTokens(cell.swara);
    const saTokens = splitTokens(cell.sahitya);
    const count = Math.max(swTokens.length, saTokens.length);
    if (count === 0) {
      return `<div class="beat-cell"><div class="swara-row">${renderSwaraHtml("")}</div><div class="sahitya-row">&nbsp;</div></div>`;
    }
    if (saTokens.length === 1 && swTokens.length > 1) {
      return `<div class="beat-cell"><div class="swara-row">${renderSwaraHtml(cell.swara)}</div><div class="sahitya-row">${renderSahityaHtml(cell.sahitya)}</div></div>`;
    }
    const pairs = Array.from({ length: count }, (_, i) => {
      const sw = swTokens[i] !== undefined ? renderSwaraHtml(swTokens[i]) : "&nbsp;";
      const sa = saTokens[i] !== undefined ? renderSahityaHtml(saTokens[i]) : "&nbsp;";
      return `<div class="sub-beat"><span class="swara-tok">${sw}</span><span class="sahitya-tok">${sa}</span></div>`;
    }).join("");
    return `<div class="beat-cell"><div class="beat-pairs">${pairs}</div></div>`;
  }

  function renderAlignedRowsHtml(tala, rows, layer, wrapLines, showBeats) {
    const lineSpecs = getDisplayLines(tala, wrapLines);
    // Align Adi tala Laghu (4) + Dhrutam (2|2) onto one shared column grid so
    // beats 1–4, beats 5–8, and right-hand | / || bars lock vertically!
    const useSharedAdiGrid = wrapLines && (tala.id === "adi" || (tala.aksharas === 8 && lineSpecs.length === 2));

    return `
      <div class="notation-scroll">
        <div class="notation-rows">
          ${rows
            .map((row, rowIdx) => {
              const linesHtml = lineSpecs
                .map((spec) => {
                  const colParts = [];
                  if (useSharedAdiGrid) {
                    colParts.push(
                      "minmax(5rem, 7.25rem)",
                      "minmax(5rem, 7.25rem)",
                      "1rem",
                      "minmax(5rem, 7.25rem)",
                      "minmax(5rem, 7.25rem)",
                      "1.5rem",
                    );
                  } else {
                    spec.segments.forEach((seg, segIdx) => {
                      if (segIdx > 0) colParts.push("1rem");
                      for (let k = 0; k < seg.beats; k += 1) {
                        colParts.push("minmax(4.75rem, 7.25rem)");
                      }
                    });
                    colParts.push("1.5rem");
                  }
                  const colStyle = `grid-template-columns:${colParts.join(" ")}`;

                  const renderSlotNodes = (isHeader) => {
                    if (useSharedAdiGrid) {
                      const nodes = [];
                      for (let k = 0; k < 4; k += 1) {
                        const b = spec.start + k;
                        if (k === 2) {
                          const hasMidBar = spec.segments.length > 1;
                          nodes.push(
                            isHeader
                              ? "<span></span>"
                              : `<div class="barline" aria-hidden="true">${hasMidBar ? "|" : ""}</div>`,
                          );
                        }
                        if (isHeader) {
                          const isSegStart = spec.segments.some((s) => s.start === b);
                          const seg = spec.segments.find((s) => s.start === b);
                          const sym = isSegStart && seg ? `<span class="anga-sym">${esc(seg.symbol)}</span>` : "";
                          nodes.push(`<span class="beat-num">${b + 1}${sym}</span>`);
                        } else {
                          const cell = (row.cells && row.cells[b]) || { swara: "", sahitya: "" };
                          nodes.push(renderBeatCellHtml(cell, layer));
                        }
                      }
                      return nodes.join("");
                    }

                    return spec.segments
                      .map((seg, segIdx) => {
                        const sep =
                          segIdx > 0
                            ? isHeader
                              ? "<span></span>"
                              : '<div class="barline" aria-hidden="true">|</div>'
                            : "";
                        const items = Array.from({ length: seg.beats }, (_, k) => {
                          const b = seg.start + k;
                          if (isHeader) {
                            const sym = k === 0 ? `<span class="anga-sym">${esc(seg.symbol)}</span>` : "";
                            return `<span class="beat-num">${b + 1}${sym}</span>`;
                          }
                          const cell = (row.cells && row.cells[b]) || { swara: "", sahitya: "" };
                          return renderBeatCellHtml(cell, layer);
                        }).join("");
                        return sep + items;
                      })
                      .join("");
                  };

                  const headerHtml =
                    showBeats && rowIdx === 0
                      ? `<div class="beat-header-row" style="${colStyle}">${renderSlotNodes(true)}<span></span></div>`
                      : "";
                  const endBar = `<div class="barline ${spec.endsCycle ? "cycle-end" : ""}" aria-hidden="true">${spec.endsCycle ? "||" : "|"}</div>`;
                  return `${headerHtml}<div class="beat-line" style="${colStyle}">${renderSlotNodes(false)}${endBar}</div>`;
                })
                .join("");

              return `<div class="avartanam" data-avartanam="${rowIdx + 1}">${linesHtml}</div>`;
            })
            .join("")}
        </div>
      </div>`;
  }

  function renderRawAlignedHtml(text, layer) {
    const lines = String(text || "").replace(/\\n/g, "\n").replace(/\r\n?/g, "\n").split("\n");
    const out = lines
      .map((line, i) => {
        if (!line.trim()) return "\n";
        const isSw = i % 2 === 0;
        if (layer === "swaras" && !isSw) return "";
        if (layer === "sahityam" && isSw) return "";
        if (isSw) return `<div class="raw-sw">${renderSwaraHtml(line)}</div>`;
        return `<div class="raw-sa">${renderSahityaHtml(line)}</div>`;
      })
      .join("");
    return `<pre class="raw-aligned">${out}</pre>`;
  }

  function renderTalaGridReadHtml(tala, lines) {
    let offset = 0;
    const angas = tala.angas.map((a) => {
      const start = offset;
      offset += a.beats;
      return { ...a, start, end: offset };
    });
    const isStart = (idx) => idx !== 0 && angas.some((a) => a.start === idx);

    const angaHeaders = angas
      .map(
        (a) =>
          `<div class="tg-anga" style="grid-column:${a.start + 1} / ${a.end + 1}">${esc(a.symbol)}<span>${esc(a.name)}</span></div>`,
      )
      .join("");
    const beatNums = Array.from(
      { length: tala.aksharas },
      (_, i) => `<div class="tg-beat ${isStart(i) ? "tg-boundary" : ""}">${i + 1}</div>`,
    ).join("");
    const rowsHtml = lines
      .map((line) =>
        Array.from(
          { length: tala.aksharas },
          (_, i) =>
            `<div class="tg-cell ${isStart(i) ? "tg-boundary" : ""}">${esc((line.cells && line.cells[i]) || "·")}</div>`,
        ).join(""),
      )
      .join("");

    return `<div class="tala-grid-wrap"><div class="tala-grid" style="grid-template-columns:repeat(${tala.aksharas},minmax(0,1fr))">${angaHeaders}${beatNums}${rowsHtml}</div></div>`;
  }

  function renderReader() {
    const host = $("readerView");
    const c = current();
    if (!c) {
      host.innerHTML = `
        <div class="empty-box card" style="padding:56px 24px;">
          <h3>No composition selected</h3>
          <p>${state.isAdmin ? "Choose a piece from the library or add a new one to get started." : "Choose a piece from the library to start reading."}</p>
          ${state.isAdmin ? '<button class="btn primary" id="emptyNewBtn" type="button">New composition</button>' : ""}
        </div>`;
      const emptyNew = $("emptyNewBtn");
      if (emptyNew) emptyNew.onclick = () => startNewComposition();
      return;
    }

    const tala = getTala(c.talaId);
    const contentKind = compositionContentSummary(c);
    const hasBothLayers = contentKind === "both";
    const hasAnyAligned = (c.stanzas || []).some(
      (s) =>
        (s.alignedRows || []).some((r) => (r.cells || []).some((cell) => cell.swara.trim() || cell.sahitya.trim())) ||
        Boolean((s.alignmentText || "").trim()),
    );

    const metaSub = [c.melakarta, c.sruti ? `Sruti: ${c.sruti}` : ""].filter(Boolean).join(" · ");
    const metaFoot = [
      tala.description,
      c.nadai ? `${c.nadai} nadai` : "",
      c.jati ? `${c.jati} jati` : "",
      c.source || "",
    ]
      .filter(Boolean)
      .join(" · ");

    const sectionsHtml = (c.stanzas || [])
      .map((stanza) => {
        const mode = inferStanzaMode(stanza);
        const aligned = (stanza.alignedRows || []).filter((r) =>
          (r.cells || []).some((cell) => (cell.swara || "").trim() || (cell.sahitya || "").trim()),
        );
        const hasAligned = aligned.length > 0;
        const hasRaw = Boolean((stanza.alignmentText || "").trim());
        const hasGrid = (stanza.lines || []).some((l) => (l.cells || []).some((x) => String(x || "").trim()));
        const hasSwaram = Boolean((stanza.swaram || "").trim());
        const hasLyrics = Boolean((stanza.lyrics || "").trim());

        const effectiveLayer = mode === "swaras" ? "swaras" : mode === "sahityam" ? "sahityam" : state.layer;
        const hiddenByFilter =
          (state.layer === "swaras" && mode === "sahityam") ||
          (state.layer === "sahityam" && mode === "swaras");

        let bodyHtml = "";
        if (hiddenByFilter) {
          bodyHtml = `<p style="margin:0;color:var(--muted);font-style:italic;font-size:14px;">${
            mode === "sahityam"
              ? "No swaram recorded for this section."
              : "No sahityam recorded for this section."
          }</p>`;
        } else if (hasAligned) {
          bodyHtml = renderAlignedRowsHtml(tala, aligned, effectiveLayer, state.wrapLines, state.showBeats);
        } else if (hasRaw) {
          bodyHtml = renderRawAlignedHtml(stanza.alignmentText, effectiveLayer);
        } else {
          const parts = [];
          if (hasGrid && effectiveLayer !== "swaras") {
            parts.push(renderTalaGridReadHtml(tala, stanza.lines));
          }
          if (hasSwaram && effectiveLayer !== "sahityam") {
            parts.push(
              `<pre class="swaram-plain">${stanza.swaram
                .split("\n")
                .map((l) => `<div>${renderSwaraHtml(l)}</div>`)
                .join("")}</pre>`,
            );
          }
          if (hasLyrics && effectiveLayer !== "swaras") {
            parts.push(`<p class="lyrics-plain">${esc(stanza.lyrics)}</p>`);
          }
          bodyHtml = parts.length
            ? `<div style="display:flex;flex-direction:column;gap:14px;">${parts.join("")}</div>`
            : `<p style="margin:0;color:var(--muted);font-style:italic;font-size:14px;">Empty section.</p>`;
        }

        const modeBadge =
          mode === "both" ? "Swaram + Sahityam" : mode === "swaras" ? "Swaram only" : "Sahityam only";

        return `
          <section class="card section-card ${hiddenByFilter ? "dimmed" : ""}">
            <div class="section-head">
              <div class="section-title-group">
                <h2 class="section-title">${esc(stanza.name || KIND_LABEL[stanza.kind] || "Section")}</h2>
              </div>
              <span class="badge no-print">${esc(modeBadge)}</span>
            </div>
            ${bodyHtml}
            ${stanza.notes ? `<p class="section-note">${esc(stanza.notes)}</p>` : ""}
          </section>`;
      })
      .join("");

    host.innerHTML = `
      ${
        state.isAdmin
          ? `<div class="reader-toolbar no-print">
              <div class="reader-toolbar-group">
                <button class="btn primary small" id="editBtn" type="button">Edit</button>
                <button class="btn small" id="dupBtn" type="button">Duplicate</button>
                <button class="btn small" id="exportOneBtn" type="button">Export JSON</button>
              </div>
              <button class="btn danger-outline small" id="deleteBtn" type="button">Delete</button>
            </div>`
          : ""
      }

      <header class="sheet-header">
        <h1 class="sheet-title">${esc(c.title || "Untitled composition")}</h1>
        <p class="sheet-byline">
          <span class="sheet-form">${esc(FORM_LABEL[c.type] || c.type)}</span>${c.composer ? ` <span class="sheet-by">by ${esc(c.composer)}</span>` : ""}
        </p>
        ${c.deity ? `<p class="sheet-dedication">${esc(c.deity)}</p>` : ""}
      </header>

      <section class="card meta-card">
        <div class="meta-grid">
          <div><p class="meta-label">Ragam</p><p class="meta-value">${esc(c.ragam || "—")}</p></div>
          <div><p class="meta-label">Thalam</p><p class="meta-value">${esc(c.thalam || "—")}</p></div>
          <div><p class="meta-label">Language</p><p class="meta-value">${esc(c.language || "—")}</p></div>
          <div><p class="meta-label">Eduppu</p><p class="meta-value">${esc(c.eduppu || "Sama")}</p></div>
        </div>
        ${metaSub ? `<p class="meta-sub">${esc(metaSub)}</p>` : ""}
        <div class="rule"></div>
        <div class="scale-grid">
          <div><p class="meta-label">Arohanam</p><p class="scale-value">${c.arohanam ? renderSwaraHtml(c.arohanam) : "—"}</p></div>
          <div><p class="meta-label">Avarohanam</p><p class="scale-value">${c.avarohanam ? renderSwaraHtml(c.avarohanam) : "—"}</p></div>
        </div>
        ${metaFoot ? `<p class="meta-foot">${esc(metaFoot)}</p>` : ""}
      </section>

      ${
        hasBothLayers || hasAnyAligned
          ? `<div class="view-bar no-print">
              ${
                hasBothLayers
                  ? `<div class="segmented" role="group" aria-label="Notation layer">
                      ${[
                        ["both", "Both"],
                        ["swaras", "Swaram"],
                        ["sahityam", "Sahityam"],
                      ]
                        .map(
                          ([val, lbl]) =>
                            `<button type="button" class="seg-btn ${state.layer === val ? "active" : ""}" data-layer="${val}">${lbl}</button>`,
                        )
                        .join("")}
                    </div>`
                  : `<span style="font-size:12px;color:var(--muted);padding:0 4px;">${esc(MODE_LABEL[contentKind])}</span>`
              }
              ${
                hasAnyAligned
                  ? `<div class="reader-toolbar-group">
                      ${
                        tala.aksharas > 6
                          ? `<button type="button" class="btn small ${state.wrapLines ? "active-toggle" : "ghost"}" id="wrapBtn" aria-pressed="${state.wrapLines}">Half cycle</button>`
                          : ""
                      }
                      <button type="button" class="btn small ${state.showBeats ? "active-toggle" : "ghost"}" id="beatsBtn" aria-pressed="${state.showBeats}"># Beats</button>
                    </div>`
                  : ""
              }
            </div>`
          : ""
      }

      <div class="sections-stack">${sectionsHtml}</div>

      ${
        hasAnyAligned
          ? `<div class="legend">
              <span><span class="mono sw-upper">Ṡ</span> upper octave (tara)</span>
              <span><span class="mono sw-lower">Ṇ</span> lower octave (mandra)</span>
              <span><span class="mono">,</span> swara rest</span>
              <span><span class="mono">.</span> syllable extension</span>
              <span><span class="mono">|</span> anga</span>
              <span><span class="mono" style="color:var(--primary);font-weight:700;">||</span> cycle end</span>
            </div>`
          : ""
      }

      ${c.meaning ? `<section class="notes-block"><h3>Meaning</h3><p>${esc(c.meaning)}</p></section>` : ""}
      ${c.notes ? `<section class="notes-block subtle"><h3>Notes</h3><p>${esc(c.notes)}</p></section>` : ""}
    `;

    const editBtn = $("editBtn");
    if (editBtn) editBtn.onclick = () => startEditComposition(c);
    const dupBtn = $("dupBtn");
    if (dupBtn) {
      dupBtn.onclick = () => {
        if (!state.isAdmin) return;
        const now = new Date().toISOString();
        const copy = JSON.parse(JSON.stringify(c));
        copy.title = `${c.title || "Untitled"} (copy)`;
        copy.id = slugifyId(copy.title, state.compositions.map((x) => x.id));
        copy.createdAt = now;
        copy.updatedAt = now;
        copy.stanzas.forEach((s) => {
          s.id = uid();
          (s.alignedRows || []).forEach((r) => (r.id = uid()));
          (s.lines || []).forEach((l) => (l.id = uid()));
        });
        state.compositions = sortByTitle([copy, ...state.compositions]);
        state.selectedId = copy.id;
        persist();
        startEditComposition(copy);
        toast("Duplicated composition");
      };
    }
    const exportOneBtn = $("exportOneBtn");
    if (exportOneBtn) {
      exportOneBtn.onclick = () => {
        if (!state.isAdmin) return;
        const slug = (c.title || c.id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        downloadJson(`${slug || "composition"}.json`, c);
      };
    }
    const deleteBtn = $("deleteBtn");
    if (deleteBtn) {
      deleteBtn.onclick = () => {
        if (!state.isAdmin) return;
        confirmDialog({
          title: `Delete "${c.title || "Untitled"}"?`,
          body: "This removes the composition from your browser library. Export JSON first if you want a backup.",
          okLabel: "Delete",
          danger: true,
        }).then((ok) => {
          if (!ok) return;
          state.compositions = state.compositions.filter((x) => x.id !== c.id);
          state.selectedId = (state.compositions[0] || {}).id || null;
          persist();
          renderAll();
          toast("Deleted composition");
        });
      };
    }

    host.querySelectorAll("[data-layer]").forEach((btn) => {
      btn.onclick = () => {
        state.layer = btn.dataset.layer;
        renderReader();
      };
    });
    const wrapBtn = $("wrapBtn");
    if (wrapBtn) {
      wrapBtn.onclick = () => {
        state.wrapLines = !state.wrapLines;
        renderReader();
      };
    }
    const beatsBtn = $("beatsBtn");
    if (beatsBtn) {
      beatsBtn.onclick = () => {
        state.showBeats = !state.showBeats;
        renderReader();
      };
    }
  }

  // ---- Editor Rendering ----
  function renderEditor() {
    const d = state.draft;
    const tala = getTala(d.talaId);
    const host = $("editorView");

    const options = (pairs, selected) =>
      pairs.map(([v, lbl]) => `<option value="${esc(v)}" ${v === selected ? "selected" : ""}>${esc(lbl)}</option>`).join("");
    const strOptions = (arr, selected) =>
      arr.map((v) => `<option value="${esc(v)}" ${v === selected ? "selected" : ""}>${esc(v)}</option>`).join("");

    host.innerHTML = `
      <div class="editor-header">
        <button class="btn ghost small" id="cancelEditBtn" type="button">Cancel</button>
        <button class="btn primary" id="saveEditBtn" type="button">Save composition</button>
      </div>
      <h1 class="editor-title">${state.isNewDraft ? "New composition" : "Edit composition"}</h1>

      <div class="editor-stack">
        <section class="card editor-card">
          <div class="form-grid">
            <div class="field full">
              <label for="f-title">Title</label>
              <input id="f-title" class="input" data-field="title" value="${esc(d.title)}" placeholder="Raravenu">
            </div>
            <div class="field">
              <label for="f-composer">Composer</label>
              <input id="f-composer" class="input" data-field="composer" value="${esc(d.composer)}" placeholder="Patnam Subramania Iyer">
            </div>
            <div class="field">
              <label for="f-deity">Deity / dedication</label>
              <input id="f-deity" class="input" data-field="deity" value="${esc(d.deity)}" placeholder="Venugopala (Krishna)">
            </div>
          </div>
          <div class="form-grid-4" style="margin-top:12px;">
            <div class="field">
              <label for="f-type">Form</label>
              <select id="f-type" class="select" data-field="type">${options(FORM_TYPES, d.type)}</select>
            </div>
            <div class="field">
              <label for="f-lang">Language</label>
              <select id="f-lang" class="select" data-field="language">${strOptions(LANGUAGES, d.language)}</select>
            </div>
            <div class="field">
              <label for="f-sruti">Sruti</label>
              <input id="f-sruti" class="input" data-field="sruti" value="${esc(d.sruti)}" placeholder="G / 5 kattai">
            </div>
            <div class="field">
              <label for="f-source">Source / reference</label>
              <input id="f-source" class="input" data-field="source" value="${esc(d.source)}" placeholder="VeenaGana">
            </div>
          </div>
        </section>

        <section class="card editor-card">
          <h3 class="editor-card-title">Ragam</h3>
          <div class="form-grid">
            <div class="field">
              <label for="f-ragam">Ragam name</label>
              <input id="f-ragam" class="input" data-field="ragam" value="${esc(d.ragam)}" placeholder="Bilahari">
            </div>
            <div class="field">
              <label for="f-mela">Melakarta / parent</label>
              <input id="f-mela" class="input" data-field="melakarta" value="${esc(d.melakarta)}" placeholder="Janya of Shankarabharana (29th Melakarta)">
            </div>
            <div class="field">
              <label for="f-aro">Arohanam</label>
              <input id="f-aro" class="input mono" data-field="arohanam" value="${esc(d.arohanam)}" placeholder="S R₂ G₃ P D₂ Ṡ">
            </div>
            <div class="field">
              <label for="f-ava">Avarohanam</label>
              <input id="f-ava" class="input mono" data-field="avarohanam" value="${esc(d.avarohanam)}" placeholder="Ṡ N₃ D₂ P M₁ G₃ R₂ S">
            </div>
          </div>
        </section>

        <section class="card editor-card">
          <h3 class="editor-card-title">Thalam</h3>
          <div class="form-grid-4">
            <div class="field">
              <label for="f-tala">Tala</label>
              <select id="f-tala" class="select">${TALAS.map((t) => `<option value="${esc(t.id)}" ${t.id === d.talaId ? "selected" : ""}>${esc(t.name)} (${t.aksharas})</option>`).join("")}</select>
            </div>
            <div class="field">
              <label for="f-eduppu">Eduppu</label>
              <select id="f-eduppu" class="select" data-field="eduppu">${strOptions(EDUPPUS, d.eduppu || "Sama")}</select>
            </div>
            <div class="field">
              <label for="f-nadai">Nadai</label>
              <select id="f-nadai" class="select" data-field="nadai">${strOptions(NADAIS, d.nadai || "Chatusra")}</select>
            </div>
            <div class="field">
              <label for="f-jati">Jati</label>
              <input id="f-jati" class="input" data-field="jati" value="${esc(d.jati)}" placeholder="Chatusra">
            </div>
          </div>
          <p class="helper-text" style="margin:10px 0 0;">${esc(tala.description)}</p>
        </section>

        <div class="sections-toolbar">
          <h3>Sections (Pallavi, Anupallavi, Charanam, Swaram…)</h3>
          <div class="add-section-btns">
            <button type="button" class="btn small" data-add-sec="both">+ Aligned section</button>
            <button type="button" class="btn small" data-add-sec="swaras">+ Swaram only</button>
            <button type="button" class="btn small" data-add-sec="sahityam">+ Sahityam only</button>
          </div>
        </div>

        <div id="sectionsEditorHost" style="display:flex;flex-direction:column;gap:14px;">
          ${(d.stanzas || []).map((s, idx) => renderSectionEditorHtml(s, idx, d.stanzas.length, tala)).join("")}
        </div>

        <section class="card editor-card">
          <div class="form-grid">
            <div class="field full">
              <label for="f-meaning">Meaning / translation</label>
              <textarea id="f-meaning" class="textarea" data-field="meaning" rows="3" placeholder="Translation or gist of the composition…">${esc(d.meaning)}</textarea>
            </div>
            <div class="field full">
              <label for="f-notes">Performance notes</label>
              <textarea id="f-notes" class="textarea" data-field="notes" rows="2" placeholder="Variants, sangati notes, concert placement…">${esc(d.notes)}</textarea>
            </div>
          </div>
        </section>

        <div class="editor-footer">
          <button class="btn ghost" id="cancelEditBtn2" type="button">Cancel</button>
          <button class="btn primary" id="saveEditBtn2" type="button">Save composition</button>
        </div>
      </div>
    `;

    bindEditorEvents(host, tala);
  }

  function renderSectionEditorHtml(stanza, idx, total, tala) {
    const mode = inferStanzaMode(stanza);
    const lineSpecs = getDisplayLines(tala, true);
    const subMode =
      state.stanzaSubMode[stanza.id] ||
      ((stanza.alignedRows || []).length === 0 && (stanza.alignmentText || "").trim() ? "text" : "grid");
    const showPreview = Boolean(state.stanzaPreview[stanza.id]);

    const kindOpts = STANZA_KINDS.map(
      ([v, lbl]) => `<option value="${esc(v)}" ${v === stanza.kind ? "selected" : ""}>${esc(lbl)}</option>`,
    ).join("");

    let bodyHtml = "";
    if (mode === "both" || mode === "swaras") {
      const rows = stanza.alignedRows || [];
      const pasteVal =
        state.stanzaPaste[stanza.id] !== undefined
          ? state.stanzaPaste[stanza.id]
          : stanza.alignmentText || (rows.length ? rowsToAlignedText(rows, tala, mode, true) : "");

      const paletteHtml = `
        <div class="palette">
          <div class="palette-group">
            <span class="palette-label">Tara</span>
            ${SWARA_PALETTE_UPPER.map((sym) => `<button type="button" class="sym-btn upper" data-sym="${esc(sym)}" title="Insert ${esc(sym)}">${esc(sym)}</button>`).join("")}
          </div>
          <div class="palette-group">
            <span class="palette-label">Mandra</span>
            ${SWARA_PALETTE_LOWER.map((sym) => `<button type="button" class="sym-btn lower" data-sym="${esc(sym)}" title="Insert ${esc(sym)}">${esc(sym)}</button>`).join("")}
          </div>
          <div class="palette-group">
            <span class="palette-label">Marks</span>
            ${SWARA_PALETTE_MARKS.map((sym) => `<button type="button" class="sym-btn" data-sym="${esc(sym)}" title="Insert ${esc(sym)}">${esc(sym)}</button>`).join("")}
          </div>
          <span class="palette-tip">Type <code>S'</code> for Ṡ, <code>_N</code> for Ṇ</span>
        </div>`;

      const gridHtml = rows.length
        ? rows
            .map((row, rIdx) => {
              const linesHtml = lineSpecs
                .map((spec) => {
                  const segsHtml = spec.segments
                    .map((seg, segIdx) => {
                      const sep = segIdx > 0 ? '<div class="edit-bar">|</div>' : "";
                      const cells = Array.from({ length: seg.beats }, (_, k) => {
                        const b = seg.start + k;
                        const cell = (row.cells && row.cells[b]) || { swara: "", sahitya: "" };
                        return `
                          <div class="edit-cell">
                            <span class="edit-cell-num">${b + 1}${k === 0 ? " · " + esc(seg.symbol) : ""}</span>
                            <input class="sw-in" spellcheck="false" placeholder="S , , R" value="${esc(cell.swara)}"
                              data-cell-sid="${esc(stanza.id)}" data-row="${rIdx}" data-col="${b}" data-part="swara"
                              aria-label="Avartanam ${rIdx + 1} beat ${b + 1} swara">
                            ${
                              mode === "both"
                                ? `<input class="sa-in" spellcheck="false" placeholder="Ra . ra" value="${esc(cell.sahitya)}"
                                    data-cell-sid="${esc(stanza.id)}" data-row="${rIdx}" data-col="${b}" data-part="sahitya"
                                    aria-label="Avartanam ${rIdx + 1} beat ${b + 1} sahityam">`
                                : ""
                            }
                          </div>`;
                      }).join("");
                      return sep + cells;
                    })
                    .join("");
                  return `<div class="avartanam-line">${segsHtml}<div class="edit-bar ${spec.endsCycle ? "end" : ""}">${spec.endsCycle ? "||" : "|"}</div></div>`;
                })
                .join("");

              return `
                <div class="avartanam-editor">
                  <div class="avartanam-editor-head">
                    <span>Avartanam ${rIdx + 1} · ${esc(tala.name)}</span>
                    <div class="section-editor-actions">
                      <button type="button" class="btn ghost icon-sm" title="Move up" ${rIdx === 0 ? "disabled" : ""} data-row-move="-1" data-sid="${esc(stanza.id)}" data-ridx="${rIdx}">↑</button>
                      <button type="button" class="btn ghost icon-sm" title="Move down" ${rIdx === rows.length - 1 ? "disabled" : ""} data-row-move="1" data-sid="${esc(stanza.id)}" data-ridx="${rIdx}">↓</button>
                      <button type="button" class="btn ghost icon-sm" title="Duplicate row" data-row-dup="${rIdx}" data-sid="${esc(stanza.id)}">⧉</button>
                      <button type="button" class="btn ghost icon-sm" style="color:var(--danger)" title="Remove row" data-row-del="${rIdx}" data-sid="${esc(stanza.id)}">×</button>
                    </div>
                  </div>
                  <div class="avartanam-lines">${linesHtml}</div>
                </div>`;
            })
            .join("")
        : `<div class="empty-box">
            <p>No avartanams yet for ${esc(tala.name)} (${tala.aksharas} aksharas).</p>
            <div class="empty-actions">
              <button type="button" class="btn primary small" data-add-row="${esc(stanza.id)}">+ Add avartanam</button>
              <button type="button" class="btn small" data-sub="text" data-sid="${esc(stanza.id)}">Paste aligned text</button>
            </div>
          </div>`;

      const previewHtml =
        showPreview && rows.length
          ? `<div class="inline-preview"><p class="inline-preview-label">Live preview</p>${renderAlignedRowsHtml(tala, rows, mode, true, false)}</div>`
          : "";

      const textModeHtml = `
        <p class="helper-text">${
          mode === "both"
            ? "Paste alternating two-line pairs (swaram first, sahityam directly underneath). Separate beat groups with 2+ spaces, or use VeenaGana 4-token groups (e.g. S , , R)."
            : "Paste swara lines. Separate beat groups with 2+ spaces or barlines (|)."
        }</p>
        <textarea class="textarea mono" rows="7" spellcheck="false" data-paste-sid="${esc(stanza.id)}"
          placeholder="${
            mode === "both"
              ? "S , , R   G , P ,   D , Ṡ ,   N , D ,  |\nRa . ra   ve nu     go . pa . ba . la . |\nP , D P   M G R S | R S Ṇ Ḍ   S , , ,  ||\nRa ji ta  sa . dguna | ja ya shee la . . . ||"
              : "S , , R   G , P ,   D , Ṡ ,   N , D ,  |\nP , D P   M G R S | R S Ṇ Ḍ   S , , ,  ||"
          }">${esc(pasteVal)}</textarea>
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
          <button type="button" class="btn primary small" data-parse-sid="${esc(stanza.id)}">Parse into beat grid</button>
          <button type="button" class="btn ghost small" data-sub="grid" data-sid="${esc(stanza.id)}">Back to grid</button>
        </div>`;

      bodyHtml = `
        <div class="aligned-editor-bar">
          <div class="segmented" role="group">
            <button type="button" class="seg-btn ${subMode === "grid" ? "active" : ""}" data-sub="grid" data-sid="${esc(stanza.id)}">Beat grid</button>
            <button type="button" class="seg-btn ${subMode === "text" ? "active" : ""}" data-sub="text" data-sid="${esc(stanza.id)}">Paste / text</button>
          </div>
          ${
            subMode === "grid"
              ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${rows.length ? `<button type="button" class="btn small ${showPreview ? "active-toggle" : "ghost"}" data-preview-sid="${esc(stanza.id)}">${showPreview ? "Hide preview" : "Preview"}</button>` : ""}
                  <button type="button" class="btn small" data-add-row="${esc(stanza.id)}">+ Avartanam</button>
                </div>`
              : ""
          }
        </div>
        ${subMode === "grid" ? paletteHtml + gridHtml + previewHtml : textModeHtml}
        ${
          mode === "swaras"
            ? `<div class="field" style="margin-top:12px;">
                <label>Or free-form swaram notation</label>
                <textarea class="textarea mono" rows="3" data-sec-field="swaram" data-sid="${esc(stanza.id)}" placeholder="G, P, D, Ṡ, Ṙ Ġ Ṙ Ṡ D P G R S,">${esc(stanza.swaram || "")}</textarea>
              </div>`
            : ""
        }`;
    } else {
      const lines = stanza.lines || [];
      const gridEditHtml = lines.length
        ? `<div class="tala-grid-wrap" style="margin-top:10px;">
            <div class="tala-grid" style="grid-template-columns:repeat(${tala.aksharas},minmax(0,1fr))">
              ${(() => {
                let offset = 0;
                const angas = tala.angas.map((a) => {
                  const start = offset;
                  offset += a.beats;
                  return { ...a, start, end: offset };
                });
                const isStart = (i) => i !== 0 && angas.some((a) => a.start === i);
                return (
                  angas
                    .map(
                      (a) =>
                        `<div class="tg-anga" style="grid-column:${a.start + 1} / ${a.end + 1}">${esc(a.symbol)}<span>${esc(a.name)}</span></div>`,
                    )
                    .join("") +
                  Array.from({ length: tala.aksharas }, (_, i) => `<div class="tg-beat ${isStart(i) ? "tg-boundary" : ""}">${i + 1}</div>`).join("") +
                  lines
                    .map((line, li) =>
                      Array.from(
                        { length: tala.aksharas },
                        (_, ci) =>
                          `<div class="tg-cell ${isStart(ci) ? "tg-boundary" : ""}" style="padding:3px;">
                            <input class="tg-input" value="${esc((line.cells && line.cells[ci]) || "")}"
                              data-tg-sid="${esc(stanza.id)}" data-tg-row="${li}" data-tg-col="${ci}"
                              aria-label="Avartanam ${li + 1} beat ${ci + 1}">
                          </div>`,
                      ).join(""),
                    )
                    .join("")
                );
              })()}
            </div>
          </div>
          ${lines.length > 0 ? `<button type="button" class="btn ghost small" style="margin-top:6px;" data-tg-pop="${esc(stanza.id)}">${lines.length === 1 ? "Remove avartanam" : "Remove last avartanam"}</button>` : ""}`
        : "";

      bodyHtml = `
        <div class="field">
          <label>Sahityam (lyrics)</label>
          <textarea class="textarea lyric-font" rows="5" data-sec-field="lyrics" data-sid="${esc(stanza.id)}" placeholder="One line per phrase…">${esc(stanza.lyrics || "")}</textarea>
        </div>
        <div style="margin-top:12px;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
            <span style="font-size:11px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted);">Optional syllable tala grid · ${esc(tala.name)} (${tala.aksharas})</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn small" data-tg-fit="${esc(stanza.id)}">Fit lyrics</button>
              <button type="button" class="btn ghost small" data-tg-add="${esc(stanza.id)}">+ Avartanam</button>
            </div>
          </div>
          ${gridEditHtml}
        </div>`;
    }

    return `
      <article class="card editor-card">
        <div class="section-editor-head">
          <div class="field">
            <label>Kind</label>
            <select class="select" data-sec-field="kind" data-sid="${esc(stanza.id)}">${kindOpts}</select>
          </div>
          <div class="field">
            <label>Section name</label>
            <input class="input" data-sec-field="name" data-sid="${esc(stanza.id)}" value="${esc(stanza.name)}" placeholder="Pallavi, Charanam 1…">
          </div>
          <div class="section-editor-actions">
            <button type="button" class="btn ghost icon-btn" title="Move section up" ${idx === 0 ? "disabled" : ""} data-sec-move="-1" data-sidx="${idx}">↑</button>
            <button type="button" class="btn ghost icon-btn" title="Move section down" ${idx === total - 1 ? "disabled" : ""} data-sec-move="1" data-sidx="${idx}">↓</button>
            <button type="button" class="btn ghost icon-btn" style="color:var(--danger)" title="Remove section" data-sec-del="${idx}">×</button>
          </div>
        </div>

        <div class="mode-picker">
          <span>Content type</span>
          <div class="segmented" role="group">
            ${STANZA_MODES.map(
              ([val, lbl]) =>
                `<button type="button" class="seg-btn ${mode === val ? "active" : ""}" data-sec-mode="${val}" data-sid="${esc(stanza.id)}">${esc(lbl)}</button>`,
            ).join("")}
          </div>
        </div>

        ${bodyHtml}

        <div class="field" style="margin-top:12px;">
          <label>Section notes (optional)</label>
          <input class="input" data-sec-field="notes" data-sid="${esc(stanza.id)}" value="${esc(stanza.notes || "")}" placeholder="Sangati, repeat note, octave legend…">
        </div>
      </article>`;
  }

  function findDraftStanza(id) {
    return (state.draft.stanzas || []).find((s) => s.id === id);
  }

  function bindEditorEvents(host, tala) {
    const cancel = () => {
      state.mode = "view";
      state.draft = null;
      state.draftDirty = false;
      renderAll();
    };
    const save = () => {
      if (!state.draft.title.trim()) {
        toast("Please give the composition a title.", "error");
        $("f-title").focus();
        return;
      }
      const now = new Date().toISOString();
      const title = state.draft.title.trim();
      const originalId = state.draft.id;
      const otherIds = state.compositions.filter((c) => c.id !== originalId).map((c) => c.id);
      const id = slugifyId(title, otherIds);
      const saved = {
        ...state.draft,
        id,
        title,
        stanzas: (state.draft.stanzas || []).map((s) => cleanStanza(s)),
        updatedAt: now,
      };
      if (!saved.sruti || !saved.sruti.trim()) delete saved.sruti;
      if (!saved.meaning || !saved.meaning.trim()) delete saved.meaning;
      if (!saved.notes || !saved.notes.trim()) delete saved.notes;
      const exists = Boolean(originalId) && state.compositions.some((c) => c.id === originalId);
      state.compositions = sortByTitle(
        exists ? state.compositions.map((c) => (c.id === originalId ? saved : c)) : [...state.compositions, saved],
      );
      state.selectedId = saved.id;
      state.mode = "view";
      state.draft = null;
      state.isNewDraft = false;
      state.draftDirty = false;
      persist();
      window.history.replaceState(null, "", `#c/${encodeURIComponent(saved.id)}`);
      renderAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast("Saved composition");
    };

    $("cancelEditBtn").onclick = cancel;
    $("cancelEditBtn2").onclick = cancel;
    $("saveEditBtn").onclick = save;
    $("saveEditBtn2").onclick = save;

    host.querySelectorAll("[data-field]").forEach((el) => {
      el.addEventListener("input", () => {
        state.draft[el.dataset.field] = el.value;
        state.draftDirty = true;
      });
    });

    $("f-tala").onchange = (e) => {
      const nextTala = getTala(e.target.value);
      state.draft.talaId = nextTala.id;
      state.draft.thalam = nextTala.name;
      state.draft.stanzas.forEach((s) => {
        s.lines = (s.lines || []).map((l) => ({
          ...l,
          cells: resizeArr(l.cells || [], nextTala.aksharas, ""),
        }));
        s.alignedRows = (s.alignedRows || []).map((r) => ({
          ...r,
          cells: resizeArr(r.cells || [], nextTala.aksharas, () => ({ swara: "", sahitya: "" })),
        }));
      });
      state.draftDirty = true;
      renderEditor();
    };

    host.querySelectorAll("[data-add-sec]").forEach((btn) => {
      btn.onclick = () => {
        const mode = btn.dataset.addSec;
        const kind = mode === "swaras" ? "chittaswaram" : "charanam";
        const charCount = state.draft.stanzas.filter((s) => s.kind === "charanam").length + 1;
        const name = mode === "swaras" ? "Chittaswaram" : `Charanam ${charCount}`;
        state.draft.stanzas.push({
          id: uid(),
          kind,
          name,
          mode,
          lyrics: "",
          lines: [],
          swaram: "",
          alignedRows: mode === "sahityam" ? [] : [emptyAlignedRow(tala.aksharas)],
          alignmentText: "",
          notes: "",
        });
        state.draftDirty = true;
        renderEditor();
      };
    });

    host.querySelectorAll("[data-sec-field]").forEach((el) => {
      el.addEventListener("input", () => {
        const s = findDraftStanza(el.dataset.sid);
        if (!s) return;
        s[el.dataset.secField] = el.value;
        state.draftDirty = true;
      });
    });

    host.querySelectorAll("[data-sec-mode]").forEach((btn) => {
      btn.onclick = () => {
        const s = findDraftStanza(btn.dataset.sid);
        if (!s) return;
        s.mode = btn.dataset.secMode;
        state.draftDirty = true;
        renderEditor();
      };
    });

    host.querySelectorAll("[data-sec-move]").forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.sidx);
        const dir = Number(btn.dataset.secMove);
        const dest = idx + dir;
        if (dest < 0 || dest >= state.draft.stanzas.length) return;
        const [item] = state.draft.stanzas.splice(idx, 1);
        state.draft.stanzas.splice(dest, 0, item);
        state.draftDirty = true;
        renderEditor();
      };
    });

    host.querySelectorAll("[data-sec-del]").forEach((btn) => {
      btn.onclick = () => {
        state.draft.stanzas.splice(Number(btn.dataset.secDel), 1);
        state.draftDirty = true;
        renderEditor();
      };
    });

    // Sub-mode & preview
    host.querySelectorAll("[data-sub]").forEach((btn) => {
      btn.onclick = () => {
        const sid = btn.dataset.sid;
        const target = btn.dataset.sub;
        const s = findDraftStanza(sid);
        if (target === "text" && s && (s.alignedRows || []).length) {
          state.stanzaPaste[sid] = rowsToAlignedText(s.alignedRows, tala, inferStanzaMode(s), true);
        }
        state.stanzaSubMode[sid] = target;
        renderEditor();
      };
    });

    host.querySelectorAll("[data-preview-sid]").forEach((btn) => {
      btn.onclick = () => {
        const sid = btn.dataset.previewSid;
        state.stanzaPreview[sid] = !state.stanzaPreview[sid];
        renderEditor();
      };
    });

    // Aligned beat cell edits & focus tracking for symbol palette
    host.querySelectorAll("[data-cell-sid]").forEach((inp) => {
      inp.onfocus = () => {
        state.activeInput = {
          sid: inp.dataset.cellSid,
          rIdx: Number(inp.dataset.row),
          cIdx: Number(inp.dataset.col),
          part: inp.dataset.part,
          el: inp,
        };
      };
      inp.oninput = () => {
        const s = findDraftStanza(inp.dataset.cellSid);
        if (!s) return;
        const r = s.alignedRows[Number(inp.dataset.row)];
        if (r && r.cells[Number(inp.dataset.col)]) {
          r.cells[Number(inp.dataset.col)][inp.dataset.part] = inp.value;
          state.draftDirty = true;
        }
      };
    });

    host.querySelectorAll("[data-sym]").forEach((btn) => {
      btn.onmousedown = (e) => e.preventDefault();
      btn.onclick = () => {
        const act = state.activeInput;
        if (!act || !act.el || !document.body.contains(act.el)) {
          toast("Click inside a swara or sahityam cell first.");
          return;
        }
        const sym = btn.dataset.sym;
        const el = act.el;
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? el.value.length;
        el.value = el.value.slice(0, start) + sym + el.value.slice(end);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.focus();
        el.setSelectionRange(start + sym.length, start + sym.length);
      };
    });

    host.querySelectorAll("[data-add-row]").forEach((btn) => {
      btn.onclick = () => {
        const s = findDraftStanza(btn.dataset.addRow);
        if (!s) return;
        s.alignedRows = s.alignedRows || [];
        s.alignedRows.push(emptyAlignedRow(tala.aksharas));
        state.draftDirty = true;
        renderEditor();
      };
    });

    host.querySelectorAll("[data-row-move]").forEach((btn) => {
      btn.onclick = () => {
        const s = findDraftStanza(btn.dataset.sid);
        const rIdx = Number(btn.dataset.ridx);
        const dest = rIdx + Number(btn.dataset.rowMove);
        if (!s || dest < 0 || dest >= s.alignedRows.length) return;
        const [item] = s.alignedRows.splice(rIdx, 1);
        s.alignedRows.splice(dest, 0, item);
        state.draftDirty = true;
        renderEditor();
      };
    });

    host.querySelectorAll("[data-row-dup]").forEach((btn) => {
      btn.onclick = () => {
        const s = findDraftStanza(btn.dataset.sid);
        const rIdx = Number(btn.dataset.rowDup);
        if (!s || !s.alignedRows[rIdx]) return;
        const copy = JSON.parse(JSON.stringify(s.alignedRows[rIdx]));
        copy.id = uid();
        s.alignedRows.splice(rIdx + 1, 0, copy);
        state.draftDirty = true;
        renderEditor();
      };
    });

    host.querySelectorAll("[data-row-del]").forEach((btn) => {
      btn.onclick = () => {
        const s = findDraftStanza(btn.dataset.sid);
        if (!s) return;
        s.alignedRows.splice(Number(btn.dataset.rowDel), 1);
        state.draftDirty = true;
        renderEditor();
      };
    });

    // Paste text & parse into beat grid
    host.querySelectorAll("[data-paste-sid]").forEach((ta) => {
      ta.oninput = () => {
        const sid = ta.dataset.pasteSid;
        state.stanzaPaste[sid] = ta.value;
        const s = findDraftStanza(sid);
        if (s) s.alignmentText = ta.value;
        state.draftDirty = true;
      };
    });

    host.querySelectorAll("[data-parse-sid]").forEach((btn) => {
      btn.onclick = () => {
        const sid = btn.dataset.parseSid;
        const s = findDraftStanza(sid);
        if (!s) return;
        const text = state.stanzaPaste[sid] ?? s.alignmentText ?? "";
        if (!text.trim()) {
          toast("Paste aligned lines first.", "error");
          return;
        }
        const mode = inferStanzaMode(s) === "swaras" ? "swaras" : "both";
        const parsed = parseAlignedTextToRows(text, tala, mode);
        if (parsed.rows.length === 0) {
          toast("Could not parse beats from that text.", "error");
          return;
        }
        s.alignedRows = parsed.rows;
        s.alignmentText = text;
        state.stanzaSubMode[sid] = "grid";
        state.draftDirty = true;
        renderEditor();
        toast(
          parsed.warnings[0] ||
            `Parsed ${parsed.rows.length} avartanam${parsed.rows.length === 1 ? "" : "s"}`,
        );
      };
    });

    // Sahityam syllable tala grid
    host.querySelectorAll("[data-tg-fit]").forEach((btn) => {
      btn.onclick = () => {
        const s = findDraftStanza(btn.dataset.tgFit);
        if (!s) return;
        s.lines = splitLyricsToLines(s.lyrics, tala.aksharas, uid);
        state.draftDirty = true;
        renderEditor();
      };
    });
    host.querySelectorAll("[data-tg-add]").forEach((btn) => {
      btn.onclick = () => {
        const s = findDraftStanza(btn.dataset.tgAdd);
        if (!s) return;
        s.lines = s.lines || [];
        s.lines.push({ id: uid(), cells: Array.from({ length: tala.aksharas }, () => "") });
        state.draftDirty = true;
        renderEditor();
      };
    });
    host.querySelectorAll("[data-tg-pop]").forEach((btn) => {
      btn.onclick = () => {
        const s = findDraftStanza(btn.dataset.tgPop);
        if (!s || !s.lines?.length) return;
        s.lines.pop();
        state.draftDirty = true;
        renderEditor();
      };
    });
    host.querySelectorAll("[data-tg-sid]").forEach((inp) => {
      inp.oninput = () => {
        const s = findDraftStanza(inp.dataset.tgSid);
        if (!s) return;
        s.lines[Number(inp.dataset.tgRow)].cells[Number(inp.dataset.tgCol)] = inp.value;
        if (!s.lyrics.trim()) s.lyrics = linesToLyrics(s.lines);
        state.draftDirty = true;
      };
    });
  }

  function resizeArr(arr, len, fill) {
    if (arr.length === len) return arr;
    if (arr.length > len) return arr.slice(0, len);
    const out = [...arr];
    while (out.length < len) {
      out.push(typeof fill === "function" ? fill() : fill);
    }
    return out;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
