/**
 * =============================================================================
 *  Service — Les accès partagés aux comptes (lot 9d, règle 32)
 * =============================================================================
 *  Un compte appartient à UNE société. Quelqu'un d'une autre société y entre
 *  par un ACCÈS, demandé par lui ou donné d'office par un Founder, en lecture
 *  seule ou en lecture et écriture, avec une date de fin facultative.
 *
 *  UNE SEULE LIGNE PAR HISTOIRE : la demande devient un accord ou un refus,
 *  l'accord devient une révocation. Rien ne se supprime (règle 8), et chaque
 *  changement d'état est journalisé — le jour où une information aura franchi
 *  une frontière, la question sera « qui l'a ouverte, et quand ».
 *
 *  ON N'ACCORDE PAS PLUS QU'ON N'A (règle 15) : seul quelqu'un qui voit le
 *  compte PAR SA SOCIÉTÉ — pas par un accès qu'on lui a lui-même prêté — peut
 *  l'ouvrir à d'autres. Sinon, un accès en lecture se transmettrait de main
 *  en main sans que la société du compte en sache rien.
 *
 *  L'ÉCHÉANCE SE CONSTATE À LA LECTURE (`accesOuverts`, `perimetre.ts`) :
 *  aucun minuteur ne vient fermer un accès daté (règle 20).
 * =============================================================================
 */

import {
  CLAUSE_HORS_GROUPE,
  SELECTION_RATTACHEMENT,
  estRattacheAuGroupe,
} from "@/lib/rattachement-groupe";
import { db } from "@/lib/db";
import { cleDeLecture, unParRendu } from "@/lib/lecture-par-rendu";
import { compteVisible } from "@/lib/perimetre";
import { schemaAccordAcces, schemaDemandeAcces } from "@/lib/validations";
import { nomComplet } from "@/lib/utils";
import {
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { descendanceDe, perimetreDe } from "@/lib/services/perimetre";
import { z } from "zod";

/** Un accès accordé est-il encore en vigueur ? Sans date, oui ; daté, jusqu'à son terme. */
export function enVigueur(acces: { statut: string; expireLe: Date | null }, maintenant = new Date()) {
  return acces.statut === "ACCORDE" && (acces.expireLe === null || acces.expireLe > maintenant);
}

/**
 * Vrai si `contexte` voit ce compte PAR SA SOCIÉTÉ (ou son périmètre total) :
 * la seule position d'où l'on peut l'ouvrir à quelqu'un d'autre.
 */
async function voitParSaSociete(
  compte: { id: string; entite: string; proprietaireId: string | null },
  contexte: Contexte,
): Promise<boolean> {
  const perimetre = await perimetreDe(contexte, { partages: false });
  return compteVisible(perimetre, compte);
}

/**
 * Le bénéficiaire a-t-il déjà ce compte EN MAIN — à lui, à quelqu'un de son
 * équipe, ou libre — dans l'une de ses sociétés ?
 *
 * DEPUIS LE 18/12/2026 (décision de Louis), être dans la société du compte ne
 * suffit plus : le compte d'un collègue hors de son équipe se montre grisé
 * dans Comptes & contacts, et c'est ici qu'on en demande l'accès. Seuls le
 * COSMIC FOUNDER et qui est au Groupe le voient d'office.
 */
async function voitDejaLeCompte(utilisateurId: string, compte: { entite: string; proprietaireId: string | null }) {
  if (compte.proprietaireId === utilisateurId) return true;
  const equipe = compte.proprietaireId !== null && (await descendanceDe(utilisateurId)).includes(compte.proprietaireId);
  const fiche = await db.utilisateur.findUnique({
    where: { id: utilisateurId },
    select: { ...SELECTION_RATTACHEMENT, societes: { select: { societeCode: true, societe: { select: { couvreLeGroupe: true } } } } },
  });
  if (!fiche) return false;
  return estRattacheAuGroupe(fiche) || (equipe && fiche.societes.some((ligne) => ligne.societeCode === compte.entite));
}

// -----------------------------------------------------------------------------
//  Demander
// -----------------------------------------------------------------------------

/**
 * Demande l'accès à un compte d'une autre société. Ouvert à tous ceux qui
 * prospectent : c'est le bouton qui remplace l'ouverture d'une seconde fiche.
 */
export async function demanderAcces(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaDemandeAcces.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "PROSPECTION_VOIR");
  if (refus) return refus;
  if (!contexte.utilisateurId) return echecDroit("Identifiez-vous pour demander un accès.");

  const compte = await db.compte.findUnique({
    where: { id: analyse.data.compteId },
    select: { id: true, nom: true, entite: true, proprietaireId: true },
  });
  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");

  if (await voitDejaLeCompte(contexte.utilisateurId, compte)) {
    return echecEtat("Ce compte est déjà à vous ou à votre équipe : vous y avez accès.");
  }

  const existant = await db.accesCompte.findFirst({
    where: { compteId: compte.id, utilisateurId: contexte.utilisateurId, statut: { in: ["DEMANDE", "ACCORDE"] } },
  });
  if (existant?.statut === "DEMANDE") return echecEtat("Votre demande est déjà en attente.");
  if (existant && enVigueur(existant) && (existant.niveau === "ECRITURE" || analyse.data.niveau === "LECTURE")) {
    return echecEtat("Vous avez déjà cet accès.");
  }

  const cree = await db.$transaction(async (transaction) => {
    const ligne = await transaction.accesCompte.create({
      data: {
        compteId: compte.id,
        utilisateurId: contexte.utilisateurId!,
        niveau: analyse.data.niveau,
        statut: "DEMANDE",
        motif: analyse.data.motif,
        demandeParId: contexte.utilisateurId,
      },
    });
    await journaliserCreation(transaction, "ACCES_COMPTE", ligne.id, contexte);
    return ligne;
  });
  return reussite({ id: cree.id });
}

// -----------------------------------------------------------------------------
//  Accorder, refuser, révoquer
// -----------------------------------------------------------------------------

/**
 * Accorde un accès — en réponse à une demande, ou d'office depuis la fiche du
 * compte. Une demande en attente pour la même personne est ACCORDÉE (la même
 * ligne change de statut) ; un accès déjà accordé est mis à jour.
 */
export async function accorderAcces(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaAccordAcces.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "ACCORDER_ACCES_COMPTES");
  if (refus) return refus;

  const { compteId, utilisateurId, niveau, expireLe, motif } = analyse.data;
  if (expireLe && expireLe <= maintenant) {
    return echec("La fin de l'accès doit être dans le futur.", { expireLe: ["Date passée."] });
  }

  const [compte, beneficiaire] = await Promise.all([
    db.compte.findUnique({ where: { id: compteId }, select: { id: true, nom: true, entite: true, proprietaireId: true } }),
    db.utilisateur.findUnique({ where: { id: utilisateurId }, select: { id: true, prenom: true, nom: true, actif: true } }),
  ]);
  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");
  if (!beneficiaire) return echecIntrouvable("Cette personne n'existe plus.");
  if (!beneficiaire.actif) {
    return echec(`${nomComplet(beneficiaire.prenom, beneficiaire.nom)} est désactivé : on n'ouvre rien à une personne partie.`);
  }
  if (utilisateurId === contexte.utilisateurId) {
    return echec("On ne s'accorde pas un accès à soi-même : demandez-le à un autre Founder.");
  }

  if (!(await voitParSaSociete(compte, contexte))) {
    return echecDroit(
      "Vous ne voyez pas ce compte par votre société : seul un Founder de sa société — ou du Groupe — peut l'ouvrir à d'autres.",
    );
  }
  if (await voitDejaLeCompte(utilisateurId, compte)) {
    return echecEtat(`${nomComplet(beneficiaire.prenom, beneficiaire.nom)} voit déjà ce compte par sa société.`);
  }

  const existant = await db.accesCompte.findFirst({
    where: { compteId, utilisateurId, statut: { in: ["DEMANDE", "ACCORDE"] } },
    orderBy: { creeLe: "desc" },
  });

  const id = await db.$transaction(async (transaction) => {
    const decision = {
      niveau,
      expireLe: expireLe ?? null,
      statut: "ACCORDE",
      decideParId: contexte.utilisateurId,
      decideLe: maintenant,
      ...(motif ? { motif } : {}),
    };
    if (existant) {
      const modifie = await transaction.accesCompte.update({ where: { id: existant.id }, data: decision });
      await journaliserModification(transaction, "ACCES_COMPTE", existant.id, existant, modifie, contexte);
      return existant.id;
    }
    const cree = await transaction.accesCompte.create({
      data: { compteId, utilisateurId, demandeParId: contexte.utilisateurId, ...decision },
    });
    await journaliserCreation(transaction, "ACCES_COMPTE", cree.id, contexte);
    return cree.id;
  });
  return reussite({ id });
}

const schemaDecision = z.object({ motif: z.string().trim().max(500).optional() });

/** Refuse une demande en attente, avec un motif facultatif. */
export async function refuserDemandeAcces(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaDecision.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "ACCORDER_ACCES_COMPTES");
  if (refus) return refus;

  const actuel = await db.accesCompte.findUnique({
    where: { id },
    include: { compte: { select: { id: true, entite: true, proprietaireId: true } } },
  });
  if (!actuel) return echecIntrouvable("Cette demande n'existe plus.");
  if (actuel.statut !== "DEMANDE") return echecEtat("Cette demande a déjà reçu une réponse.");
  if (!(await voitParSaSociete(actuel.compte, contexte))) {
    return echecDroit("Seul un Founder de la société du compte — ou du Groupe — répond à cette demande.");
  }

  const { compte: _compte, ...avant } = actuel;
  await db.$transaction(async (transaction) => {
    const modifie = await transaction.accesCompte.update({
      where: { id },
      data: {
        statut: "REFUSE",
        decideParId: contexte.utilisateurId,
        decideLe: maintenant,
        ...(analyse.data.motif ? { motif: analyse.data.motif } : {}),
      },
    });
    await journaliserModification(transaction, "ACCES_COMPTE", id, avant, modifie, contexte);
  });
  return reussite({ id });
}

/**
 * Révoque un accès accordé : il cesse à la requête suivante. Le bénéficiaire
 * peut aussi renoncer au sien — on ne garde pas une porte qu'on n'utilise
 * plus.
 */
export async function revoquerAcces(
  id: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const actuel = await db.accesCompte.findUnique({
    where: { id },
    include: { compte: { select: { id: true, entite: true, proprietaireId: true } } },
  });
  if (!actuel) return echecIntrouvable("Cet accès n'existe plus.");
  if (actuel.statut !== "ACCORDE") return echecEtat("Cet accès n'est pas en cours.");

  const renonce = actuel.utilisateurId === contexte.utilisateurId;
  if (!renonce) {
    const refus = exigerPermission(contexte, "ACCORDER_ACCES_COMPTES");
    if (refus) return refus;
    if (!(await voitParSaSociete(actuel.compte, contexte))) {
      return echecDroit("Seul un Founder de la société du compte — ou du Groupe — révoque cet accès.");
    }
  } else {
    // Renoncer à son propre accès n'exige aucune permission, mais reste une
    // ÉCRITURE : le mode « voir comme » la refuse, comme toutes les autres.
    const refus = exigerPermission(contexte, "PROSPECTION_VOIR");
    if (refus) return refus;
  }

  const { compte: _compte, ...avant } = actuel;
  await db.$transaction(async (transaction) => {
    const modifie = await transaction.accesCompte.update({
      where: { id },
      data: { statut: "REVOQUE", revoqueParId: contexte.utilisateurId, revoqueLe: maintenant },
    });
    await journaliserModification(transaction, "ACCES_COMPTE", id, avant, modifie, contexte);
  });
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  Lire
// -----------------------------------------------------------------------------

const CHAMPS_LISTE = {
  id: true,
  niveau: true,
  statut: true,
  motif: true,
  expireLe: true,
  creeLe: true,
  decideLe: true,
  compte: { select: { id: true, nom: true, societe: { select: { nom: true } } } },
  utilisateur: { select: { id: true, prenom: true, nom: true } },
  demandePar: { select: { prenom: true, nom: true } },
  decidePar: { select: { prenom: true, nom: true } },
} as const;

/**
 * La liste « Demandes d'accès ». Trois parties, selon qui regarde :
 *
 *   · À DÉCIDER — les demandes en attente sur les comptes qu'on peut ouvrir
 *     (permission et société), pour qui accorde ;
 *   · ACCORDÉS — les accès en cours sur ces mêmes comptes, pour les révoquer ;
 *   · LES MIENS — ce que j'ai demandé, reçu, ou qu'on m'a refusé.
 */
export async function listerAccesComptes(contexte: Contexte, maintenant: Date = new Date()) {
  const peutAccorder = aLaPermission(contexte, "ACCORDER_ACCES_COMPTES");
  const perimetre = await perimetreDe(contexte, { partages: false });
  const surSesComptes = perimetre.total
    ? {}
    : perimetre.societes === "TOUTES"
      ? {}
      : { compte: { is: { entite: { in: [...perimetre.societes] } } } };

  const [aDecider, accordes, miens] = await Promise.all([
    peutAccorder
      ? db.accesCompte.findMany({
          where: { statut: "DEMANDE", ...surSesComptes },
          orderBy: { creeLe: "asc" },
          select: CHAMPS_LISTE,
        })
      : Promise.resolve([]),
    peutAccorder
      ? db.accesCompte.findMany({
          where: {
            statut: "ACCORDE",
            OR: [{ expireLe: null }, { expireLe: { gt: maintenant } }],
            ...surSesComptes,
          },
          orderBy: { decideLe: "desc" },
          select: CHAMPS_LISTE,
        })
      : Promise.resolve([]),
    contexte.utilisateurId
      ? db.accesCompte.findMany({
          where: { utilisateurId: contexte.utilisateurId },
          orderBy: { modifieLe: "desc" },
          take: 50,
          select: CHAMPS_LISTE,
        })
      : Promise.resolve([]),
  ]);

  return {
    peutAccorder,
    aDecider,
    accordes,
    miens: miens.map((acces) => ({
      ...acces,
      // Un accès daté et échu n'est plus « accordé » : on le dit.
      echu: acces.statut === "ACCORDE" && acces.expireLe !== null && acces.expireLe <= maintenant,
    })),
  };
}

/** Le nombre affiché dans la navigation : les demandes qui attendent CETTE personne. */
export async function compterDemandesEnAttente(contexte: Contexte): Promise<number> {
  if (!contexte.utilisateurId || !aLaPermission(contexte, "ACCORDER_ACCES_COMPTES")) return 0;
  const perimetre = await perimetreDe(contexte, { partages: false });
  // Lu une fois par rendu pour les mêmes sociétés (11/12/2026) : le gabarit
  // et Ma journée le comptaient chacun.
  if (perimetre.total || perimetre.societes === "TOUTES") {
    return unParRendu(cleDeLecture("demandesAcces", "TOUTES"), () => db.accesCompte.count({ where: { statut: "DEMANDE" } }));
  }
  const societes = [...perimetre.societes].sort();
  return unParRendu(cleDeLecture("demandesAcces", societes), () =>
    db.accesCompte.count({ where: { statut: "DEMANDE", compte: { is: { entite: { in: societes } } } } }),
  );
}

/** Les accès en cours sur UN compte, pour sa fiche. */
export async function listerAccesDuCompte(compteId: string, contexte: Contexte, maintenant = new Date()) {
  const compte = await db.compte.findUnique({
    where: { id: compteId },
    select: { id: true, entite: true, proprietaireId: true },
  });
  if (!compte) return [];
  // On ne montre les accès qu'à qui voit le compte par sa société.
  if (!(await voitParSaSociete(compte, contexte))) return [];
  return db.accesCompte.findMany({
    where: { compteId, statut: { in: ["DEMANDE", "ACCORDE"] }, OR: [{ expireLe: null }, { expireLe: { gt: maintenant } }] },
    orderBy: { creeLe: "asc" },
    select: CHAMPS_LISTE,
  });
}

/**
 * Les personnes à qui ouvrir ce compte : en poste, et rattachées à aucune
 * des sociétés qui le voient déjà — sa société, ou le Groupe. Proposer les
 * autres serait offrir un geste que le service refuserait.
 */
export async function personnesAQuiPartager(compteId: string, contexte: Contexte) {
  if (!aLaPermission(contexte, "ACCORDER_ACCES_COMPTES")) return [];
  const compte = await db.compte.findUnique({ where: { id: compteId }, select: { entite: true } });
  if (!compte) return [];
  const personnes = await db.utilisateur.findMany({
    where: {
      actif: true,
      id: contexte.utilisateurId ? { not: contexte.utilisateurId } : undefined,
      // Ceux qui voient déjà le compte n'ont rien à recevoir : sa société, ou
      // le Groupe — par rattachement comme par habilitation verrouillée.
      societes: { none: { societeCode: compte.entite } },
      ...CLAUSE_HORS_GROUPE,
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: { id: true, prenom: true, nom: true, societes: { select: { societe: { select: { nom: true } } } } },
  });
  return personnes.map((personne) => ({
    id: personne.id,
    libelle: `${nomComplet(personne.prenom, personne.nom)} — ${personne.societes.map((ligne) => ligne.societe.nom).join(", ") || "sans société"}`,
  }));
}
