/**
 * La recherche de doublons candidats ne dévoile rien hors du périmètre —
 * point I3 de l'audit du 16/11/2026.
 *
 * Avant : toute personne connectée, même sans droit sur le recrutement,
 * tapait un email et recevait le nom, la date du dernier échange, son auteur
 * et le responsable de n'importe quel candidat, en mission chez n'importe
 * quel client. Après : il faut pouvoir créer un candidat, et une fiche qu'on
 * ne voit pas ne dit que « elle existe, suivie par X » — comme le vivier.
 *
 * Le dédoublonnage, lui, reste GLOBAL (règle 17) : l'enregistrement est
 * toujours refusé, sinon on recréerait la fiche et on rappellerait la personne.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { creerActivite } from "@/lib/services/activites";
import { chercherDoublonsCandidat, creerCandidat } from "@/lib/services/candidats";
import { lireCvPourSourcing, rechercherDansLeVivier, sourcerCandidat } from "@/lib/services/sourcing";
import { pdfAvecTexte } from "../cv/fabriquer-cv";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const EMAIL = "nadia.secret@exemple.test";

/**
 * Nadia est en mission, suivie par Camille. Un autre Business Manager, hors
 * de la pyramide de Camille, ne voit pas son dossier.
 */
async function situation() {
  const porteur = await creerUtilisateur("MANAGER", { prenom: "Camille" });
  const voisin = await creerUtilisateur("MANAGER", { prenom: "Marc" });
  const compte = await creerCompte(`Client confidentiel ${porteur.id}`);
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  const nadia = await creerCandidatEnBase({
    prenom: "Nadia",
    nom: "Confidentielle",
    email: EMAIL,
    telephone: "06 11 22 33 44",
    proprietaireId: porteur.id,
    statut: "CONSULTANT",
  });
  const mission = await creerMissionEnBase({
    candidatId: nadia.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    statut: "EN_COURS",
  });
  attendreReussite(
    await creerActivite(
      { type: "APPEL", sujet: "Point mission", candidatId: nadia.id, dateActivite: "2026-11-02" },
      contexteDUn(porteur),
    ),
  );
  return { porteur, voisin, nadia, mission };
}

/** Rien de ce qui identifie Nadia ne doit traverser la réponse. */
function neDevoileRien(reponse: unknown, nadia: { id: string }) {
  const texte = JSON.stringify(reponse);
  for (const secret of ["Nadia", "Confidentielle", EMAIL, nadia.id, "Point mission", "02/11/2026", "2026-11-02"]) {
    expect(texte, secret).not.toContain(secret);
  }
}

describe("I3 — un doublon hors périmètre dit qu'il existe, et qui le suit", () => {
  it("la recherche pendant la saisie : ni nom, ni lien, ni date", async () => {
    const { voisin, nadia } = await situation();

    const vues = attendreReussite(
      await chercherDoublonsCandidat({ email: EMAIL.toUpperCase(), prenom: "Nadia", nom: "Confidentielle" }, contexteDUn(voisin)),
    );
    expect(vues).toEqual([{ visible: false, motifs: ["EMAIL", "NOM"], bloquant: true, responsable: "Camille Martin" }]);
    neDevoileRien(vues, nadia);
  });

  it("l'enregistrement est refusé quand même, et le refus ne nomme que qui la suit", async () => {
    const { voisin, nadia } = await situation();

    const refus = attendreEchec(
      await creerCandidat({ prenom: "N.", nom: "C.", telephone: "+33 6 11 22 33 44" }, contexteDUn(voisin)),
    );
    expect(refus.message).toContain("existe déjà");
    expect(refus.message).toContain("suivie par Camille Martin");
    neDevoileRien(refus, nadia);

    const refusSourcing = attendreEchec(
      await sourcerCandidat(
        { issue: "ECHANGE", candidat: { prenom: "N.", nom: "C.", email: EMAIL, source: "LINKEDIN", entite: "mistral" } },
        null,
        contexteDUn(voisin),
      ),
    );
    expect(refusSourcing.message).toContain("suivie par Camille Martin");
    neDevoileRien(refusSourcing, nadia);
  });

  it("le sourcing éclair : la recherche et la lecture d'un CV disent la même chose", async () => {
    const { voisin, nadia } = await situation();

    const parEmail = attendreReussite(await rechercherDansLeVivier({ saisie: EMAIL }, contexteDUn(voisin)));
    expect(parEmail.candidats).toEqual([{ visible: false, suiviPar: "Camille Martin", motifs: ["même email"] }]);
    neDevoileRien(parEmail, nadia);

    const parNom = attendreReussite(await rechercherDansLeVivier({ saisie: "nadia confidentielle" }, contexteDUn(voisin)));
    neDevoileRien(parNom, nadia);

    const contenu = pdfAvecTexte(["Nadia Confidentielle", "Développeuse Java", EMAIL, "06 11 22 33 44"]);
    const lecture = attendreReussite(
      await lireCvPourSourcing({ nom: "CV_Nadia.pdf", tailleOctets: contenu.byteLength, contenu }, contexteDUn(voisin)),
    );
    // Le CV porte lui-même le nom de Nadia : seul compte ce que la BASE ajoute.
    expect(lecture.connu).toEqual({ visible: false, suiviPar: "Camille Martin", motifs: ["même email", "même téléphone"] });
  });

  it("le témoin : qui suit le dossier voit tout, et le vivier disponible reste commun", async () => {
    const { porteur, voisin, mission } = await situation();
    const [vue] = attendreReussite(await chercherDoublonsCandidat({ email: EMAIL }, contexteDUn(porteur)));
    expect(vue.visible && vue.prenom).toBe("Nadia");
    expect(vue.visible && vue.dernierEchange?.par).toBe("Camille Martin");

    // Mission terminée : Nadia revient au vivier commun, le voisin la voit.
    await db.mission.update({ where: { id: mission.id }, data: { statut: "TERMINEE" } });
    const [commune] = attendreReussite(
      await chercherDoublonsCandidat({ telephone: "06 11 22 33 44" }, contexteDUn(voisin)),
    );
    expect(commune.visible && commune.prenom).toBe("Nadia");
  });

  it("sans le droit de créer un candidat, on ne pose pas la question", async () => {
    const { voisin } = await situation();
    const refus = attendreEchec(
      await chercherDoublonsCandidat({ email: EMAIL }, contexteDUn(voisin, { habilitation: { ...contexteDUn(voisin).habilitation, permissions: new Set() } })),
    );
    expect(refus.code).toBe("DROIT");
  });
});
