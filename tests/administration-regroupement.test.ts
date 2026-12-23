/**
 * =============================================================================
 *  Administration regroupée (08/12/2026) — rien ne se perd en rangeant
 * =============================================================================
 *  Les 28 tuiles sont rangées en cinq sections, quelques-unes fusionnées, le
 *  reste dans « Réglages avancés » replié. Garanties de Louis, vérifiées ici
 *  sans navigateur (le contrôle 46 de `npm run test:ecrans` ouvre les pages) :
 *
 *    - aucune page supprimée, aucune adresse changée : les 28 adresses sont
 *      figées ci-dessous, et chacune a sa page sur le disque ;
 *    - aucune permission changée : chaque habilitation livrée voit, toutes
 *      fonctions allumées, exactement les tuiles qu'elle voyait ;
 *    - chaque tuile visible figure UNE fois sur la page (section, réglages
 *      avancés ou lien secondaire) ET dans ⌘K ;
 *    - « Import » est visible ; Synchronisations et À rapprocher n'existent
 *      qu'avec Qonto ou Payfit allumé.
 * =============================================================================
 */

import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import { INTERRUPTEURS } from "@/lib/interrupteurs";
import type { Permission } from "@/lib/permissions";
import {
  destinationsVisibles,
  organiserAdministration,
  REDIRECTIONS,
  ROUTES,
  TUILES_ADMINISTRATION,
  tuilesVisibles,
  type Situation,
} from "@/lib/plan-du-site";

/** Les 28 adresses d'avant le regroupement — aucune ne doit changer. */
const ADRESSES: Record<string, string> = {
  utilisateurs: "/administration/utilisateurs",
  habilitations: "/administration/habilitations",
  organigramme: "/administration/organigramme",
  "voir-comme": "/administration/voir-comme",
  synchronisations: "/pilotage/synchronisations",
  rapprochement: "/pilotage/rapprochement",
  acces: "/acces",
  import: "/import",
  rgpd: "/administration/rgpd",
  reglages: "/administration/pilotage",
  variables: "/administration/variables",
  "parametres-financiers": "/administration/parametres-financiers",
  // Lot « Charges détaillées » : la page est Finance › Charges, l'ancienne
  // adresse y redirige. Une seule page, deux portes (Finance et ici).
  "charges-mensuelles": "/direction/charges",
  "aide-appel": "/administration/aide-appel",
  // 19/12/2026 (audit des retours de Sophie) : les référents de région.
  territoires: "/administration/territoires",
  // 16/12/2026 : les chevauchements des listes (lot « Listes par BM »).
  chevauchements: "/administration/chevauchements",
  // 16/12/2026 : les appels Flunter de l'équipe (lot « Listes par BM » 3).
  "appels-equipe": "/administration/appels-equipe",
  // Lot G (08/12/2026) : une 29e tuile, ajoutée à la demande de Louis.
  animations: "/administration/animations",
  // 09/12/2026 : une 30e tuile, les sources des candidats (décision de Louis).
  "sources-candidat": "/administration/sources-candidat",
  // 23/12/2026 : les modèles de mail no go (décision de Louis).
  "modeles-mails": "/administration/modeles-mails",
  // 09/12/2026 : deux tuiles de plus (indicateurs qualité MGT-TAB-001, décision de Louis) —
  // les origines des besoins, et les réglages des indicateurs.
  "origines-besoin": "/administration/origines-besoin",
  "indicateurs-qualite": "/administration/indicateurs-qualite",
  "modeles-documents": "/administration/modeles-documents",
  "plan-classement": "/administration/plan-classement",
  "validation-variable": "/administration/variables/validation",
  sharepoint: "/administration/documents-sharepoint",
  ia: "/administration/ia",
  erreurs: "/administration/erreurs",
  traces: "/administration/traces",
  signalements: "/administration/signalements",
  nouveautes: "/administration/nouveautes",
  qualite: "/administration/qualite",
  "dossier-iso": "/administration/dossier-iso",
  rh: "/administration/rh",
  "mise-en-ligne": "/administration/mise-en-ligne",
  api: "/documentation-api",
};

/**
 * Ce que chaque habilitation livrée voyait, toutes fonctions allumées, avant le
 * regroupement — moins « Appels à l'IA » pour le Founder, dont la page lui
 * répondait « introuvable » (seule correction, trouvée par le contrôle 46).
 */
const TUILES_AVANT: Record<string, string[]> = {
  COSMIC_FOUNDER: [
    "utilisateurs",
    "habilitations",
    "organigramme",
    "voir-comme",
    "synchronisations",
    "rapprochement",
    "acces",
    "import",
    "rgpd",
    "reglages",
    "variables",
    "parametres-financiers",
    "charges-mensuelles",
    "chevauchements",
    "appels-equipe",
    "aide-appel",
    "territoires",
    "animations",
    "sources-candidat",
    "modeles-mails",
    "origines-besoin",
    "indicateurs-qualite",
    "modeles-documents",
    "plan-classement",
    "validation-variable",
    "sharepoint",
    "ia",
    "erreurs",
    "traces",
    "signalements",
    "nouveautes",
    "qualite",
    "dossier-iso",
    "rh",
    "mise-en-ligne",
    "api",
  ],
  FOUNDER: [
    "synchronisations",
    "rapprochement",
    "acces",
    "import",
    "parametres-financiers",
    "charges-mensuelles",
    "chevauchements",
    "appels-equipe",
    "aide-appel",
    "territoires",
    "animations",
    "sources-candidat",
    "modeles-mails",
    "origines-besoin",
    "rh",
    "api",
  ],
  MANAGER: [],
};

const TOUTES_LES_FONCTIONS = new Set(Object.keys(INTERRUPTEURS));

function situation(code: string, fonctionsActives: ReadonlySet<string> = TOUTES_LES_FONCTIONS): Situation {
  const habilitation = HABILITATIONS_INITIALES.find((candidate) => candidate.code === code);
  if (!habilitation) throw new Error(`habilitation ${code} inconnue`);
  return { permissions: new Set<Permission>(habilitation.permissions), participeAUnChallengePublic: false, fonctionsActives };
}

/** Toutes les clés que la page affiche, une entrée par apparition. */
function clesAffichees(s: Situation): string[] {
  const { sections, avancees } = organiserAdministration(s);
  return [...sections, ...avancees].flatMap((section) =>
    section.tuiles.flatMap((tuile) => [tuile.cle, ...tuile.rattachees.map((rattachee) => rattachee.cle)]),
  );
}

describe("administration regroupée — aucune page, adresse ni permission ne change", () => {
  it("les 33 tuiles gardent leur adresse (28 + Animations, lot G, + Sources des candidats, + Origines des besoins et Indicateurs qualité, + Territoires)", () => {
    expect(Object.fromEntries(TUILES_ADMINISTRATION.map((tuile) => [tuile.cle, tuile.href]))).toEqual(ADRESSES);
  });

  it("chacune des 33 adresses a sa page sur le disque, déclarée au plan du site", () => {
    for (const href of Object.values(ADRESSES)) {
      expect(ROUTES, href).toHaveProperty([href]);
      expect(existsSync(`src/app${href}/page.tsx`), href).toBe(true);
    }
  });

  it("Charges : une seule page, l'ancienne adresse redirige vers elle", () => {
    expect(REDIRECTIONS).toContainEqual({ source: "/administration/charges-mensuelles", destination: "/direction/charges" });
    expect(TUILES_ADMINISTRATION.filter((tuile) => tuile.href.includes("charges"))).toHaveLength(1);
  });

  for (const [code, avant] of Object.entries(TUILES_AVANT)) {
    it(`${code} : toutes fonctions allumées, les mêmes tuiles qu'avant`, () => {
      expect(tuilesVisibles(situation(code)).map((tuile) => tuile.cle)).toEqual(avant);
    });

    it(`${code} : chaque tuile visible est UNE fois sur la page, et dans ⌘K`, () => {
      const s = situation(code);
      const visibles = tuilesVisibles(s).map((tuile) => tuile.cle);
      expect([...clesAffichees(s)].sort()).toEqual([...visibles].sort());
      const destinations = destinationsVisibles(s).map((destination) => destination.href);
      for (const cle of visibles) expect(destinations, cle).toContain(ADRESSES[cle]);
    });
  }
});

describe("administration regroupée — ce que Louis voit en ouvrant la page", () => {
  it("le COSMIC FOUNDER voit au plus 13 tuiles dépliées, dont « Import »", () => {
    const { sections, avancees } = organiserAdministration(situation("COSMIC_FOUNDER"));
    const visibles = sections.flatMap((section) => section.tuiles.map((tuile) => tuile.cle));
    expect(visibles.length).toBeLessThanOrEqual(13);
    expect(visibles).toContain("import");
    const repliees = avancees.flatMap((section) => section.tuiles.map((tuile) => tuile.cle));
    expect(repliees).toEqual(expect.arrayContaining(["aide-appel", "variables", "parametres-financiers"]));
    expect(sections.map((section) => section.titre)).toEqual([
      "Équipe et accès",
      "Commercial et pilotage",
      "Finance et variable",
      "Documents, qualité et RGPD",
      "Technique",
    ]);
  });

  it("les fusions : un lien secondaire sous la tuile hôte, et le titre le dit", () => {
    const tuiles = organiserAdministration(situation("COSMIC_FOUNDER")).sections.flatMap((section) => section.tuiles);
    const hote = (cle: string) => tuiles.find((tuile) => tuile.cle === cle);
    expect(hote("utilisateurs")?.titre).toBe("Utilisateurs et habilitations");
    expect(hote("utilisateurs")?.rattachees.map((r) => r.cle)).toEqual(["habilitations"]);
    expect(hote("qualite")?.rattachees.map((r) => r.cle)).toEqual(["dossier-iso"]);
    expect(hote("signalements")?.titre).toBe("Incidents");
    expect(hote("signalements")?.rattachees.map((r) => r.cle)).toEqual(["erreurs"]);
  });

  it("une tuile fusionnée reprend sa place, seule, quand son hôte n'est pas visible", () => {
    const s: Situation = {
      permissions: new Set<Permission>(["GERER_HABILITATIONS", "CONSULTER_ERREURS"]),
      participeAUnChallengePublic: false,
      fonctionsActives: TOUTES_LES_FONCTIONS,
    };
    const tuiles = organiserAdministration(s).sections.flatMap((section) => section.tuiles);
    expect(tuiles.find((tuile) => tuile.cle === "habilitations")?.titre).toBe("Habilitations");
    expect(tuiles.find((tuile) => tuile.cle === "erreurs")?.rattachees).toEqual([]);
  });

  it("Synchronisations et À rapprocher : absentes sans Qonto ni Payfit, de retour avec l'un des deux", () => {
    const sansConnexion = new Set([...TOUTES_LES_FONCTIONS].filter((cle) => cle !== "CONNEXION_QONTO" && cle !== "CONNEXION_PAYFIT"));
    for (const code of ["COSMIC_FOUNDER", "FOUNDER"]) {
      expect(clesAffichees(situation(code, sansConnexion)), code).not.toEqual(expect.arrayContaining(["synchronisations"]));
      expect(clesAffichees(situation(code, sansConnexion)), code).not.toContain("rapprochement");
      for (const connexion of ["CONNEXION_QONTO", "CONNEXION_PAYFIT"]) {
        const cles = clesAffichees(situation(code, new Set([...sansConnexion, connexion])));
        expect(cles, `${code} + ${connexion}`).toEqual(expect.arrayContaining(["synchronisations", "rapprochement"]));
      }
    }
  });

  it("un Business Manager n'a toujours pas d'administration", () => {
    expect(clesAffichees(situation("MANAGER"))).toEqual([]);
  });
});
