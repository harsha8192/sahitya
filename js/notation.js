(function () {
  "use strict";

  const UPPER_MAP = {
    S: "Ṡ",
    R: "Ṙ",
    G: "Ġ",
    M: "Ṁ",
    P: "Ṗ",
    D: "Ḋ",
    N: "Ṅ",
    s: "ṡ",
    r: "ṙ",
    g: "ġ",
    m: "ṁ",
    p: "ṗ",
    d: "ḋ",
    n: "ṅ",
  };

  const LOWER_MAP = {
    S: "Ṣ",
    R: "Ṛ",
    G: "G̣",
    M: "Ṃ",
    P: "P̣",
    D: "Ḍ",
    N: "Ṇ",
    s: "ṣ",
    r: "ṛ",
    g: "g̣",
    m: "ṃ",
    p: "p̣",
    d: "ḍ",
    n: "ṇ",
  };

  const REVERSE_UPPER = new Set(Object.values(UPPER_MAP));
  const REVERSE_LOWER = new Set(Object.values(LOWER_MAP));
  const COMBINING_DOT_ABOVE = "\u0307";
  const COMBINING_DOT_BELOW = "\u0323";

  const SWARA_PALETTE_UPPER = ["Ṡ", "Ṙ", "Ġ", "Ṁ", "Ṗ", "Ḋ", "Ṅ"];
  const SWARA_PALETTE_LOWER = ["Ṣ", "Ṛ", "G̣", "Ṃ", "P̣", "Ḍ", "Ṇ"];
  const SWARA_PALETTE_MARKS = [",", ".", "|", "||"];

  function uid() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "id-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function esc(str) {
    return String(str ?? "").replace(/[&<>"']/g, (ch) => {
      switch (ch) {
        case "&": return "&amp;";
        case "<": return "&lt;";
        case ">": return "&gt;";
        case '"': return "&quot;";
        case "'": return "&#39;";
        default: return ch;
      }
    });
  }

  /**
   * Normalizes ASCII octave shorthand into Unicode dot-above / dot-below marks:
   *  - S' / ^S -> Ṡ (tara sthayi, upper octave)
   *  - _N / .N -> Ṇ (mandra sthayi, lower octave)
   */
  function normalizeSwaraText(input) {
    return String(input || "")
      .replace(/\^([SRGMPDN])([₀-₉0-9]*)/g, (_, ch, sub) => (UPPER_MAP[ch] || ch) + sub)
      .replace(/([SRGMPDN])([₀-₉0-9]*)'/g, (_, ch, sub) => (UPPER_MAP[ch] || ch) + sub)
      .replace(/_([SRGMPDN])([₀-₉0-9]*)/g, (_, ch, sub) => (LOWER_MAP[ch] || ch) + sub)
      .replace(/(^|[\s|])\.([SRGMPDN])([₀-₉0-9]*)/g, (_, pre, ch, sub) => pre + (LOWER_MAP[ch] || ch) + sub);
  }

  function tokenizeSwara(input) {
    const normalized = normalizeSwaraText(input);
    const tokens = [];
    const chars = Array.from(normalized);
    let i = 0;

    while (i < chars.length) {
      const ch = chars[i];
      const next = chars[i + 1];

      if (/\s/.test(ch)) {
        let ws = ch;
        i += 1;
        while (i < chars.length && /\s/.test(chars[i])) {
          ws += chars[i];
          i += 1;
        }
        tokens.push({ text: ws, octave: "middle", kind: "space" });
        continue;
      }

      if (ch === "," || ch === ";") {
        tokens.push({ text: ch, octave: "middle", kind: "rest" });
        i += 1;
        continue;
      }

      if (ch === "|") {
        let bar = ch;
        i += 1;
        while (i < chars.length && chars[i] === "|") {
          bar += chars[i];
          i += 1;
        }
        tokens.push({ text: bar, octave: "middle", kind: "bar" });
        continue;
      }

      if (next === COMBINING_DOT_ABOVE || next === COMBINING_DOT_BELOW) {
        const octave = next === COMBINING_DOT_ABOVE ? "upper" : "lower";
        let text = ch + next;
        i += 2;
        while (i < chars.length && /[₀-₉0-9]/.test(chars[i])) {
          text += chars[i];
          i += 1;
        }
        tokens.push({ text, octave, kind: "swara" });
        continue;
      }

      if (REVERSE_UPPER.has(ch) || REVERSE_LOWER.has(ch)) {
        const octave = REVERSE_UPPER.has(ch) ? "upper" : "lower";
        let text = ch;
        i += 1;
        while (i < chars.length && /[₀-₉0-9]/.test(chars[i])) {
          text += chars[i];
          i += 1;
        }
        tokens.push({ text, octave, kind: "swara" });
        continue;
      }

      if (/[SRGMPDNsrgmpdn]/.test(ch)) {
        let text = ch;
        i += 1;
        while (i < chars.length && /[₀-₉0-9]/.test(chars[i])) {
          text += chars[i];
          i += 1;
        }
        tokens.push({ text, octave: "middle", kind: "swara" });
        continue;
      }

      tokens.push({ text: ch, octave: "middle", kind: "other" });
      i += 1;
    }

    return tokens;
  }

  function renderSwaraHtml(value) {
    if (!value || !String(value).trim()) {
      return '<span class="cell-empty">·</span>';
    }
    return tokenizeSwara(value)
      .map((tok) => {
        const safe = esc(tok.text);
        if (tok.kind === "space") return safe;
        if (tok.kind === "rest") return `<span class="sw-rest">${safe}</span>`;
        if (tok.kind === "bar") return `<span class="sw-bar">${safe}</span>`;
        if (tok.octave === "upper") {
          return `<span class="sw-upper" title="Upper octave (tara sthayi)">${safe}</span>`;
        }
        if (tok.octave === "lower") {
          return `<span class="sw-lower" title="Lower octave (mandra sthayi)">${safe}</span>`;
        }
        return `<span class="sw-mid">${safe}</span>`;
      })
      .join("");
  }

  function renderSahityaHtml(value) {
    if (!value || !String(value).trim()) {
      return '<span class="cell-empty">&nbsp;</span>';
    }
    return Array.from(String(value))
      .map((ch) => (ch === "." ? '<span class="sa-ext">.</span>' : esc(ch)))
      .join("");
  }

  function splitLineIntoBeatGroups(rawLine, targetBeats) {
    const cleaned = String(rawLine || "")
      .replace(/\|+/g, " ")
      .replace(/\s+$/g, "")
      .trim();
    if (!cleaned) return [];

    // Prefer explicit column spacing (2+ spaces or tabs)
    if (/\s{2,}|\t/.test(cleaned)) {
      const groups = cleaned
        .split(/\s{2,}|\t+/)
        .map((g) => g.replace(/\s+/g, " ").trim())
        .filter(Boolean);
      if (!targetBeats || groups.length === targetBeats) return groups;
      if (groups.length > targetBeats && groups.length % targetBeats === 0) {
        const perBeat = groups.length / targetBeats;
        const merged = [];
        for (let i = 0; i < groups.length; i += perBeat) {
          merged.push(groups.slice(i, i + perBeat).join(" "));
        }
        return merged;
      }
      return groups;
    }

    const tokens = cleaned.split(/\s+/).filter(Boolean);
    if (targetBeats && tokens.length === targetBeats) {
      return tokens;
    }

    if (targetBeats && targetBeats > 0) {
      if (tokens.length % targetBeats === 0 && tokens.length >= targetBeats) {
        const perBeat = tokens.length / targetBeats;
        const groups = [];
        for (let i = 0; i < tokens.length; i += perBeat) {
          groups.push(tokens.slice(i, i + perBeat).join(" "));
        }
        return groups;
      }
      const groups = [];
      for (let b = 0; b < targetBeats; b += 1) {
        const start = Math.floor((b * tokens.length) / targetBeats);
        const end = Math.floor(((b + 1) * tokens.length) / targetBeats);
        groups.push(tokens.slice(start, end).join(" "));
      }
      return groups;
    }

    if (tokens.length >= 8 && tokens.length % 4 === 0) {
      const groups = [];
      for (let i = 0; i < tokens.length; i += 4) {
        groups.push(tokens.slice(i, i + 4).join(" "));
      }
      return groups;
    }

    return tokens;
  }

  function splitBarSegments(line) {
    return String(line || "")
      .replace(/\|\|/g, "")
      .replace(/\|\s*$/g, "")
      .split("|")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }

  function parseAlignedTextToRows(rawText, tala, mode) {
    const warnings = [];
    const normalized = String(rawText || "").replace(/\\n/g, "\n").replace(/\r\n?/g, "\n");
    const lines = normalized
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);

    if (lines.length === 0) {
      return { rows: [], warnings };
    }

    const beatLines = [];
    const halfCycle = Math.ceil(tala.aksharas / 2);

    if (mode === "swaras") {
      for (const line of lines) {
        const segs = splitBarSegments(line);
        if (segs.length > 1) {
          const perSeg = Math.max(1, Math.round(halfCycle / segs.length));
          const cells = [];
          for (const seg of segs) {
            for (const swara of splitLineIntoBeatGroups(seg, perSeg)) {
              cells.push({ swara, sahitya: "" });
            }
          }
          beatLines.push(cells);
        } else {
          const expectsHalf =
            line.includes("|") && !line.includes("||") && tala.aksharas >= 6;
          const groups = splitLineIntoBeatGroups(
            segs[0] || line,
            expectsHalf ? halfCycle : undefined,
          );
          beatLines.push(groups.map((swara) => ({ swara, sahitya: "" })));
        }
      }
    } else {
      if (lines.length % 2 === 1) {
        warnings.push("Odd number of lines — the last line was treated as swaras with blank sahityam.");
      }
      for (let i = 0; i < lines.length; i += 2) {
        const swaraLine = lines[i];
        const sahityaLine = lines[i + 1] || "";
        const hasDoubleBar = swaraLine.includes("||") || sahityaLine.includes("||");
        const hasSingleBar =
          (swaraLine.includes("|") || sahityaLine.includes("|")) && !hasDoubleBar;

        const swSegs = splitBarSegments(swaraLine);
        const saSegs = splitBarSegments(sahityaLine);

        if (swSegs.length > 1 && swSegs.length === saSegs.length) {
          const totalBeats =
            tala.id === "adi"
              ? 4
              : hasDoubleBar
                ? tala.aksharas
                : hasSingleBar
                  ? halfCycle
                  : tala.aksharas;
          const perSeg = Math.max(1, Math.round(totalBeats / swSegs.length));
          const cells = [];
          for (let s = 0; s < swSegs.length; s += 1) {
            const swGroups = splitLineIntoBeatGroups(swSegs[s], perSeg);
            const saGroups = splitLineIntoBeatGroups(saSegs[s], swGroups.length || perSeg);
            const len = Math.max(swGroups.length, saGroups.length);
            for (let j = 0; j < len; j += 1) {
              cells.push({ swara: swGroups[j] || "", sahitya: saGroups[j] || "" });
            }
          }
          beatLines.push(cells);
          continue;
        }

        const hint =
          tala.id === "adi"
            ? 4
            : hasSingleBar && tala.aksharas >= 6
              ? halfCycle
              : tala.aksharas;

        const swaraGroups = splitLineIntoBeatGroups(swSegs[0] || swaraLine, hint);
        const sahityaGroups = splitLineIntoBeatGroups(
          saSegs[0] || sahityaLine,
          swaraGroups.length || hint,
        );

        const maxLen = Math.max(swaraGroups.length, sahityaGroups.length);
        const cells = [];
        for (let j = 0; j < maxLen; j += 1) {
          cells.push({ swara: swaraGroups[j] || "", sahitya: sahityaGroups[j] || "" });
        }
        beatLines.push(cells);
      }
    }

    const rows = [];
    let buffer = [];
    for (const cells of beatLines) {
      if (cells.length === tala.aksharas && buffer.length === 0) {
        rows.push({ id: uid(), cells });
        continue;
      }
      for (const cell of cells) {
        buffer.push(cell);
        if (buffer.length === tala.aksharas) {
          rows.push({ id: uid(), cells: buffer });
          buffer = [];
        }
      }
    }

    if (buffer.length > 0) {
      while (buffer.length < tala.aksharas) {
        buffer.push({ swara: "", sahitya: "" });
      }
      rows.push({ id: uid(), cells: buffer });
    }

    return { rows, warnings };
  }

  function rowsToAlignedText(rows, tala, mode, wrapLines) {
    const lineSpecs = window.Sahitya.talas.getDisplayLines(tala, wrapLines !== false);
    const blocks = [];

    for (const row of rows || []) {
      for (const spec of lineSpecs) {
        const swParts = [];
        const saParts = [];
        spec.segments.forEach((seg, segIdx) => {
          if (segIdx > 0) {
            swParts.push("|");
            saParts.push("|");
          }
          for (let b = seg.start; b < seg.end; b += 1) {
            const cell = (row.cells && row.cells[b]) || { swara: "", sahitya: "" };
            const sw = String(cell.swara || "").trim();
            const sa = String(cell.sahitya || "").trim();
            const width = Math.max(sw.length, sa.length, 4);
            swParts.push(sw.padEnd(width, " "));
            saParts.push(sa.padEnd(width, " "));
          }
        });
        const bar = spec.endsCycle ? "||" : "|";
        swParts.push(bar);
        saParts.push(bar);

        if (mode === "swaras") {
          blocks.push(swParts.join("  "));
        } else if (mode === "sahityam") {
          blocks.push(saParts.join("  "));
        } else {
          blocks.push(swParts.join("  ") + "\n" + saParts.join("  "));
        }
      }
      blocks.push("");
    }

    return blocks.join("\n").trim();
  }

  function inferStanzaMode(stanza) {
    if (stanza.mode === "both" || stanza.mode === "swaras" || stanza.mode === "sahityam") {
      return stanza.mode;
    }
    const rows = stanza.alignedRows || [];
    if (rows.some((r) => (r.cells || []).some((c) => (c.swara || "").trim() || (c.sahitya || "").trim()))) {
      const hasSw = rows.some((r) => (r.cells || []).some((c) => (c.swara || "").trim()));
      const hasSa = rows.some((r) => (r.cells || []).some((c) => (c.sahitya || "").trim()));
      if (hasSw && hasSa) return "both";
      if (hasSw) return "swaras";
      if (hasSa) return "sahityam";
    }
    if ((stanza.alignmentText || "").trim()) return "both";
    const hasSwaram = Boolean((stanza.swaram || "").trim());
    const hasLyrics =
      Boolean((stanza.lyrics || "").trim()) ||
      (stanza.lines || []).some((l) => (l.cells || []).some((c) => String(c || "").trim()));
    if (hasSwaram && hasLyrics) return "both";
    if (hasSwaram) return "swaras";
    return "sahityam";
  }

  function compositionContentSummary(comp) {
    let hasSw = false;
    let hasSa = false;
    for (const s of comp.stanzas || []) {
      const m = inferStanzaMode(s);
      if (m === "both") {
        hasSw = true;
        hasSa = true;
      } else if (m === "swaras") {
        hasSw = true;
      } else {
        hasSa = true;
      }
    }
    if (hasSw && hasSa) return "both";
    if (hasSw) return "swaras";
    return "sahityam";
  }

  window.Sahitya = window.Sahitya || {};
  window.Sahitya.notation = {
    uid,
    esc,
    normalizeSwaraText,
    tokenizeSwara,
    renderSwaraHtml,
    renderSahityaHtml,
    parseAlignedTextToRows,
    rowsToAlignedText,
    inferStanzaMode,
    compositionContentSummary,
    SWARA_PALETTE_UPPER,
    SWARA_PALETTE_LOWER,
    SWARA_PALETTE_MARKS,
  };
})();
