"use client";

/** Les modèles de mail no go : créer, corriger, archiver, restaurer (23/12/2026). */

import { useActionState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { ChampFormulaire, AlerteFormulaire } from "@/components/ui/champ-formulaire";
import { archiverModele, creerModele, modifierModele } from "@/app/administration/modeles-mails/actions";

type Modele = { id: string; nom: string; objet: string; corps: string; archiveLe: Date | null };

function FormulaireModele({ modele }: { modele?: Modele }) {
  const [etat, envoyer, enCours] = useActionState(modele ? modifierModele.bind(null, modele.id) : creerModele, null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const fige = modele?.archiveLe != null;
  return (
    <form action={envoyer} className="space-y-3" data-modele-mail={modele?.id ?? "nouveau"}>
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <ChampFormulaire id={`nom-${modele?.id ?? "n"}`} libelle="Nom du modèle" obligatoire erreurs={erreurs?.nom}>
          <Champ id={`nom-${modele?.id ?? "n"}`} name="nom" defaultValue={modele?.nom} disabled={fige} placeholder="Après un EC1" />
        </ChampFormulaire>
        <ChampFormulaire id={`objet-${modele?.id ?? "n"}`} libelle="Objet du mail" obligatoire erreurs={erreurs?.objet}>
          <Champ id={`objet-${modele?.id ?? "n"}`} name="objet" defaultValue={modele?.objet} disabled={fige} placeholder="Votre candidature au poste de {poste}" />
        </ChampFormulaire>
      </div>
      <ChampFormulaire id={`corps-${modele?.id ?? "n"}`} libelle="Texte du mail" obligatoire aide="Variables : {prénom}, {poste}, {entreprise}." erreurs={erreurs?.corps}>
        <ZoneTexte id={`corps-${modele?.id ?? "n"}`} name="corps" rows={7} defaultValue={modele?.corps} disabled={fige} placeholder={"Bonjour {prénom},\n\nMerci pour le temps que vous nous avez accordé…"} />
      </ChampFormulaire>
      {!fige ? (
        <Bouton type="submit" variante={modele ? "secondaire" : "principal"} disabled={enCours}>
          {enCours ? "Enregistrement…" : modele ? "Enregistrer" : "Créer le modèle"}
        </Bouton>
      ) : null}
    </form>
  );
}

function Archivage({ modele }: { modele: Modele }) {
  const router = useRouter();
  const [attente, demarrer] = useTransition();
  return (
    <Bouton
      taille="sm"
      variante="fantome"
      disabled={attente}
      onClick={() =>
        demarrer(async () => {
          await archiverModele(modele.id, modele.archiveLe === null);
          router.refresh();
        })
      }
    >
      {modele.archiveLe ? "Restaurer" : "Archiver"}
    </Bouton>
  );
}

export function GestionModeles({ modeles }: { modeles: Modele[] }) {
  return (
    <div className="divide-y divide-bordure">
      {modeles.map((modele) => (
        <div key={modele.id} className="space-y-2 px-5 py-4">
          <div className="flex items-center justify-between">
            <p className="font-semibold">
              {modele.nom}
              {modele.archiveLe ? <span className="ml-2 text-xs font-normal text-texte-doux">archivé</span> : null}
            </p>
            <Archivage modele={modele} />
          </div>
          <FormulaireModele modele={modele} />
        </div>
      ))}
      <div className="space-y-2 px-5 py-4">
        <p className="font-semibold">Nouveau modèle</p>
        <FormulaireModele />
      </div>
    </div>
  );
}
