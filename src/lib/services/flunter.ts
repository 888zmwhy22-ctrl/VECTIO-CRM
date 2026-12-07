/**
 * =============================================================================
 *  Service — Importer ses appels Flunter (lot « Connexions API »)
 * =============================================================================
 *  D'UN BOUTON — ou, `FLUNTER_AUTO` allumé, à l'ouverture de Ma journée et
 *  du Mode appel (`flunter-envoi.ts`, décision du 08/12/2026) : chacun importe SES
 *  appels sortants — ceux que Flunter attribue à son adresse —, qui deviennent
 *  des échanges « Appel sortant » à son nom, donc des cold calls comptés par
 *  `indicateurs.ts` comme une saisie à la main (règle 21). Personne n'écrit
 *  au nom d'un autre.
 *
 *  SANS DOUBLON, PAR LA BASE : chaque appel porte `sourceExterne`
 *  FLUNTER_APPEL et `sourceExterneId` « flunter:<uuid> », UNIQUE en base.
 *  Réimporter la même semaine ne fait rien.
 *
 *  LE CONTACT SE RECONNAÎT par son email, sinon par le numéro appelé
 *  (`cleTelephone`). Un appel qu'on ne sait pas rattacher n'est pas consigné
 *  « dans le vide » : il est NOMMÉ dans le compte rendu (règle 26, esprit des
 *  lignes écartées). Un contact OPPOSÉ AU DÉMARCHAGE n'est pas consigné non
 *  plus : l'appel est signalé, pour qu'on comprenne pourquoi il a eu lieu
 *  (règle 4).
 *
 *  UNE CONNEXION EN PANNE NE BLOQUE RIEN : le refus dit ce qui se passe, et
 *  l'écran garde la date du dernier appel importé.
 *
 *  Interrupteur `CONNEXION_FLUNTER` (règle 40). Clé `FLUNTER_CLE_API`, posée
 *  au coffre (FLUNTER-CLE-API) ; absente, « non configuré ».
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { blocagesDeDemarchage } from "@/lib/services/reservations";
import { cleTelephone } from "@/lib/dedoublonnage";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { secretDeLEnvironnement } from "@/lib/finance/source";
import { lireAppels, telephonesDuContact, utilisateurFlunter, type AppelFlunter, type LecteurFlunter } from "@/lib/flunter/appels";
import { creerActivite } from "@/lib/services/activites";
import { echec, echecDroit, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";

/** Ce qu'une personne voit avant d'importer : configuré ou non, et où elle en est. */
export type EtatFlunter = { configure: boolean; dernierAppelImporteLe: Date | null };

export type BilanFlunter = {
  consignes: number;
  dejaConnus: number;
  /** Les appels non consignés, chacun avec sa raison. */
  ecartes: { repere: string; motif: string }[];
  /**
   * Lot 14 : les appels CONSIGNÉS sur un contact qu'un collègue suivait, ou
   * chez un client. L'appel a eu lieu, il s'écrit ; mais il le dit, pour que
   * le double appel se règle entre les deux personnes plutôt qu'au téléphone.
   */
  signales: { repere: string; motif: string }[];
};

/** Statuts Flunter d'un appel encore en cours : 0 créé, 1 lancé, 2 sonne. */
const EN_COURS = new Set([0, 1, 2]);
/** Statuts où personne n'a décroché : 4 sans réponse, 5 occupé, 6 annulé, 8 échec. */
const SANS_REPONSE = new Set([4, 5, 6, 8]);

const schemaImport = z.object({
  jours: z.coerce.number().int().min(1).max(90).default(7),
});

export const SOURCE_FLUNTER = "FLUNTER_APPEL" as const;
const cleAppel = (uuid: string) => `flunter:${uuid}`;

export async function lireEtatFlunter(contexte: Contexte): Promise<ResultatService<EtatFlunter>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return echecDroit("Connectez-vous pour importer vos appels.");
  const dernier = await db.activite.findFirst({
    where: { sourceExterne: SOURCE_FLUNTER, auteurId: contexte.utilisateurId },
    orderBy: { dateActivite: "desc" },
    select: { dateActivite: true },
  });
  return reussite({ configure: secretDeLEnvironnement("FLUNTER_CLE_API") !== null, dernierAppelImporteLe: dernier?.dateActivite ?? null });
}

type ContactAppele = { id: string; compteId: string | null; optOut: boolean; nom: string };

/** Les contacts actifs, par email et par numéro — un numéro partagé n'est pas une clé. */
async function annuaire() {
  const contacts = await db.contact.findMany({
    where: { ...ACTIF },
    select: { id: true, compteId: true, optOut: true, prenom: true, nom: true, email: true, emailPerso: true, telephone: true, mobile: true, mobilePerso: true },
  });
  const parEmail = new Map<string, ContactAppele>();
  const parNumero = new Map<string, ContactAppele | "PLUSIEURS">();
  for (const c of contacts) {
    const fiche = { id: c.id, compteId: c.compteId, optOut: c.optOut, nom: `${c.prenom} ${c.nom}`.trim() };
    for (const adresse of [c.email, c.emailPerso]) if (adresse) parEmail.set(adresse.toLowerCase(), fiche);
    for (const numero of new Set([c.telephone, c.mobile, c.mobilePerso].map(cleTelephone).filter(Boolean) as string[])) {
      const deja = parNumero.get(numero);
      parNumero.set(numero, deja && deja !== "PLUSIEURS" && deja.id !== fiche.id ? "PLUSIEURS" : fiche);
    }
  }
  return { parEmail, parNumero };
}

function duree(secondes: number): string {
  const minutes = Math.floor(secondes / 60);
  return minutes > 0 ? `${minutes} min ${String(secondes % 60).padStart(2, "0")} s` : `${secondes} s`;
}

/** L'issue que le CRM peut affirmer — rien de plus : un décroché n'a pas d'issue supposée. */
function issueDe(appel: AppelFlunter): "REPONDEUR" | "NRP" | null {
  if (appel.messagerie) return "REPONDEUR";
  if (SANS_REPONSE.has(appel.statut)) return "NRP";
  return null;
}

export async function importerAppelsFlunter(
  entree: unknown,
  contexte: Contexte,
  options: { lire?: LecteurFlunter; maintenant?: Date } = {},
): Promise<ResultatService<BilanFlunter>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  const analyse = schemaImport.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  if (!contexte.utilisateurId) return echecDroit("Connectez-vous pour importer vos appels.");
  const refus = exigerDroit(contexte, "creer", "ACTIVITE");
  if (refus) return refus;

  const cle = secretDeLEnvironnement("FLUNTER_CLE_API");
  if (!cle) return echec("Flunter n'est pas configuré : la clé FLUNTER-CLE-API n'est pas au coffre.");

  const moi = await db.utilisateur.findUnique({ where: { id: contexte.utilisateurId }, select: { email: true } });
  if (!moi?.email) return echec("Votre fiche n'a pas d'adresse : impossible de retrouver vos appels dans Flunter.");

  const lire = options.lire ?? (fetch as unknown as LecteurFlunter);
  const maintenant = options.maintenant ?? new Date();
  const du = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() - (analyse.data.jours - 1));

  const uuid = await utilisateurFlunter(lire, cle, moi.email);
  if (!uuid.succes) return echec(uuid.message);
  if (!uuid.donnees) return echec(`Aucun compte Flunter à l'adresse ${moi.email} : vos appels ne peuvent pas être retrouvés.`);

  const lus = await lireAppels(lire, cle, uuid.donnees, du, maintenant);
  if (!lus.succes) return echec(lus.message);

  const bilan: BilanFlunter = { consignes: 0, dejaConnus: 0, ecartes: [], signales: [] };
  if (lus.donnees.illisibles > 0) {
    bilan.ecartes.push({ repere: `${lus.donnees.illisibles} appel(s)`, motif: "Réponse de Flunter incomplète (identifiant ou date absents)." });
  }
  const sortants = lus.donnees.appels.filter((appel) => !appel.entrant);
  const connus = new Set(
    (
      await db.activite.findMany({
        where: { sourceExterneId: { in: sortants.map((a) => cleAppel(a.uuid)) } },
        select: { sourceExterneId: true },
      })
    ).map((a) => a.sourceExterneId),
  );
  const { parEmail, parNumero } = await annuaire();
  const aConsigner: { appel: AppelFlunter; repere: string; contact: ContactAppele }[] = [];

  for (const appel of sortants) {
    const repere = `${appel.contactNom ?? appel.numero ?? "Appel"} — ${appel.le.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}`;
    if (connus.has(cleAppel(appel.uuid))) {
      bilan.dejaConnus += 1;
      continue;
    }
    if (EN_COURS.has(appel.statut)) {
      bilan.ecartes.push({ repere, motif: "Appel pas encore terminé dans Flunter : il sera repris au prochain import." });
      continue;
    }

    let contact: ContactAppele | "PLUSIEURS" | null = appel.contactEmail ? (parEmail.get(appel.contactEmail.toLowerCase()) ?? null) : null;
    if (!contact) {
      const numeros = appel.numero
        ? [appel.numero]
        : appel.contactUuid
          ? await telephonesDuContact(lire, cle, appel.contactUuid)
          : [];
      for (const numero of numeros) {
        const cleNumero = cleTelephone(numero);
        const trouve = cleNumero ? parNumero.get(cleNumero) : undefined;
        if (trouve) {
          contact = trouve;
          break;
        }
      }
    }
    if (contact === "PLUSIEURS") {
      bilan.ecartes.push({ repere, motif: "Ce numéro appartient à plusieurs contacts du CRM : à consigner à la main sur le bon." });
      continue;
    }
    if (!contact) {
      bilan.ecartes.push({ repere, motif: "Contact inconnu du CRM (ni son email ni le numéro appelé)." });
      continue;
    }
    if (contact.optOut) {
      bilan.ecartes.push({ repere, motif: `${contact.nom} est opposé(e) au démarchage : l'appel n'est pas consigné, à vérifier.` });
      continue;
    }
    aConsigner.push({ appel, repere, contact });
  }

  // Lot 14 : qui suivait ces contacts AVANT ces appels — lu une fois, avant
  // d'écrire, sinon l'appel répondu se serait déjà réservé à soi.
  const blocages = await blocagesDeDemarchage(
    [...new Set(aConsigner.map((a) => a.contact.id))],
    contexte,
    maintenant,
  );

  for (const { appel, repere, contact } of aConsigner) {
    const resultat = await creerActivite(
      {
        type: "APPEL",
        sens: "SORTANT",
        sujet: `Appel Flunter (${duree(appel.dureeSecondes)})`,
        dateActivite: appel.le.toISOString(),
        contactId: contact.id,
        compteId: contact.compteId,
        issueAppel: issueDe(appel),
      },
      contexte,
      { source: SOURCE_FLUNTER, sourceId: cleAppel(appel.uuid) },
    );
    if (resultat.succes) {
      bilan.consignes += 1;
      const blocage = blocages.get(contact.id);
      if (blocage) bilan.signales.push({ repere, motif: `${blocage.libelle} : consigné, à voir avec la personne qui le suit.` });
    } else bilan.ecartes.push({ repere, motif: resultat.message });
  }

  return reussite(bilan);
}
