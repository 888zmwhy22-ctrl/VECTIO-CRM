/**
 * =============================================================================
 *  Le plan du site (lot 10h) — aucune page ne devient inaccessible
 * =============================================================================
 *  Le menu a été raccourci (règle 34) : ce qui l'a quitté doit rester
 *  atteignable. Ce fichier le vérifie sans navigateur, en lisant le disque et
 *  `src/lib/plan-du-site.ts` :
 *
 *    1. chaque page de `src/app` est déclarée, avec au moins un point d'accès ;
 *    2. chaque point d'accès déclaré EXISTE — le lien est cherché dans le
 *       fichier cité, l'entrée dans le menu, la tuile dans l'administration ;
 *    3. chaque ancienne adresse redirige vers une page qui existe ;
 *    4. chaque habilitation livrée voit exactement les entrées prévues ;
 *    5. aucune habilitation livrée ne perd l'accès à une page qu'elle avait
 *       avant le lot 10h.
 *
 *  Ce test ne lit aucune base : il échoue dès qu'une page est créée sans être
 *  déclarée, ou qu'un lien déclaré disparaît d'un fichier.
 * =============================================================================
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import type { Permission } from "@/lib/permissions";
import {
  ALLER_A,
  administrationVisible,
  destinationsVisibles,
  ENTREE_ADMINISTRATION,
  MENU,
  ONGLETS_TABLEAU_DE_BORD,
  REDIRECTIONS,
  ROUTES,
  satisfait,
  TUILES_ADMINISTRATION,
  tuilesVisibles,
  estLienDeMenu,
  type EntreeMenu,
  type Situation,
} from "@/lib/plan-du-site";

// -----------------------------------------------------------------------------
//  Outils
// -----------------------------------------------------------------------------

/** Toutes les pages et routes de `src/app`, au format du disque (`/comptes/[id]`). */
function routesDuDisque(dossier = "src/app"): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = path.join(dossier, nom);
    if (statSync(chemin).isDirectory()) return routesDuDisque(chemin);
    if (nom !== "page.tsx" && nom !== "route.ts") return [];
    const route = path.dirname(chemin).slice("src/app".length).split(path.sep).join("/");
    return [route || "/"];
  });
}

function codeSansCommentaires(fichier: string): string {
  return readFileSync(fichier, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

/**
 * Le motif d'un lien vers une route : chaque segment `[id]` se lit comme une
 * valeur insérée (`${compte.id}`), et la fin doit être une vraie fin d'adresse
 * — `/comptes` ne doit pas se satisfaire de `/comptes/nouveau`.
 */
function motifDeLien(route: string): RegExp {
  const corps = route
    .split("/")
    .map((segment) => (/^\[.*\]$/.test(segment) ? "\\$\\{[^}]+\\}" : segment.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")))
    .join("/");
  return new RegExp(`${corps}(?=["'\`?#&]|\\$\\{)`);
}

function cheminDe(href: string): string {
  return href.split("?")[0];
}

/** Une destination couvre une cible si elle a le même chemin et tous ses paramètres. */
function couvre(destination: string, cible: string): boolean {
  if (cheminDe(destination) !== cheminDe(cible)) return false;
  const voulus = new URLSearchParams(cible.split("?")[1] ?? "");
  const offerts = new URLSearchParams(destination.split("?")[1] ?? "");
  return [...voulus.entries()].every(([cle, valeur]) => offerts.get(cle) === valeur);
}

const ENTREES_MENU = MENU.flatMap((section) => section.entrees as readonly EntreeMenu[]);

// -----------------------------------------------------------------------------
//  1 à 3 : chaque page a un point d'accès réel
// -----------------------------------------------------------------------------

describe("plan du site — chaque page a un point d'accès", () => {
  const surLeDisque = routesDuDisque();

  it("chaque page du disque est déclarée dans ROUTES", () => {
    const oubliees = surLeDisque.filter((route) => !(route in ROUTES));
    expect(oubliees, "pages à déclarer dans src/lib/plan-du-site.ts").toEqual([]);
  });

  it("ROUTES ne déclare aucune page qui n'existe plus", () => {
    const fantomes = Object.keys(ROUTES).filter((route) => !surLeDisque.includes(route));
    expect(fantomes).toEqual([]);
  });

  it("chaque page non technique a au moins un point d'accès d'interface", () => {
    const orphelines = Object.entries(ROUTES)
      .filter(([, acces]) => acces.length === 0 || !acces.some((point) => point.type !== "technique"))
      .filter(([, acces]) => !acces.some((point) => point.type === "technique"))
      .map(([route]) => route);
    expect(orphelines).toEqual([]);
  });

  it("chaque point d'accès déclaré existe vraiment", () => {
    const bulle = codeSansCommentaires("src/components/layout/bulle-actions.tsx");
    const faux: string[] = [];

    for (const [route, acces] of Object.entries(ROUTES)) {
      for (const point of acces) {
        switch (point.type) {
          case "menu": {
            const href =
              point.cle === "administration"
                ? ENTREE_ADMINISTRATION.href
                : ENTREES_MENU.filter(estLienDeMenu).find((entree) => entree.cle === point.cle)?.href;
            if (!href || cheminDe(href) !== route) faux.push(`${route} : entrée de menu « ${point.cle} »`);
            break;
          }
          case "onglet":
            if (route !== "/tableau-de-bord") faux.push(`${route} : seul le tableau de bord a des onglets`);
            break;
          case "tuile": {
            const tuile = TUILES_ADMINISTRATION.find((candidate) => candidate.cle === point.cle);
            if (!tuile || cheminDe(tuile.href) !== route) faux.push(`${route} : tuile « ${point.cle} »`);
            break;
          }
          case "aller-a":
            if (!ALLER_A.some((raccourci) => cheminDe(raccourci.href) === route)) {
              faux.push(`${route} : absent de « Aller à… » (⌘K)`);
            }
            break;
          case "bulle":
            if (!motifDeLien(route).test(bulle)) faux.push(`${route} : absent de la bulle d'actions`);
            break;
          case "lien":
            if (!motifDeLien(route).test(codeSansCommentaires(point.depuis))) {
              faux.push(`${route} : aucun lien dans ${point.depuis}`);
            }
            break;
          case "technique":
            break;
        }
      }
    }
    expect(faux).toEqual([]);
  });

  it("le test sait devenir rouge : un lien inventé n'est pas trouvé", () => {
    // Un contrôle qui ne sait pas échouer ne prouve rien (AGENTS.md).
    expect(motifDeLien("/comptes/[id]/modifier").test("href={`/comptes/${compte.id}/modifier`}")).toBe(true);
    expect(motifDeLien("/comptes").test('href="/comptes/nouveau"')).toBe(false);
    expect(motifDeLien("/listes").test('href="/listes"')).toBe(true);
  });

  it("chaque ancienne adresse redirige vers une page qui existe, et n'en est plus une", () => {
    for (const { source, destination } of REDIRECTIONS) {
      expect(surLeDisque, `${source} a encore une page : la redirection ne servirait jamais`).not.toContain(source);
      expect(surLeDisque, `${source} → ${destination}`).toContain(cheminDe(destination));
    }
    expect(codeSansCommentaires("next.config.ts")).toContain("REDIRECTIONS");
  });

  it("chaque onglet du tableau de bord a son composant dans la page", () => {
    const page = codeSansCommentaires("src/app/tableau-de-bord/page.tsx");
    for (const onglet of ONGLETS_TABLEAU_DE_BORD) expect(page, onglet.valeur).toContain(`case "${onglet.valeur}"`);
  });
});

// -----------------------------------------------------------------------------
//  4 : chaque habilitation voit exactement ce qui est prévu
// -----------------------------------------------------------------------------

function permissionsDe(code: string): Set<Permission> {
  const habilitation = HABILITATIONS_INITIALES.find((candidate) => candidate.code === code);
  if (!habilitation) throw new Error(`habilitation ${code} inconnue`);
  return new Set(habilitation.permissions);
}

function menuDe(situation: Situation): string[] {
  return [
    ...ENTREES_MENU.filter((entree) => satisfait(entree.condition, situation)).map((entree) => entree.cle),
    ...(administrationVisible(situation) ? ["administration"] : []),
  ];
}

const SOCLE_DU_MENU = [
  "tableau-de-bord",
  "mode-appel",
  "besoins",
  "comptes",
  "candidats",
  "objectifs",
  "missions",
  "consultants",
  // Lot C : la Finance de chacun (CA estimé) est à tous.
  "finance",
];

/** Le menu attendu, entrée par entrée — la liste validée par Louis. */
const MENUS_ATTENDUS: Record<string, { menu: string[]; tuiles: string[] }> = {
  COSMIC_FOUNDER: {
    menu: [...SOCLE_DU_MENU.slice(0, 6), "challenges", "missions", "consultants", "finance", "direction", "moulinette", "administration"],
    tuiles: [
      "utilisateurs",
      "habilitations",
      "organigramme",
      "voir-comme",
      "acces",
      "import",
      "rgpd",
      "reglages",
      // Lot « Variable » : les postes et les barèmes.
      "variables",
      // Corrections terrain V1 : les paramètres financiers, réservés aux Founders.
      "parametres-financiers",
      "charges-mensuelles",
      // 18/12/2026 : « Listes par BM » allumé partout, interrupteur retiré.
      "chevauchements",
      "aide-appel",
      "territoires",
      "animations",
      // 09/12/2026 : les sources des candidats, aux deux Founders.
      "sources-candidat",
      // 23/12/2026 : les modèles de mail no go, aux Founders.
      "modeles-mails",
      // 09/12/2026 : les origines des besoins et les plateformes, aux deux Founders.
      "origines-besoin",
      "indicateurs-qualite",
      "modeles-documents",
      "plan-classement",
      "validation-variable",
      "sharepoint",
      "ia",
      // Audit I13 : le journal des erreurs du serveur.
      "erreurs",
      // 17/11/2026 : les traces d'accès.
      "traces",
      // Lot 3b : problèmes signalés, nouveautés, contrôles de mise en ligne.
      "signalements",
      "nouveautes",
      "qualite",
      "dossier-iso",
      "rh",
      "mise-en-ligne",
      "api",
    ],
  },
  FOUNDER: {
    menu: [...SOCLE_DU_MENU, "direction", "moulinette", "administration"],
    tuiles: [
      "acces",
      "import",
      "parametres-financiers",
      "charges-mensuelles",
      // 18/12/2026 : « Listes par BM » allumé partout, interrupteur retiré.
      "chevauchements",
      "aide-appel",
      "territoires",
      "animations",
      "sources-candidat",
      // 23/12/2026 : les modèles de mail no go, aux Founders.
      "modeles-mails",
      "origines-besoin",
      "rh",
      "api",
    ],
  },
  // Business Manager (code MANAGER) — les trois habilitations du 07/12/2026.
  MANAGER: { menu: [...SOCLE_DU_MENU, "moulinette"], tuiles: [] },
};

// Admin CRM porte tout le catalogue (règle 61) : le même menu et les mêmes
// tuiles que COSMIC FOUNDER, qui ne dépendent que des permissions.
MENUS_ATTENDUS.ADMIN_CRM = MENUS_ATTENDUS.COSMIC_FOUNDER;

describe("plan du site — chaque habilitation voit exactement les entrées prévues", () => {
  it("les quatre habilitations livrées sont toutes décrites", () => {
    expect(Object.keys(MENUS_ATTENDUS).sort()).toEqual(HABILITATIONS_INITIALES.map((h) => h.code).sort());
  });

  for (const [code, attendu] of Object.entries(MENUS_ATTENDUS)) {
    it(`${code} : menu et tuiles, sans challenge public`, () => {
      const situation = { permissions: permissionsDe(code), participeAUnChallengePublic: false };
      expect(menuDe(situation)).toEqual(attendu.menu);
      expect(tuilesVisibles(situation).map((tuile) => tuile.cle)).toEqual(attendu.tuiles);
    });
  }

  it("« Challenge » apparaît pour qui participe à un challenge public, à sa place dans MANAGEMENT", () => {
    for (const code of Object.keys(MENUS_ATTENDUS)) {
      const menu = menuDe({ permissions: permissionsDe(code), participeAUnChallengePublic: true });
      expect(menu, code).toContain("challenges");
      expect(menu.indexOf("challenges"), code).toBe(menu.indexOf("objectifs") + 1);
    }
  });

  it("« Challenge » est absent pour qui ne gère rien et ne participe à rien", () => {
    expect(menuDe({ permissions: permissionsDe("MANAGER"), participeAUnChallengePublic: false })).not.toContain(
      "challenges",
    );
  });

  // Décision de Louis du 03/12/2026 : la moulinette dans FINANCE, en
  // dernier, pour tous (son interrupteur est retiré le 10/12/2026).
  it("« Moulinette » s'ouvre pour tous dans Finance, en dernier", () => {
    for (const code of Object.keys(MENUS_ATTENDUS)) {
      const menu = menuDe({ permissions: permissionsDe(code), participeAUnChallengePublic: false }).filter(
        (cle) => cle !== "administration",
      );
      expect(menu.at(-1), code).toBe("moulinette");
    }
  });

  it("une entrée « outil » n'a pas d'adresse, et ⌘K ne la propose pas comme une page", () => {
    const outils = ENTREES_MENU.filter((entree) => !estLienDeMenu(entree));
    expect(outils.map((entree) => entree.cle)).toEqual(["moulinette"]);
    const destinations = destinationsVisibles({
      permissions: permissionsDe("COSMIC_FOUNDER"),
      participeAUnChallengePublic: false,
    });
    expect(destinations.map((d) => d.libelle)).not.toContain("Moulinette");
  });

  // Lot E : les onglets Business et Recrutement sont supprimés, pour tous.
  it("lot E : plus d'onglet Business ni Recrutement, même pour qui voyait tout", () => {
    const valeurs = ONGLETS_TABLEAU_DE_BORD.map((onglet) => onglet.valeur as string);
    expect(valeurs).toContain("activite");
    expect(valeurs).not.toContain("business");
    expect(valeurs).not.toContain("recrutement");
  });

  // Chantier « Simplification », lot S1, puis décision de Louis du 08/12/2026.
  describe("le menu de Louis", () => {
    const court = (code: string) => ({
      permissions: permissionsDe(code),
      participeAUnChallengePublic: true,
    });

    // DÉCISION DE LOUIS DU 08/12/2026 : le menu est fixé, entrée par entrée.
    // On n'y touche pas sans son accord.
    const MENU_DE_LOUIS = [
      "tableau-de-bord",
      "mode-appel",
      "besoins",
      "comptes",
      "candidats",
      "objectifs",
      "challenges",
      "missions",
      "consultants",
    ];

    it("un Business Manager a exactement les entrées décidées par Louis, dans son ordre", () => {
      expect(menuDe(court("MANAGER"))).toEqual([...MENU_DE_LOUIS, "finance", "moulinette"]);
    });

    it("les Founders y ajoutent Finance avant la Moulinette, puis Administration en dernier", () => {
      for (const code of ["FOUNDER", "COSMIC_FOUNDER"]) {
        expect(menuDe(court(code)), code).toEqual([...MENU_DE_LOUIS, "finance", "direction", "moulinette", "administration"]);
      }
    });

    it("Ma journée reste le premier onglet du Tableau de bord, et l'Explorateur reste dans ⌘K", () => {
      expect(ONGLETS_TABLEAU_DE_BORD[0].valeur).toBe("journee");
      const allerA = destinationsVisibles(court("FOUNDER")).map((d) => d.href);
      expect(allerA).toContain("/pilotage/explorateur");
    });

    it("Mes échanges est masqué de ⌘K ; Réunions n'existe plus (lot 0 bis)", () => {
      const destinations = destinationsVisibles(court("MANAGER")).map((d) => d.href);
      expect(destinations).not.toContain("/echanges");
      expect(destinations).not.toContain("/reunions");
      expect(REDIRECTIONS.find((r) => r.source === "/reunions")?.destination).toBe("/");
    });
  });

  it("l'ordre des sections est celui de la cible : sans titre, Prospection, Recrutement, Management, Finance", () => {
    expect(MENU.map((section) => section.titre)).toEqual([null, "Prospection", "Recrutement", "Management", "Finance"]);
  });
});

// -----------------------------------------------------------------------------
//  5 : aucune page perdue par rapport à l'avant lot 10h
// -----------------------------------------------------------------------------

/**
 * LE MENU D'AVANT LE LOT 10h, FIGÉ ICI. C'est la référence : chaque page
 * qu'une habilitation y trouvait doit lui rester accessible — par le menu,
 * un onglet, une tuile ou « Aller à… ».
 */
const ANCIEN_MENU: { href: string; visible: (permissions: Set<Permission>) => boolean }[] = (() => {
  const tous = () => true;
  const avec = (permission: Permission) => (permissions: Set<Permission>) => permissions.has(permission);
  const ADMIN_AVANT: Permission[] = [
    "GERER_UTILISATEURS",
    "GERER_HABILITATIONS",
    "GERER_ORGANIGRAMME",
    "GERER_RGPD",
    "VOIR_COMME",
    "ENVOYER_DOCUMENTS_SHAREPOINT",
    "REGLER_PILOTAGE",
    "JOURNAL_COMPLET",
  ];
  const admin = (permissions: Set<Permission>) => ADMIN_AVANT.some((permission) => permissions.has(permission));
  const adminAvec = (permission: Permission) => (permissions: Set<Permission>) =>
    admin(permissions) && permissions.has(permission);
  return [
    ...[
      "/ma-journee",
      "/prospection/appel",
      "/taches",
      "/echanges",
      // Lot 0 bis : « Réunions » est supprimée (analyse de réunion par Claude
      // retirée, décision de Louis du 08/12/2026) — une perte voulue.
      "/comptes",
      "/contacts",
      "/besoins",
      "/listes",
      "/comptes/ouvertures",
      "/acces",
      "/import",
      "/recrutement",
      "/candidats/pipeline",
      "/candidats",
      "/positionnements",
      "/pilotage/tableau-de-bord",
      "/pilotage",
      "/pilotage/objectifs",
      "/missions",
      "/consultants",
      "/pilotage/finance",
      "/utilisateur/connexions",
    ].map((href) => ({ href, visible: tous })),
    ...["/pilotage/synchronisations", "/pilotage/rapprochement", "/pilotage/explorateur"].map((href) => ({
      href,
      visible: avec("FINANCE_RAPPROCHER"),
    })),
    { href: "/administration/utilisateurs", visible: adminAvec("GERER_UTILISATEURS") },
    { href: "/administration/habilitations", visible: adminAvec("GERER_HABILITATIONS") },
    { href: "/administration/organigramme", visible: adminAvec("GERER_ORGANIGRAMME") },
    { href: "/administration/rgpd", visible: adminAvec("GERER_RGPD") },
    { href: "/administration/voir-comme", visible: adminAvec("VOIR_COMME") },
    { href: "/administration/documents-sharepoint", visible: adminAvec("ENVOYER_DOCUMENTS_SHAREPOINT") },
    { href: "/administration/pilotage", visible: adminAvec("REGLER_PILOTAGE") },
    { href: "/administration/ia", visible: admin },
    { href: "/documentation-api", visible: admin },
  ];
})();

/** La SEULE permission que le lot 10h ajoute à une habilitation livrée. */
function avantLot10h(code: string): Set<Permission> {
  const permissions = permissionsDe(code);
  if (code === "FOUNDER") permissions.delete("FINANCE_SYNCHRONISER");
  return permissions;
}

/** Ce que fait la migration du lot 10h : FINANCE_RAPPROCHER entraîne FINANCE_SYNCHRONISER. */
function apresMigration(permissions: Set<Permission>): Set<Permission> {
  const suite = new Set(permissions);
  if (suite.has("FINANCE_RAPPROCHER")) suite.add("FINANCE_SYNCHRONISER");
  return suite;
}

/** Les pages que le lot 15 réserve à `VOIR_FINANCE`. */
const PAGES_FINANCIERES = [
  "/tableau-de-bord?onglet=finance",
  "/pilotage/synchronisations",
  "/pilotage/rapprochement",
  "/pilotage/explorateur",
];

/** 08/12/2026 : proposées seulement avec Qonto ou Payfit allumé. */
const PAGES_DES_CONNEXIONS_FINANCIERES = ["/pilotage/synchronisations", "/pilotage/rapprochement"];

describe("plan du site — aucune habilitation ne perd une page", () => {
  for (const habilitation of HABILITATIONS_INITIALES) {
    it(`${habilitation.code} garde l'accès à chaque page qu'il avait`, () => {
      const avant = avantLot10h(habilitation.code);
      const apres = apresMigration(avant);
      // La migration rend exactement l'habilitation livrée : les deux sources
      // ne divergent pas.
      expect([...apres].sort()).toEqual([...permissionsDe(habilitation.code)].sort());

      const destinations = destinationsVisibles({ permissions: apres, participeAUnChallengePublic: false }).map(
        (destination) => destination.href,
      );
      const perdues = ANCIEN_MENU.filter((entree) => entree.visible(avant))
        .map((entree) => REDIRECTIONS.find((r) => r.source === entree.href)?.destination ?? entree.href)
        .filter((cible) => !destinations.some((destination) => couvre(destination, cible)))
        // LOT 15, DÉCISION DE LOUIS : la finance est retirée à qui n'a pas
        // `VOIR_FINANCE`. La seule perte voulue, et elle est nommée.
        .filter((cible) => apres.has("VOIR_FINANCE") || !PAGES_FINANCIERES.includes(cible))
        // 08/12/2026, DÉCISION DE LOUIS : Synchronisations et À rapprocher ne
        // se proposent qu'avec Qonto ou Payfit allumé (situation sans aucune
        // fonction ici). Elles reviennent avec la connexion — vérifié plus bas.
        .filter((cible) => !PAGES_DES_CONNEXIONS_FINANCIERES.includes(cible))
        // 08/12/2026 : « Appels à l'IA » ne se propose plus qu'à qui gère les
        // utilisateurs — la condition de son service. Les autres n'y lisaient
        // déjà que « introuvable » : une promesse retirée, pas une page perdue.
        .filter((cible) => apres.has("GERER_UTILISATEURS") || cible !== "/administration/ia")
        // LOT 17, puis nettoyage du 10/12/2026 : l'ancien onglet Finance est
        // remplacé par la Direction (`VOIR_DIRECTION`), où vit son prévisionnel.
        .filter((cible) => cible !== "/tableau-de-bord?onglet=finance")
        // LOT S1, DÉCISION DE LOUIS : Mes échanges est masqué — Microsoft Graph
        // ne l'ouvre pas en ligne. Il ne se rallume plus d'un interrupteur.
        .filter((cible) => cible !== "/echanges");
      expect(perdues).toEqual([]);
      const connecte = destinationsVisibles({
        permissions: apres,
        participeAUnChallengePublic: false,
        fonctionsActives: new Set(["CONNEXION_QONTO"]),
      }).map((destination) => destination.href);
      for (const cible of PAGES_DES_CONNEXIONS_FINANCIERES) {
        if (ANCIEN_MENU.some((entree) => entree.href === cible && entree.visible(avant)) && apres.has("VOIR_FINANCE")) {
          expect(connecte, cible).toContain(cible);
        }
      }
    });
  }

});
