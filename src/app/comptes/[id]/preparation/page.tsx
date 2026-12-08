/**
 * =============================================================================
 *  Préparation d'un rendez-vous
 * =============================================================================
 *  Une page qu'on ouvre dans le train, ou cinq minutes avant d'entrer : ce
 *  qu'on a dit à ce client, ce qu'il nous a demandé, qui travaille chez lui,
 *  et ce qui attend. Tout vient du service, donc du périmètre ; la page ne
 *  calcule rien.
 *
 *  LES POINTS D'ATTENTION SONT EN TÊTE parce qu'on ne lit pas une fiche de
 *  préparation en entier : on la survole. Ce qui est en bas n'est pas lu.
 *
 *  NI MARGE NI COÛT : cette page s'ouvre parfois dans le hall du client. Le
 *  TJM vendu y figure — le client le connaît déjà —, le reste se lit sur la
 *  fiche mission, derrière ses droits.
 * =============================================================================
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { AlertTriangle, Briefcase, MessageSquare, Target, Users } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte, EtatVide, Vide, ActionEtatVide } from "@/components/ui/primitives";
import { Actualites } from "@/app/comptes/[id]/preparation/actualites";
import { iaAutorisee } from "@/lib/services/ia";
import { preparerRendezVous } from "@/lib/services/preparation";
import { contexteLecture } from "@/lib/utilisateur-courant";
import {
  ETAPES_POSITIONNEMENT,
  PRIORITES,
  SENIORITES,
  STATUTS_BESOIN,
  STATUTS_CONTACT,
  STATUTS_MISSION,
  TYPES_ACTIVITE,
  lireReferentiel,
} from "@/lib/referentiels";
import { formaterDate, formaterNombre, nomComplet } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const fiche = await preparerRendezVous({ compteId: id }, await contexteLecture());

  return { title: fiche.succes ? `Préparer — ${fiche.donnees.compte.nom}` : "Préparation" };
}

export default async function PagePreparation({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ portee?: string }>;
}) {
  const [{ id }, { portee }] = await Promise.all([params, searchParams]);
  const resultat = await preparerRendezVous({ compteId: id, portee }, await contexteLecture());
  if (!resultat.succes) notFound();

  const fiche = resultat.donnees;
  const { compte } = fiche;

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Comptes", href: "/comptes" },
          { libelle: compte.nom, href: `/comptes/${compte.id}` },
          { libelle: "Préparation" },
        ]}
        titre={`Préparer le rendez-vous — ${compte.nom}`}
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {compte.secteur ? <span>{compte.secteur}</span> : null}
            {compte.ville ? <span>{compte.ville}</span> : null}
            {compte.proprietaire ? (
              <span>
                Suivi par {nomComplet(compte.proprietaire.prenom, compte.proprietaire.nom)}
              </span>
            ) : null}
            <span>
              {fiche.dernierEchangeIlYA === null
                ? "Aucun échange consigné"
                : `Dernier échange il y a ${formaterNombre(fiche.dernierEchangeIlYA)} jour(s)`}
            </span>
          </span>
        }
      />

      <div className="max-w-5xl space-y-6 p-8">
        {/* --- Ce qu'il ne faut pas oublier --- */}
        {fiche.pointsDAttention.length > 0 ? (
          <Carte>
            <EnTeteCarte
              titre="À ne pas oublier"
              action={
                <Badge ton="attention" petit>
                  {fiche.pointsDAttention.length}
                </Badge>
              }
            />
            <ul className="divide-y divide-bordure">
              {fiche.pointsDAttention.map((point) => (
                <li key={`${point.libelle}-${point.detail}`} className="flex gap-3 px-5 py-3.5">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-attention" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-texte">{point.libelle}</p>
                    <p className="text-sm leading-relaxed text-texte-doux">{point.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Carte>
        ) : null}

        {/* --- Les interlocuteurs --- */}
        <Carte>
          <EnTeteCarte
            titre="Qui vous allez voir"
            sousTitre="Les contacts connus de cette entreprise, du plus senior au moins senior."
          />
          {fiche.contacts.length === 0 ? (
            <EtatVide
              icone={<Users className="size-5" />}
              titre="Aucun contact"
              description="Personne n'est encore enregistré chez ce client."
              action={<ActionEtatVide href={`/contacts/nouveau?compte=${compte.id}`}>Ajouter un contact</ActionEtatVide>}
            />
          ) : (
            <ul className="divide-y divide-bordure">
              {fiche.contacts.map((contact) => {
                const statut = lireReferentiel(STATUTS_CONTACT, contact.statut);
                const seniorite = lireReferentiel(SENIORITES, contact.seniorite);
                return (
                  <li key={contact.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                    <Link
                      href={`/contacts/${contact.id}`}
                      className="text-sm font-medium text-texte transition-colors hover:text-marque-texte"
                    >
                      {nomComplet(contact.prenom, contact.nom)}
                    </Link>
                    <span className="min-w-0 flex-1 truncate text-sm text-texte-doux">
                      {contact.intitulePoste ?? "Poste non renseigné"}
                    </span>
                    {contact.seniorite ? (
                      <Badge ton={seniorite.ton} petit>
                        {seniorite.libelle}
                      </Badge>
                    ) : null}
                    <Badge ton={statut.ton} petit>
                      {statut.libelle}
                    </Badge>
                    {contact.optOut ? (
                      <Badge ton="danger" petit title="Opposition au démarchage">
                        Ne pas démarcher
                      </Badge>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Carte>

        {/* --- Ce qu'il nous a demandé --- */}
        <Carte>
          <EnTeteCarte
            titre="Ses besoins"
            sousTitre={
              fiche.besoinsHorsPerimetre > 0
                ? `${fiche.besoinsHorsPerimetre} autre(s) besoin(s) sont suivis par une autre équipe.`
                : "Les besoins de ce client visibles dans votre périmètre, gagnés et perdus compris."
            }
          />
          {fiche.besoins.length === 0 ? (
            <EtatVide
              icone={<Target className="size-5" />}
              titre="Aucun besoin"
              description="Aucun besoin de ce client n'est visible dans votre périmètre : le rendez-vous est à prendre comme une découverte."
              action={<ActionEtatVide href={`/besoins/nouveau?compte=${compte.id}`}>Créer un besoin</ActionEtatVide>}
            />
          ) : (
            <ul className="divide-y divide-bordure">
              {fiche.besoins.map((besoin) => {
                const statut = lireReferentiel(STATUTS_BESOIN, besoin.statut);
                const priorite = lireReferentiel(PRIORITES, besoin.priorite);
                return (
                  <li key={besoin.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                    <Link
                      href={`/besoins/${besoin.id}`}
                      className="min-w-0 flex-1 truncate text-sm font-medium text-texte transition-colors hover:text-marque-texte"
                    >
                      {besoin.titre}
                    </Link>
                    {besoin.tjmMax ? (
                      <span className="text-xs tabular-nums text-texte-doux">
                        jusqu&apos;à {formaterNombre(besoin.tjmMax)} €
                      </span>
                    ) : null}
                    <Badge ton={priorite.ton} petit>
                      {priorite.libelle}
                    </Badge>
                    <Badge ton={statut.ton} petit>
                      {statut.libelle}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Carte>

        {/* --- Ce qui est en jeu --- */}
        <Carte>
          <EnTeteCarte
            titre="Candidats présentés"
            sousTitre="Les positionnements en cours chez ce client, toutes étapes confondues."
          />
          {fiche.positionnements.length === 0 ? (
            <EtatVide
              icone={<Target className="size-5" />}
              titre="Aucun positionnement en cours"
              description="Rien n'est en attente de réponse chez ce client."
              rienAFaire
            />
          ) : (
            <ul className="divide-y divide-bordure">
              {fiche.positionnements.map((positionnement) => {
                const etape = lireReferentiel(ETAPES_POSITIONNEMENT, positionnement.etape);
                return (
                  <li
                    key={positionnement.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3"
                  >
                    <Link
                      href={`/candidats/${positionnement.candidat.id}`}
                      className="text-sm font-medium text-texte transition-colors hover:text-marque-texte"
                    >
                      {nomComplet(positionnement.candidat.prenom, positionnement.candidat.nom)}
                    </Link>
                    <span className="min-w-0 flex-1 truncate text-sm text-texte-doux">
                      {positionnement.besoin.titre}
                    </span>
                    {positionnement.tjmVendu ? (
                      <span className="text-xs tabular-nums text-texte-doux">
                        {formaterNombre(positionnement.tjmVendu)} €
                      </span>
                    ) : null}
                    <Badge ton={etape.ton} petit>
                      {etape.libelle}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Carte>

        {/* --- Qui est déjà chez lui --- */}
        <Carte>
          <EnTeteCarte
            titre="Consultants en poste"
            sousTitre="Les missions à démarrer ou en cours chez ce client."
          />
          {fiche.missions.length === 0 ? (
            <EtatVide
              icone={<Briefcase className="size-5" />}
              titre="Aucune mission en cours"
              description="Personne de chez nous ne travaille actuellement chez ce client."
              rienAFaire
            />
          ) : (
            <ul className="divide-y divide-bordure">
              {fiche.missions.map((mission) => {
                const statut = lireReferentiel(STATUTS_MISSION, mission.statut);
                return (
                  <li key={mission.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                    <Link
                      href={`/missions/${mission.id}`}
                      className="text-sm font-medium text-texte transition-colors hover:text-marque-texte"
                    >
                      {nomComplet(mission.candidat.prenom, mission.candidat.nom)}
                    </Link>
                    <span className="min-w-0 flex-1 truncate text-sm text-texte-doux">
                      {mission.besoin?.titre ?? "Mission sans besoin d'origine"}
                    </span>
                    {mission.tjmVendu ? (
                      <span className="text-xs tabular-nums text-texte-doux">
                        {formaterNombre(mission.tjmVendu)} €
                      </span>
                    ) : null}
                    {mission.finQuiFaitFoi ? (
                      <span className="text-xs text-texte-doux">
                        jusqu&apos;au {formaterDate(mission.finQuiFaitFoi)}
                      </span>
                    ) : (
                      <Vide />
                    )}
                    <Badge ton={statut.ton} petit>
                      {statut.libelle}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Carte>

        {/* --- Ce qu'on s'est dit --- */}
        <Carte>
          <EnTeteCarte
            titre="Les derniers échanges"
            sousTitre={
              fiche.tachesOuvertes > 0
                ? `${fiche.tachesOuvertes} tâche(s) ouverte(s) sur ce compte.`
                : "Aucune tâche ouverte sur ce compte."
            }
          />
          {fiche.echanges.length === 0 ? (
            <EtatVide
              icone={<MessageSquare className="size-5" />}
              titre="Aucun échange"
              description="Rien n'a encore été consigné avec ce client."
              action={<ActionEtatVide href={`/comptes/${compte.id}?onglet=echanges`}>Noter un échange</ActionEtatVide>}
            />
          ) : (
            <ul className="divide-y divide-bordure">
              {fiche.echanges.map((echange) => {
                const type = lireReferentiel(TYPES_ACTIVITE, echange.type);
                return (
                  <li key={echange.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Badge ton={type.ton} petit>
                        {type.libelle}
                      </Badge>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-texte">
                        {echange.sujet}
                      </span>
                      <span className="text-xs tabular-nums text-texte-doux">
                        {formaterDate(echange.dateActivite)}
                      </span>
                    </div>
                    {echange.compteRendu ? (
                      <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-texte-doux">
                        {echange.compteRendu}
                      </p>
                    ) : null}
                    <p className="mt-1 text-xs text-texte-faible">
                      {echange.contact
                        ? `avec ${nomComplet(echange.contact.prenom, echange.contact.nom)}`
                        : "sans interlocuteur identifié"}
                      {echange.auteur
                        ? ` · ${nomComplet(echange.auteur.prenom, echange.auteur.nom)}`
                        : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Carte>

        <Actualites compteId={compte.id} autorisee={iaAutorisee()} />
      </div>
    </>
  );
}
