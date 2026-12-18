/**
 * =============================================================================
 *  Éditer un challenge EN COURS (18/12/2026)
 * =============================================================================
 *  Ce qu'on éprouve, dans les deux sens :
 *    - le formulaire de modification reçoit les valeurs actuelles ;
 *    - ajouter un Business Manager le fait entrer au classement, compté sur
 *      TOUTE la fenêtre (y compris avant son ajout) ; en retirer un le fait
 *      sortir — le classement se calcule en direct (règles 20 et 21) ;
 *    - la modification est journalisée, participants compris (règle 9) ;
 *    - un challenge CLÔTURÉ ne se modifie pas : rien à pré-remplir, et le
 *      service refuse ; rien en « voir comme » ni sans GERER_CHALLENGES.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { decrireChamp, formaterValeurJournal } from "@/lib/journal";
import * as challenges from "@/lib/services/challenges";
import { lireTraces } from "@/lib/services/depart-utilisateur";
import { attendreEchec, attendreReussite, contexteDe, contexteDUn, creerUtilisateur } from "../outils";

const MAINTENANT = new Date("2026-11-15T12:00:00");
const jour = (texte: string) => new Date(`${texte}T00:00:00`);

const BASE = {
  nom: "Rush de novembre",
  visibilite: "PUBLIC",
  recompense: "Dîner",
  mode: "INDIVIDUEL",
  periodeType: "ENTRE_DEUX_DATES",
  bareme: [{ indicateur: "P_PLUS", points: 2, prospectsSeulement: false }],
};

async function unChallengeEnCours(periode = { debut: "2026-11-01", fin: "2026-11-30" }) {
  const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
  const f = contexteDe(fondateur.id);
  const camille = await creerUtilisateur("MANAGER", { prenom: "Camille" });
  const nora = await creerUtilisateur("MANAGER", { prenom: "Nora" });
  // Nora a pris un RDV le 5 : AVANT d'être ajoutée au challenge.
  await db.activite.create({
    data: {
      type: "RDV",
      sujet: "RDV",
      etapeBusiness: "P_PLUS",
      rendezVousPrisLe: jour("2026-11-05"),
      natureCompte: "CLIENT",
      auteurId: nora.id,
    },
  });
  const { id } = attendreReussite(
    await challenges.creerChallenge(
      { ...BASE, periodeDebut: periode.debut, periodeFin: periode.fin, utilisateurIds: [camille.id] },
      f,
    ),
  );
  return { id, f, fondateur, camille, nora, periode };
}

const classement = async (id: string, contexte: ReturnType<typeof contexteDe>) =>
  attendreReussite(await challenges.lireClassementChallenge(id, contexte, MAINTENANT)).classement;

describe("modifier un challenge en cours", () => {
  it("le formulaire reçoit les valeurs actuelles", async () => {
    const c = await unChallengeEnCours();
    const lu = await challenges.lireChallengePourModification(c.id, c.f);
    expect(lu).toMatchObject({
      nom: "Rush de novembre",
      visibilite: "PUBLIC",
      recompense: "Dîner",
      mode: "INDIVIDUEL",
      periodeType: "ENTRE_DEUX_DATES",
      periodeDebut: "2026-11-01",
      periodeFin: "2026-11-30",
      utilisateurIds: [c.camille.id],
      bareme: [{ indicateur: "P_PLUS", points: 2, prospectsSeulement: false }],
    });
    // Sans GERER_CHALLENGES : rien à modifier.
    expect(await challenges.lireChallengePourModification(c.id, contexteDUn(c.camille))).toBeNull();
  });

  it("ajouter un BM le fait entrer au classement, compté sur toute la fenêtre ; en retirer un le fait sortir", async () => {
    const c = await unChallengeEnCours();
    expect((await classement(c.id, c.f)).map((l) => l.cibleId)).toEqual([c.camille.id]);

    attendreReussite(
      await challenges.modifierChallenge(
        c.id,
        { ...BASE, periodeDebut: "2026-11-01", periodeFin: "2026-11-30", utilisateurIds: [c.camille.id, c.nora.id] },
        c.f,
      ),
    );
    const apresAjout = await classement(c.id, c.f);
    // Son P+ du 5, pris avant l'ajout, compte : 2 points.
    expect(apresAjout.find((l) => l.cibleId === c.nora.id)?.valeur).toBe(2);
    expect(apresAjout.find((l) => l.cibleId === c.nora.id)?.rang).toBe(1);

    attendreReussite(
      await challenges.modifierChallenge(
        c.id,
        { ...BASE, periodeDebut: "2026-11-01", periodeFin: "2026-11-30", utilisateurIds: [c.nora.id] },
        c.f,
      ),
    );
    expect((await classement(c.id, c.f)).map((l) => l.cibleId)).toEqual([c.nora.id]);
  });

  it("la modification est journalisée, participants compris, et se lit en noms", async () => {
    const c = await unChallengeEnCours();
    attendreReussite(
      await challenges.modifierChallenge(
        c.id,
        { ...BASE, periodeDebut: "2026-11-01", periodeFin: "2026-11-30", utilisateurIds: [c.camille.id, c.nora.id] },
        c.f,
      ),
    );
    const ligne = await db.journalModification.findFirst({
      where: { objet: "CHALLENGE", objetId: c.id, champ: "participants", action: "MODIFICATION", ancienneValeur: c.camille.id },
      orderBy: { creeLe: "desc" },
    });
    expect(ligne?.nouvelleValeur?.split(", ").sort()).toEqual([c.camille.id, c.nora.id].sort());
    expect(ligne?.auteurId).toBe(c.fondateur.id);

    // Affichée en noms, comme un lien seul.
    const noms = new Map([
      [c.camille.id, "Camille Test"],
      [c.nora.id, "Nora Test"],
    ]);
    const lu = formaterValeurJournal(decrireChamp("CHALLENGE", "participants"), ligne?.nouvelleValeur ?? null, noms);
    expect(lu.split(", ").sort()).toEqual(["Camille Test", "Nora Test"]);

    // Une personne citée dans cette liste a une trace (règle 31) : on ne la
    // supprime pas comme une invitation faite par erreur.
    attendreReussite(
      await challenges.modifierChallenge(
        c.id,
        { ...BASE, periodeDebut: "2026-11-01", periodeFin: "2026-11-30", utilisateurIds: [c.camille.id] },
        c.f,
      ),
    );
    await db.challengeParticipant.deleteMany({ where: { utilisateurId: c.nora.id } });
    await db.activite.deleteMany({ where: { auteurId: c.nora.id } });
    expect((await lireTraces(c.nora.id)).map((t) => t.libelle)).toContain("mention(s) au journal");
  });

  it("refusée sans GERER_CHALLENGES et en « voir comme » : rien ne change", async () => {
    const c = await unChallengeEnCours();
    const entree = { ...BASE, periodeDebut: "2026-11-01", periodeFin: "2026-11-30", utilisateurIds: [c.nora.id] };
    attendreEchec(await challenges.modifierChallenge(c.id, entree, contexteDUn(c.camille)));
    const observe = contexteDe(c.fondateur.id, {
      observateur: { utilisateurId: c.camille.id, prenom: "C", nom: "M", depuisLe: MAINTENANT },
    });
    attendreEchec(await challenges.modifierChallenge(c.id, entree, observe));
    expect((await db.challengeParticipant.findMany({ where: { challengeId: c.id } })).map((p) => p.utilisateurId)).toEqual([
      c.camille.id,
    ]);
  });

  it("un challenge CLÔTURÉ ne se modifie pas : rien à pré-remplir, et le service refuse", async () => {
    const c = await unChallengeEnCours({ debut: "2026-10-01", fin: "2026-10-31" });
    attendreReussite(await challenges.lireClassementChallenge(c.id, c.f, MAINTENANT)); // la lecture fige
    expect(await challenges.lireChallengePourModification(c.id, c.f)).toBeNull();
    const refus = attendreEchec(
      await challenges.modifierChallenge(
        c.id,
        { ...BASE, periodeDebut: "2026-10-01", periodeFin: "2026-10-31", utilisateurIds: [c.camille.id, c.nora.id] },
        c.f,
      ),
    );
    expect(refus.message).toMatch(/clôturé/);
    expect(await db.challengeParticipant.count({ where: { challengeId: c.id } })).toBe(1);
  });
});
