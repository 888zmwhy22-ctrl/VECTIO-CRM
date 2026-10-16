"use client";

/**
 * =============================================================================
 *  Journal d'activité
 * =============================================================================
 *  Affiche l'historique des échanges et permet d'en consigner un nouveau.
 *  Le même composant sert sur une fiche contact, une fiche entreprise et une
 *  fiche besoin : seuls les identifiants de rattachement changent.
 *
 *  PARTI PRIS D'ERGONOMIE : le formulaire de saisie est replié par défaut mais
 *  s'ouvre en un clic, et il propose de programmer la relance dans la foulée.
 *  Un commercial qui vient de raccrocher a trente secondes d'attention : si
 *  consigner l'appel et programmer le rappel demandent deux écrans, le second
 *  ne sera jamais fait.
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import {
  Phone,
  Mail,
  CalendarDays,
  Video,
  StickyNote,
  MessageSquare,
  Plus,
  Loader2,
  Archive,
  RotateCcw,
  ArrowDownLeft,
  ArrowUpRight,
  type LucideIcon,
} from "lucide-react";
import {
  Carte,
  EnTeteCarte,
  Bouton,
  Champ,
  Selecteur,
  ZoneTexte,
  EtatVide,
} from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { IconeLinkedin } from "@/components/ui/icone-linkedin";
import {
  ChampFormulaire,
  AlerteFormulaire,
} from "@/components/ui/champ-formulaire";
import {
  ETAPES_BUSINESS,
  TYPES_ACTIVITE,
  SENS_ACTIVITE,
  lireReferentiel,
} from "@/lib/referentiels";
import { archiverActivite, creerActivite, restaurerActivite } from "@/app/activites/actions";
import { LienArchives } from "@/components/archivage/lien-archives";
import { cn, formaterDateHeure, nomComplet } from "@/lib/utils";

export type ActiviteAffichee = {
  id: string;
  type: string;
  sens: string | null;
  sujet: string;
  compteRendu: string | null;
  dateActivite: Date;
  /** Marche de l'entonnoir business, posée à la saisie. */
  etapeBusiness?: string | null;
  /** Renseignée si l'échange est archivé : il s'affiche alors grisé. */
  archiveLe: Date | null;
  auteur: { prenom: string; nom: string } | null;
  contact: { id: string; prenom: string; nom: string } | null;
  besoin: { id: string; titre: string } | null;
  /** Facultatif : seules les fiches du recrutement le chargent. */
  candidat?: { id: string; prenom: string; nom: string } | null;
};

/** Rattachements de l'écran courant, transmis au formulaire. */
export type Rattachements = {
  contactId?: string;
  compteId?: string;
  besoinId?: string;
  candidatId?: string;
};

const ICONES: Record<string, LucideIcon> = {
  APPEL: Phone,
  EMAIL: Mail,
  RDV: CalendarDays,
  VISIO: Video,
  NOTE: StickyNote,
  AUTRE: MessageSquare,
};

/** Date du jour au format attendu par <input type="datetime-local">. */
function maintenantPourChamp(): string {
  const maintenant = new Date();
  // On retire le décalage UTC : `toISOString` renverrait l'heure de Greenwich,
  // et le champ afficherait une ou deux heures de moins qu'il ne faut.
  const local = new Date(maintenant.getTime() - maintenant.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

/** Échéance proposée par défaut pour une relance : dans une semaine, à 9 h. */
function dansUneSemainePourChamp(): string {
  const cible = new Date();
  cible.setDate(cible.getDate() + 7);
  cible.setHours(9, 0, 0, 0);
  const local = new Date(cible.getTime() - cible.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function JournalActivite({
  activites,
  rattachements,
  utilisateurs,
  titre = "Historique des échanges",
  nombreArchives = 0,
  lectureSeule = false,
}: {
  activites: ActiviteAffichee[];
  rattachements: Rattachements;
  utilisateurs: { id: string; libelle: string }[];
  titre?: string;
  /** Échanges archivés de la fiche, pour le lien « Afficher les archives ». */
  nombreArchives?: number;
  /** Fiche archivée : on consulte l'historique, on n'y ajoute rien. */
  lectureSeule?: boolean;
}) {
  const [formulaireOuvert, setFormulaireOuvert] = useState(false);
  // Le compteur ne parle que des échanges actifs : les archives affichées à
  // la demande ne doivent pas gonfler le chiffre.
  const nombreActifs = activites.filter((activite) => !activite.archiveLe).length;

  return (
    <Carte>
      <EnTeteCarte
        titre={titre}
        sousTitre={
          nombreActifs > 0
            ? `${nombreActifs} échange${nombreActifs > 1 ? "s" : ""} consigné${nombreActifs > 1 ? "s" : ""}`
            : undefined
        }
        action={
          <div className="flex items-center gap-3">
            <LienArchives nombre={nombreArchives} />
            {lectureSeule ? null : (
              <Bouton
                taille="sm"
                variante={formulaireOuvert ? "fantome" : "principal"}
                onClick={() => setFormulaireOuvert((o) => !o)}
              >
                {formulaireOuvert ? (
                  "Annuler"
                ) : (
                  <>
                    <Plus className="size-3.5" />
                    Consigner un échange
                  </>
                )}
              </Bouton>
            )}
          </div>
        }
      />

      {formulaireOuvert ? (
        <FormulaireActivite
          rattachements={rattachements}
          utilisateurs={utilisateurs}
          onTermine={() => setFormulaireOuvert(false)}
        />
      ) : null}

      {activites.length === 0 ? (
        <EtatVide
          icone={<MessageSquare className="size-5" />}
          titre="Aucun échange consigné"
          description="Notez vos appels, emails et rendez-vous : c'est l'historique qui permet de reprendre une discussion trois mois plus tard sans repartir de zéro."
        />
      ) : (
        <ol className="divide-y divide-bordure">
          {activites.map((activite) => (
            <LigneActivite key={activite.id} activite={activite} />
          ))}
        </ol>
      )}
    </Carte>
  );
}

// -----------------------------------------------------------------------------
//  Une entrée du journal
// -----------------------------------------------------------------------------

function LigneActivite({ activite }: { activite: ActiviteAffichee }) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();

  const type = lireReferentiel(TYPES_ACTIVITE, activite.type);
  const Icone =
    activite.type === "LINKEDIN" ? null : (ICONES[activite.type] ?? MessageSquare);

  const archivee = activite.archiveLe !== null;

  function basculerArchivage() {
    demarrerTransition(async () => {
      await (archivee ? restaurerActivite(activite.id) : archiverActivite(activite.id));
      router.refresh();
    });
  }

  return (
    <li
      className={cn(
        "group flex gap-3.5 px-5 py-4",
        archivee && "opacity-60",
        enCours && "opacity-50",
      )}
    >
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-bordure bg-surface-haute text-texte-doux">
        {Icone ? <Icone className="size-4" /> : <IconeLinkedin className="size-3.5" />}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-texte">{activite.sujet}</p>
          <Badge ton={type.ton} petit>
            {type.libelle}
          </Badge>
          {/* La marche de l'entonnoir : c'est elle qui compte dans les taux
              de transformation, et la voir ici évite de se demander si
              l'échange a bien été pris en compte. */}
          {activite.etapeBusiness ? (
            <Badge
              ton={lireReferentiel(ETAPES_BUSINESS, activite.etapeBusiness).ton}
              petit
              title={lireReferentiel(ETAPES_BUSINESS, activite.etapeBusiness).aide}
            >
              {lireReferentiel(ETAPES_BUSINESS, activite.etapeBusiness).libelle}
            </Badge>
          ) : null}
          {archivee ? (
            <Badge ton="attention" petit>
              Archivé
            </Badge>
          ) : null}
          {activite.sens ? (
            <span
              title={lireReferentiel(SENS_ACTIVITE, activite.sens).aide}
              className={cn(
                "inline-flex items-center gap-0.5 text-[11px]",
                activite.sens === "ENTRANT" ? "text-succes" : "text-texte-doux",
              )}
            >
              {activite.sens === "ENTRANT" ? (
                <ArrowDownLeft className="size-3" />
              ) : (
                <ArrowUpRight className="size-3" />
              )}
              {lireReferentiel(SENS_ACTIVITE, activite.sens).libelle}
            </span>
          ) : null}
        </div>

        {activite.compteRendu ? (
          <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">
            {activite.compteRendu}
          </p>
        ) : null}

        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-texte-faible">
          <span>{formaterDateHeure(activite.dateActivite)}</span>
          {activite.auteur ? (
            <span>· {nomComplet(activite.auteur.prenom, activite.auteur.nom)}</span>
          ) : null}
          {activite.contact ? (
            <Link
              href={`/contacts/${activite.contact.id}`}
              className="transition-colors hover:text-marque-300"
            >
              · {nomComplet(activite.contact.prenom, activite.contact.nom)}
            </Link>
          ) : null}
          {activite.besoin ? (
            <Link
              href={`/besoins/${activite.besoin.id}`}
              className="transition-colors hover:text-marque-300"
            >
              · {activite.besoin.titre}
            </Link>
          ) : null}
          {activite.candidat ? (
            <Link
              href={`/candidats/${activite.candidat.id}`}
              className="transition-colors hover:text-marque-300"
            >
              · {nomComplet(activite.candidat.prenom, activite.candidat.nom)}
            </Link>
          ) : null}
        </p>
      </div>

      {/* Archiver un échange se fait d'un clic, sans confirmation : l'action
          est réversible, et un échange archivé reste à un clic de revenir. */}
      <button
        type="button"
        onClick={basculerArchivage}
        disabled={enCours}
        title={archivee ? "Restaurer cet échange" : "Archiver cet échange"}
        className={cn(
          "mt-0.5 size-7 shrink-0 rounded-md text-texte-faible transition-all hover:bg-attention/10 hover:text-attention focus-visible:opacity-100",
          // Un échange archivé montre toujours son bouton : c'est le seul
          // geste utile sur lui. Un échange actif ne le montre qu'au survol.
          archivee ? "opacity-100" : "opacity-0 group-hover:opacity-100",
        )}
      >
        {enCours ? (
          <Loader2 className="mx-auto size-3.5 animate-spin" />
        ) : archivee ? (
          <RotateCcw className="mx-auto size-3.5" />
        ) : (
          <Archive className="mx-auto size-3.5" />
        )}
      </button>
    </li>
  );
}

// -----------------------------------------------------------------------------
//  Formulaire de saisie
// -----------------------------------------------------------------------------

function FormulaireActivite({
  rattachements,
  utilisateurs,
  onTermine,
}: {
  rattachements: Rattachements;
  utilisateurs: { id: string; libelle: string }[];
  onTermine: () => void;
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(creerActivite, null);
  const [enAttente, demarrerTransition] = useTransition();

  /**
   * Le type choisi pilote l'affichage, parce qu'un RENDEZ-VOUS est une marche
   * de l'entonnoir (P+ chez un prospect, RDV chez un client) et exige alors
   * un compte rendu ET une prochaine action datée. L'écran l'annonce ; c'est
   * le service qui l'impose (règle 15).
   */
  const [type, setType] = useState("APPEL");
  const estUnRendezVous = type === "RDV" || type === "VISIO";

  // La prochaine action fait maintenant partie du MÊME formulaire : elle est
  // créée dans la même transaction que l'échange. Jusqu'au lot 5, un second
  // appel la créait après coup, et une panne entre les deux laissait un P+
  // sans sa prochaine action — exactement ce que la règle interdit.
  const [avecRelance, setAvecRelance] = useState(false);
  const relanceVisible = avecRelance || estUnRendezVous;

  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  const lotTraite = useRef<string | null>(null);

  useEffect(() => {
    if (!etat?.succes || !etat.id || lotTraite.current === etat.id) return;
    lotTraite.current = etat.id;

    demarrerTransition(() => {
      router.refresh();
      onTermine();
    });
  }, [etat, router, onTermine]);

  return (
    <form action={envoyer} className="border-b border-bordure bg-surface-basse">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}

      {/* Rattachements transmis en champs cachés : l'écran sait à quoi il se
          rapporte, l'utilisateur n'a pas à le redire. */}
      {rattachements.contactId ? (
        <input type="hidden" name="contactId" value={rattachements.contactId} />
      ) : null}
      {rattachements.compteId ? (
        <input type="hidden" name="compteId" value={rattachements.compteId} />
      ) : null}
      {rattachements.besoinId ? (
        <input type="hidden" name="besoinId" value={rattachements.besoinId} />
      ) : null}
      {rattachements.candidatId ? (
        <input type="hidden" name="candidatId" value={rattachements.candidatId} />
      ) : null}

      <div className="grid gap-x-4 gap-y-3.5 p-5 sm:grid-cols-2">
        <ChampFormulaire id="type" libelle="Type d'échange" obligatoire erreurs={erreurs?.type}>
          <Selecteur
            id="type"
            name="type"
            value={type}
            onChange={(evenement) => setType(evenement.target.value)}
            required
          >
            {TYPES_ACTIVITE.map((entree) => (
              <option key={entree.valeur} value={entree.valeur}>
                {entree.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>

        <ChampFormulaire id="sens" libelle="Sens" erreurs={erreurs?.sens}>
          <Selecteur id="sens" name="sens" defaultValue="SORTANT">
            <option value="">Non précisé</option>
            {SENS_ACTIVITE.map((entree) => (
              <option key={entree.valeur} value={entree.valeur}>
                {entree.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>

        <ChampFormulaire
          id="sujet"
          libelle="Objet"
          obligatoire
          className="sm:col-span-2"
          erreurs={erreurs?.sujet}
        >
          <Champ
            id="sujet"
            name="sujet"
            required
            placeholder="Point sur le besoin Data Engineer"
            aria-invalid={Boolean(erreurs?.sujet)}
          />
        </ChampFormulaire>

        <ChampFormulaire
          id="compteRendu"
          libelle="Compte rendu"
          obligatoire={estUnRendezVous}
          aide={
            estUnRendezVous
              ? "Obligatoire sur un rendez-vous : c'est lui qui rend le pilotage possible."
              : undefined
          }
          className="sm:col-span-2"
          erreurs={erreurs?.compteRendu}
        >
          <ZoneTexte
            id="compteRendu"
            name="compteRendu"
            rows={3}
            required={estUnRendezVous}
            aria-invalid={Boolean(erreurs?.compteRendu)}
            placeholder="Ce qui s'est dit, ce qui a été décidé, ce qu'il reste à faire…"
          />
        </ChampFormulaire>

        <ChampFormulaire
          id="dateActivite"
          libelle="Date de l'échange"
          obligatoire
          aide="Pas la date de saisie : celle où l'échange a réellement eu lieu."
          erreurs={erreurs?.dateActivite}
        >
          <Champ
            id="dateActivite"
            name="dateActivite"
            type="datetime-local"
            required
            defaultValue={maintenantPourChamp()}
          />
        </ChampFormulaire>

        <ChampFormulaire id="auteurId" libelle="Saisi par" erreurs={erreurs?.auteurId}>
          <Selecteur id="auteurId" name="auteurId" defaultValue="">
            {/* Laissé vide, l'auteur est la personne qui consigne l'échange. */}
            <option value="">Vous-même (par défaut)</option>
            {utilisateurs.map((utilisateur) => (
              <option key={utilisateur.id} value={utilisateur.id}>
                {utilisateur.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>
      </div>

      {/* --- La prochaine action, dans le même enregistrement --- */}
      <div className="border-t border-bordure px-5 py-4">
        {estUnRendezVous ? (
          <p className="text-sm font-medium text-texte">
            Prochaine action
            <span className="ml-2 text-xs font-normal text-attention">
              obligatoire sur un rendez-vous
            </span>
          </p>
        ) : (
          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={avecRelance}
              onChange={(evenement) => setAvecRelance(evenement.target.checked)}
              className="size-4 cursor-pointer accent-marque"
            />
            <span className="text-sm font-medium text-texte">Programmer une relance</span>
            <span className="text-xs text-texte-faible">
              — la tâche apparaîtra dans « À faire »
            </span>
          </label>
        )}

        {relanceVisible ? (
          <div className="mt-3.5 grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
            <ChampFormulaire
              id="prochaineActionTitre"
              libelle="À faire"
              obligatoire
              erreurs={erreurs?.prochaineActionTitre}
            >
              {/* Ces deux champs font partie du formulaire de l'échange : la
                  tâche est créée dans la MÊME transaction, et ne peut donc
                  pas manquer. */}
              <Champ
                id="prochaineActionTitre"
                name="prochaineActionTitre"
                defaultValue="Relancer"
                required={estUnRendezVous}
                aria-invalid={Boolean(erreurs?.prochaineActionTitre)}
                placeholder="Rappeler pour la proposition"
              />
            </ChampFormulaire>

            <ChampFormulaire
              id="prochaineActionEcheanceLe"
              libelle="Échéance"
              obligatoire
              erreurs={erreurs?.prochaineActionEcheanceLe}
            >
              <Champ
                id="prochaineActionEcheanceLe"
                name="prochaineActionEcheanceLe"
                type="datetime-local"
                defaultValue={dansUneSemainePourChamp()}
                required={estUnRendezVous}
                aria-invalid={Boolean(erreurs?.prochaineActionEcheanceLe)}
              />
            </ChampFormulaire>
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-bordure px-5 py-3.5">
        <Bouton type="button" variante="fantome" taille="sm" onClick={onTermine}>
          Annuler
        </Bouton>
        <BoutonEnvoi enAttenteRafraichissement={enAttente} />
      </div>
    </form>
  );
}

function BoutonEnvoi({ enAttenteRafraichissement }: { enAttenteRafraichissement: boolean }) {
  const { pending } = useFormStatus();
  const occupe = pending || enAttenteRafraichissement;

  return (
    <Bouton type="submit" variante="principal" taille="sm" disabled={occupe}>
      {occupe ? (
        <>
          <Loader2 className="size-3.5 animate-spin" />
          Enregistrement…
        </>
      ) : (
        "Enregistrer"
      )}
    </Bouton>
  );
}
