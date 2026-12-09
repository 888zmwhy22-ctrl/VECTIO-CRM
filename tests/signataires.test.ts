/**
 * Qui signe, et ce qui ne s'écrit pas (décision de Louis du 09/12/2026) :
 * règles PURES, éprouvées dans les deux sens.
 */

import { describe, expect, it } from "vitest";
import { signataireDuBm, signataireDuConsultant, type PersonneSignature } from "@/lib/signataires";
import { champsEnMarchandage, formulationsInterditesDans } from "@/lib/marchandage";
import { etapeHorsCrm } from "@/lib/contrats";

function pyramide(personnes: Partial<PersonneSignature>[]): Map<string, PersonneSignature> {
  return new Map(
    personnes.map((p) => [
      p.id!,
      { id: p.id!, prenom: p.prenom ?? p.id!, nom: p.nom ?? "Martin", responsableId: p.responsableId ?? null, actif: p.actif ?? true, delegationSignatureAId: p.delegationSignatureAId ?? null },
    ]),
  );
}

describe("la PTF et l'ordre de mission : le manager du BM, ou son délégataire", () => {
  it("sans délégation, le manager signe ; le BM ne signe pas", () => {
    const par = pyramide([{ id: "dir", prenom: "Louis" }, { id: "bm", responsableId: "dir" }]);
    expect(signataireDuBm("bm", par)).toMatchObject({ id: "dir", nom: "Louis MARTIN", parDelegationDe: null });
  });

  it("avec une délégation à un N-1 direct actif, le délégataire signe — fût-ce le BM lui-même", () => {
    const par = pyramide([
      { id: "dir", prenom: "Louis", delegationSignatureAId: "resp" },
      { id: "resp", prenom: "Camille", responsableId: "dir" },
      { id: "bm", responsableId: "dir" },
    ]);
    expect(signataireDuBm("bm", par)).toMatchObject({ id: "resp", parDelegationDe: { id: "dir" } });
  });

  it("une délégation tombe d'elle-même : délégataire inactif ou plus N-1 direct", () => {
    const inactif = pyramide([
      { id: "dir", delegationSignatureAId: "resp" },
      { id: "resp", responsableId: "dir", actif: false },
      { id: "bm", responsableId: "dir" },
    ]);
    expect(signataireDuBm("bm", inactif)?.id).toBe("dir");
    const deplace = pyramide([
      { id: "dir", delegationSignatureAId: "resp" },
      { id: "autre" },
      { id: "resp", responsableId: "autre" },
      { id: "bm", responsableId: "dir" },
    ]);
    expect(signataireDuBm("bm", deplace)?.id).toBe("dir");
  });

  it("un BM sans manager actif n'a pas de signataire dans la ligne : c'est le représentant légal (service)", () => {
    expect(signataireDuBm("bm", pyramide([{ id: "bm" }]))).toBeNull();
    expect(signataireDuBm("bm", pyramide([{ id: "dir", actif: false }, { id: "bm", responsableId: "dir" }]))).toBeNull();
  });

  it("un manager désactivé cède au suivant actif", () => {
    const par = pyramide([{ id: "haut" }, { id: "dir", responsableId: "haut", actif: false }, { id: "bm", responsableId: "dir" }]);
    expect(signataireDuBm("bm", par)?.id).toBe("haut");
  });
});

describe("les entretiens : le manager du consultant", () => {
  it("son manager, son délégataire, ou personne s'il n'en a pas", () => {
    const par = pyramide([{ id: "mgr", delegationSignatureAId: "adj" }, { id: "adj", responsableId: "mgr" }]);
    expect(signataireDuConsultant("mgr", par)?.id).toBe("adj");
    expect(signataireDuConsultant(null, par)).toBeNull();
  });
});

describe("le délit de marchandage", () => {
  it("attrape les formulations interdites, pas leurs voisines innocentes", () => {
    for (const texte of ["Mise à disposition d'un ingénieur", "renfort de l'équipe", "Intégré à l'équipe du client", "en régie", "sous la direction du chef de projet", "VECTIO mettra à disposition"]) {
      expect(formulationsInterditesDans(texte), texte).not.toEqual([]);
    }
    for (const texte of ["Renforcer la sécurité du SI", "Livrables : rapport d'audit", "Accompagnement régional", "Disposition des écrans"]) {
      expect(formulationsInterditesDans(texte), texte).toEqual([]);
    }
  });

  it("nomme le champ rempli par le CRM qui pose problème", () => {
    const lignes = champsEnMarchandage({ objet_details: "Renfort de l'équipe data", client: "Novalys" }, new Map([["objet_details", "Objet de la mission"]]));
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toContain("Objet de la mission");
  });
});

describe("quel contrat se génère dans le CRM", () => {
  it("un CDI se fait dans Payfit ; un CDD et un statut inconnu restent au CRM", () => {
    expect(etapeHorsCrm("RH_PLUS", { statut: "SALARIE", cadre: null, contrat: "CDI" })).toContain("Payfit");
    expect(etapeHorsCrm("RH_PLUS", { statut: "SALARIE", cadre: null, contrat: "CDD" })).toBeNull();
    expect(etapeHorsCrm("RH_PLUS", { statut: "SALARIE", cadre: null, contrat: null })).toBeNull();
  });

  it("la sous-traitance ne concerne qu'un freelance ou un porté", () => {
    expect(etapeHorsCrm("D_PLUS", { statut: "SALARIE", cadre: null, contrat: null })).toContain("freelance ou un porté");
    expect(etapeHorsCrm("D_PLUS", { statut: "FREELANCE", cadre: null, contrat: null })).toBeNull();
    expect(etapeHorsCrm("D_PLUS", { statut: "PORTAGE", cadre: null, contrat: null })).toBeNull();
  });
});
