-- =============================================================================
--  Reprise des nationalités saisies en texte libre (29/12/2026). Chaque fiche
--  dont le texte est rempli reçoit sa catégorie : Française, UE, Hors UE, ou
--  « À préciser » quand aucune règle ne la range sûrement. RIEN N'EST PERDU :
--  le texte d'origine reste dans `nationalite` (règle 8), et chaque fiche
--  reprise laisse une ligne au journal (« repris », origine MIGRATION).
--
--  Les quatre motifs sont ceux de `src/lib/nationalite.ts`, À L'IDENTIQUE —
--  un test le vérifie et rejoue cette reprise sur des fiches d'essai.
--  Le texte est mis en minuscules sans accents avec la table de
--  `recherche_sans_accents` (et de `sansAccents`, `src/lib/utils.ts`).
--  Elle ne touche jamais une fiche déjà rangée : la rejouer ne fait rien.
-- =============================================================================

WITH reprise AS (
  UPDATE "candidats" c
     SET "nationaliteCategorie" = CASE
           WHEN replace(replace(translate(lower(trim(c."nationalite")), 'àáâãäåāăąçćčďđèéêëēėęěìíîïīįłñńňòóôõöøōőŕřśšşťţùúûüūůűųýÿžźż', 'aaaaaaaaacccddeeeeeeeeiiiiiilnnnoooooooorrsssttuuuuuuuuyyzzz'), 'œ', 'oe'), 'æ', 'ae') ~ '(^|[^a-z])(francaise|francais|france|fr|fra)([^a-z]|$)' THEN 'FRANCAISE'
           WHEN replace(replace(translate(lower(trim(c."nationalite")), 'àáâãäåāăąçćčďđèéêëēėęěìíîïīįłñńňòóôõöøōőŕřśšşťţùúûüūůűųýÿžźż', 'aaaaaaaaacccddeeeeeeeeiiiiiilnnnoooooooorrsssttuuuuuuuuyyzzz'), 'œ', 'oe'), 'æ', 'ae') ~ '(^|[^a-z])(hors[^a-z]+ue|non[^a-z]+ue|non[^a-z]+europeen(ne)?|extra[^a-z]?europeen(ne)?)([^a-z]|$)' THEN 'HORS_UE'
           WHEN replace(replace(translate(lower(trim(c."nationalite")), 'àáâãäåāăąçćčďđèéêëēėęěìíîïīįłñńňòóôõöøōőŕřśšşťţùúûüūůűųýÿžźż', 'aaaaaaaaacccddeeeeeeeeiiiiiilnnnoooooooorrsssttuuuuuuuuyyzzz'), 'œ', 'oe'), 'æ', 'ae') ~ '(^|[^a-z])(allemande?|allemagne|autrichien(ne)?|autriche|belge|belgique|bulgare|bulgarie|chypriote|chypre|croate|croatie|danoise?|danemark|espagnole?|espagne|estonien(ne)?|estonie|finlandaise?|finlande|grecque|grec|grece|hongroise?|hongrie|irlandaise?|irlande|italien(ne)?|italie|letton(ne)?|lettonie|lituanien(ne)?|lituanie|luxembourgeoise?|luxembourg|maltaise?|malte|neerlandaise?|hollandaise?|pays[^a-z]?bas|polonaise?|pologne|portugaise?|portugal|roumaine?|roumanie|slovaque|slovaquie|slovene|slovenie|suedoise?|suede|tcheque|tchequie|ue|union[^a-z]+europeenne|europeen(ne)?)([^a-z]|$)' THEN 'UE'
           WHEN replace(replace(translate(lower(trim(c."nationalite")), 'àáâãäåāăąçćčďđèéêëēėęěìíîïīįłñńňòóôõöøōőŕřśšşťţùúûüūůűųýÿžźż', 'aaaaaaaaacccddeeeeeeeeiiiiiilnnnoooooooorrsssttuuuuuuuuyyzzz'), 'œ', 'oe'), 'æ', 'ae') ~ '(^|[^a-z])(marocaine?|maroc|algerien(ne)?|algerie|tunisien(ne)?|tunisie|senegalaise?|senegal|ivoirien(ne)?|cote[^a-z]?d[^a-z]?ivoire|camerounaise?|cameroun|malien(ne)?|mali|beninoise?|benin|togolaise?|togo|congolaise?|congo|gabonaise?|gabon|guineen(ne)?|guinee|malgache|madagascar|mauricien(ne)?|comorien(ne)?|comores|egyptien(ne)?|egypte|libanaise?|liban|syrien(ne)?|syrie|turc|turque|turquie|iranien(ne)?|iran|indien(ne)?|inde|pakistanaise?|pakistan|chinoise?|chine|japonaise?|japon|coreen(ne)?|coree|vietnamien(ne)?|vietnam|americaine?|etats[^a-z]?unis|usa|canadien(ne)?|canada|bresilien(ne)?|bresil|mexicaine?|mexique|argentine?|colombien(ne)?|colombie|britannique|anglaise?|royaume[^a-z]?uni|suisse|norvegien(ne)?|norvege|islandaise?|islande|russe|russie|ukrainien(ne)?|ukraine|serbe|serbie|albanaise?|albanie|israelien(ne)?|israel|australien(ne)?|australie|haitien(ne)?|haiti|hors[^a-z]+ue)([^a-z]|$)' THEN 'HORS_UE'
           ELSE 'A_PRECISER'
         END
   WHERE c."nationaliteCategorie" IS NULL
     AND c."nationalite" IS NOT NULL
     AND trim(c."nationalite") <> ''
  RETURNING c."id", c."nationaliteCategorie"
)
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_natcat_' || md5(r."id"), 'evt_natcat_' || md5(r."id"), 'CANDIDAT', r."id", 'MODIFICATION',
       'nationaliteCategorie', NULL, r."nationaliteCategorie", 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM reprise r;
