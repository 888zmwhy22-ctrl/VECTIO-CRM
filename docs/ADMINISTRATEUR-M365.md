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

## 2. Autoriser le CRM à écrire dans SharePoint — un site dédié, et lui seul (15 minutes)

Les CV, contrats, titres de séjour et autres pièces déposés dans le CRM vont
dans SharePoint, pas sur le disque de l'application (audit I8 : corbeille,
versions, sauvegardes de Microsoft). Tant que ce n'est pas fait, **le CRM
refuse tout dépôt de document en production**.

**Décisions du 25/11/2026 :**

- **La production seule.** La recette garde ses documents de démonstration
  sur le disque de son application ; elle n'a pas de site SharePoint.
- **Un petit site dédié, qui ne contient QUE la bibliothèque du CRM.** Le
  CRM reçoit `Sites.Selected` : il n'ouvre aucun site par lui-même, seulement
  celui qu'on lui ouvre. La cloison passe entre deux SITES, ce que
  SharePoint garantit. Une cloison entre deux bibliothèques d'un même site
  (`Lists.SelectedOperations.Selected`) existe chez Microsoft, mais des
  applications y voient encore toutes les listes du site : sur le site
  central qui porte la qualité ISO et les archives, on ne s'y fie pas.
- **Les noms suivent la convention du groupe** (décision de Louis du
  25/11/2026) : majuscules, sans codification, comme les dossiers CLIENTS,
  CONSULTANTS, DIRECTION, FINANCIER… du site central.

| | Nom affiché | Adresse |
|---|---|---|
| Site | **CRM VECTIO** | `/sites/vectio-crm` |
| Bibliothèque | **ENREGISTREMENTS CRM** | — |

Louis dispose de **`identiteSiteProd`**, affichée à la fin de la passe
principale (`EXPLOITATION.md`, section 3, étape 5) : c'est l'identité de
l'application de production, pas un secret.

1. **Créer le site.** SharePoint → *Créer un site* → *Site d'équipe* → nom
   **`CRM VECTIO`**, adresse **`vectio-crm`**,
   confidentialité **Privé**. N'y ajoutez personne : les collaborateurs
   consultent les pièces depuis le CRM, qui applique les droits.
2. **Créer la bibliothèque.** Dans ce site → *Nouveau* → *Bibliothèque de
   documents* → **`ENREGISTREMENTS CRM`**. Ne créez rien d'autre dans ce site :
   le CRM peut écrire dans tout le site, c'est pourquoi il ne contient que
   sa bibliothèque.
3. **Accorder `Sites.Selected` à l'identité de production.** Portail Azure →
   `>_` → **PowerShell** (`PS /home/…>`). La connexion se fait par un code à
   saisir sur <https://microsoft.com/devicelogin> ; laissez décochée la case
   « au nom de votre organisation » :

```powershell
Connect-MgGraph -Scopes "AppRoleAssignment.ReadWrite.All","Application.Read.All" -UseDeviceCode -NoWelcome
```

```powershell
$graph = Get-MgServicePrincipal -Filter "appId eq '00000003-0000-0000-c000-000000000000'"; $role = $graph.AppRoles | Where-Object { $_.Value -eq "Sites.Selected" }; New-MgServicePrincipalAppRoleAssignment -ServicePrincipalId "<identiteSiteProd>" -PrincipalId "<identiteSiteProd>" -ResourceId $graph.Id -AppRoleId $role.Id | Select-Object PrincipalDisplayName, ResourceDisplayName, CreatedDateTime
```

   ✅ `vectio-crm-prod` · `Microsoft Graph` · la date. Ce droit seul
   n'ouvre **rien** : il permet seulement de recevoir un site.
4. **Ouvrir ce site, et lui seul, à la production**, puis lire l'identifiant
   de la bibliothèque. Le module « Sites » de Microsoft Graph n'est PAS dans
   Cloud Shell (`Get-MgSite` inconnu, constaté le 25/11/2026) : on passe par
   l'appel direct `Invoke-MgGraphRequest`, qui y est :

```powershell
Connect-MgGraph -Scopes "Sites.FullControl.All" -UseDeviceCode -NoWelcome
```

```powershell
$g = "https://graph.microsoft.com/v1.0"; $sid = (Invoke-MgGraphRequest GET "$g/sites/<votre-tenant>.sharepoint.com:/sites/vectio-crm").id; $app = (Get-MgServicePrincipal -ServicePrincipalId "<identiteSiteProd>").AppId; $corps = @{ roles = @("write"); grantedToIdentities = @(@{ application = @{ id = $app; displayName = "vectio-crm-prod" } }) } | ConvertTo-Json -Depth 5; Invoke-MgGraphRequest POST "$g/sites/$sid/permissions" -Body $corps -ContentType "application/json" | Out-Null; "Accès accordés sur CRM VECTIO :"; (Invoke-MgGraphRequest GET "$g/sites/$sid/permissions").value | ForEach-Object { "  " + $_.grantedToIdentitiesV2.application.displayName + " (" + ($_.roles -join ",") + ")" }; "Bibliothèque ENREGISTREMENTS CRM :"; ((Invoke-MgGraphRequest GET "$g/sites/$sid/drives").value | Where-Object { $_.name -eq "ENREGISTREMENTS CRM" }).id
```

   ✅ Une seule ligne d'accès, `vectio-crm-prod (write)`, puis l'identifiant
   `b!…`. (Au 25/11/2026 : tenant `vectioconsulting522`, identité
   `1f753f33-7731-4747-84ee-749237025983`.)
5. La dernière ligne affiche un **identifiant de bibliothèque** commençant
   par `b!` : il se donne au CRM (`EXPLOITATION.md`, section 3, étape 11).
   Ce n'est pas un secret.

✅ **Vérification** : après l'étape 12 (production), un PDF déposé sur une
fiche candidat apparaît dans *ENREGISTREMENTS CRM* → `Candidats`.

---

## 3. Qui a le droit d'entrer (2 minutes par personne)

**Une par une, et pas par groupe** (constaté le 25/11/2026) : affecter un
groupe à une application exige Entra ID P1 (Microsoft 365 Business Premium).
Avec Business Standard, l'écran le dit : « Les groupes ne sont pas
disponibles pour l'attribution en raison du niveau de votre plan Active
Directory ». Pour une petite équipe, l'affectation individuelle suffit, et ne
coûte rien.

À chaque nouvelle personne :

1. Entra → *Applications* → *Applications d'entreprise* → **`VECTIO CRM
   (prod)`** → *Utilisateurs et groupes* → **+ Ajouter un
   utilisateur/groupe** → *Utilisateurs* → la personne → *Sélectionner* →
   **Attribuer** (le rôle « Default Access » convient).

   **Plusieurs d'un coup** — Cloud Shell, **PowerShell** (essayé le
   25/11/2026 ; les modules « Users » et « Sites » de Graph ne sont pas dans
   Cloud Shell, d'où `Invoke-MgGraphRequest`). D'abord la liste, une adresse
   par ligne :

```powershell
$emails = @"
prenom.nom@vectio-consulting.com
autre.personne@vectio-consulting.com
"@
```

   puis la connexion (un code sur <https://microsoft.com/devicelogin>) et
   l'affectation, sans risque à relancer :

```powershell
Connect-MgGraph -Scopes "AppRoleAssignment.ReadWrite.All","Application.Read.All","User.Read.All" -UseDeviceCode -NoWelcome
```

```powershell
$sp = Get-MgServicePrincipal -Filter "displayName eq 'VECTIO CRM (prod)'"; $deja = (Get-MgServicePrincipalAppRoleAssignedTo -ServicePrincipalId $sp.Id -All).PrincipalId; foreach ($e in ($emails -split "`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ })) { try { $u = Invoke-MgGraphRequest GET "https://graph.microsoft.com/v1.0/users/$e`?`$select=id,displayName" -ErrorAction Stop } catch { $u = $null }; if (-not $u) { "✗ $e : introuvable dans Entra (vérifiez l'adresse)" } elseif ($deja -contains $u.id) { "= $e : déjà affecté" } else { try { New-MgServicePrincipalAppRoleAssignedTo -ServicePrincipalId $sp.Id -PrincipalId $u.id -ResourceId $sp.Id -AppRoleId ([Guid]::Empty) -ErrorAction Stop | Out-Null; "✓ $e : affecté ($($u.displayName))" } catch { "✗ $e : $($_.Exception.Message)" } } }
```

   ✅ Une ligne par adresse : `✓ affecté`, `= déjà affecté`, ou `✗` et la
   raison. **Personne n'est prévenu** : ni Entra ni le CRM n'envoient
   d'invitation — c'est l'e-mail de Louis (`EXPLOITATION.md`, section 5).
2. Pour la **recette**, seulement si la personne doit y tester : la même
   chose sur **`VECTIO CRM (recette)`**.

« Affectation requise : Oui » est posé par la commande de Louis : une
personne non affectée est refusée par Microsoft, sans jamais voir le CRM.

> L'affectation n'est que la moitié de la porte : le CRM n'admet que les
> personnes invitées depuis son écran *Administration → Utilisateurs*.
> Le jour où l'abonnement passe en Business Premium, un groupe
> `VECTIO-CRM-Utilisateurs` remplacera ces affectations une par une.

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
3. *Utilisateurs* : **Inclure** → le groupe `VECTIO-CRM-Utilisateurs` (à
   créer alors : avec Premium, les groupes s'affectent aux applications).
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
