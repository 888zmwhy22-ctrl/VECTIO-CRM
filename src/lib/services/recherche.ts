/**
 * =============================================================================
 *  Service — Recherche universelle et contexte de la bulle d'actions (lot 10c)
 * =============================================================================
 *  LA RECHERCHE N'A AUCUN FILTRE À ELLE. Elle rappelle les listes de chaque
 *  objet — comptes, contacts, besoins, missions, candidats — avec leur
 *  recherche et leur périmètre : ce que ⌘K trouve est exactement ce que
 *  chaque liste aurait montré. Une recherche qui aurait son propre `where`
 *  finirait par ouvrir ce que les listes ferment (règle 17), et c'est le
 *  genre d'écart que personne ne remarque, puisqu'on ne s'étonne pas de
 *  trouver.
 *
 *  SEULEMENT CE QUE L'HABILITATION OUVRE : pas de candidats sans « voir le
 *  recrutement », ni de besoins et de missions sans « voir le placement ».
 *  C'est la même règle que le menu, mais décidée ici (règle 15).
 *
 *  Le contexte de la bulle répond à une question plus simple : sur quelle
 *  fiche suis-je, et de quel compte relève-t-elle ? Il ne rend rien d'une
 *  fiche qu'on ne voit pas — une adresse tapée ne prête aucun nom.
 * =============================================================================
 */

import { aUnVariableAVoir } from "@/lib/services/variables";
import { z } from "zod";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { PORTEE_GROUPE } from "@/lib/entite";
import { compteVisible, filtreBesoins, filtreContacts } from "@/lib/perimetre";
import { nomComplet, normaliser } from "@/lib/utils";
import { lireChallengesVisibles } from "@/lib/services/challenges";
import { echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission } from "@/lib/services/droits";
import { listerBesoins } from "@/lib/services/besoins";
import { listerCandidats } from "@/lib/services/candidats";
import { listerComptes } from "@/lib/services/comptes";
import { listerContacts } from "@/lib/services/contacts";
import { listerMissions } from "@/lib/services/missions";
import { perimetreDe } from "@/lib/services/perimetre";
import { destinationsVisibles, HORS_MENU_COURT } from "@/lib/plan-du-site";
import { fonctionsActives } from "@/lib/interrupteurs";

/** Résultats par type : au-delà, on ouvre la liste de l'objet. */
const PAR_TYPE = 5;

export const schemaRecherche = z.object({
  q: z.string().trim().min(2, "Tapez au moins deux caractères.").max(100, "100 caractères maximum."),
});

export type ResultatRecherche = {
  type: "PAGE" | "COMPTE" | "CONTACT" | "BESOIN" | "MISSION" | "CANDIDAT" | "CHALLENGE";
  id: string;
  titre: string;
  detail: string | null;
  href: string;
};

export async function rechercherPartout(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ q: string; resultats: ResultatRecherche[]; ailleurs: { id: string; phrase: string }[] }>> {
  const analyse = schemaRecherche.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const q = analyse.data.q;

  const prospection = aLaPermission(contexte, "PROSPECTION_VOIR");
  const placement = aLaPermission(contexte, "PLACEMENT_VOIR");
  const recrutement = aLaPermission(contexte, "RECRUTEMENT_VOIR");

  const [comptes, contacts, besoins, missions, candidats, challenges] = await Promise.all([
    prospection ? listerComptes({ recherche: q, parPage: PAR_TYPE }, contexte) : null,
    prospection ? listerContacts({ recherche: q, parPage: PAR_TYPE }, contexte) : null,
    placement ? listerBesoins({ portee: PORTEE_GROUPE, recherche: q }, contexte) : null,
    placement ? listerMissions({ portee: PORTEE_GROUPE, recherche: q }, contexte) : null,
    recrutement ? listerCandidats({ recherche: q, parPage: PAR_TYPE }, contexte) : null,
    // Lot 10g : pas d'entrée de menu (règle 34) — déjà cloisonné par
    // `lireChallengesVisibles`, qui ne rend que ce que cette personne peut
    // voir (privé réservé à qui gère les challenges, public à ses participants).
    lireChallengesVisibles(contexte),
  ]);
  const challengesTrouves = challenges.filter((c) => normaliser(c.nom).includes(normaliser(q)));

  // LOT 10h — « ALLER À… » : les pages, par leur nom. Le menu a été raccourci
  // (règle 34) ; ce qui l'a quitté se retrouve ici, filtré par les MÊMES
  // conditions que le menu, les onglets et les tuiles (`plan-du-site.ts`).
  const terme = normaliser(q);
  const pages = destinationsVisibles({
    permissions: contexte.habilitation.permissions,
    participeAUnChallengePublic: challenges.some((c) => c.visibilite === "PUBLIC"),
    aUnVariable: await aUnVariableAVoir(contexte),
    fonctionsActives: fonctionsActives(),
  }).filter((page) => normaliser(`${page.libelle} ${page.motsCles}`).includes(terme));
  // Lot S1 : ⌘K est la porte des pages sorties du menu — elles passent
  // devant, sans quoi la coupe à PAR_TYPE les cache.
  const sortie = (href: string) => (HORS_MENU_COURT.includes(href) ? 0 : 1);
  pages.sort((a, b) => sortie(a.href) - sortie(b.href));

  const resultats: ResultatRecherche[] = [
    ...pages.slice(0, PAR_TYPE).map((page) => ({
      type: "PAGE" as const,
      id: page.href,
      titre: page.libelle,
      detail: null,
      href: page.href,
    })),
    ...(comptes?.lignes ?? []).map((c) => ({
      type: "COMPTE" as const,
      id: c.id,
      titre: c.nom,
      // 18/12/2026 : ⌘K trouve ce que les listes montrent, grisés compris — et
      // dit alors qui suit la fiche, dont on n'ouvrira que le résumé.
      detail: [c.secteur, c.ville, c.grise ? `Suivi par ${c.suiviPar ?? "—"}` : null].filter(Boolean).join(" · ") || null,
      href: `/comptes/${c.id}`,
    })),
    ...(contacts?.lignes ?? []).map((c) => ({
      type: "CONTACT" as const,
      id: c.id,
      titre: nomComplet(c.prenom, c.nom),
      detail: [c.intitulePoste, c.compte?.nom, c.grise ? `Suivi par ${c.suiviPar ?? "—"}` : null].filter(Boolean).join(" · ") || null,
      href: `/contacts/${c.id}`,
    })),
    ...(besoins ?? []).slice(0, PAR_TYPE).map((b) => ({
      type: "BESOIN" as const,
      id: b.id,
      titre: b.titre,
      detail: b.compte?.nom ?? null,
      href: `/besoins/${b.id}`,
    })),
    ...(missions ?? []).slice(0, PAR_TYPE).map((m) => ({
      type: "MISSION" as const,
      id: m.id,
      titre: `${nomComplet(m.candidat.prenom, m.candidat.nom)} · ${m.compte.nom}`,
      detail: m.besoin?.titre ?? null,
      href: `/missions/${m.id}`,
    })),
    ...(candidats?.lignes ?? []).map((c) => ({
      type: "CANDIDAT" as const,
      id: c.id,
      titre: nomComplet(c.prenom, c.nom),
      detail: c.titre ?? null,
      href: `/candidats/${c.id}`,
    })),
    ...challengesTrouves.slice(0, PAR_TYPE).map((c) => ({
      type: "CHALLENGE" as const,
      id: c.id,
      titre: c.nom,
      detail: c.clos ? "Terminé" : null,
      href: `/challenges/${c.id}`,
    })),
  ];

  return reussite({
    q,
    resultats,
    // Un compte d'une autre société se nomme, réduit à ce qu'on peut en dire
    // (règle 32) : chez qui, suivi par qui.
    ailleurs: (comptes?.ailleurs ?? []).map((c) => ({ id: c.id, phrase: `${c.nom} — ${c.phrase}` })),
  });
}

/**
 * Sur quelle fiche est-on, et de quel compte relève-t-elle ? La bulle s'en
 * sert pour pré-remplir ses actions (« Sur Méridien Tech Services »).
 *
 * Rend `null` pour une fiche qu'on ne voit pas : l'adresse ne prête ni nom
 * ni rattachement.
 */
export async function lireContexteBulle(
  fiche: { type: "COMPTE" | "CONTACT" | "BESOIN"; id: string },
  contexte: Contexte,
) {
  const perimetre = await perimetreDe(contexte);

  if (fiche.type === "COMPTE") {
    const compte = await db.compte.findUnique({
      where: { id: fiche.id },
      select: { id: true, nom: true, entite: true, proprietaireId: true, archiveLe: true },
    });
    if (!compte || !compteVisible(perimetre, compte)) return null;
    return { compte: { id: compte.id, nom: compte.nom }, contact: null, besoin: null, archive: !!compte.archiveLe };
  }

  if (fiche.type === "CONTACT") {
    const contact = await db.contact.findFirst({
      where: { id: fiche.id, ...ACTIF, ...filtreContacts(perimetre) },
      select: { id: true, prenom: true, nom: true, optOut: true, compte: { select: { id: true, nom: true } } },
    });
    if (!contact) return null;
    return {
      compte: contact.compte,
      contact: { id: contact.id, nom: nomComplet(contact.prenom, contact.nom), optOut: contact.optOut },
      besoin: null,
      archive: false,
    };
  }

  const besoin = await db.besoin.findFirst({
    where: { id: fiche.id, ...ACTIF, ...filtreBesoins(perimetre) },
    select: { id: true, titre: true, compte: { select: { id: true, nom: true } } },
  });
  if (!besoin) return null;
  return { compte: besoin.compte, contact: null, besoin: { id: besoin.id, titre: besoin.titre }, archive: false };
}

export type ContexteBulle = NonNullable<Awaited<ReturnType<typeof lireContexteBulle>>>;
