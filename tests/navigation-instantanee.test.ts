/**
 * Interface instantanée (11/12/2026) : ce qui se décide sans navigateur.
 * Dans les deux sens : la barre ne s'allume que pour une vraie navigation
 * interne ; la garde ne laisse passer qu'un envoi à la fois ; la valeur
 * anticipée est exactement celle que le serveur rendra.
 */

import { describe, expect, it } from "vitest";
import {
  GARDE_LIBRE,
  estNavigationInterne,
  fermerEnvoi,
  ouvrirEnvoi,
  valeurOptimiste,
} from "@/lib/navigation-instantanee";

const ICI = "https://crm.test/candidats?statut=TOUS";
const clic = (href: string | null, autre: Partial<Parameters<typeof estNavigationInterne>[0]> = {}) =>
  estNavigationInterne({ href, adresseCourante: ICI, bouton: 0, modificateur: false, cible: null, telechargement: false, ...autre });

describe("la barre de navigation ne s'allume que pour une navigation interne", () => {
  it("une autre page, ou les mêmes pages avec d'autres paramètres : oui", () => {
    expect(clic("https://crm.test/consultants")).toBe(true);
    expect(clic("https://crm.test/candidats?statut=EN_PROCESS")).toBe(true);
  });

  it("la même adresse, un fragment, un autre site, tel:, mailto: : non", () => {
    expect(clic(ICI)).toBe(false);
    expect(clic(`${ICI}#echanges`)).toBe(false);
    expect(clic("https://autre.test/candidats")).toBe(false);
    expect(clic("tel:+33612345678")).toBe(false);
    expect(clic("mailto:a@b.test")).toBe(false);
    expect(clic(null)).toBe(false);
  });

  it("nouvel onglet, touche, bouton du milieu, téléchargement : non", () => {
    expect(clic("https://crm.test/consultants", { cible: "_blank" })).toBe(false);
    expect(clic("https://crm.test/consultants", { modificateur: true })).toBe(false);
    expect(clic("https://crm.test/consultants", { bouton: 1 })).toBe(false);
    expect(clic("https://crm.test/exports/candidats", { telechargement: true })).toBe(false);
    expect(clic("https://crm.test/consultants", { cible: "_self" })).toBe(true);
  });
});

describe("la garde d'envoi : une écriture à la fois, la réponse à sa fiche", () => {
  it("un double clic ne fait qu'un envoi ; la réponse rouvre la garde", () => {
    const premier = ouvrirEnvoi(GARDE_LIBRE, "contact-1");
    expect(premier).not.toBeNull();
    expect(ouvrirEnvoi(premier!.garde, "contact-1")).toBeNull();
    const rouverte = fermerEnvoi(premier!.garde, premier!.numero);
    const second = ouvrirEnvoi(rouverte, "contact-1");
    expect(second?.numero).toBe(premier!.numero + 1);
  });

  it("un numéro périmé ne ferme pas l'envoi en cours", () => {
    const envoi = ouvrirEnvoi(GARDE_LIBRE, "contact-1")!;
    expect(fermerEnvoi(envoi.garde, envoi.numero - 1).enCours).not.toBeNull();
    expect(fermerEnvoi(envoi.garde, envoi.numero).enCours).toBeNull();
  });
});

describe("la valeur anticipée est celle que le serveur rendra", () => {
  it("la saisie sans ses blancs, ou le libellé de l'option choisie", () => {
    expect(valeurOptimiste("  Lyon ")).toEqual({ brute: "Lyon", affichee: "Lyon" });
    const options = [
      { valeur: "mistral", libelle: "Mistral" },
      { valeur: "consulting", libelle: "Consulting" },
    ];
    expect(valeurOptimiste("consulting", options)).toEqual({ brute: "consulting", affichee: "Consulting" });
    expect(valeurOptimiste("", options).affichee).toBe("");
  });
});
