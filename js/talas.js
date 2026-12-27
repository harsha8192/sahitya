(function () {
  "use strict";

  const TALAS = [
    {
      id: "adi",
      name: "Adi",
      aksharas: 8,
      angas: [
        { name: "Laghu", symbol: "I₄", beats: 4 },
        { name: "Dhrutam", symbol: "O", beats: 2 },
        { name: "Dhrutam", symbol: "O", beats: 2 },
      ],
      description: "Chatusra jati triputa — 8 aksharas (4 + 2 + 2)",
    },
    {
      id: "rupaka",
      name: "Rupaka",
      aksharas: 6,
      angas: [
        { name: "Dhrutam", symbol: "O", beats: 2 },
        { name: "Laghu", symbol: "I₄", beats: 4 },
      ],
      description: "Dhrutam + chatusra laghu — 6 aksharas (2 + 4)",
    },
    {
      id: "misra-chapu",
      name: "Misra Chapu",
      aksharas: 7,
      angas: [
        { name: "Tisra", symbol: "3", beats: 3 },
        { name: "Chatusra", symbol: "4", beats: 4 },
      ],
      description: "Chapu — 7 aksharas (3 + 4)",
    },
    {
      id: "khanda-chapu",
      name: "Khanda Chapu",
      aksharas: 5,
      angas: [
        { name: "Dvisra", symbol: "2", beats: 2 },
        { name: "Tisra", symbol: "3", beats: 3 },
      ],
      description: "Chapu — 5 aksharas (2 + 3)",
    },
    {
      id: "eka",
      name: "Eka",
      aksharas: 4,
      angas: [{ name: "Laghu", symbol: "I₄", beats: 4 }],
      description: "Chatusra jati eka — 4 aksharas",
    },
    {
      id: "tisra-triputa",
      name: "Tisra Triputa",
      aksharas: 7,
      angas: [
        { name: "Laghu", symbol: "I₃", beats: 3 },
        { name: "Dhrutam", symbol: "O", beats: 2 },
        { name: "Dhrutam", symbol: "O", beats: 2 },
      ],
      description: "Tisra jati triputa — 7 aksharas (3 + 2 + 2)",
    },
    {
      id: "khanda-triputa",
      name: "Khanda Triputa",
      aksharas: 9,
      angas: [
        { name: "Laghu", symbol: "I₅", beats: 5 },
        { name: "Dhrutam", symbol: "O", beats: 2 },
        { name: "Dhrutam", symbol: "O", beats: 2 },
      ],
      description: "Khanda jati triputa — 9 aksharas (5 + 2 + 2)",
    },
    {
      id: "misra-jhampa",
      name: "Misra Jhampa",
      aksharas: 10,
      angas: [
        { name: "Laghu", symbol: "I₇", beats: 7 },
        { name: "Anudhrutam", symbol: "U", beats: 1 },
        { name: "Dhrutam", symbol: "O", beats: 2 },
      ],
      description: "Misra jati jhampa — 10 aksharas (7 + 1 + 2)",
    },
    {
      id: "khanda-ata",
      name: "Khanda Ata",
      aksharas: 14,
      angas: [
        { name: "Laghu", symbol: "I₅", beats: 5 },
        { name: "Laghu", symbol: "I₅", beats: 5 },
        { name: "Dhrutam", symbol: "O", beats: 2 },
        { name: "Dhrutam", symbol: "O", beats: 2 },
      ],
      description: "Khanda jati ata — 14 aksharas (5 + 5 + 2 + 2)",
    },
    {
      id: "sankeerna-chapu",
      name: "Sankeerna Chapu",
      aksharas: 9,
      angas: [
        { name: "Khanda", symbol: "4", beats: 4 },
        { name: "Chatusra", symbol: "5", beats: 5 },
      ],
      description: "Chapu — 9 aksharas (4 + 5)",
    },
  ];

  function getTala(id) {
    return TALAS.find((t) => t.id === id) || TALAS[0];
  }

  function matchTalaId(rawTalam, rawId) {
    if (rawId && TALAS.some((t) => t.id === rawId)) return rawId;
    const hay = String(rawTalam || "").trim().toLowerCase();
    if (!hay) return "adi";
    const exact = TALAS.find((t) => t.name.toLowerCase() === hay || t.id === hay);
    if (exact) return exact.id;
    const partial = TALAS.find((t) => hay.includes(t.name.toLowerCase()));
    return partial ? partial.id : "adi";
  }

  function getDisplayLines(tala, wrapLines) {
    let offset = 0;
    const allSegments = tala.angas.map((a) => {
      const start = offset;
      offset += a.beats;
      return { name: a.name, symbol: a.symbol, start, end: offset, beats: a.beats };
    });

    if (!wrapLines || tala.aksharas <= 6 || allSegments.length <= 1) {
      return [{ segments: allSegments, start: 0, end: tala.aksharas, endsCycle: true }];
    }

    // Canonical VeenaGana Adi tala layout: Laghu (4) |  /  Dhrutam (2) | Dhrutam (2) ||
    if (tala.id === "adi" || (tala.aksharas === 8 && allSegments.length === 3)) {
      return [
        { segments: [allSegments[0]], start: 0, end: allSegments[0].end, endsCycle: false },
        {
          segments: allSegments.slice(1),
          start: allSegments[1].start,
          end: tala.aksharas,
          endsCycle: true,
        },
      ];
    }

    const target = Math.ceil(tala.aksharas / 2);
    const lines = [];
    let bucket = [];
    let count = 0;

    for (const seg of allSegments) {
      if (bucket.length > 0 && count + seg.beats > target + 1) {
        lines.push({
          segments: bucket,
          start: bucket[0].start,
          end: bucket[bucket.length - 1].end,
          endsCycle: false,
        });
        bucket = [seg];
        count = seg.beats;
      } else {
        bucket.push(seg);
        count += seg.beats;
      }
    }

    if (bucket.length > 0) {
      lines.push({
        segments: bucket,
        start: bucket[0].start,
        end: bucket[bucket.length - 1].end,
        endsCycle: true,
      });
    }

    return lines;
  }

  function splitLyricsToLines(lyrics, aksharas, uid) {
    const tokens = String(lyrics || "")
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length === 0) {
      return [{ id: uid(), cells: Array.from({ length: aksharas }, () => "") }];
    }
    const lines = [];
    for (let i = 0; i < tokens.length; i += aksharas) {
      const slice = tokens.slice(i, i + aksharas);
      while (slice.length < aksharas) slice.push("");
      lines.push({ id: uid(), cells: slice });
    }
    return lines;
  }

  function linesToLyrics(lines) {
    return (lines || [])
      .map((line) => (line.cells || []).join(" ").replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join("\n");
  }

  window.Sahitya = window.Sahitya || {};
  window.Sahitya.talas = {
    TALAS,
    getTala,
    matchTalaId,
    getDisplayLines,
    splitLyricsToLines,
    linesToLyrics,
  };
})();
