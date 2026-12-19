/**
 * =============================================================================
 *  Service — Les rendez-vous pris via Flunter, à confirmer (10/12/2026)
 * =============================================================================
 *  Un BM qui obtient un rendez-vous au téléphone le note dans FLUNTER (résultat
 *  « Rendez-vous pris »). L'import n'en fabrique RIEN (règle 25 : une issue
 *  Flunter ne crée ni P+ ni besoin) : sans date ni lieu, ce ne serait pas un
 *  rendez-vous. Ce service le SIGNALE à son auteur, dans Ma journée, et un
 *  clic ouvre le P+ prérempli — date obligatoire, compte rendu facultatif —,
 *  qui passe par le service ordinaire des échanges (`creerActivite`).
 *
 *  RIEN N'EST STOCKÉ (règle 20) : la liste se calcule à l'affichage, depuis le
 *  miroir `contacts_flunter` (dernier résultat, date du dernier appel) et les
 *  échanges. Elle se vide d'elle-même quand un P+ est consigné après l'appel.
 *
 *  « C'EST DÉJÀ FAIT » (15/12/2026) : un BM qui a déjà saisi le rendez-vous à
 *  la main pendant sa session Flunter l'écarte d'un clic, sans créer de P+ —
 *  sinon « Consigner le P+ » ferait un doublon. Un MARQUEUR technique
 *  (`rdv_flunter_traites`, la date du geste) et une ligne DECISION au journal
 *  du contact. Le marqueur ne vaut que pour les appels qui le précèdent : un
 *  nouvel appel Flunter « RDV pris » rouvre l'alerte. Le dédoublonnage
 *  automatique (un P+ depuis l'appel) ne change pas.
 *
 *  QUI : l'AUTEUR du dernier appel Flunter (l'échange importé à son nom). Le
 *  contact doit rester VISIBLE de lui (règle 17) et NON opposé (règle 4). La
 *  transcription d'un appel, gardée sur l'échange depuis le 15/12/2026, ne
 *  sert pas ici ; l'enregistrement n'est jamais lu (règle 25).
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { refusFonctionEteinte, fonctionActive } from "@/lib/interrupteurs";
import { libelleDitRendezVous, libelleResultatFlunter, resultatDitRendezVous } from "@/lib/flunter/issues";
import { contactVisible, estConnecte, SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import { nomComplet } from "@/lib/utils";
import { creerActivite } from "@/lib/services/activites";
import { estContactLibre } from "@/lib/services/contacts";
import { echec, echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerDroit, exigerEcriture } from "@/lib/services/droits";
import { journaliserDecision } from "@/lib/services/journal";
import { SOURCE_FLUNTER } from "@/lib/services/flunter";
import { lireLibellesFlunter } from "@/lib/services/flunter-referentiels";
import { perimetreDe } from "@/lib/services/perimetre";
import { bookesAffiches, dateSaisie, doublonAConfirmer, rdvBookesDesContacts, type RdvBooke } from "@/lib/services/rdv-deja-bookes";
import type { Activite } from "@/generated/prisma/client";

export type RdvFlunterAConfirmer = {
  contactId: string;
  nom: string;
  intitulePoste: string | null;
  compte: { id: string; nom: string } | null;
  /** Le dernier appel Flunter, celui qui a donné le rendez-vous. */
  appelLe: Date;
  /** Le libellé exact de Flunter (résultat, sinon statut du lead). */
  resultat: string;
  /**
   * 19/12/2026 : les rendez-vous DÉJÀ planifiés ou consignés du contact, par
   * la détection partagée avec Outlook (`rdv-deja-bookes.ts`). Un rendez-vous
   * à venir, ou proche de l'appel, est mis en évidence : c'est presque
   * toujours celui que Flunter annonce.
   */
  dejaBookes: RdvBooke[];
  autresBookes: number;
};

/** Au-delà, la liste dit combien il en reste : elle ne se tronque pas en silence. */
const LIGNES_MAX = 20;

/**
 * Les rendez-vous pris via Flunter que J'AI à confirmer. Vide si la fonction
 * est éteinte, sans identité, ou en « voir comme » (la confirmation écrit).
 */
export async function lireRdvFlunterAConfirmer(
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<{ lignes: RdvFlunterAConfirmer[]; total: number }> {
  const vide = { lignes: [], total: 0 };
  if (!fonctionActive("RDV_FLUNTER_A_CONFIRMER") || !contexte.utilisateurId) return vide;
  const tous = await candidatsDe(contexte, maintenant);
  return { lignes: tous.slice(0, LIGNES_MAX), total: tous.length };
}

async function candidatsDe(contexte: Contexte, maintenant: Date): Promise<RdvFlunterAConfirmer[]> {
  const miroirs = await db.contactFlunter.findMany({
    where: {
      dernierAppelFlunterLe: { not: null, lte: maintenant },
      OR: [{ issueFlunter: { not: null } }, { statutFlunter: { not: null } }],
      // Règle 4 : un contact opposé n'est jamais proposé, et « ne pas appeler »
      // posé chez Flunter vaut la même chose.
      nePasAppelerLe: null,
      contact: { optOut: false, archiveLe: null, supprimeLe: null },
    },
    select: {
      contactId: true,
      issueFlunter: true,
      statutFlunter: true,
      dernierAppelFlunterLe: true,
      contact: {
        select: {
          id: true,
          prenom: true,
          nom: true,
          intitulePoste: true,
          proprietaireId: true,
          ...SOCIETES_DU_CONTACT,
          compteId: true,
          compte: { select: { id: true, nom: true } },
        },
      },
    },
  });
  if (miroirs.length === 0) return [];

  // Le sens de chaque résultat : la correspondance RÉGLÉE, sinon le libellé
  // exact de Flunter (cache des référentiels, relu s'il manque une valeur).
  const [reglees, libelles] = await Promise.all([
    db.issueFlunter.findMany({ select: { valeurFlunter: true, issueAppel: true } }),
    lireLibellesFlunter({ issues: miroirs.map((m) => m.issueFlunter), statuts: miroirs.map((m) => m.statutFlunter) }, { maintenant }),
  ]);
  const parValeur = new Map(reglees.map((r) => [r.valeurFlunter, r.issueAppel]));
  const disentRdv = miroirs.filter(
    (m) =>
      resultatDitRendezVous(m.issueFlunter, parValeur, libelles.issues) ||
      (m.statutFlunter !== null && libelleDitRendezVous(libelles.statuts.get(m.statutFlunter) ?? m.statutFlunter)),
  );
  if (disentRdv.length === 0) return [];

  // L'AUTEUR du dernier appel Flunter de chaque contact : l'échange importé.
  const ids = disentRdv.map((m) => m.contactId);
  const appels = await db.activite.findMany({
    where: { contactId: { in: ids }, sourceExterne: SOURCE_FLUNTER, type: "APPEL", supprimeLe: null },
    orderBy: { dateActivite: "desc" },
    select: { contactId: true, auteurId: true, dateActivite: true },
  });
  const dernierAppel = new Map<string, { auteurId: string | null; le: Date }>();
  for (const appel of appels) {
    if (appel.contactId && !dernierAppel.has(appel.contactId)) dernierAppel.set(appel.contactId, { auteurId: appel.auteurId, le: appel.dateActivite });
  }

  // Un P+ consigné APRÈS cet appel (pris, réalisé ou annulé) éteint l'alerte.
  const rendezVous = await db.activite.findMany({
    where: { contactId: { in: ids }, etapeBusiness: "P_PLUS", supprimeLe: null },
    select: { contactId: true, creeLe: true, rendezVousPrisLe: true },
  });
  // « C'est déjà fait », déclaré APRÈS cet appel, l'éteint aussi.
  const traites = new Map(
    (await db.rdvFlunterTraite.findMany({ where: { contactId: { in: ids } }, select: { contactId: true, traiteLe: true } })).map((t) => [
      t.contactId,
      t.traiteLe,
    ]),
  );

  const perimetre = await perimetreDe(contexte);
  const lignes: RdvFlunterAConfirmer[] = [];
  for (const miroir of disentRdv) {
    const appel = dernierAppel.get(miroir.contactId);
    if (!appel || appel.auteurId !== contexte.utilisateurId) continue;
    const depuis = miroir.dernierAppelFlunterLe ?? appel.le;
    const dejaConsigne = rendezVous.some(
      (r) => r.contactId === miroir.contactId && (r.creeLe >= depuis || (r.rendezVousPrisLe !== null && r.rendezVousPrisLe >= depuis)),
    );
    if (dejaConsigne) continue;
    const traiteLe = traites.get(miroir.contactId);
    if (traiteLe && traiteLe >= depuis) continue;
    // Règle 17 : le contact se lit comme sa fiche.
    const contact = miroir.contact;
    if (!contactVisible(perimetre, contact) && !(estConnecte(perimetre) && (await estContactLibre(contact)))) continue;
    lignes.push({
      contactId: contact.id,
      nom: nomComplet(contact.prenom, contact.nom),
      intitulePoste: contact.intitulePoste,
      compte: contact.compte,
      appelLe: depuis,
      resultat:
        libelleResultatFlunter(miroir.issueFlunter, libelles.issues) ??
        (miroir.statutFlunter ? (libelles.statuts.get(miroir.statutFlunter) ?? "Rendez-vous") : "Rendez-vous"),
      dejaBookes: [],
      autresBookes: 0,
    });
  }
  // Ce qui est déjà booké chez ces contacts — qu'on voit (règle 17).
  const bookes = await rdvBookesDesContacts(lignes.map((ligne) => ligne.contactId));
  for (const ligne of lignes) {
    const affiches = bookesAffiches(bookes.get(ligne.contactId) ?? [], { autour: ligne.appelLe, aVenirDepuis: maintenant });
    ligne.dejaBookes = affiches.bookes;
    ligne.autresBookes = affiches.autres;
  }
  return lignes.sort((a, b) => b.appelLe.getTime() - a.appelLe.getTime());
}

const schemaConfirmation = z.object({
  contactId: z.string().trim().min(1),
  /** « AAAA-MM-JJTHH:mm », heure locale : le format des échanges. */
  dateRendezVous: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "La date du rendez-vous est obligatoire."),
  compteRendu: z.string().trim().max(5000).optional(),
  lieu: z.string().trim().max(200).optional(),
  /** « Consigner quand même » un second rendez-vous à un jour près (19/12/2026). */
  confirmerDoublon: z.boolean().optional(),
});

/**
 * CONFIRMER : le P+ prérempli, au nom de qui confirme, par le service
 * ordinaire. Refusé si le contact n'est plus à confirmer pour lui (déjà
 * consigné, hors de vue, opposé, appel d'un autre).
 */
export async function confirmerRdvFlunter(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Activite>> {
  const eteinte = refusFonctionEteinte("RDV_FLUNTER_A_CONFIRMER");
  if (eteinte) return eteinte;
  const lecture = exigerEcriture(contexte);
  if (lecture) return lecture;
  const analyse = schemaConfirmation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const aConfirmer = (await candidatsDe(contexte, maintenant)).find((ligne) => ligne.contactId === analyse.data.contactId);
  if (!aConfirmer) {
    const existe = await db.contact.count({ where: { id: analyse.data.contactId } });
    return existe
      ? echec("Ce rendez-vous n'est plus à confirmer : il a déjà été consigné, ou il ne vous revient pas.")
      : echecIntrouvable("Ce contact n'existe plus.");
  }

  // JAMAIS DE DOUBLON SILENCIEUX (19/12/2026) : la MÊME détection que le
  // rendez-vous Outlook. « Aucun P+ depuis l'appel » (règle 25) reste ci-dessus.
  const doublon = await doublonAConfirmer(
    aConfirmer.contactId,
    dateSaisie(analyse.data.dateRendezVous),
    analyse.data.confirmerDoublon,
  );
  if (doublon) return doublon;

  return creerActivite(
    {
      type: "RDV",
      sens: "SORTANT",
      sujet: `Rendez-vous avec ${aConfirmer.nom} (pris via Flunter)`,
      dateActivite: analyse.data.dateRendezVous,
      contactId: aConfirmer.contactId,
      compteId: aConfirmer.compte?.id ?? "",
      ...(analyse.data.compteRendu ? { compteRendu: analyse.data.compteRendu } : {}),
      ...(analyse.data.lieu ? { lieu: analyse.data.lieu } : {}),
    },
    contexte,
  );
}

/**
 * « C'EST DÉJÀ FAIT » : le rendez-vous a déjà été consigné à la main. Écarte
 * l'alerte sans rien créer — ni P+, ni tâche. Mêmes conditions que la
 * confirmation : un rendez-vous qui m'est encore proposé, le droit de créer
 * un échange, jamais en « voir comme ». Un clic, ni motif ni confirmation (règle 62).
 */
export async function marquerRdvFlunterDejaConsigne(
  contactId: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<null>> {
  const eteinte = refusFonctionEteinte("RDV_FLUNTER_A_CONFIRMER");
  if (eteinte) return eteinte;
  // Le droit de CONSIGNER le P+ — déclarer qu'il l'est déjà ne demande ni
  // plus ni moins. `exigerDroit` refuse aussi le « voir comme ».
  const refusDroit = exigerDroit(contexte, "creer", "ACTIVITE");
  if (refusDroit) return refusDroit;

  const aConfirmer = (await candidatsDe(contexte, maintenant)).find((ligne) => ligne.contactId === contactId);
  if (!aConfirmer) {
    const existe = await db.contact.count({ where: { id: contactId } });
    return existe ? echec("Ce rendez-vous n'est plus à confirmer.") : echecIntrouvable("Ce contact n'existe plus.");
  }

  await db.$transaction(async (transaction) => {
    await transaction.rdvFlunterTraite.upsert({
      where: { contactId },
      create: { contactId, traiteLe: maintenant },
      update: { traiteLe: maintenant },
    });
    await journaliserDecision(
      transaction,
      "CONTACT",
      contactId,
      "RDV Flunter",
      `Marqué déjà consigné (appel Flunter du ${aConfirmer.appelLe.toLocaleDateString("fr-FR")})`,
      contexte,
    );
  });
  return reussite(null);
}
