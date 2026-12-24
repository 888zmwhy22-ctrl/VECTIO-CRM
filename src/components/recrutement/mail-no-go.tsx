"use client";

/**
 * Le mail de réponse négative (no go) — 23/12/2026, en UN geste depuis le
 * 24/12/2026 (décision de Louis). LE CRM N'ENVOIE RIEN (règle 25) : le lien
 * `mailto:` ouvre la messagerie, pré-remplie. Ouvrir le mail POSE LA TRACE
 * tout seul (« ouvert le … par … », jamais « envoyé » : le CRM ne sait pas
 * s'il est parti), et « Écarter et répondre » écarte d'abord, par le chemin
 * ordinaire. Plusieurs modèles : on choisit sur place, aucun n'est imposé.
 * En « voir comme » (ou sans le droit de modifier), les liens s'ouvrent sans
 * rien écrire.
 */

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Mail, UserX } from "lucide-react";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { Flottant } from "@/components/ui/flottant";
import type { MailNoGoDuCandidat } from "@/lib/services/mails-no-go";
import type { ResultatAction } from "@/lib/validations";
import { formaterDate } from "@/lib/utils";

type Geste = (modeleId: string) => Promise<ResultatAction & { lien?: string }>;

const ADRESSE_DES_MODELES = "/administration/modeles-mails";

function SansModele() {
  return (
    <p className="text-texte-doux" data-mail-no-go-sans-modele="">
      Aucun modèle de mail no go : les Founders les créent dans{" "}
      <Link href={ADRESSE_DES_MODELES} className="text-marque-texte hover:underline">
        Administration › Modèles de mail no go
      </Link>
      .
    </p>
  );
}

const CLASSE_LIEN =
  "inline-flex h-9 items-center gap-2 rounded-lg border border-bordure bg-surface-haute px-4 text-sm font-medium text-texte hover:bg-bordure disabled:opacity-60";

/** Lance le geste, puis ouvre la messagerie sur le lien que le service rend. */
function useGeste(geste: Geste) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [attente, demarrer] = useTransition();
  const lancer = (modeleId: string) =>
    demarrer(async () => {
      setMessage(null);
      const resultat = await geste(modeleId);
      if (!resultat.succes) return setMessage(resultat.message);
      if (resultat.lien) window.location.href = resultat.lien;
      router.refresh();
    });
  return { message, attente, lancer };
}

/** Sur la fiche d'un candidat écarté : « Ouvrir le mail », pour répondre plus tard. */
export function CarteMailNoGo({ mail, ouvrir, peutTracer }: { mail: MailNoGoDuCandidat; ouvrir: Geste; peutTracer: boolean }) {
  const { message, attente, lancer } = useGeste(ouvrir);
  const plusieurs = mail.modeles.length > 1;
  return (
    <Carte data-mail-no-go="">
      <EnTeteCarte
        titre="Réponse négative (no go)"
        sousTitre="Le mail s'ouvre dans votre messagerie, pré-rempli. Le CRM n'envoie rien : il note seulement qu'il a été ouvert."
      />
      <div className="space-y-3 px-5 py-4 text-sm">
        {mail.modeles.length === 0 ? (
          <SansModele />
        ) : !mail.email ? (
          <p className="text-texte-doux">Ce candidat n&apos;a pas d&apos;adresse e-mail : renseignez-la sur la fiche pour lui répondre.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {mail.modeles.map((modele) => {
              const libelle = plusieurs ? `Ouvrir « ${modele.nom} »` : "Ouvrir le mail";
              return peutTracer ? (
                <button
                  key={modele.id}
                  type="button"
                  disabled={attente}
                  onClick={() => lancer(modele.id)}
                  data-ouvrir-mail-no-go={modele.id}
                  className={CLASSE_LIEN}
                >
                  <Mail aria-hidden className="size-4" /> {attente ? "Ouverture…" : libelle}
                </button>
              ) : modele.lien ? (
                <a key={modele.id} href={modele.lien} data-lien-mail-no-go="" className={CLASSE_LIEN}>
                  <Mail aria-hidden className="size-4" /> {libelle}
                </a>
              ) : null;
            })}
          </div>
        )}
        {mail.ouvertLe ? (
          <p className="text-texte-doux" data-mail-no-go-ouvert="">
            Mail de no go ouvert le {formaterDate(mail.ouvertLe)}
            {mail.ouvertPar ? ` par ${mail.ouvertPar}` : ""}.
          </p>
        ) : null}
        {message ? <p className="text-danger" role="alert">{message}</p> : null}
      </div>
    </Carte>
  );
}

/**
 * En tête de la fiche d'un candidat en recrutement : écarter ET ouvrir le mail,
 * en un geste. Un modèle : le bouton agit. Plusieurs : on choisit sur place.
 */
export function BoutonEcarterEtRepondre({ mail, ecarter }: { mail: MailNoGoDuCandidat; ecarter: Geste }) {
  const { message, attente, lancer } = useGeste(ecarter);
  const ancre = useRef<HTMLButtonElement>(null);
  const [ouvert, setOuvert] = useState(false);
  const unSeul = mail.modeles.length === 1 && mail.email;
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        ref={ancre}
        type="button"
        disabled={attente}
        data-ecarter-et-repondre=""
        onClick={() => (unSeul ? lancer(mail.modeles[0].id) : setOuvert((v) => !v))}
        className={CLASSE_LIEN}
        aria-expanded={unSeul ? undefined : ouvert}
      >
        <UserX aria-hidden className="size-4" /> {attente ? "Écart en cours…" : "Écarter et répondre"}
      </button>
      {ouvert ? (
        <Flottant
          ancre={ancre}
          alignement="fin"
          largeurDuBouton={false}
          surFermeture={() => setOuvert(false)}
          aria-label="Écarter et répondre"
          className="w-80 space-y-3 rounded-xl border border-bordure-forte bg-surface p-4 text-sm shadow-[0_18px_40px_-12px] shadow-fond"
        >
          {mail.modeles.length === 0 ? (
            <SansModele />
          ) : !mail.email ? (
            <p className="text-texte-doux">Ce candidat n&apos;a pas d&apos;adresse e-mail : renseignez-la sur la fiche pour lui répondre.</p>
          ) : (
            <>
              <p className="text-texte">Le candidat passe en no go, puis le mail s&apos;ouvre. Quel modèle ?</p>
              <div className="flex flex-col gap-2" data-choix-modele-no-go="">
                {mail.modeles.map((modele) => (
                  <button
                    key={modele.id}
                    type="button"
                    disabled={attente}
                    data-ecarter-avec={modele.id}
                    onClick={() => lancer(modele.id)}
                    className={CLASSE_LIEN}
                  >
                    <Mail aria-hidden className="size-4" /> {modele.nom}
                  </button>
                ))}
              </div>
            </>
          )}
          {message ? <p className="text-danger" role="alert">{message}</p> : null}
        </Flottant>
      ) : null}
      {message && !ouvert ? <span className="text-xs text-danger" role="alert">{message}</span> : null}
    </span>
  );
}
