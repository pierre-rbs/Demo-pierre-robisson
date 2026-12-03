# Standard téléphonique IA — mise en place

Le standard répond au téléphone à la place du pizzaiolo, **en plus** de sa ligne (renvoi d'appel), 24h/24 : commandes, réservations, renseignements, messages. La voix est déléguée à **ElevenLabs Agents** ; Forneria reste la source de vérité et expose ses outils en webhooks. Un seul agent ElevenLabs par environnement ; un numéro français Twilio par pizzeria.

## Ce que fait le code

| Brique | Où |
|---|---|
| Prompt reconstruit à chaque appel (horaires, carte, ruptures, horizon, consignes) | `src/lib/forneria/standard/prompt.ts` |
| Outils (créneaux, commande, réservation, message) | `standard/tools.ts` (contrat), `standard/handlers.ts` (exécution) |
| Règles de commande partagées avec la vitrine | `src/lib/forneria/intake/` |
| Journal des appels (`phone_call`) | `standard/calls.ts`, `standard/queries.ts` |
| Adaptateur ElevenLabs (signature, parseurs, config d'agent) | `standard/elevenlabs.ts`, `standard/elevenlabs-api.ts` |
| Webhooks | `POST /api/standard/initiation`, `POST /api/standard/tools/[tool]`, `POST /api/webhooks/elevenlabs` |
| Provisioning (Twilio → ElevenLabs), synchro de l'agent | `standard/provisioning.ts`, `standard/agent-sync.ts`, `POST /api/platform/standard/sync` |
| SMS (récap, confirmation/refus) | `src/lib/forneria/integrations/sms.ts`, `standard/order-sms.ts` |
| Rétention, réconciliation, libération des numéros | `GET /api/cron/standard-purge` (quotidien, 4h) |
| Page back-office | `/dashboard/standard` |

## Mise en place (une fois par environnement)

1. **Twilio** (nouvelle console « One Console » : *Communications › Trust Hub*) :
   - *Profiles* → créer le **profil de conformité principal, type Business** (vérification d'identité Persona : pièce d'identité + selfie, puis nom légal « Pierre Robisson », type d'identifiant **RegistrationNumber** avec le **SIREN**, adresse). Il passe en *Pending review* ; tant qu'il n'est pas approuvé, les registrations sont grisées. La vérification crée d'elle-même l'adresse validée.
   - *Addresses* → l'adresse de Forneria (créée par la vérification, sinon « Create address », pas de boîte postale). L'**Address SID** (`AD…`) à poser dans `TWILIO_FR_ADDRESS_SID` est celui que la fiche du bundle affiche : la registration crée sa propre adresse, distincte de celle du profil.
   - *Registrations › Regulatory compliance* → « Create registration » : pays **France**, type de numéro **National** (les 09 — une adresse n'importe où en France suffit ; « Local » = 01–05 avec adresse dans la zone), utilisateur final **Business** ; informations de l'entreprise (raison sociale, SIREN), documents : **extrait Kbis** de moins de 3 mois (ou extrait SIRENE pour une micro-entreprise) + **pièce d'identité** du représentant légal ; rattacher l'adresse ; soumettre. Statut *pending-review* puis *twilio-approved* (≈ 1 à 3 jours ouvrés). Le **Bundle SID** commence par `BU` → `TWILIO_FR_BUNDLE_SID` : c'est le « SID for provisioning numbers » de la fiche du bundle (*Numbers & senders › Regulatory Bundles*). **Piège** : le profil Trust Hub porte lui aussi un SID en `BU…` ; ce n'est pas un bundle, l'API le refuse. Le code achète des numéros du même type que le bundle (`TWILIO_FR_NUMBER_TYPE`, National par défaut). **Autre piège** : l'inventaire de l'API ne connaît pour la France que `/AvailablePhoneNumbers/FR/Local.json` (`/FR/National.json` répond 404) ; les 09 y sont rangés avec les géographiques et se cherchent par leur préfixe `+339` (`frSearchPath` dans `standard/twilio-api.ts`).
   - État au 02/10/2026 : bundle France National – Business **approuvé** (26/09), deux adresses validées, aucun numéro acheté.
   - Noter aussi `TWILIO_ACCOUNT_SID` et `TWILIO_AUTH_TOKEN` (Account › API keys & tokens).
   - **SMS** : en France l'expéditeur alphanumérique est accepté **sans pré-enregistrement**, à condition d'être une marque identifiable → `TWILIO_SMS_FROM=Forneria` (rien d'autre à créer ; les réponses ne sont pas possibles, ce qui convient au transactionnel). Les SMS transactionnels partent à toute heure ; seul le marketing est limité à 8h–21h30 du lundi au samedi. Ne pas utiliser un numéro mobile français Twilio comme expéditeur : ils sont réservés au P2P.
2. **ElevenLabs** : créer un agent vide (Agents → New) → `ELEVENLABS_AGENT_ID` ; une clé API → `ELEVENLABS_API_KEY` ; dans *Settings → Webhooks*, créer le webhook post-appel vers `https://forneria.fr/api/webhooks/elevenlabs` (événement *transcript*) et copier son secret HMAC à la création → `ELEVENLABS_WEBHOOK_SECRET`, son id → `ELEVENLABS_POST_CALL_WEBHOOK_ID`.
3. **Voix** : fait le 23/09/2026 — Claire (HuLbOdhRlvQQN8oPP0AJ), Lucie (YxrwjAKoUKULGd0g8K9Y) et Marcel (kENkNtk0xyzG09WW40xE) sont dans *Mes voix* et dans `src/lib/forneria/standard/voices.ts` (surcharge possible par `NEXT_PUBLIC_STANDARD_VOICE_CLAIRE|LUCIE|MARCEL`).
4. **Secret des webhooks** : `openssl rand -hex 32` → `STANDARD_WEBHOOK_SECRET`.
5. **Vercel** : poser toutes les variables (voir `.env.example`, bloc « Standard téléphonique »), redéployer.
6. **Synchroniser l'agent** : bouton « Synchroniser l'agent » (zone admin de `/dashboard/standard`) ou
   `curl -X POST https://forneria.fr/api/platform/standard/sync -H "Authorization: Bearer $CRON_SECRET"`.
   La synchro crée le secret `forneria-standard`, les cinq outils, met l'agent à jour (prompt de repli, overrides, variables, voix, limites) et branche le webhook d'initiation. Vérifier dans l'UI ElevenLabs que *Security → Fetch initiation client data* est actif et que les overrides prompt / first message / language / voice sont autorisés.

## Activer une pizzeria (pilote)

Sur `/dashboard/standard` de la pizzeria, en admin : **Attribuer un numéro et activer** (achat Twilio + import ElevenLabs + rattachement). Le pizzaiolo voit alors son numéro, les codes de renvoi, teste en appelant son standard depuis son téléphone, écrit ses consignes, choisit la voix, active « je confirme moi-même » et le SMS de récap.

**Quel numéro, et pourquoi le standard n'appelle pas.** Le stock Twilio en `+339` mêle trois familles (tableau « Prohibited use case » de twilio.com/en-us/guidelines/fr/regulatory, relevé le 02/10/2026) : les 09 **ordinaires** (09 73…), où un appel émis par un automate est un usage **interdit** ; les **NPV** (09 48, 09 49, 01 62… — la tranche du démarchage), seuls autorisés à appeler en automatique ; les **plateformes techniques** (09 37 à 09 39), faites pour la messagerie. On n'attribue que des 09 ordinaires (`keepFrType`) : un standard reçoit, et un 09 48 s'afficherait « démarchage ». Conséquence : « M'appeler pour tester » (appel sortant de l'agent) n'est proposé, et accepté par `startTestCall`, que si le numéro de la pizzeria est un NPV (`isVerifiedPolyvalentFR`) — cas d'un numéro rattaché à la main. Sinon le test se fait dans le sens des vrais appels.

Désactiver garde le numéro trente jours (le renvoi du pizzaiolo pointe dessus ; le standard répond « pas en service »), puis le cron le libère.

## Comment l'agent parle, et ce que le serveur tient à sa place

Réécrit le 02/10/2026 après le premier appel réel (trois minutes pour deux pizzas, 19h30 et 20h refusés alors qu'ils étaient libres, un numéro mal entendu et un SMS parti chez un inconnu). Le modèle (GPT-4.1 mini à l'époque, hébergé par ElevenLabs) suit mal les conditions fines : tout ce qui doit être juste est tenu par le serveur, le prompt ne règle que le ton. Depuis le 11/11/2026, c'est gpt-6-luna, sans raisonnement (`DEFAULT_STANDARD_LLM` dans `standard/elevenlabs.ts`, `STANDARD_LLM` pour en changer) : OpenAI coupe gpt-4.1-mini le 14/01/2027. Au banc de rejeu, il ne perd aucune commande par sa faute, mais il propose rarement la boisson ou le dessert.

- **Le numéro du client est celui d'où il appelle** (`standard/caller.ts`). L'agent ne le demande que s'il est masqué, étranger, ou si c'est une ligne de la pizzeria (renvoi d'appel qui présente le numéro renvoyé). Un numéro dicté à un ou deux chiffres de celui de l'appelant est tenu pour mal entendu : on garde celui de l'appelant.
- **Les créneaux : tout le jour, jamais un extrait** (`standard/slot-phrases.ts`). `standard_creneaux` rend « libres », la liste complète des heures libres, un oui/non sur l'heure demandée avec la raison et les deux plus proches, et sans heure demandée la première libre. Il ne rend plus « quatre créneaux » : le modèle les prenait pour la liste entière.
- **La commande se valide en deux temps** (`standard/order-recap.ts`). Le premier appel de `standard_commander` n'enregistre rien : il contrôle tout comme une vraie commande et rend la phrase à faire valider — articles relus sur la carte, créneau, total. Le second appel identique, au moins trois secondes plus tard (le temps de dire la phrase et d'entendre le oui), **répond aussitôt « c'est enregistré » et écrit la commande après la réponse** (`after()`) : au deuxième appel réel, l'écriture tenait le client 2,3 s dans le silence. Le journal de l'appel fait le lien (`devis:<empreinte>`, `commande:<empreinte>`) ; un troisième appel ne crée pas de doublon. Si l'écriture échoue après coup, ou si l'appel s'arrête entre la vérification et le oui, l'appel passe en « À rappeler » avec la commande et le nom, et le pizzaiolo est prévenu.
- **La vente additionnelle** (`upsellStep` dans `prompt.ts`) : une proposition par commande, dès que les articles sont choisis, si le client n'a pris ni boisson ni dessert — « Avec ça, une boisson ou un dessert ? » suivie d'un nom : l'article « du moment » s'il y en a un (dessert d'abord), sinon le premier dessert de la carte. L'article ajouté porte `suggere: true` (→ `upsell` sur la ligne de commande, comme le bloc « Et avec ça ? » de la vitrine), pour mesurer ce que le standard vend en plus.
- **La taille** : l'agent n'en parle jamais de lui-même ; `standard_commander` la réclame quand elle manque (`size_required`). Marquer les lignes de la carte ou donner la liste des articles à tailles ne suffisait pas — il en prêtait à toute la carte.
- **Le ton** : une phrase par réponse, pas de répétition, accueil en quatre secondes, résumé d'appel en français (`summary_language`). Pas de « un instant » avant les outils (`pre_tool_speech: off`), sauf `standard_commander` (`force`) : l'agent dit « Je récapitule. » puis « Parfait ! » pendant l'aller-retour, au lieu d'un blanc.
- **La voix et l'écoute** (`buildAgentPatch`) : voix **Eleven v4 Turbo** (sortie le 28/09/2026 pour les agents — Flash v2.5 a été jugée « hachée » au téléphone ; `STANDARD_TTS_MODEL` pour en changer), débit 1,0 ; `speculative_turn` ; `retranscribe_on_turn_timeout` et `turn_timeout` à 5 s — un « oui » très court dit sur la fin de la phrase de l'agent avait échappé à la détection de voix, d'où sept secondes de blanc puis « Êtes-vous toujours là ? ». Les mots-clés soufflés à la reconnaissance vocale sont les noms de la carte sans les contenances (« 33cl »).
- **Tout ce qui précède côté agent vit chez ElevenLabs** (voix, tour de parole, schémas et options des outils) : **resynchroniser l'agent après chaque déploiement qui touche `tools.ts` ou `buildAgentPatch`** — le deuxième appel réel a tourné sur l'ancienne configuration faute de synchro (l'outil exigeait encore « telephone », le modèle y a écrit « telephone »). Le prompt, lui, part du serveur à chaque appel.
- **Rejouer un appel sans téléphoner** : `scripts/standard-replay/` teste le prompt et les outils en texte contre le modèle (un client simulé suit un scénario, les outils tournent avec la logique pure ; mode d'emploi en tête de `replay.test.ts`, ≈ 0,07 $ les cinq appels). À relancer avant chaque retouche du prompt ou des outils. Le 02/10, cinq scénarios sur la carte de Bella Napoli : une commande en 50 à 90 secondes au lieu de 183.

## Ce que coûte un appel

La ligne « ce mois » de la zone admin est tout compris : les appels — crédits ElevenLabs, qui couvrent la voix (≈ 440 crédits la minute) et le modèle de langage (refacturé en crédits, aucune facture OpenAI à part), plus la minute Twilio entrante (0,010 $) —, les SMS partis (0,08 $ pièce) et la location du numéro (1,35 $ par mois). Le crédit est valorisé au plan du compte (`ELEVENLABS_USD_PER_CREDIT` dans `api-pricing.ts` : Creator, 0,00022 $ ; 0,0003 $ au-delà des 100 000 crédits du forfait, soit ≈ 3 h 45 d'appels). Ordre de grandeur : ≈ 0,10 € la minute d'appel.

## Tester en local sans compte

Dans `.env.local` : `STANDARD_WEBHOOK_SECRET=devsecret`, `ELEVENLABS_WEBHOOK_SECRET=devhmac`, `STANDARD_SANDBOX=1`. Activer une démo : `update pizzeria set standard_enabled = true, standard_number = '+33900000001' where slug = 'bella-napoli';` puis rejouer le cycle :

```bash
curl -s -X POST localhost:3100/api/standard/initiation -H 'Authorization: Bearer devsecret' -H 'Content-Type: application/json' \
  -d '{"caller_id":"+33612345678","agent_id":"agent_x","called_number":"+33900000001","call_sid":"CA1","conversation_id":"conv_1"}' | jq .
curl -s -X POST localhost:3100/api/standard/tools/standard_creneaux -H 'Authorization: Bearer devsecret' -H 'Content-Type: application/json' \
  -d '{"conversation_id":"conv_1","pizzeria_id":"00000000-0000-0000-0000-0000000000aa","jour":"demain","nb_pizzas":2,"mode":"emporter"}' | jq .
curl -s -X POST localhost:3100/api/standard/tools/standard_commander -H 'Authorization: Bearer devsecret' -H 'Content-Type: application/json' \
  -d '{"conversation_id":"conv_1","pizzeria_id":"00000000-0000-0000-0000-0000000000aa","articles":[{"nom":"Margherita","quantite":2}],"mode":"emporter","date":"2026-09-23","heure":"19:30","prenom":"Marie","telephone":"0612345678"}' | jq .
BODY='{"type":"post_call_transcription","event_timestamp":1758600000,"data":{"agent_id":"agent_x","conversation_id":"conv_1","status":"done","transcript":[{"role":"agent","message":"Bonjour","time_in_call_secs":0},{"role":"user","message":"Deux margherita","time_in_call_secs":3}],"metadata":{"start_time_unix_secs":1758599800,"call_duration_secs":95,"cost":760},"analysis":{"transcript_summary":"Commande de deux Margherita."},"conversation_initiation_client_data":{"dynamic_variables":{"pizzeria_id":"00000000-0000-0000-0000-0000000000aa"}}}}'
T=$(date +%s); SIG="t=$T,v0=$(printf '%s' "$T.$BODY" | openssl dgst -sha256 -hmac devhmac | sed 's/^.* //')"
curl -s -X POST localhost:3100/api/webhooks/elevenlabs -H "elevenlabs-signature: $SIG" -H 'Content-Type: application/json' --data-binary "$BODY" | jq .
```

En local avec de vrais appels : exposer le dev server par un tunnel (cloudflared) et poser son URL dans `STANDARD_WEBHOOK_BASE_URL` avant la synchro.

## Plafonds, coûts, RGPD

- Plafonds par pizzeria : `STANDARD_DAILY_MINUTES_CAP` (60) et `STANDARD_MONTHLY_MINUTES_CAP` (300) ; au-delà le standard dit de rappeler plus tard. Côté agent : 8 min par appel, fin sur 20 s de silence, 300 appels/jour, 5 simultanés.
- Coûts journalisés dans `platform_cost` (elevenlabs/phone-call en crédits, twilio/phone-call à la minute, twilio/phone-number, twilio/sms) ; tarifs dans `api-pricing.ts`.
- Aucun audio stocké par Forneria ; rétention ElevenLabs 30 jours ; transcription et numéros purgés après `STANDARD_RETENTION_DAYS` (90). La première phrase annonce un assistant automatique. À compléter dans la politique de confidentialité : transcription des appels, sous-traitants (ElevenLabs, Twilio), durée de conservation.
