/**
 * =============================================================================
 *  Service — Répartir des prospects entre BM (lot « Listes par BM »)
 * =============================================================================
 *  Décisions de Louis du 16/12/2026. Réservé aux Founders
 *  (`REPARTIR_SES_COMPTES`), jamais en « voir comme », interrupteur
 *  `LISTES_PAR_BM`. Ne change JAMAIS le porteur d'un compte : seules les
 *  listes bougent.
 *
 *  LA SÉLECTION est celle de l'onglet Contacts (`idsDesContacts`, règle 21),
 *  plusieurs statuts permis. LE CALCUL est `planifierRepartition` (pur) :
 *  l'aperçu le montre, l'exécution le REFAIT puis l'écrit — ce qu'on a vu
 *  est ce qui s'écrit, sur les données du moment.
 *
 *  Chaque BM a au plus une liste ACTIVE par répartition (index unique
 *  partiel) : relancer la même répartition la COMPLÈTE ; si elle a été
 *  terminée, une NOUVELLE liste naît (« <nom> – <BM> (2) ») — jamais de
 *  réouverture, qui reste un geste manuel (décision du 16/12/2026). Chaque
 *  entrée se journalise sur le contact (champ « Listes »), la création d'une
 *  liste sur la liste. Le lot 2 enverra les seuls nouveaux à Flunter.
 * =============================================================================
 */

import type { z } from "zod";
import { db } from "@/lib/db";
import { cleTelephone } from "@/lib/dedoublonnage";
import { brutDeLaRequete, filtresContactsDeLAdresse, societeDuFiltre } from "@/lib/filtres-contacts";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { comptesFermesAuDemarchage } from "@/lib/prospection";
import {
  planifierRepartition,
  type BmChoisi,
  type CompteARepartir,
  type ContactARepartir,
  type PlanRepartition,
} from "@/lib/repartition";
import { nomComplet } from "@/lib/utils";
import { schemaRepartition } from "@/lib/validations";
import { idsDesContacts } from "@/lib/services/contacts";
import { echec, echecValidation, reussite, type Contexte, type EchecService, type ResultatService } from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { gardeSonEquipe, refusHorsEquipe } from "@/lib/services/perimetre";
import { journaliserCreation, journaliserModificationsEnMasse } from "@/lib/services/journal";
import { bmDe, CLAUSE_LISTE_ACTIVE, libellesDesBm, situationsDesContacts } from "@/lib/services/listes-actives";
import { LISTE_DEPUIS_SELECTION_MAX } from "@/lib/services/listes-selection";
import { reservationsDesContacts } from "@/lib/services/reservations";

/** Les deux portes d'abord : la fonction allumée, la permission des Founders. */
function refusRepartition(contexte: Contexte) {
  return refusFonctionEteinte("LISTES_PAR_BM") ?? exigerPermission(contexte, "REPARTIR_SES_COMPTES");
}

/** Les statuts de la requête : `statut=A_CONTACTER&statut=NRP`. */
function statutsDeLaRequete(requete: string): string[] {
  return new URLSearchParams(requete).getAll("statut").filter((s) => s.length > 0);
}

/**
 * LES BM PROPOSÉS : les personnes actives de la société filtrée (toutes
 * sociétés pour « Les deux »), hors profils non commerciaux. On propose, le
 * Founder choisit.
 */
export async function bmsProposes(requete: string, contexte: Contexte): Promise<ResultatService<BmChoisi[]>> {
  const refus = refusRepartition(contexte);
  if (refus) return refus;
  const societe = societeDuFiltre(filtresContactsDeLAdresse(brutDeLaRequete(requete)).societe, contexte.entite);
  const personnes = await db.utilisateur.findMany({
    where: {
      actif: true,
      anonymiseLe: null,
      horsPilotageCommercial: false,
      societes: { some: societe ? { societeCode: societe } : { societe: { couvreLeGroupe: false } } },
    },
    orderBy: [{ prenom: "asc" }, { nom: "asc" }],
    select: { id: true },
  });
  // Le menu ne propose que ce que le service accepterait (règle 15).
  const equipe = await gardeSonEquipe(contexte, personnes);
  const libelles = await libellesDesBm(equipe.map((p) => p.id));
  return reussite(equipe.map((p) => ({ id: p.id, libelle: libelles.get(p.id) ?? p.id })));
}

/** Tous les BM qu'on peut choisir : les personnes actives, hors profils non commerciaux. */
export async function tousLesBm(contexte: Contexte): Promise<ResultatService<BmChoisi[]>> {
  const refus = refusRepartition(contexte);
  if (refus) return refus;
  const personnes = await db.utilisateur.findMany({
    where: { actif: true, anonymiseLe: null, horsPilotageCommercial: false },
    orderBy: [{ prenom: "asc" }, { nom: "asc" }],
    select: { id: true },
  });
  const equipe = await gardeSonEquipe(contexte, personnes);
  const libelles = await libellesDesBm(equipe.map((p) => p.id));
  return reussite(equipe.map((p) => ({ id: p.id, libelle: libelles.get(p.id) ?? p.id })));
}

export type ApercuRepartition = PlanRepartition & {
  /** Contacts retenus par les filtres. */
  selectionnes: number;
  /** La liste que chaque BM a déjà pour cette répartition (elle sera complétée). */
  listesExistantes: Record<string, string>;
};

type Prepare =
  | { echec: EchecService }
  | {
      demande: z.infer<typeof schemaRepartition>;
      bms: BmChoisi[];
      plan: PlanRepartition;
      selectionnes: number;
      listeDeRepartition: Map<string, string>;
    };

/** Ce que le calcul a besoin de savoir, lu en quelques requêtes. */
async function preparer(entree: unknown, contexte: Contexte, maintenant: Date): Promise<Prepare> {
  const analyse = schemaRepartition.safeParse(entree);
  if (!analyse.success) return { echec: echecValidation(analyse.error) };
  const demande = analyse.data;
  // LA CASCADE (règle 29) : on ne confie qu'à quelqu'un de son équipe —
  // la vérification même d'`attribuerComptes`, nommée à l'écran.
  const horsEquipe = await refusHorsEquipe(contexte, demande.bmIds);
  if (horsEquipe) return { echec: horsEquipe };

  const filtres = filtresContactsDeLAdresse(brutDeLaRequete(demande.requete));
  const statuts = demande.statuts.length > 0 ? demande.statuts : statutsDeLaRequete(demande.requete);
  const { ids, total } = await idsDesContacts(
    { ...filtres, statut: null, statuts, vue: "actifs" },
    contexte,
    LISTE_DEPUIS_SELECTION_MAX,
  );
  if (total > LISTE_DEPUIS_SELECTION_MAX) {
    return {
      echec: echec(
        `${total.toLocaleString("fr-FR")} contacts correspondent : c'est plus que les ${LISTE_DEPUIS_SELECTION_MAX.toLocaleString("fr-FR")} ` +
          "qu'une répartition peut traiter. Resserrez les filtres — rien n'est jamais coupé en silence.",
      ),
    };
  }

  const libellesBm = await libellesDesBm(demande.bmIds);
  const actifs = await db.utilisateur.findMany({ where: { id: { in: demande.bmIds }, actif: true }, select: { id: true } });
  if (actifs.length !== new Set(demande.bmIds).size) return { echec: echec("Un des BM choisis n'est plus actif.") };
  const bms: BmChoisi[] = [...new Set(demande.bmIds)].map((id) => ({ id, libelle: libellesBm.get(id) ?? id }));

  const contacts = await db.contact.findMany({
    where: { id: { in: ids } },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }, { id: "asc" }],
    select: {
      id: true,
      prenom: true,
      nom: true,
      optOut: true,
      archiveLe: true,
      telephone: true,
      mobile: true,
      compteId: true,
      compte: { select: { nom: true, typeCompte: true, archiveLe: true } },
    },
  });
  const compteIds = [...new Set(contacts.flatMap((c) => (c.compteId ? [c.compteId] : [])))];
  const [situations, reservations, fermes, horsSelection, existantes] = await Promise.all([
    situationsDesContacts(ids),
    reservationsDesContacts(ids, maintenant),
    comptesFermesAuDemarchage(db, compteIds),
    // Les contacts des mêmes comptes, HORS sélection, déjà en liste active : ils ne bougent pas.
    compteIds.length > 0
      ? db.contactDansListe.findMany({
          where: {
            liste: { is: CLAUSE_LISTE_ACTIVE },
            contact: { is: { compteId: { in: compteIds }, archiveLe: null, id: { notIn: ids } } },
          },
          orderBy: { ajouteLe: "asc" },
          select: { contact: { select: { compteId: true } }, liste: { select: { nom: true, proprietaireId: true, creeParId: true } } },
        })
      : Promise.resolve([]),
    // La liste ACTIVE du BM pour cette répartition : une liste terminée ne se
    // rouvre jamais ici (décision de Louis du 16/12/2026), une nouvelle naît.
    db.liste.findMany({
      where: { repartition: demande.nom, proprietaireId: { in: demande.bmIds }, termineeLe: null },
      select: { id: true, proprietaireId: true },
    }),
  ]);
  const libellesHors = await libellesDesBm(horsSelection.map((m) => bmDe(m.liste)));

  const parCompte = new Map<string, CompteARepartir>();
  for (const contact of contacts) {
    const situation = situations.get(contact.id);
    const cle = contact.compteId ?? `sans-compte:${contact.id}`;
    let compte = parCompte.get(cle);
    if (!compte) {
      const porteurId = situation?.compte?.porteurId ?? null;
      compte = {
        cle,
        nom: contact.compte?.nom ?? "Sans entreprise",
        porteur: porteurId ? { id: porteurId, libelle: situation?.compte?.porteurLibelle ?? porteurId } : null,
        contacts: [],
        bmHorsSelection: horsSelection
          .filter((m) => m.contact.compteId === contact.compteId)
          .map((m) => ({ id: bmDe(m.liste), libelle: (bmDe(m.liste) && libellesHors.get(bmDe(m.liste) as string)) || "personne", liste: m.liste.nom })),
      };
      parCompte.set(cle, compte);
    }
    const reservation = reservations.get(contact.id);
    const liste = situation?.listes[0] ?? null;
    const aRepartir: ContactARepartir = {
      id: contact.id,
      nom: nomComplet(contact.prenom, contact.nom),
      oppose: contact.optOut,
      demarchable:
        !contact.archiveLe &&
        !contact.compte?.archiveLe &&
        contact.compte?.typeCompte !== "ESN_CONCURRENT" &&
        !(contact.compteId && fermes.has(contact.compteId)),
      telephone: !!(cleTelephone(contact.mobile) || cleTelephone(contact.telephone)),
      liste: liste ? { id: liste.listeId, nom: liste.nom, bmId: liste.bmId, bmLibelle: liste.bmLibelle } : null,
      reservePar: reservation ? { id: reservation.parId, libelle: reservation.parNom } : null,
      campagneFlunterEnAttente: situation?.campagneFlunterEnAttente ?? null,
    };
    compte.contacts.push(aRepartir);
  }

  const listeDeRepartition = new Map(existantes.flatMap((l) => (l.proprietaireId ? [[l.proprietaireId, l.id]] : [])));
  const plan = planifierRepartition(
    [...parCompte.values()],
    bms,
    demande.mode === "NOMBRE" ? { type: "NOMBRE", parBm: demande.parBm } : { type: "EGAL" },
    { redistribuer: demande.redistribuer, listeDeRepartition },
  );
  return { demande, bms, plan, selectionnes: ids.length, listeDeRepartition };
}

/** L'APERÇU : par BM, comptes et contacts ajoutés ; chaque écarté et pourquoi. Rien n'est écrit. */
export async function apercuRepartition(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<ApercuRepartition>> {
  const refus = refusRepartition(contexte);
  if (refus) return refus;
  const prepare = await preparer(entree, contexte, maintenant);
  if ("echec" in prepare) return prepare.echec;
  return reussite({
    ...prepare.plan,
    selectionnes: prepare.selectionnes,
    listesExistantes: Object.fromEntries(prepare.listeDeRepartition),
  });
}

export type BilanRepartition = ApercuRepartition & {
  listes: { bmId: string; listeId: string; nom: string; ajoutes: number; creee: boolean }[];
};

/**
 * L'EXÉCUTION : le même calcul, refait sur les données du moment, puis écrit
 * BM par BM — une transaction chacun (liste, entrées, sorties, journal).
 */
export async function executerRepartition(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<BilanRepartition>> {
  const refus = refusRepartition(contexte);
  if (refus) return refus;
  const prepare = await preparer(entree, contexte, maintenant);
  if ("echec" in prepare) return prepare.echec;
  const { demande, bms, plan, listeDeRepartition } = prepare;

  const noms = (listes: string[]) => (listes.length > 0 ? [...listes].sort((a, b) => a.localeCompare(b, "fr")).join(", ") : null);
  const listes: BilanRepartition["listes"] = [];
  for (const { bm, contacts } of plan.parBm) {
    if (contacts.length === 0 && !listeDeRepartition.has(bm.id)) continue;
    const listesAvant = new Map(
      (
        await db.contactDansListe.findMany({
          where: { contactId: { in: contacts.map((c) => c.contactId) } },
          select: { contactId: true, liste: { select: { id: true, nom: true } } },
        })
      ).reduce((carte, m) => carte.set(m.contactId, [...(carte.get(m.contactId) ?? []), m.liste]), new Map<string, { id: string; nom: string }[]>()),
    );
    const ecrite = await db.$transaction(async (transaction) => {
      const existante = listeDeRepartition.get(bm.id);
      let liste: { id: string; nom: string };
      let creee = false;
      if (existante) {
        liste = await transaction.liste.findUniqueOrThrow({ where: { id: existante }, select: { id: true, nom: true } });
      } else {
        // Un nom déjà pris (une liste terminée de la même répartition) reçoit
        // un numéro : deux listes ne se confondent pas à l'écran.
        const base = `${demande.nom} – ${bm.libelle.replace(/ \(.*\)$/, "")}`;
        const homonymes = await transaction.liste.count({ where: { nom: { startsWith: base } } });
        liste = await transaction.liste.create({
          data: {
            nom: homonymes > 0 ? `${base} (${homonymes + 1})` : base,
            repartition: demande.nom,
            proprietaireId: bm.id,
            creeParId: contexte.utilisateurId,
          },
          select: { id: true, nom: true },
        });
        await journaliserCreation(transaction, "LISTE", liste.id, contexte);
        creee = true;
      }
      for (const contact of contacts) {
        if (contact.depuis) {
          await transaction.contactDansListe.deleteMany({ where: { contactId: contact.contactId, listeId: contact.depuis.id } });
        }
      }
      await transaction.contactDansListe.createMany({
        data: contacts.map((c) => ({ contactId: c.contactId, listeId: liste.id })),
        skipDuplicates: true,
      });
      await journaliserModificationsEnMasse(
        transaction,
        "CONTACT",
        contacts.map((c) => {
          const avant = (listesAvant.get(c.contactId) ?? []).map((l) => l.nom);
          const apres = (listesAvant.get(c.contactId) ?? []).filter((l) => l.id !== c.depuis?.id).map((l) => l.nom);
          return { objetId: c.contactId, avant: { listes: noms(avant) }, apres: { listes: noms([...apres, liste.nom]) } };
        }),
        contexte,
      );
      return { liste, creee };
    });
    listes.push({ bmId: bm.id, listeId: ecrite.liste.id, nom: ecrite.liste.nom, ajoutes: contacts.length, creee: ecrite.creee });
  }
  void bms;
  return reussite({
    ...plan,
    selectionnes: prepare.selectionnes,
    listesExistantes: Object.fromEntries(listeDeRepartition),
    listes,
  });
}
