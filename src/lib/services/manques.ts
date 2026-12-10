/**
 * =============================================================================
 *  Service — Comment lever un manque, pour QUI le demande (lot « Débloquer
 *  en un clic »)
 * =============================================================================
 *  Le catalogue (`src/lib/manques.ts`) dit comment un manque SE LÈVE ; ce
 *  service dit si LA PERSONNE QUI REGARDE peut le lever. Un bouton qu'on
 *  montrerait à quelqu'un qui n'a pas le droit mènerait à un refus : on lui
 *  dit plutôt À QUI demander, et il n'a rien à cliquer.
 *
 *  LE DROIT EST CELUI DU SERVICE QUE L'ÉDITEUR APPELLERA, vérifié par les
 *  mêmes fonctions (`exigerDroit`, `exigerDroitSurFiche`). Ce n'est qu'une
 *  annonce : l'éditeur, puis l'action d'origine, repassent par leur service
 *  et y sont revérifiés (règle 15). En mode « voir comme », ces fonctions
 *  refusent toute écriture : la personne regardée voit ce qu'elle verrait,
 *  l'observateur ne peut rien lever.
 *
 *  TANT QUE L'INTERRUPTEUR EST ÉTEINT, aucune résolution n'est rendue :
 *  l'écran montre la liste des manques, comme avant ce lot.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { NIVEAUX_ENTRETIEN } from "@/lib/referentiels";
import { fonctionActive } from "@/lib/interrupteurs";
import {
  CATALOGUE_MANQUES,
  CODES_BLOCAGES_ADMINISTRATION,
  definitionDuManque,
  type CodeManque,
  type DefinitionManque,
  type Manque,
  type ManqueAffiche,
  type ResolutionManque,
} from "@/lib/manques";
import { construireAllerA } from "@/lib/reprise";
import { nomComplet } from "@/lib/utils";
import { echecDroit, reussite, type Contexte, type EchecService, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerDroit } from "@/lib/services/droits";
import { exigerDroitSurFiche, exigerLectureDansPerimetre, perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, refusSurPersonne, type MissionDuVivier } from "@/lib/services/visibilite";

/** Ce que `refusSurPersonne` lit d'un candidat relu avec ses missions. */
type PersonneDuVivier = { statut?: string | null; proprietaireId: string | null; missions: MissionDuVivier[] };

/**
 * BUSINESS FIRST (chantier « Simplification », lot S3) : les manques qui ne
 * sont ni la loi ni une vraie sécurité deviennent des RAPPELS. Une seule
 * question, posée ici : la règle est-elle en vigueur ? Éteinte, tout manque
 * bloque, comme avant.
 */
export function rappelsActifs(): boolean {
  return fonctionActive("RAPPELS_PLUTOT_QUE_BLOCAGES");
}

/** La fiche sur laquelle un manque se lève, et qui la suit. */
type FicheLue = { fiche: { proprietaireId: string | null } & Record<string, unknown>; porteurId: string | null } | null;

async function lireFiche(objet: DefinitionManque & { nature: "MANQUE" }, ficheId: string): Promise<FicheLue> {
  switch (objet.objet) {
    case "CANDIDAT": {
      const fiche = await db.candidat.findUnique({ where: { id: ficheId }, include: { missions: MISSIONS_QUI_OCCUPENT } });
      return fiche ? { fiche, porteurId: fiche.proprietaireId } : null;
    }
    case "POSITIONNEMENT": {
      const lu = await db.positionnement.findUnique({
        where: { id: ficheId },
        include: { besoin: { select: { proprietaireId: true } } },
      });
      if (!lu) return null;
      const { besoin, ...fiche } = lu;
      return { fiche: { ...fiche, responsableBesoinId: besoin.proprietaireId }, porteurId: fiche.proprietaireId };
    }
    case "MISSION": {
      const fiche = await db.mission.findUnique({ where: { id: ficheId } });
      return fiche ? { fiche, porteurId: fiche.proprietaireId } : null;
    }
    case "COMPTE": {
      const fiche = await db.compte.findUnique({ where: { id: ficheId } });
      return fiche ? { fiche, porteurId: fiche.proprietaireId } : null;
    }
    case "CONTACT": {
      const fiche = await db.contact.findUnique({ where: { id: ficheId } });
      return fiche ? { fiche, porteurId: fiche.proprietaireId } : null;
    }
    case "AUCUN":
    case "ACTION":
      return null;
  }
}

/**
 * LE DROIT DE LEVER, éditeur par éditeur : exactement celui du service que
 * l'éditeur appelle. Écrit ici une fois ; le test d'architecture vérifie que
 * chaque éditeur du catalogue y a sa ligne.
 */
async function refusDeLever(
  definition: Exclude<DefinitionManque, { nature: "REFUS" } | { resolution: "DEMANDER" }>,
  lue: FicheLue,
  contexte: Contexte,
): Promise<EchecService | null> {
  if (definition.resolution === "ALLER_A") {
    // Aller à l'écran pour y MODIFIER la fiche : le droit de modifier.
    return exigerDroitSurFiche(contexte, "modifier", definition.objet, lue?.fiche);
  }
  if (definition.resolution === "OUVRIR") {
    // Ouvrir un écran d'administration : sa permission. Ouvrir une fiche qui
    // existe déjà : le droit de la LIRE — sinon on ne dit que qui la suit.
    if (definition.permission) {
      return aLaPermission(contexte, definition.permission) ? null : echecDroit("Écran réservé.");
    }
    if (definition.objet === "AUCUN") return null;
    return exigerLectureDansPerimetre(contexte, definition.objet, lue?.fiche);
  }
  switch (definition.editeur) {
    // Le champ part avec l'action : c'est elle qui vérifie.
    case "CHAMP_ACTION":
      return null;
    // `deposerDocument` : la permission, PUIS le droit de VOIR le candidat
    // (une pièce de candidat se dépose par qui voit la fiche, décision du
    // 10/12/2026) — le dépôt le revérifie ; sans lui, l'éditeur s'ouvrirait
    // sur un refus (règle 41).
    case "DEPOT_DOCUMENT": {
      const refusPermission = exigerDroit(contexte, "creer", "DOCUMENT");
      if (refusPermission) return refusPermission;
      const personne = lue?.fiche as PersonneDuVivier | undefined;
      if (!personne?.missions) return echecDroit("Ce candidat est introuvable.");
      return refusSurPersonne(contexte, await perimetreDe(contexte), personne);
    }
    // `enregistrerEntretien`
    case "ENTRETIEN":
      return exigerDroit(contexte, "creer", "ENTRETIEN");
    // `completerCandidat`, `remettreEnProcess`
    case "CHAMP_CANDIDAT":
    case "REMETTRE_EN_PROCESS":
      return exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", lue?.fiche);
    // `restaurerPositionnement` (via `changerArchivage`)
    case "RESTAURER_POSITIONNEMENT":
      return exigerDroitSurFiche(contexte, "modifier", "POSITIONNEMENT", lue?.fiche);
    // `accorderAcces` : sa permission ; la société du compte, il la revérifie.
    case "ACCES_PARTAGE":
      return aLaPermission(contexte, "ACCORDER_ACCES_COMPTES") ? null : echecDroit("Accorder un accès est réservé.");
  }
}

async function aQuiDemander(lue: FicheLue): Promise<string> {
  const porteur = lue?.porteurId
    ? await db.utilisateur.findUnique({ where: { id: lue.porteurId }, select: { prenom: true, nom: true } })
    : null;
  return porteur
    ? `${nomComplet(porteur.prenom, porteur.nom)}, qui suit la fiche, ou son responsable`
    : "le responsable de la fiche ou la direction";
}

/**
 * Les manques, chacun avec la façon de le lever pour `contexte`. Les fiches
 * sont lues une fois chacune, même quand plusieurs manques les visent.
 */
export async function resoudreManques(manques: readonly Manque[], contexte: Contexte): Promise<ManqueAffiche[]> {
  const active = fonctionActive("DEBLOQUER_EN_UN_CLIC");
  const blocagesActifs = fonctionActive("BLOCAGES_ADMINISTRATION");
  const fiches = new Map<string, Promise<FicheLue>>();

  return Promise.all(
    manques.map(async (entree): Promise<ManqueAffiche> => {
      const definition = definitionDuManque(entree.code);
      if (definition.nature === "REFUS") return { ...entree, nature: "REFUS", resolution: null };
      if (!active) return { ...entree, nature: "MANQUE", resolution: null };
      if (!blocagesActifs && CODES_BLOCAGES_ADMINISTRATION.has(entree.code)) {
        return { ...entree, nature: "MANQUE", resolution: null };
      }
      // À qui demander : le service l'a nommé, il n'y a rien à vérifier.
      if (definition.resolution === "DEMANDER") {
        return { ...entree, nature: "MANQUE", resolution: { mode: "DEMANDER", aQui: entree.aQui ?? definition.parDefaut } };
      }

      const sansFiche = definition.objet === "ACTION" || definition.objet === "AUCUN";
      let lue: FicheLue = null;
      if (!sansFiche && entree.ficheId) {
        const cle = `${definition.objet}:${entree.ficheId}`;
        if (!fiches.has(cle)) fiches.set(cle, lireFiche(definition, entree.ficheId));
        lue = (await fiches.get(cle)) ?? null;
      }

      // Un manque qui vise une fiche introuvable ne se lève nulle part.
      if (!sansFiche && !lue) {
        return { ...entree, nature: "MANQUE", resolution: { mode: "DEMANDER", aQui: "la direction" } };
      }

      const refus = await refusDeLever(definition, lue, contexte);
      if (refus) {
        const aQui = definition.resolution === "OUVRIR" && definition.sinon ? definition.sinon : await aQuiDemander(lue);
        return { ...entree, nature: "MANQUE", resolution: { mode: "DEMANDER", aQui } };
      }
      return { ...entree, nature: "MANQUE", resolution: resolutionPermise(definition, entree) };
    }),
  );
}

function resolutionPermise(
  definition: Exclude<DefinitionManque, { nature: "REFUS" } | { resolution: "DEMANDER" }>,
  entree: Manque,
): ResolutionManque {
  if (definition.resolution === "SUR_PLACE") {
    return {
      mode: "SUR_PLACE",
      editeur: definition.editeur,
      ...(definition.champ ? { champ: definition.champ } : {}),
      ...(definition.typeDocument ? { typeDocument: definition.typeDocument } : {}),
    };
  }
  if (definition.resolution === "OUVRIR") {
    const chemin = definition.route.replace("[id]", encodeURIComponent(entree.ficheId ?? ""));
    return {
      mode: "OUVRIR",
      adresse: definition.ancre ? `${chemin}#${definition.ancre}` : chemin,
      libelleBouton: definition.libelleBouton,
    };
  }
  return {
    mode: "ALLER_A",
    adresse: construireAllerA(definition, entree),
    libelleBouton: definition.libelleBouton,
  };
}

// -----------------------------------------------------------------------------
//  Le retour : le manque est-il levé ?
// -----------------------------------------------------------------------------

type CodeAllerA = {
  [K in CodeManque]: (typeof CATALOGUE_MANQUES)[K] extends { resolution: "ALLER_A" } ? K : never;
}[CodeManque];

/**
 * CE QUI DIT QU'UN MANQUE « ALLER À » EST LEVÉ, code par code. Le bandeau de
 * l'écran cible le relit à chaque rendu, et ramène l'utilisateur dès que la
 * réponse est oui. Un `Record` sur les codes : un « aller à » ajouté sans sa
 * vérification ne compile pas — sans elle, le retour n'arriverait jamais.
 */
const VERIFICATIONS_DE_RETOUR: Record<CodeAllerA, (ficheId: string) => Promise<boolean>> = {
  POSITIONNEMENT_MISSION_A_ANNULER: async (missionId) => {
    const mission = await db.mission.findUnique({ where: { id: missionId }, select: { statut: true } });
    return mission?.statut === "ANNULEE_AVANT_DEMARRAGE";
  },
  // Les entretiens sont menés quand le dernier EC a son « go » — ou que le
  // candidat est déjà allé plus loin. Lu ici en base, et non par le service
  // du recrutement, qui dépend lui-même de celui-ci.
  DEMARRAGE_ENTRETIENS: async (candidatId) => {
    const [candidat, dernier] = await Promise.all([
      db.candidat.findUnique({ where: { id: candidatId }, select: { etape: true } }),
      db.entretien.findFirst({
        where: { candidatId, niveau: NIVEAUX_ENTRETIEN, ...ACTIF },
        orderBy: { dateEntretien: "desc" },
        select: { avis: true },
      }),
    ]);
    if (!candidat) return false;
    return ["PROPAL", "RH_PLUS"].includes(candidat.etape) || dernier?.avis === "GO";
  },
};

function estCodeAllerA(code: string): code is CodeAllerA {
  return code in VERIFICATIONS_DE_RETOUR;
}

/**
 * Le manque `code` est-il levé sur la fiche `ficheId` ? Ne répond que pour
 * une fiche que la personne peut lire : « non » sinon, ce qui ne ramène
 * personne nulle part.
 */
export async function manqueLeve(code: string, ficheId: string, contexte: Contexte): Promise<ResultatService<boolean>> {
  if (!estCodeAllerA(code)) return reussite(false);
  const definition = definitionDuManque(code);
  if (definition.nature !== "MANQUE") return reussite(false);
  const lue = await lireFiche(definition, ficheId);
  if (!lue || definition.resolution !== "ALLER_A") return reussite(false);
  const refusLecture = await exigerLectureDansPerimetre(contexte, definition.objet, lue.fiche);
  if (refusLecture) return reussite(false);
  return reussite(await VERIFICATIONS_DE_RETOUR[code](ficheId));
}
