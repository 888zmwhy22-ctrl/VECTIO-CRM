/**
 * Les célébrations restent jusqu'au clic et passent une par une (décision de
 * Louis du 08/12/2026). Chaque règle est éprouvée dans les deux sens : ce qui
 * doit arriver arrive, ce qui ne doit pas arriver n'arrive pas.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  curseurDuFlux,
  fermer,
  fileVide,
  lireCurseurDuFlux,
  MARGE_RATTRAPAGE_MS,
  position,
  recevoir,
  teteAAfficher,
} from "@/lib/file-celebrations";

const trois = () => recevoir(recevoir(recevoir(fileVide<string>(), "a", "R+"), "b", "D+"), "c", "RT");

describe("une célébration reste jusqu'au clic", () => {
  it("rien d'autre qu'un clic ne la retire : recevoir d'autres ne touche pas la tête", () => {
    let etat = recevoir(fileVide<string>(), "a", "R+");
    for (let i = 0; i < 50; i += 1) etat = recevoir(etat, `x${i}`, "autre");
    expect(etat.file[0]?.id).toBe("a");
  });

  it("le clic la retire, et la suivante paraît aussitôt", () => {
    const apres = fermer(trois());
    expect(apres.file[0]?.id).toBe("b");
    expect(fermer(fermer(apres)).file).toHaveLength(0);
  });

  it("un clic sur la croix qui remonte au voile ne ferme qu'UNE célébration", () => {
    const apres = fermer(fermer(trois(), "a"), "a");
    expect(apres.file.map((e) => e.id)).toEqual(["b", "c"]);
    expect(position(apres)).toEqual({ rang: 2, total: 3 });
  });

  it("l'état ne porte plus aucune heure de fin", () => {
    const etat = trois();
    expect(Object.keys(etat.file[0] ?? {}).sort()).toEqual(["contenu", "id"]);
  });
});

describe("la file : dans l'ordre d'arrivée, « 1 / 3 »", () => {
  it("garde l'ordre d'arrivée", () => {
    expect(trois().file.map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("compte 1 / 3, puis 2 / 3, puis 3 / 3, et repart à zéro", () => {
    let etat = trois();
    expect(position(etat)).toEqual({ rang: 1, total: 3 });
    etat = fermer(etat);
    expect(position(etat)).toEqual({ rang: 2, total: 3 });
    etat = fermer(etat);
    expect(position(etat)).toEqual({ rang: 3, total: 3 });
    etat = fermer(etat);
    expect(position(etat)).toBeNull();
    etat = recevoir(etat, "d", "R+");
    expect(position(etat)).toBeNull();
    expect(etat.fermeesDansLaSerie).toBe(0);
  });

  it("une arrivée pendant la série allonge le total", () => {
    const etat = recevoir(fermer(trois()), "d", "R+");
    expect(position(etat)).toEqual({ rang: 2, total: 4 });
  });

  it("une célébration seule n'affiche pas de « 1 / 1 »", () => {
    expect(position(recevoir(fileVide<string>(), "a", "R+"))).toBeNull();
  });

  it("la même annonce reçue deux fois (réponse du geste PUIS flux) ne passe qu'une fois", () => {
    const une = recevoir(fileVide<string>(), "a", "R+");
    expect(recevoir(une, "a", "R+")).toBe(une);
    // … même après avoir été fermée.
    expect(recevoir(fermer(une), "a", "R+").file).toHaveLength(0);
  });
});

describe("onglet caché : la file attend", () => {
  it("rien ne s'affiche tant que la page est cachée", () => {
    expect(teteAAfficher(trois(), false, null)).toBeNull();
  });

  it("au retour, la tête s'affiche", () => {
    expect(teteAAfficher(trois(), true, null)?.id).toBe("a");
  });

  it("une carte déjà montrée reste quand l'onglet se cache", () => {
    expect(teteAAfficher(trois(), false, "a")?.id).toBe("a");
    expect(teteAAfficher(fermer(trois()), false, "a")).toBeNull();
  });
});

describe("le curseur du flux (veille, coupure)", () => {
  const maintenant = new Date("2026-12-08T10:00:00Z");

  it("rejoue depuis l'instant du repère, marge déduite", () => {
    const instant = new Date("2026-12-08T09:00:00Z");
    expect(lireCurseurDuFlux(curseurDuFlux(instant), maintenant)?.getTime()).toBe(
      instant.getTime() - MARGE_RATTRAPAGE_MS,
    );
  });

  it("refuse un repère d'une autre forme, vide ou dans le futur", () => {
    expect(lireCurseurDuFlux(null, maintenant)).toBeNull();
    expect(lireCurseurDuFlux("ckxyz123", maintenant)).toBeNull();
    expect(lireCurseurDuFlux("t:abc", maintenant)).toBeNull();
    expect(lireCurseurDuFlux("t:-5", maintenant)).toBeNull();
    expect(lireCurseurDuFlux(curseurDuFlux(new Date("2026-12-09T00:00:00Z")), maintenant)).toBeNull();
  });
});

describe("les trois cartes passent par la même file, sans minuteur ni barre", () => {
  const fichiers = ["celebrations.tsx", "celebration-geste.tsx", "annonce-rplus.tsx", "annonce-ouverture.tsx"];

  it("aucune ne se ferme d'elle-même", () => {
    for (const fichier of fichiers) {
      const code = readFileSync(`src/components/layout/${fichier}`, "utf8");
      expect(code, fichier).not.toContain("setTimeout");
      expect(code, fichier).not.toContain("annonce-duree");
    }
    expect(readFileSync("src/app/globals.css", "utf8")).not.toContain("annonce-duree");
  });

  it("le gabarit monte la file commune, plus les trois composants séparés", () => {
    const gabarit = readFileSync("src/app/layout.tsx", "utf8");
    expect(gabarit).toContain("<Celebrations");
    expect(gabarit).not.toMatch(/<AnnonceOuverture|<AnnonceRPlus|<CelebrationGeste/);
  });

  it("les cartes affichent le rang dans la série", () => {
    for (const fichier of ["celebration-geste.tsx", "annonce-rplus.tsx", "annonce-ouverture.tsx"]) {
      expect(readFileSync(`src/components/layout/${fichier}`, "utf8"), fichier).toContain("<RangFile");
    }
  });
});
