"use client";

/**
 * =============================================================================
 *  Les avenants d'une mission : signer, corriger, archiver
 * =============================================================================
 *  CE QUE CET ÉCRAN RÉPARE. La liste des avenants était en lecture seule, et
 *  les trois fonctions de service correspondantes — `modifierRenouvellement`,
 *  `archiverRenouvellement`, `restaurerRenouvellement` — n'avaient aucun
 *  appelant hors des tests. Conséquence : un avenant saisi « non signé »
 *  restait non signé pour toujours. Comme seul un avenant SIGNÉ repousse
 *  l'échéance (`finQuiFaitFoi`), et comme la signature arrive presque toujours
 *  après la saisie, la mission n'enregistrait jamais son renouvellement.
 *
 *  POURQUOI UN SEUL FORMULAIRE POUR SIGNER ET POUR CORRIGER : c'est la même
 *  écriture. Seuls changent le libellé du bouton et la date proposée — celle
 *  du jour pour une signature, celle déjà saisie pour une correction.
 *
 *  POURQUOI TOUS LES CHAMPS SONT PRÉREMPLIS, y compris le coût journalier et
 *  les notes que le formulaire de création n'offre pas : le service remplace
 *  l'avenant en entier. Un champ absent de l'envoi serait effacé, et une marge
 *  disparaîtrait sans que personne ne l'ait demandé.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, PenLine, RotateCcw } from "lucide-react";
import { Bouton, Champ, Libelle, ZoneTexte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { BoutonArchivage } from "@/components/archivage/bouton-archivage";
import { archiverAvenant, modifierAvenant, restaurerAvenant } from "@/app/missions/actions";
import { formaterDate, formaterNombre } from "@/lib/utils";

export type AvenantAffiche = {
  id: string;
  prendEffetLe: Date;
  finPrevueLe: Date;
  tjmVendu: number | null;
  coutJournalier: number | null;
  signeLe: Date | null;
  notes: string | null;
};

/**
 * Date au format d'un `<input type="date">`, EN HEURE LOCALE : `toISOString()`
 * renverrait l'heure de Greenwich et proposerait la veille — même piège que le
 * `aujourdhui()` du cycle de vie.
 */
function valeurDate(date: Date | null): string {
  if (!date) return "";
  const local = new Date(date);
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 10);
}

function aujourdhui(): string {
  return valeurDate(new Date());
}

export function AvenantsMission({
  missionId,
  avenants,
  archives,
  modifiable,
  financeVisible,
}: {
  missionId: string;
  avenants: AvenantAffiche[];
  archives: AvenantAffiche[];
  /** Une mission archivée est en lecture seule (règle 8). */
  modifiable: boolean;
  /** Le coût d'un avenant est de la finance : aux Founders (08/12/2026). Le service garde sa valeur pour les autres. */
  financeVisible: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  function corriger(avenantId: string) {
    return (donnees: FormData) => {
      setErreur(null);
      demarrerTransition(async () => {
        const resultat = await modifierAvenant(missionId, avenantId, donnees);
        if (!resultat.succes) {
          setErreur(resultat.message);
          return;
        }
        setOuvert(null);
        router.refresh();
      });
    };
  }

  function restaurer(avenantId: string) {
    setErreur(null);
    demarrerTransition(async () => {
      const resultat = await restaurerAvenant(missionId, avenantId);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  if (avenants.length === 0 && archives.length === 0) {
    return <p className="px-5 py-4 text-sm text-texte-doux">Aucun avenant pour l&apos;instant.</p>;
  }

  return (
    <div>
      <ul className="divide-y divide-bordure">
        {avenants.map((avenant) => (
          <li key={avenant.id} className="px-5 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-texte">
                  Jusqu&apos;au {formaterDate(avenant.finPrevueLe)}
                  {avenant.tjmVendu ? ` · ${formaterNombre(avenant.tjmVendu)} €` : ""}
                </p>
                <p className="text-xs text-texte-doux">
                  Prend effet le {formaterDate(avenant.prendEffetLe)}
                </p>
              </div>
              <Badge ton={avenant.signeLe ? "succes" : "attention"} petit>
                {avenant.signeLe ? `Signé le ${formaterDate(avenant.signeLe)}` : "Non signé"}
              </Badge>
              {modifiable ? (
                <div className="flex gap-2">
                  <Bouton
                    type="button"
                    taille="sm"
                    variante={avenant.signeLe ? "secondaire" : "principal"}
                    onClick={() => setOuvert(ouvert === avenant.id ? null : avenant.id)}
                  >
                    <PenLine className="size-4" />
                    {avenant.signeLe ? "Modifier" : "Signer"}
                  </Bouton>
                  <BoutonArchivage
                    taille="sm"
                    action={archiverAvenant.bind(null, missionId, avenant.id)}
                    redirectionApres={`/missions/${missionId}`}
                    titre="Archiver cet avenant ?"
                    description="Il sort de la liste et ne compte plus dans la date de fin qui fait foi."
                    consequences={[
                      "Rien n'est supprimé : l'avenant reste listé plus bas et se restaure.",
                      "Les relances de fin de mission sont recalculées sans lui.",
                    ]}
                  />
                </div>
              ) : null}
            </div>

            {ouvert === avenant.id ? (
              <form
                action={corriger(avenant.id)}
                className="mt-3 space-y-3 rounded-lg border border-bordure p-4"
              >
                <p className="text-xs leading-relaxed text-texte-doux">
                  Un avenant <strong>signé</strong> repousse l&apos;échéance de la mission et
                  redate ses relances de fin. Tant qu&apos;il ne l&apos;est pas, les alertes
                  continuent : on ne fait pas taire une alerte sur une promesse.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Libelle htmlFor={`prendEffetLe-${avenant.id}`}>Prend effet le</Libelle>
                    <Champ
                      id={`prendEffetLe-${avenant.id}`}
                      name="prendEffetLe"
                      type="date"
                      defaultValue={valeurDate(avenant.prendEffetLe)}
                      required
                    />
                  </div>
                  <div>
                    <Libelle htmlFor={`finPrevueLe-${avenant.id}`}>Nouvelle fin prévue</Libelle>
                    <Champ
                      id={`finPrevueLe-${avenant.id}`}
                      name="finPrevueLe"
                      type="date"
                      defaultValue={valeurDate(avenant.finPrevueLe)}
                      required
                    />
                  </div>
                  <div>
                    <Libelle htmlFor={`tjmVendu-${avenant.id}`}>TJM vendu</Libelle>
                    <Champ
                      id={`tjmVendu-${avenant.id}`}
                      name="tjmVendu"
                      type="number"
                      min={0}
                      defaultValue={avenant.tjmVendu ?? ""}
                    />
                  </div>
                  {financeVisible ? (
                    <div>
                      <Libelle htmlFor={`coutJournalier-${avenant.id}`}>Coût journalier</Libelle>
                      <Champ
                        id={`coutJournalier-${avenant.id}`}
                        name="coutJournalier"
                        type="number"
                        min={0}
                        defaultValue={avenant.coutJournalier ?? ""}
                      />
                    </div>
                  ) : null}
                  <div>
                    <Libelle htmlFor={`signeLe-${avenant.id}`}>Signé le</Libelle>
                    <Champ
                      id={`signeLe-${avenant.id}`}
                      name="signeLe"
                      type="date"
                      // La signature est la raison d'être de ce formulaire : sur
                      // un avenant qui n'en a pas, la date du jour est proposée
                      // pour que signer tienne en deux clics.
                      defaultValue={valeurDate(avenant.signeLe) || aujourdhui()}
                    />
                  </div>
                </div>
                <div>
                  <Libelle htmlFor={`notes-${avenant.id}`}>Notes (facultatif)</Libelle>
                  <ZoneTexte
                    id={`notes-${avenant.id}`}
                    name="notes"
                    rows={2}
                    defaultValue={avenant.notes ?? ""}
                  />
                </div>
                <Bouton type="submit" variante="principal" disabled={enCours}>
                  {enCours ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
                  {avenant.signeLe ? "Enregistrer" : "Enregistrer la signature"}
                </Bouton>
              </form>
            ) : null}
          </li>
        ))}
      </ul>

      {archives.length > 0 ? (
        <div className="border-t border-bordure px-5 py-3">
          <p className="text-xs font-medium text-texte-doux">Avenants archivés</p>
          <ul className="mt-2 space-y-2">
            {archives.map((avenant) => (
              <li key={avenant.id} className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 text-xs text-texte-doux">
                  Jusqu&apos;au {formaterDate(avenant.finPrevueLe)} · prend effet le{" "}
                  {formaterDate(avenant.prendEffetLe)}
                  {avenant.signeLe ? ` · signé le ${formaterDate(avenant.signeLe)}` : " · non signé"}
                </p>
                {modifiable ? (
                  <Bouton
                    type="button"
                    taille="sm"
                    disabled={enCours}
                    onClick={() => restaurer(avenant.id)}
                  >
                    <RotateCcw className="size-4" />
                    Restaurer
                  </Bouton>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {erreur ? (
        <p role="alert" className="px-5 pb-3 text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
