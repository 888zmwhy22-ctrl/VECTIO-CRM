/**
 * =============================================================================
 *  Service — Le résultat d'un appel (mode appel, lot 10c)
 * =============================================================================
 *  UN APPEL, UNE TRANSACTION. Chaque résultat consigne l'appel — c'est la
 *  promesse de l'écran : « L'appel est noté automatiquement » — puis fait la
 *  chose de plus qu'il annonce :
 *
 *    · Répondeur, Ne répond pas → le contact passe en NRP ;
 *    · Pas intéressé            → il passe en « Pas intéressé » ;
 *    · Rappeler le…             → une relance datée, qui remonte dans « Ma
 *                                 journée » ce jour-là ;
 *    · RDV pris                 → un rendez-vous à venir : le service des
 *                                 échanges le compte en P+ maintenant, puis en
 *                                 RDV une fois réalisé (règle 33) ;
 *    · Besoin détecté           → un besoin ouvert, en trois champs.
 *
 *  Tout part dans UNE transaction : à la première panne, un appel « RDV pris »
 *  sans rendez-vous serait le pire défaut possible — l'écran aurait dit oui.
 *
 *  CE SERVICE NE RECOPIE AUCUNE RÈGLE. L'appel et le rendez-vous passent par
 *  `preparerCreationActivite` (la marche de l'entonnoir, la nature prospect ou
 *  client, les droits sur le compte), le besoin par `preparerCreationBesoin`
 *  (la société porteuse), la relance par `preparerCreationTache`. Toutes les
 *  vérifications sont faites AVANT la première écriture.
 * =============================================================================
 */

import { format } from "date-fns";
import { db } from "@/lib/db";
import { SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import { ISSUES_APPEL } from "@/lib/referentiels";
import { signalerActivite } from "@/lib/signaux-activite";
import { nomComplet } from "@/lib/utils";
import { schemaResultatAppel } from "@/lib/validations";
import { preparerCreationActivite } from "@/lib/services/activites";
import { preparerCreationBesoin } from "@/lib/services/besoins";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { journaliserModification, type ClientTransaction } from "@/lib/services/journal";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { preparerCreationTache } from "@/lib/services/taches";

/**
 * Une date au format des formulaires (« AAAA-MM-JJTHH:mm »), en heure locale.
 *
 * PAS UN `Date` : les schémas des échanges, besoins et tâches lisent leurs
 * dates comme des TEXTES, et refusent un objet `Date` avec un message qui
 * n'envoie chercher nulle part (pièges connus).
 */
function enTexte(date: Date): string {
  return format(date, "yyyy-MM-dd'T'HH:mm");
}

export type ResultatAppelEnregistre = {
  appelId: string;
  issue: string;
  rendezVousId: string | null;
  besoinId: string | null;
  relanceId: string | null;
};

export async function enregistrerResultatAppel(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<ResultatAppelEnregistre>> {
  const analyse = schemaResultatAppel.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const donnees = analyse.data;

  const contact = await db.contact.findUnique({
    where: { id: donnees.contactId },
    select: { id: true, prenom: true, nom: true, compteId: true, archiveLe: true, optOut: true, proprietaireId: true, ...SOCIETES_DU_CONTACT },
  });
  if (!contact || contact.archiveLe) return echecIntrouvable("Ce contact n'existe plus.");
  // Règle 4 : un opposé au démarchage ne s'appelle pas, même par erreur
  // depuis une adresse recopiée.
  if (contact.optOut) return echec("Ce contact s'est opposé au démarchage : on ne l'appelle plus.");

  // Le résultat change son statut, et parfois son information : il faut le
  // droit d'écrire sur sa fiche, comme pour le menu de statut d'une liste.
  const refusFiche = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", contact);
  if (refusFiche) return refusFiche;

  // Le schéma a déjà vérifié que l'issue existe : la recherche ne peut pas échouer.
  const issue = ISSUES_APPEL.find((entree) => entree.valeur === donnees.issue)!;
  const nom = nomComplet(contact.prenom, contact.nom);

  // ---------------------------------------------------------------------------
  //  Tout ce qui sera écrit est préparé — donc vérifié — avant d'écrire.
  // ---------------------------------------------------------------------------
  const appel = await preparerCreationActivite(
    {
      type: "APPEL",
      sens: "SORTANT",
      sujet: `Appel — ${issue.libelle.replace("…", "")}`,
      dateActivite: enTexte(maintenant),
      // La note rapide du mode appel (09/12/2026).
      ...(donnees.note ? { compteRendu: donnees.note } : {}),
      contactId: contact.id,
      compteId: contact.compteId,
      issueAppel: issue.valeur,
    },
    contexte,
    undefined,
    maintenant,
  );
  if (!appel.succes) return appel;

  let rendezVous: Awaited<ReturnType<typeof preparerCreationActivite>> | null = null;
  if (donnees.issue === "RDV_PRIS" && donnees.rdvLe) {
    // Un rendez-vous PRIS est à venir. Daté dans le passé, il serait
    // « réalisé », ce qui exige un compte rendu : ce n'est pas ce geste-là.
    if (donnees.rdvLe <= maintenant) {
      return echec("Le rendez-vous doit être à venir. Pour un rendez-vous qui a déjà eu lieu, consignez-le depuis la fiche du contact.");
    }
    rendezVous = await preparerCreationActivite(
      {
        type: "RDV",
        sens: "SORTANT",
        sujet: `Rendez-vous avec ${nom}`,
        dateActivite: enTexte(donnees.rdvLe),
        contactId: contact.id,
        compteId: contact.compteId,
        lieu: donnees.lieu ?? "",
      },
      contexte,
      undefined,
      // LA MÊME HEURE que la vérification ci-dessus : avec l'horloge réelle,
      // un rendez-vous « à venir » pour cette fonction pouvait être déjà
      // « réalisé » pour celle-là (défaut trouvé le 17/11/2026 à 10 h).
      maintenant,
    );
    if (!rendezVous.succes) return rendezVous;
  }

  let besoin: Awaited<ReturnType<typeof preparerCreationBesoin>> | null = null;
  if (donnees.issue === "BESOIN") {
    if (!contact.compteId) {
      return echec("Ce contact n'est rattaché à aucune entreprise : rattachez-le d'abord, un besoin appartient à un compte.");
    }
    besoin = await preparerCreationBesoin(
      {
        titre: donnees.besoinTitre,
        compteId: contact.compteId,
        contactId: contact.id,
        // Le TJM CIBLE est le budget annoncé par le client : un plafond.
        tjmMax: donnees.besoinTjm ?? "",
        dateDebut: donnees.besoinDebut ? format(donnees.besoinDebut, "yyyy-MM-dd") : "",
      },
      contexte,
    );
    if (!besoin.succes) return besoin;
  }

  let relance: Awaited<ReturnType<typeof preparerCreationTache>> | null = null;
  // 09/12/2026 : une date de relance vaut pour tout résultat, sauf « Pas
  // intéressé » — on ne relance pas qui a dit non.
  if (donnees.rappelLe && donnees.issue !== "PAS_INTERESSE") {
    if (donnees.rappelLe <= maintenant) return echec("La date de rappel doit être à venir.");
    relance = await preparerCreationTache(
      {
        titre: `Rappeler ${nom}`,
        echeanceLe: enTexte(donnees.rappelLe),
        contactId: contact.id,
        compteId: contact.compteId ?? "",
      },
      contexte,
      maintenant,
    );
    if (!relance.succes) return relance;
  }

  // ---------------------------------------------------------------------------
  //  Une transaction pour tout
  // ---------------------------------------------------------------------------
  const resultat = await db.$transaction(async (transaction: ClientTransaction) => {
    const appelCree = await appel.donnees(transaction);
    const rdvCree = rendezVous?.succes ? await rendezVous.donnees(transaction) : null;
    const besoinCree = besoin?.succes ? await besoin.donnees(transaction) : null;
    const relanceCreee = relance?.succes ? await relance.donnees(transaction) : null;

    // Le statut que pose l'issue, et l'information modifiée pendant l'appel.
    // La fiche est relue APRÈS l'appel, qui a pu la faire avancer : c'est elle
    // que le journal compare (règle 9).
    const actuel = await transaction.contact.findUniqueOrThrow({ where: { id: contact.id } });
    const information = donnees.information === undefined ? actuel.notes : donnees.information.trim() || null;
    const modifications = {
      ...(issue.statutContact !== actuel.statut ? { statut: issue.statutContact } : {}),
      ...(information !== actuel.notes ? { notes: information } : {}),
    };
    if (Object.keys(modifications).length > 0) {
      const modifie = await transaction.contact.update({ where: { id: contact.id }, data: modifications });
      await journaliserModification(transaction, "CONTACT", contact.id, actuel, modifie, contexte);
    }

    return {
      appelId: appelCree.id,
      issue: issue.valeur,
      rendezVousId: rdvCree?.id ?? null,
      besoinId: besoinCree?.id ?? null,
      relanceId: relanceCreee?.id ?? null,
    };
  });

  // Après le commit, jamais dedans (règle 30) : un cold call, un P+ ou un
  // besoin changent les indicateurs du tableau de bord.
  signalerActivite();
  return reussite(resultat);
}
