(function () {
  "use strict";

  const SEED_COMPOSITIONS = [
    {
      id: "raravenu",
      title: "Raravenu",
      composer: "Patnam Subramania Iyer",
      type: "swarajathi",
      ragam: "Bilahari",
      melakarta: "Janya of Shankarabharana (29th Melakarta)",
      arohanam: "S R₂ G₃ P D₂ Ṡ",
      avarohanam: "Ṡ N₃ D₂ P M₁ G₃ R₂ S",
      thalam: "Adi",
      talaId: "adi",
      jati: "Chatusra",
      nadai: "Chatusra",
      eduppu: "Sama",
      source: "",
      language: "Telugu",
      deity: "",
      stanzas: [
        {
          id: "raravenu-p",
          kind: "pallavi",
          name: "Pallavi",
          mode: "both",
          alignedRows: [
            {
              id: "rr-p-1",
              cells: [
                { swara: "S , , R", sahitya: "Ra . . ra" },
                { swara: "G , P ,", sahitya: "ve . nu ." },
                { swara: "D , Ṡ ,", sahitya: "go . pa ." },
                { swara: "N , D ,", sahitya: "ba . la ." },
                { swara: "P , D P", sahitya: "Ra . ji ta" },
                { swara: "M G R S", sahitya: "sa . dgu na" },
                { swara: "R S Ṇ Ḍ", sahitya: "ja ya shee ." },
                { swara: "S , , ,", sahitya: "la . . ." },
              ],
            },
            {
              id: "rr-p-2",
              cells: [
                { swara: "S , , R", sahitya: "Sa . . ra" },
                { swara: "G , P ,", sahitya: "sa . ksha ." },
                { swara: "M , , G", sahitya: "ne . . ra" },
                { swara: "P , D ,", sahitya: "me . mi ." },
                { swara: "Ṙ , , Ṡ", sahitya: "Ma . . ru" },
                { swara: "N , D ,", sahitya: "ba . da ." },
                { swara: "P , , M", sahitya: "ko . . rva" },
                { swara: "G , R ,", sahitya: "le . ra ." },
              ],
            },
          ],
        },
        {
          id: "raravenu-c1",
          kind: "charanam",
          name: "Charanam 1",
          mode: "both",
          alignedRows: [
            {
              id: "rr-c1-1",
              cells: [
                { swara: "S , , R", sahitya: "Nan . . da" },
                { swara: "G , G ,", sahitya: "go . pa ." },
                { swara: "G , , ,", sahitya: "la . . ." },
                { swara: ", , R G", sahitya: ". . ne ." },
                { swara: "P , , P", sahitya: "nen . . du" },
                { swara: "P , P ,", sahitya: "po . ja ." },
                { swara: "P , , ,", sahitya: "la . . ." },
                { swara: ", , D P", sahitya: ". . nee ." },
              ],
            },
            {
              id: "rr-c1-2",
              cells: [
                { swara: "Ṡ , , Ṡ", sahitya: "vin . . du" },
                { swara: "Ṡ , Ṡ ,", sahitya: "ra . ra ." },
                { swara: "Ġ Ṙ Ṡ N", sahitya: "sa tha ma la" },
                { swara: "N D P ,", sahitya: "ma di lo ." },
                { swara: "P D P M", sahitya: "Mu da mu la" },
                { swara: "G G R ,", sahitya: "ra ka na ." },
                { swara: "G P M G", sahitya: "ke du ru ga" },
                { swara: "R S R G", sahitya: "ga thi ya ra" },
              ],
            },
          ],
        },
        {
          id: "raravenu-c2",
          kind: "charanam",
          name: "Charanam 2",
          mode: "both",
          alignedRows: [
            {
              id: "rr-c2-1",
              cells: [
                { swara: "P P P ,", sahitya: "Pa lu ma ." },
                { swara: "R R R ,", sahitya: "ru nu ga ." },
                { swara: "G P M G", sahitya: "ra va mu na" },
                { swara: "G , , ,", sahitya: "nin . . ." },
                { swara: "G P M G", sahitya: "Pi la chi na" },
                { swara: "M G R S", sahitya: "pa lu ka vu" },
                { swara: "R G R S", sahitya: "na lu ga ku" },
                { swara: "S , , ,", sahitya: "ra . . ." },
              ],
            },
            {
              id: "rr-c2-2",
              cells: [
                { swara: "R S Ṇ Ḍ", sahitya: "Ka ri va ra" },
                { swara: "S , , ,", sahitya: "da . . ." },
                { swara: "M G R G", sahitya: "ma ri ma ri" },
                { swara: "P , , ,", sahitya: "na . . ." },
                { swara: "D P D Ṙ", sahitya: "ya da ra mu" },
                { swara: "Ṡ , , ,", sahitya: "kro . . ." },
                { swara: "R S Ṇ Ḍ", sahitya: "la ra ka ni" },
                { swara: "P M G R", sahitya: "ka ra mu ga" },
              ],
            },
          ],
        },
        {
          id: "raravenu-c3",
          kind: "charanam",
          name: "Charanam 3",
          mode: "both",
          alignedRows: [
            {
              id: "rr-c3-1",
              cells: [
                { swara: "P , , ,", sahitya: "Ra . . ." },
                { swara: "M G R G", sahitya: "na ga dha ra" },
                { swara: "D , , ,", sahitya: "ra . . ." },
                { swara: "M G R G", sahitya: "mu ra ha ra" },
                { swara: "P , , ,", sahitya: "Ra . . ." },
                { swara: "M G R G", sahitya: "bha va ha ra" },
                { swara: "P , P ,", sahitya: "ra . ve ." },
                { swara: "P , , ,", sahitya: "ra . . ." },
              ],
            },
            {
              id: "rr-c3-2",
              cells: [
                { swara: "G , , ,", sahitya: "Ee . . ." },
                { swara: "R S N D", sahitya: "ma gu va nu" },
                { swara: "R , , ,", sahitya: "eee . . ." },
                { swara: "R S N D", sahitya: "la la la nu" },
                { swara: "S , , ,", sahitya: "Ee . . ." },
                { swara: "R S N D", sahitya: "so ga si ni" },
                { swara: "S , S ,", sahitya: "che . ko ." },
                { swara: "S , , ,", sahitya: "ra . . ." },
              ],
            },
            {
              id: "rr-c3-3",
              cells: [
                { swara: "G , R S", sahitya: "Ko . ri ka" },
                { swara: "R , R ,", sahitya: "li m po n" },
                { swara: "R , , ,", sahitya: "da . . ." },
                { swara: "R , S N", sahitya: "de n da mu" },
                { swara: "D , D ,", sahitya: "Nee . yan ." },
                { swara: "D , , ,", sahitya: "da . . ." },
                { swara: "P , M G", sahitya: "che . re nu" },
                { swara: "G , G ,", sahitya: "nee . chen ." },
              ],
            },
            {
              id: "rr-c3-4",
              cells: [
                { swara: "G , , ,", sahitya: "tha . . ." },
                { swara: "S R G D", sahitya: "ma ru va ku" },
                { swara: "P , , ,", sahitya: "ra . . ." },
                { swara: "R S R G", sahitya: "ka ra mu la" },
                { swara: "S , , ,", sahitya: "Che . . ." },
                { swara: "G R S N", sahitya: "ma ri ma ri" },
                { swara: "D P M G", sahitya: "ni nu sha ra" },
                { swara: "R S R G", sahitya: "na ne da ra" },
              ],
            },
          ],
        },
      ],
      meaning: "",
      notes: "",
      createdAt: "2026-01-15T00:00:00.000Z",
      updatedAt: "2026-12-26T18:07:10.565Z",
    },
  ];

  window.Sahitya = window.Sahitya || {};
  window.Sahitya.seed = SEED_COMPOSITIONS;
})();
