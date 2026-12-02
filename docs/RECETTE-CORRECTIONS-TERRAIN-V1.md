# Recette — lot « Corrections terrain V1 »

Branche `corrections-terrain-v1`, un commit par point. Rien n'est parti en
production : c'est le bouton **Mise en production** qui l'enverra, après cette
recette (règle 40).

## 0. Avant la mise en production : la sauvegarde

> **Faire une sauvegarde de la base Supabase de PRODUCTION avant de lancer le
> bouton.** Trois migrations de ce lot ÉCRIVENT des données (points 2, 3 et 5).
> Elles sont additives et journalisées, mais une sauvegarde fraîche est la
> seule façon de revenir en arrière sur des données.

Et dans cet ordre :

1. lancer, sur la **recette**, les requêtes « AVANT » ci-dessous, **avant** de
   fusionner sur `main` (la recette migre dès la fusion) ;
2. fusionner ; la recette se met à jour ;
3. lancer les requêtes « APRÈS » et comparer ;
4. vérifier les écrans (section 3) ;
5. sauvegarde de production, puis le bouton ;
6. relancer les requêtes « APRÈS » en production (lecture seule, éditeur SQL
   de Supabase), pour avoir le nombre de fiches touchées.

## 1. Les migrations

| Migration | Point | Écrit des données ? | Ce qu'elle touche |
|---|---|---|---|
| `20261126200000_consultant_des_le_rh_plus` | 2 | **oui** | candidats en RH+ encore « en process » → « Consultant » |
| `20261126210000_salaires_en_centimes` | 3 | **oui** | recopie k€ → centimes ; le montant proposé selon le statut |
| `20261126220000_parametres_financiers` | 4 | permission seulement | nouvelle table vide ; permission aux Founders |
| `20261126230000_salaire_repris_de_la_propal` | 5 | **oui** | RH+ salariés sans rémunération ← salaire proposé |
| `20261126240000_mission_lieu` | 7 | non | colonne `lieu` |
| `20261126250000_siret_des_comptes` | 10 | non | colonne `siret`, index unique |

Toutes les écritures laissent une ligne au journal, origine `MIGRATION`
(événements `evt_migct1_…`, `evt_migct3_…`, `evt_migct5_…`).

Sur la **base de démo** du poste : point 2 → 1 fiche ; point 3 → 3 fiches ;
point 5 → 1 fiche. **Les chiffres de la recette et de la production sont à
relever avec les requêtes ci-dessous** : je n'ai accès ni à l'une ni à
l'autre.

## 2. Les requêtes (lecture seule)

### Point 2 — consultant dès le RH+

```sql
-- AVANT : les fiches qui passeront « Consultant »
SELECT c."prenom", c."nom", c."typeContrat", c."rhPlusLe"
FROM "candidats" c
WHERE c."etape" = 'RH_PLUS' AND c."statut" = 'EN_PROCESS'
  AND c."archiveLe" IS NULL AND c."anonymiseLe" IS NULL
ORDER BY c."nom";

-- APRÈS : avant → après, lu au journal
SELECT c."prenom", c."nom", j."ancienneValeur" AS avant, j."nouvelleValeur" AS apres
FROM "journal_modifications" j JOIN "candidats" c ON c."id" = j."objetId"
WHERE j."evenementId" LIKE 'evt_migct1_%' AND j."champ" = 'statut'
ORDER BY c."nom";
```

### Point 3 — salaires en centimes

```sql
-- AVANT → APRÈS par fiche (les anciennes colonnes sont restées en base)
SELECT c."prenom", c."nom", c."propositionContrat",
       c."pretentionSalaire" AS pretention_k, c."pretentionSalaireCentimes" / 100.0 AS pretention_euros,
       c."propositionMontant" AS propose_avant,
       c."propositionSalaireCentimes" / 100.0 AS salaire_propose_euros, c."propositionTjm" AS tjm_propose,
       c."salaireAnnuel" AS remuneration_k, c."salaireAnnuelCentimes" / 100.0 AS remuneration_euros
FROM "candidats" c
WHERE c."pretentionSalaire" IS NOT NULL OR c."propositionMontant" IS NOT NULL OR c."salaireAnnuel" IS NOT NULL
ORDER BY c."nom";

-- AMBIGUS : montant proposé sans statut lisible — RIEN n'a été recopié
SELECT c."id", c."prenom", c."nom", c."propositionContrat", c."propositionMontant"
FROM "candidats" c
WHERE c."propositionMontant" IS NOT NULL
  AND (c."propositionContrat" IS NULL OR c."propositionContrat" NOT IN ('SALARIE', 'FREELANCE', 'PORTAGE'));

-- À VÉRIFIER : converti selon le statut, mais la valeur surprend
SELECT c."id", c."prenom", c."nom", c."propositionContrat", c."propositionMontant"
FROM "candidats" c
WHERE (c."propositionContrat" = 'SALARIE' AND c."propositionMontant" > 500)
   OR (c."propositionContrat" IN ('FREELANCE', 'PORTAGE') AND c."propositionMontant" < 100);
```

### Point 5 — salaire repris de la Propal, et ta permission

```sql
-- Ton habilitation voit-elle les salaires ? (remplacer l'adresse)
SELECT u."prenom", u."nom", h."code",
       bool_or(p."permission" = 'FINANCE_VOIR_COUTS') AS voit_les_salaires
FROM "utilisateurs" u
JOIN "habilitations" h ON h."id" = u."habilitationId"
LEFT JOIN "permissions_habilitation" p ON p."habilitationId" = h."id"
WHERE lower(u."email") = lower('TON.ADRESSE@vectio.fr')
GROUP BY u."prenom", u."nom", h."code";

-- APRÈS : ce que la migration a repris
SELECT c."prenom", c."nom", j."nouvelleValeur"::BIGINT / 100.0 AS remuneration_euros
FROM "journal_modifications" j JOIN "candidats" c ON c."id" = j."objetId"
WHERE j."evenementId" LIKE 'evt_migct5_%';
```

### Point 10 — SIRET et SIREN

```sql
-- Clients sans SIRET (tous, au départ : le champ est nouveau)
SELECT c."nom", c."dejaClientAvantCrm", (o."id" IS NOT NULL) AS ouvert_par_un_d_plus
FROM "comptes" c LEFT JOIN "ouvertures_de_compte" o ON o."compteId" = c."id"
WHERE c."siret" IS NULL AND c."archiveLe" IS NULL
  AND (c."dejaClientAvantCrm" OR o."id" IS NOT NULL)
ORDER BY c."nom";

-- Comptes qui PARTAGENT un SIREN (espaces ignorés), archives comprises.
-- Tant qu'il en reste, PAS d'index unique sur le SIREN : fusion à la main.
SELECT regexp_replace(c."siren", '\s', '', 'g') AS siren, c."id", c."nom", c."entite",
       (c."archiveLe" IS NOT NULL) AS archive, c."creeLe"
FROM "comptes" c
WHERE regexp_replace(c."siren", '\s', '', 'g') IN (
  SELECT regexp_replace("siren", '\s', '', 'g') FROM "comptes"
  WHERE "siren" IS NOT NULL AND regexp_replace("siren", '\s', '', 'g') <> ''
  GROUP BY 1 HAVING count(*) > 1)
ORDER BY 1, c."creeLe";
```

## 3. Les écrans à vérifier en recette

**Point 9 — l'annonce, à deux navigateurs** (toi + un autre compte) :
- [ ] Faire un D+ sur un compte encore prospect : **chez toi**, voile plein
      écran, confettis, compte, BM, consultant ; fermeture d'un clic et par Échap.
- [ ] **Chez l'autre**, la même annonce arrive. Si elle n'arrive pas : flux de
      journaux d'App Service, ligne « Annonces — ouverture … diffusée à N
      écran(s) ». N = 0 avec l'autre écran ouvert → Easy Auth retient le flux.
- [ ] Taper dans un champ quand l'annonce arrive : bandeau en haut, saisie intacte.
- [ ] « Réduire les animations » (Mon profil) : ni confettis ni barre.

**Point 1 — recrutement**
- [ ] Un candidat en EC1 avec un « go » : « Aller directement en Propal ».
- [ ] Sans EC1 « go » : la Propal le dit.
- [ ] D+ d'un freelance sans EC1 « go » : refusé, avec le manque.
- [ ] Panneau du D+ : « Contrat signé (exigé pour le RH+) ».

**Point 2 — consultants**
- [ ] Joël apparaît dans Consultants : « Intercontrat · N j » (salarié) ou
      « Sans mission » (freelance, portage).
- [ ] Une mission à démarrer dont la date est passée : « À démarrer ».
- [ ] Le taux d'intercontrat ne compte que les salariés.

**Point 3 — salaires**
- [ ] Prétention sur la fiche, Propal (fiche et D+), rémunération du
      consultant : « 3 500 / mois » → « soit 42 000 € brut par an ».
- [ ] Le journal : « 54 000 € → 42 000 € ».

**Point 4 — paramètres financiers**
- [ ] Administration › Paramètres financiers : saisir une version, voir
      l'exemple ; une date passée est refusée.
- [ ] Un Directeur ne voit pas la tuile.

**Point 5 — salaire**
- [ ] La fiche de Joël montre sa rémunération (reprise de la Propal).
- [ ] Le porteur d'une mission (hors de la ligne du recruteur) la voit aussi.

**Point 6 — PTC**
- [ ] Fiche mission : déposer une « PTC ». Panneau du D+ : rappel orange si absente.

**Point 7 — mission modifiable**
- [ ] « Corriger » sur la fiche mission ; changer le lieu, une date ; le journal.
- [ ] Corriger le démarrage réel d'une mission démarrée ; refus d'une date future.

**Point 8 — coût et marge**
- [ ] Fiche mission d'un salarié : coût calculé et marge (montant et %).
- [ ] Sans paramètres saisis : « Non calculable : paramètres financiers non saisis ».

**Point 10 — SIRET**
- [ ] Premier D+ d'un compte sans SIRET : le panneau le demande ; un SIRET
      faux est refusé (clé) ; un SIRET d'une autre fiche, refusé avec son nom.
- [ ] Fiche d'un client sans SIRET : rappel orange ; la modification l'exige.
- [ ] Annuaire (interrupteur ouvert en recette) : « Compléter depuis
      l'Annuaire » ; les champs déjà remplis ne sont pas cochables ; alerte si
      fermé.

## 4. Ce qui change pour l'API

- `propositionMontant` → `propositionSalaireCentimes` (salarié, centimes bruts
  annuels) ou `propositionTjm` (euros/jour) ;
- `pretentionSalaire` → `pretentionSalaireCentimes` ; `salaireAnnuel` →
  `salaireAnnuelCentimes` ;
- compte : `siret` ; démarrage : `siretCompte` ; mission : `lieu`,
  `demarrageReelLe` (correction) ;
- un champ absent d'une modification de mission, ou le `siret` absent d'une
  modification de compte, **garde sa valeur**.

## 5. Décisions prises le 02/12/2026

1. **Coût calculé dans les tableaux de bord** : oui, pour qui voit les
   salaires seulement (règle 19) — marge du portefeuille et coût de repli de
   la marge, explorateur compris. **Le variable prend le même coût** (paie,
   sinon saisi, sinon calculé), avec les paramètres et le salaire du mois
   concerné — la PREMIÈRE version des paramètres vaut aussi pour les mois
   qui la précèdent (décision du 02/12, second soir) ; un mois validé ne
   bouge jamais. Exemple chiffré :
   `tests/services/variables.test.ts` (prime de 502,48 €).
2. **Le porteur de mission voit le salaire, sans le saisir** : la fiche lui
   montre le montant en lecture seule ; le service refuse sa saisie.
3. **TJM vendu au R+** : quiconque peut faire le R+ le saisit ; la permission
   dédiée ne sert qu'à le corriger ensuite.
4. **Index unique du SIREN** : requête des doublons ci-dessus, à lancer en
   production ; fusion à la main, puis l'index dans un prochain lot. **Fait
   le 03/12/2026** : migration `20261203100000_siren_unique` (index sur le
   SIREN sans espaces, archives comprises). Elle refuse de s'appliquer s'il
   reste des doublons, et le workflow « Mise en production » s'arrête avant
   la sauvegarde dans ce cas : fusionner d'abord.
5. **Annuaire des entreprises** : allumé en production dès cette mise en
   production.

**Point 9, si le test à deux navigateurs échoue en recette** : on ne cherche
pas plus loin. Le repli décidé est un rattrapage simple — une vérification
toutes les 30 secondes — à la place du flux en direct pour les autres écrans.
Il demandera un lot court ; l'auteur, lui, voit déjà son annonce sans le flux.

**Effet sur le variable, à savoir avant de valider le prochain mois** : une
prime sur marge restée « en attente » faute de coût peut devenir DUE dès que
le coût calculé la débloque (salaire et paramètres renseignés). Un mois déjà
validé ne bouge pas : l'écart part en régularisation, comme toujours.

Contrôles ajoutés dans la section 3 :
- [ ] Mon variable d'un BUM / SBUM / Directeur : la prime sur marge se
      calcule sur une mission sans coût saisi, salaire et paramètres connus.
- [ ] Tableau de bord : une mission sans coût saisi compte dans la marge pour
      un Founder, reste « sans coût » pour qui ne voit pas les salaires.
- [ ] Fiche consultant vue par le porteur de sa mission : montant en lecture
      seule, aucun formulaire.
