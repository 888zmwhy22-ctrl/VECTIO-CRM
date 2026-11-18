# VECTIO CRM — Les gestes de l'administrateur Microsoft 365

> **Pour qui ?** Pour l'administrateur global du tenant Microsoft 365 du
> groupe. Louis crée les ressources Azure et les inscriptions d'application
> (`EXPLOITATION.md`, section 3). Certains gestes exigent en plus vos droits
> d'administrateur global ; les voici, dans l'ordre où ils se présentent.
>
> **Aucun compte administrateur n'est partagé** : chacun agit sous son propre
> nom, et le journal d'audit d'Entra dit qui a fait quoi. Vous êtes
> co-propriétaire de chaque inscription du CRM : personne n'est un point de
> blocage unique.
>
> Rien ici n'est payant : consentements, sites SharePoint et accès
> conditionnel sont inclus dans vos licences.

---

## 1. Les consentements d'administrateur (5 minutes)

Louis vous transmet **trois liens**, affichés par sa commande
`inscrire-les-applications.sh`. Ouvrez chacun **connecté avec votre propre
compte**, lisez la liste des droits que Microsoft affiche, puis **Accepter**.

| Inscription | Droits délégués demandés | À quoi ils servent |
|---|---|---|
| **VECTIO CRM (prod)** | `User.Read` | Se connecter au CRM en production |
| **VECTIO CRM (recette)** | `User.Read` | Se connecter au CRM de recette |
| **VECTIO CRM — Outlook (prod)** | `offline_access` | Rester connecté sans redemander le mot de passe |
| | `User.Read` | Le nom et l'adresse de la personne |
| | `Calendars.Read` | **Ses** rendez-vous, pour proposer de les consigner |
| | `Mail.Send` | Envoyer **depuis sa boîte**, après aperçu et clic, l'email d'information RGPD d'un candidat — rien d'autre |

Les liens ont cette forme (Louis vous les donne remplis) :

```text
https://login.microsoftonline.com/<identifiant-du-tenant>/adminconsent?client_id=<identifiant-de-l-inscription>
```

**Tous sont des droits DÉLÉGUÉS** : le CRM n'agit jamais seul, toujours au nom
d'une personne connectée, et ne voit que ce qu'elle voit déjà. Aucun droit
« d'application » sur les boîtes aux lettres n'est demandé.

**Ce qui n'est PAS demandé** (décision du 18/11/2026) : lire les emails
(`Mail.Read`), lire les réunions Teams et leurs transcriptions
(`OnlineMeetings.Read`, `OnlineMeetingTranscript.Read.All`). Aucun réglage
Teams n'est donc à faire. Ces droits seront éventuellement demandés plus
tard, sur décision de Louis, avec un nouveau lien.

> **Après « Accepter », une page « 503 Service Unavailable » s'affiche** :
> c'est normal. Microsoft renvoie vers le site du CRM, qui n'a pas encore de
> code livré ; le consentement est enregistré AVANT cette redirection.

✅ **Vérification** : Entra → *Applications d'entreprise* → chacune des
trois → *Autorisations* : « Consentement de l'administrateur accordé » sur
chaque ligne. Ou, dans Cloud Shell :

```bash
for nom in "VECTIO CRM (prod)" "VECTIO CRM (recette)" "VECTIO CRM — Outlook (prod)"; do sp=$(az ad sp list --display-name "$nom" --query "[0].id" -o tsv); echo "$nom : $(az rest --method GET --uri "https://graph.microsoft.com/v1.0/oauth2PermissionGrants?\$filter=clientId eq '$sp'" --query "value[?consentType=='AllPrincipals'].scope | [0]" -o tsv)"; done
```

Une ligne vide après les deux-points : ce consentement manque.

### Si Louis n'a pas le rôle « Administrateur d'applications cloud »

Les commandes que sa page marque **⚠️ exige Administrateur d'applications
cloud** se lancent telles quelles depuis **votre** Cloud Shell (portail Azure
→ `>_` → Bash), après avoir récupéré le code. Le dépôt est privé : créez un
**jeton temporaire** (GitHub → <https://github.com/settings/personal-access-tokens/new>,
dépôt `VECTIO-CRM` seul, **Contents : Read-only**, 7 jours au plus), puis :

```bash
[ -d ~/vectio-crm ] || { read -rsp "Jeton GitHub (rien ne s'affiche) : " GH_TOKEN && echo && export GH_TOKEN && gh repo clone 888zmwhy22-ctrl/VECTIO-CRM ~/vectio-crm; unset GH_TOKEN; }; cd ~/vectio-crm
```

Le jeton n'est écrit nulle part (pas de `gh auth login`, qui laisserait un
jeton valable chez GitHub). Supprimez-le dans GitHub une fois fini.

Puis la commande indiquée, par exemple :

```bash
bash infra/scripts/inscrire-les-applications.sh <adresse-microsoft-de-Louis>
```

(Elle fait alors de **Louis** le co-propriétaire.) Aucune ne dépend d'une
valeur posée avant elle.

---

## 2. Autoriser le CRM à écrire dans SharePoint — un site, et lui seul (15 minutes)

Les CV, contrats et titres de séjour vont dans SharePoint, pas sur le disque
de l'application (audit I8 : corbeille, versions, sauvegardes de Microsoft).
Tant que ce n'est pas fait, **le CRM refuse tout dépôt de document en
production**.

Le CRM reçoit le droit `Sites.Selected` : il n'ouvre **aucun** site par lui-
même, seulement ceux que vous lui ouvrez un par un. Il y a deux sites, un par
environnement, et chaque application n'a que le sien.

Louis vous donne deux valeurs, affichées à la fin de sa commande de
déploiement (section 3, étape 5) : **`identiteSiteProd`** et
**`identiteSiteRecette`**. Ce sont les identités des deux applications ; elles
ne sont pas secrètes.

1. **Créer les deux sites.** SharePoint → *Créer un site* → *Site d'équipe* →
   **`VECTIO Recrutement`**, confidentialité **Privé**. Recommencez avec
   **`VECTIO Recrutement (recette)`**.
2. **Accorder `Sites.Selected` aux deux applications.** Portail Azure → `>_`
   → **PowerShell** (cette étape-ci se fait en PowerShell) :

```powershell
Connect-MgGraph -Scopes "AppRoleAssignment.ReadWrite.All","Application.Read.All"
```

```powershell
$graph = Get-MgServicePrincipal -Filter "appId eq '00000003-0000-0000-c000-000000000000'"; $role = $graph.AppRoles | Where-Object { $_.Value -eq "Sites.Selected" }; foreach ($id in @("<identiteSiteProd>", "<identiteSiteRecette>")) { New-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $id -PrincipalId $id -ResourceId $graph.Id -AppRoleId $role.Id }
```

   Ce droit seul n'ouvre **rien** : il permet seulement de recevoir un site.
3. **Ouvrir à chaque application SON site, et lui seul** :

```powershell
Connect-MgGraph -Scopes "Sites.FullControl.All"
```

```powershell
function Ouvrir($chemin, $identite, $nom) { $site = Get-MgSite -SiteId "<votre-tenant>.sharepoint.com:/sites/$chemin"; $app = (Get-MgServicePrincipal -ServicePrincipalId $identite).AppId; New-MgSitePermission -SiteId $site.Id -Roles "write" -GrantedToIdentities @(@{ Application = @{ Id = $app; DisplayName = $nom } }) | Out-Null; "$nom : " + (Get-MgSiteDrive -SiteId $site.Id | Where-Object { $_.Name -eq "Documents" }).Id }
Ouvrir "VECTIORecrutement" "<identiteSiteProd>" "vectio-crm-prod"
Ouvrir "VECTIORecrutement-recette" "<identiteSiteRecette>" "vectio-crm-recette"
```

   (Remplacez `<votre-tenant>` par le début de votre adresse SharePoint, et
   vérifiez le chemin exact de chaque site dans son adresse : SharePoint
   retire les espaces et parenthèses.)

4. Chaque ligne affiche un **identifiant de bibliothèque** commençant par
   `b!`. **Transmettez les deux à Louis** (pas un secret) : il les donne au
   CRM (section 3, étape 11).

✅ **Vérification** : Louis dépose un PDF en recette ; il apparaît dans
`VECTIO Recrutement (recette)` → *Documents* → `Candidats`.

---

## 3. Qui a le droit d'entrer (5 minutes)

Si Louis ne peut pas le faire lui-même :

1. Entra → *Groupes* → *Nouveau groupe* → type **Sécurité**, nom
   **`VECTIO-CRM-Utilisateurs`**. Ajoutez les personnes qui utiliseront le CRM.
2. Entra → *Applications d'entreprise* → `VECTIO CRM (prod)` → *Utilisateurs
   et groupes* → *Ajouter* → le groupe. Même chose pour `VECTIO CRM (recette)`
   (ou un groupe plus restreint, pour la recette).

« Affectation requise : Oui » est déjà posé par la commande de Louis : une
personne hors du groupe est refusée par Microsoft, sans jamais voir le CRM.

> Le groupe n'est que la moitié de la porte : le CRM n'admet que les
> personnes invitées depuis son écran *Administration → Utilisateurs*.

---

## 4. La double authentification (MFA) — obligatoire avant l'ouverture à l'équipe

Décision du 18/11/2026 : **personne n'utilise le CRM en production sans MFA.**
Deux options ; choisissez avec Louis, car la seconde touche tout le tenant.

### Avant de choisir : ce que le tenant a déjà

Lecture seule, dans Cloud Shell (Bash). Elle dit quelles licences existent,
si les paramètres de sécurité par défaut sont actifs, et quelles stratégies
d'accès conditionnel sont en place :

```bash
echo "Licences :"; az rest --method GET --uri "https://graph.microsoft.com/v1.0/subscribedSkus" --query "value[].{licence:skuPartNumber, achetees:prepaidUnits.enabled, attribuees:consumedUnits}" -o table; echo; echo "Paramètres de sécurité par défaut actifs :"; az rest --method GET --uri "https://graph.microsoft.com/v1.0/policies/identitySecurityDefaultsEnforcementPolicy" --query isEnabled -o tsv 2>&1 | tail -1; echo; echo "Stratégies d'accès conditionnel :"; az rest --method GET --uri "https://graph.microsoft.com/v1.0/identity/conditionalAccess/policies" --query "value[].{nom:displayName, etat:state}" -o table 2>&1 | tail -8
```

Comment lire les licences :
- **`SPB`** (Microsoft 365 Business Premium), **`AAD_PREMIUM`** (Entra ID P1),
  **`AAD_PREMIUM_P2`**, **`SPE_E3`** / **`SPE_E5`** (Microsoft 365 E3 / E5) :
  l'accès conditionnel est disponible → **option A** possible ;
- **`O365_BUSINESS_PREMIUM`** (Business Standard), **`O365_BUSINESS_ESSENTIALS`**
  (Business Basic), **`ENTERPRISEPACK`** (Office 365 E3, sans Entra P1) :
  pas d'accès conditionnel → **option B**.

Si les deux dernières parties répondent « Forbidden » (le jeton de Cloud
Shell n'a pas toujours ce droit de lecture), regardez dans le portail :
*Entra ID* → *Propriétés* → *Gérer les paramètres de sécurité par défaut*, et
*Entra ID* → *Protection* → *Accès conditionnel* → *Stratégies*.

**Si l'accès conditionnel est disponible, préférez l'option A** : elle ne
vise que les utilisateurs du CRM, se teste d'abord en « rapport uniquement »
et ne surprend personne d'autre dans le groupe.

### Option A — avec Microsoft 365 Business Premium (ou Entra ID P1)

Une stratégie qui ne vise que le CRM :

1. Entra → *Protection* → *Accès conditionnel* → *Nouvelle stratégie*.
2. Nom : **`MFA — CRM`**.
3. *Utilisateurs* : **Inclure** → le groupe `VECTIO-CRM-Utilisateurs`.
   **Exclure** : vos comptes d'urgence (« break-glass »), s'il y en a.
4. *Ressources cibles* : *Sélectionner des ressources* → **`VECTIO CRM (prod)`**,
   **`VECTIO CRM (recette)`** et **`VECTIO CRM — Outlook (prod)`**.
5. *Accorder* : **Exiger l'authentification multifacteur**.
6. *Activer la stratégie* : **Rapport uniquement** d'abord ; après une
   journée sans surprise dans *Journaux de connexion*, passez à **Activé**.

### Option B — sans ces licences : les paramètres de sécurité par défaut

1. Entra → *Vue d'ensemble* → *Propriétés* → *Gérer les paramètres de
   sécurité par défaut* → **Activé**.

⚠️ Cela impose le MFA à **tous** les comptes du tenant (enregistrement d'une
méthode sous 14 jours), pas seulement aux utilisateurs du CRM. C'est
généralement souhaitable, mais à annoncer aux équipes avant.

### Vérifier

Une personne du groupe se connecte au CRM : Microsoft lui demande un second
facteur. Dans le CRM, *Administration → Contrôles de mise en ligne* affiche
« Double authentification à votre connexion : **Bon** » pour qui a ce droit
d'administration ; pour les autres, Entra → *Journaux de connexion* → sa
connexion → *Détails d'authentification* montre le second facteur.

---

## 5. Plus tard, sur décision de Louis

- **Lire les emails et les réunions Teams** (`Mail.Read`,
  `OnlineMeetings.Read`, `OnlineMeetingTranscript.Read.All`) : un nouveau
  lien de consentement, et un réglage Teams des transcriptions. Pas avant la
  décision sur le point I2 de l'audit.
- **Renouveler un secret client** (tous les deux ans, alerte 30 jours avant) :
  `bash infra/scripts/renouveler-un-secret-entra.sh prod|recette|outlook`, par
  Louis ou par vous.
