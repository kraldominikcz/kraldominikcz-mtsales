# mtSALES – architektura

> Stav: **SCHVÁLENO 2026-11-23.** Po schválení se změny architektury zapisují sem
> a do sekce „Rozhodnutí“ na konci (ADR log).

## 1. Přehled

```
                ┌────────────────────── Cloud EU (Hetzner, DE) ───────────────────────┐
 Safari ──────┐ │  Caddy (HTTPS, Let's Encrypt)                                        │
 Chrome  ──────┼─┼─▶ /        → webová aplikace (React + Vite, PWA, statické soubory)   │
 (PC i mobil)──┘ │    /api     → API server (Node.js, Fastify + tRPC)                   │
                │    /hooks   → webhooky (Microsoft Graph, DocuSign, …)                │
                │                                                                      │
                │  Plánovač v API (přehledy, eskalace, připomínky; zámek v DB – A15)   │
                │  PostgreSQL 16  ── WAL archiv ─▶ Object Storage (jiná lokalita)      │
                │  Gotenberg (HTML → PDF nabídek)                                      │
                │  Dokumenty ─────────────────▶ Object Storage (S3, šifrováno)         │
                └───────────────▲───────────────────────────────▲──────────────────────┘
                                │ odchozí HTTPS (jen z Mac Mini)  │ odchozí HTTPS
                ┌───────────────┴──────── Mac Mini M4 (kancelář) ┴──────────────────────┐
                │  ai-worker: stáhne úlohu → OCR + lokální LLM (Ollama) → vrátí JSON     │
                │  backup-puller: každou noc stáhne šifrované zálohy DB + dokumentů      │
                └────────────────────────────────────────────────────────────────────────┘
 Externí služby: ARES a další veřejné rejstříky, Microsoft Graph (e-mail, kalendář), Web Push,
                 WhatsApp/SMS brána, DocuSign (volitelně), Merk API (kontakty), CRM adaptér (volitelně)
```

**Klíčová vlastnost:** Mac Mini nemá **žádný otevřený port** do internetu. Vše iniciuje sám
odchozím spojením, takže nepotřebujeme ani Cloudflare Tunnel. Když je Mac Mini vypnutý,
aplikace běží dál, jen vytěžování čeká ve frontě.

## 2. Technologie a zdůvodnění

> Zadavatel rozhodl „jen webová aplikace, bez App Store“ (SPEC 3.1) → klient je čistý web (ADR A11).

| Oblast | Volba | Proč |
|---|---|---|
| Monorepo | **pnpm workspaces + Turborepo** | rychlé, sdílené typy mezi appkou a API, cache buildů |
| Jazyk | **TypeScript** (strict) všude | jeden jazyk, typová kontrola napříč klientem i serverem |
| Klient | **React 19 + Vite** (SPA), **React Router**, PWA (manifest + service worker) | jen web (Q30); Safari i Chrome, instalace na plochu, rychlé načítání (ADR A11) |
| UI | **Mantine** (komponenty, formuláře, tabulky, notifikace; později data, grafy) | hotové přístupné komponenty pro CRM (tabulky, kanban, výběry), téma v barvách firmy (červená `#E60000`) |
| Data na klientu | **TanStack Query** + tRPC klient | cache, offline-tolerantní čtení, automatické obnovování |
| API | **Fastify + tRPC**, validace **Zod** | end-to-end typy bez generování kódu; Fastify pro REST webhooky |
| DB | **PostgreSQL 16** | relační data, fulltext, JSONB pro vytěžená data |
| ORM / migrace | **Drizzle ORM + drizzle-kit** (SQL migrace v gitu) | migrace jsou čitelné SQL soubory, žádná „magie“, snadná revize |
| Plánovač | **vlastní plánovač v API** nad PostgreSQL (`job_runs`), ADR A15; pg-boss až pro fronty (automatiky, vytěžování) | žádný Redis ani další služba; termíny v čase Europe/Prague, každý termín jen jednou i při více serverech |
| PDF | **Gotenberg** (Chromium v kontejneru), šablony v HTML/React | přesné PDF s logem, TV stránka jako komponenta |
| Soubory | **S3-kompatibilní úložiště** (Hetzner Object Storage; lokálně MinIO) | levné, oddělené od serveru, šifrování na straně serveru |
| Fulltext | PostgreSQL FTS (`unaccent` + `simple`) + `pg_trgm` | čeština bez diakritiky, překlepy; pro 8 uživatelů bohatě stačí |
| E-mail | **Microsoft Graph API** | posílání ze schránky obchodníka, zachytávání odpovědí webhookem |
| Push | **Web Push / VAPID** (service worker) + **e-mail** | na iPhonu web push jen u aplikace přidané na plochu → důležité vždy i e-mailem |
| Lokální AI | **Ollama** nativně na macOS (Metal GPU) + OCR (Tesseract `ces` / Apple Vision) | Docker na macOS nemá přístup ke GPU, proto AI běží mimo Docker |
| Passkey | **SimpleWebAuthn** (server + prohlížeč), ověření uživatele povinné, výzva v podepsaném tokenu | Face ID / Touch ID / Windows Hello v Safari i Chrome |
| Logy | **pino** s redakcí osobních údajů | v logu jen ID, nikdy jména/čísla/e-maily |
| Testy | **Vitest** (logika + API proti reálnému Postgres v Dockeru), Playwright (web e2e) | |
| CI | **GitHub Actions**: lint, typecheck, testy, kontrola migrací | |

Odchylky od zadání: žádné zásadní. Přidávám Gotenberg pro PDF; plánované úlohy běží v API (A15),
fronta pg-boss (místo Redis/BullMQ) přijde až s automatikami a vytěžováním.

## 3. Struktura repozitáře

```
apps/
  web/                 webová aplikace (React + Vite, PWA)
    src/pages/         obrazovky (Přihlášení, Můj den, Tým, Účet, později Zákazníci, Pipeline, …)
    src/components/    sdílené komponenty (rozvržení, logo, …)
    src/lib/           relace, tRPC klient, hooky
    public/            manifest, service worker, ikony
  api/                 Fastify + tRPC server
    src/modules/<modul>/   router.ts, service.ts, repo.ts, jobs.ts, events.ts, *.test.ts
  ai-worker/           běží na Mac Mini: stahuje úlohy vytěžování, volá Ollama, vrací výsledek
packages/
  db/                  Drizzle schéma (soubor na modul) + SQL migrace + seed
  domain/              čistá business logika bez I/O (pravidla fází, další krok, skóre disciplíny,
                       retenční termíny, upsell, provize, kalkulačka) – nejvíc testů
  shared/              Zod schémata, typy, české texty (cs.ts), formátování (Kč, data)
  integrations/        ares, msgraph, docusign, crm-adapter (rozhraní + implementace)
infra/
  docker-compose.yml        lokální vývoj (postgres, minio, mailpit, gotenberg)
  docker-compose.prod.yml   produkce (caddy, api, worker, postgres, gotenberg)
  backup/                   skripty záloh a testu obnovy
  macmini/                  instalace ai-workeru a backup-pulleru (launchd)
podklady/              podklady od zadavatele (ceníky, vzory, loga…)
docs/                  SPEC, ARCHITECTURE, BACKLOG, CHANGELOG
```

## 4. Modularita

Každý modul (oblast ze SPEC) je samostatný celek:

| Modul | Fáze | Vlastní tabulky (zkráceně) |
|---|---|---|
| `auth`, `users` | 1 | users, user_roles, sessions, devices |
| `customers` | 1 | companies, contacts, company_persons, company_shareholders (ARES) |
| `services` | 1 | services (SIM/číslo, internet, TV, ostatní; operátor vč. konkurence) |
| `pipeline` | 1 | pipeline_stages, lost_reasons, deals, deal_items, deal_stage_history |
| `activities` | 1 | activities (hovor, e-mail, schůzka, poznámka, systémová) |
| `calls` | 1 | call_attempts (pending → logged / dismissed, připomínka po 15 min) |
| `tasks` | 1 | tasks (`escalated_at`, `reminded_at`) |
| `discipline` | 1 | activity_targets, app_settings, discipline_snapshots (denní snímek skóre v 16:55) |
| `notifications` | 1 | notifications, push_subscriptions, notification_prefs, digest_runs (ranní/večerní přehledy) |
| `scheduler` | 1 | job_runs (zámek a historie plánovaných úloh, 30 dní) |
| `audit`, `gdpr` | 1 | audit_events |
| `retention` | 2 | (úlohy nad services + tasks), upsell_rules |
| `catalog` | 1/3 | price_lists (verze), products, tv_packages, tv_channels |
| `email` | 3 | mailboxes, email_messages, email_templates |
| `automations` | 3 | sequences, sequence_steps, sequence_enrollments, customer_reminders, opt_outs |
| `offers` | 3 | offers, offer_versions, offer_items, signatures |
| `documents`, `extraction` | 4 | documents, document_text, extraction_jobs, extraction_results |
| `calculator` | 4 | comparisons, comparison_lines |
| `commissions` | 5 | commission_rule_sets (verze), commissions |
| `reports` | 5 | (čte přes pohledy / views), report_schedules |
| `backoffice` | 6 | bo_tasks, bo_comments, porting_requests |

Pravidla:
- Modul **sahá jen na svoje tabulky**. Data jiného modulu čte přes jeho `service` (pro zobrazení smí JOIN, A13)
  a reaguje přes **háčky** (`activities.setCallLink`, `pipeline.blockCheck`, …). Interní event bus
  (`deal.stageChanged`, `service.commitmentSet`) se zavede, až bude jednu událost poslouchat víc modulů.
- Nový modul = nová složka v `api/src/modules`, `db/schema`, `app/modules` + migrace. Ostatní moduly se nemění.
- Externí systémy jen přes **adaptéry** s rozhraním (`CrmAdapter`, `ESignAdapter`, `MailProvider`, `ExtractionEngine`).

## 5. Datový model – jádro (fáze 1)

- **Peníze** v haléřích (`bigint`), ceny B2B bez DPH, sazba DPH zvlášť. **Časy** v UTC, zobrazení Europe/Prague.
- `companies`: ico (unikátní), dic, název, právní forma, adresa (strukturovaná), CZ-NACE kódy, owner_id,
  ares_synced_at. Statutáři z ARES jdou do `company_persons`.
- **Propojení firem** se počítají **při zobrazení** (SQL nad `company_persons`, `company_shareholders`,
  adresním místem RÚIAN, doménami kontaktů a oborem) – vždy aktuální, žádná tabulka navíc (ADR A12).
- `company_persons`: osoby z obchodního rejstříku; místo data narození jen `person_key`
  = HMAC-SHA256(jméno | příjmení | datum narození) pro rozpoznání stejné osoby napříč firmami.
- `services`: company_id, typ, telefonní číslo / ICCID, tarif, uživatel, měsíční cena, operátor,
  konec závazku, zdroj (ručně / vytěženo z dokumentu X).
- `deals`: company, owner, stage, stage_changed_at, očekávané uzavření, lost_reason, closed_at, zdroj. Hodnota =
  součet `deal_items` (počet × cena za kus měsíčně). **Další krok** = otevřený úkol s vazbou na obchod (žádný
  `next_task_id`; invariant „otevřený obchod má vždy krok“ hlídá `tasks` service).
- `activities`: typ, user, company, deal?, contact?, occurred_at, délka, výsledek, poznámka.
- `tasks`: title, due_at, assignee, company?/deal?, typ (ruční / retence / systém / backoffice), stav,
  escalated_at.
- `audit_events`: kdo, kdy, entita, akce (**view**/create/update/delete/export), změněná pole.

### Klíčová pravidla v `packages/domain` (čisté funkce, unit testy)
- `canMoveDeal({from, to, hasActivitySinceStageChange, lostReasonId, monthlyValue})` – aktivita od posledního
  posunu (jen vpřed a u výhry), důvod u prohry, produkty u výhry; zpět vždy.
- `isBlockedFromNewDeals(overdue, threshold)` – režim „Nejdřív dořeš“.
- `weeklyPaceRatio`, `weekBounds` – průběžné plnění týdenních cílů podle pracovních dnů.
- `workCalendar` – pracovní dny ČR: víkendy + státní svátky včetně Velkého pátku a Velikonočního pondělí
  (počítané z data Velikonoc). Používají ho eskalace, přehledy, notifikace i automatiky.
- `escalationDue(task, now, calendar)` – 2 **pracovní** dny po termínu.
- `canNotify(now, calendar)` – o víkendech a svátcích se neposílá nic; zákazníkům jen v pracovní době 8–17 h.
- `disciplineScore(inputs)` – skóre 0–100 dle SPEC 6.4.1 (váhy 40 / 30 / 30, viz SPEC).
- `retentionTaskDates(commitmentEnd)` – −6 / −3 / −1 měsíc (fáze 2).
- `upsellHints(services)` – fáze 2. `commission(...)` – fáze 5 podle Excelu.

## 6. Přihlášení a bezpečnost

**Vlastní přihlášení pro všechny** (M365 nemají všichni, Q14):
- E-mail + heslo (argon2id) + **TOTP kód z Microsoft Authenticator** (povinný pro všechny). Při aktivaci účtu
  uživatel naskenuje QR kód a dostane záložní jednorázové kódy.
- Ochrana: omezení počtu pokusů, zablokování účtu manažerem, odhlášení všech zařízení.
- **M365 se připojuje zvlášť** (ve fázi 3): obchodník jednou klikne „Připojit Outlook“ a aplikace získá oprávnění
  k jeho schránce a kalendáři přes Graph API. Přihlášení do aplikace na M365 nezávisí.
- **Relace v prohlížeči:** obnovovací token v httpOnly cookie (`SameSite=Lax`, `Secure` v produkci), přístupový
  token jen v paměti (15 min). Web i API na stejné doméně → žádné CORS.
- **Face ID / Touch ID / Windows Hello:** passkey (WebAuthn) jako rychlé přihlášení po prvním přihlášení heslem
  + kódem z Authenticatoru (Q33).
- **Role a oprávnění:** RBAC v API. Každá procedura deklaruje oprávnění a filtr dat (vlastní / všechny /
  omezený pohled na cizí firmu dle SPEC 5.1). Testováno.
- **Šifrování:** TLS všude; šifrovaný disk na Mac Mini (FileVault); dokumenty v S3 šifrované;
  zálohy šifrované (restic, AES-256) ještě před odesláním.
- **Audit log:** zápis i čtení detailu firmy/kontaktu/dokumentu. Manažer má v aplikaci přehled.
- **GDPR:** export údajů osoby (JSON + PDF); výmaz = anonymizace kontaktu a jeho aktivit.
  Dokumenty, kde osoba figuruje, se označí k ručnímu posouzení. Logy aplikace bez osobních údajů (redakce v pino).
- **Data v EU:** server i úložiště v Hetzner DE/FI, M365 tenant v EU, web push přenáší jen text notifikace
  (bez osobních údajů, např. „Máš 3 úkoly po termínu“). Text je šifrovaný (aes128gcm), Apple/Google ho nepřečtou;
  názvy firem a jména jsou až v aplikaci (zvonek) a v e-mailu. Testy kontrolují, že push žádná jména neobsahuje.

## 7. Volání (fáze 1)

1. Klik na číslo (`CallLink`) → otevře se `tel:` a na pozadí API založí `call_attempt` (kdo, firma, kontakt,
   číslo, kdy; stav `pending`). Jen u firmy, kterou smí obchodník upravovat; jinak obyčejný odkaz.
2. Plánovač každých 5 min (pracovní dny) najde pokusy starší 15 min bez zápisu → jednou připomínka
   („Zapište hovor“, push + e-mail, odkaz `/?zapsat=<id>`). Nezapsané pokusy jsou v Můj den, ve večerním
   přehledu a ve skóre (−25 bodů za každý v části „Zapsané hovory“).
3. Návrat do aplikace (`visibilitychange` / `pageshow` / `focus`, po ≥ 3 s mimo) → hned formulář „Jak dopadl hovor?“
   s kontaktem a přibližnou délkou. Na počítači (aplikace do pozadí neodejde) lišta „Probíhá hovor – Zapsat hovor“.
   Uložení propojí aktivitu s pokusem (`activity_id`, stav `logged`); „Nevolal(a) jsem“ → `dismissed`.
   Vyřešený hovor zhasne svou připomínku ve zvonku.
4. **Délka hovoru přibližně:** doba od odchodu z aplikace do návratu, předvyplněná, lze opravit.
   (Přesnou délku přes CallKit umí jen nativní aplikace – odpadá, Q30.)
5. Prohlížeč si pamatuje jen ID a časy (sessionStorage okna), žádné jméno ani číslo.

## 8. E-mail přes Microsoft 365 (fáze 3)

- Odeslání: Graph `sendMail` jménem přihlášeného obchodníka (delegované oprávnění `Mail.Send`).
  Do e-mailu se přidá interní hlavička `X-mtSALES-Ref: <id nabídky>`.
- Příjem: Graph **change notifications** na schránku obchodníka → webhook `/hooks/msgraph` → stáhne zprávu
  → spáruje podle `conversationId` / hlavičky / e-mailu kontaktu → uloží do historie a upozorní obchodníka.
- Pojistka: noční synchronizace (delta query), kdyby webhook vypadl.
- **Kalendář:** naplánovaný hovor/schůzka se zákazníkem = událost v kalendáři obchodníka přes Graph
  (`Calendars.ReadWrite`), zákazník dostane standardní pozvánku.
- **Automatiky (modul `automations`):** sekvence follow-upů běží jako plánované úlohy v pg-boss. Každý krok
  před odesláním ověří: přišla odpověď? změnil se stav nabídky? je pracovní den a pracovní doba? je kontakt odhlášený?
- **Systémové e-maily** (přehledy, upozornění) ze sdílené schránky `mtsales@<doména>` (bez licence).
  Krok 1d: adaptér `GraphMailProvider` (registrace aplikace, aplikační oprávnění `Mail.Send`, client credentials).
  Oprávnění se v Exchange **omezí jen na tuto schránku** (Application Access Policy / RBAC for Applications),
  aby aplikace nemohla psát za nikoho jiného. Bez nastavení (`MAIL_PROVIDER=none`) se e-maily neposílají,
  upozornění zůstanou ve zvonku a v telefonu.
- Limity M365 (cca 10 000 příjemců/den a 30 zpráv/min na schránku) jsou pro 8 lidí s velkou rezervou.
- **WhatsApp + SMS (Q23, Q24):** adaptér `MessagingProvider` (WhatsApp Business Platform → při nedoručení SMS),
  stav doručení přes webhook `/hooks/messaging`, souhlas a preferovaný kanál u kontaktu.
- Licence pro lidi bez schránky: Business Basic nebo Exchange Online Plan 1. Pro aplikaci stačí obojí.
- Sledování otevření (volitelně): odkaz na nabídku přes aplikaci místo přílohy → záznam o otevření.

## 9. Lokální AI na Mac Mini (fáze 4)

- `ai-worker` (Node.js, launchd služba) se odchozím HTTPS připojí k API, převezme úlohu
  a stáhne dokument přes krátkodobý podepsaný odkaz.
- Postup: Excel/CSV → přímé parsování (bez AI); PDF s textem → extrakce textu; sken/fotka → OCR;
  pak lokální LLM přes **Ollama** se **strukturovaným výstupem** (JSON dle Zod schématu).
- Model: vision/LLM do ~8 GB (např. třída Qwen2.5-VL 7B / Gemma 3), finální volba podle testu na vzorech
  z `podklady/08-vzory-vyuctovani`. 16 GB RAM je limit, proto běží vždy jen jedna úloha naráz.
- Výsledek jde do stavu **„ke kontrole“**. Obchodník ho potvrdí nebo opraví, teprve pak se zapíše do `services`.
- **Automatická cloudová záloha (Q16):** `ai-worker` posílá každou minutu signál „žiju“. Když signál chybí
  déle než 10 minut (nebo úloha čeká déle než 15 minut), API zpracuje úlohu přes cloudový engine:
  Claude API (model `claude-opus-5-5`, strukturovaný výstup podle stejného Zod schématu).
- Obě cesty implementují stejné rozhraní `ExtractionEngine`, výsledek jde vždy do stavu „ke kontrole“.
- Každé odeslání dokumentu do cloudu se zapíše do audit logu. Manažer může zálohu vypnout.
- Před zapnutím zálohy uzavřít **DPA** s Anthropic a ověřit podmínky uchování dat a lokalitu zpracování.

## 10. Hosting, nasazení, zálohy

**Cloud (produkce):** Hetzner Cloud, Německo. Orientační náklady:
- VPS 4 vCPU / 8 GB RAM: cca 8–15 €/měsíc
- Object Storage: cca 6 €/měsíc
- Storage Box na zálohy: cca 4 €/měsíc
- Celkem **cca 20–25 €/měsíc**

- `docker compose` (caddy, api, worker, postgres, gotenberg), nasazení z GitHub Actions po tagu verze.
- Prostředí: **produkce** a **testovací (staging)** na stejném serveru (oddělené databáze, subdoména),
  abys mohl zkoušet novou verzi před nasazením.

**Zálohy (3-2-1):**
| Co | Jak | Kam | Jak často |
|---|---|---|---|
| DB – průběžně | WAL archivace (wal-g) → obnova k libovolnému okamžiku | Object Storage v **jiné lokalitě** (FI) | průběžně |
| DB – snapshot | `pg_dump` + restic (šifrováno) | Storage Box + **Mac Mini** | denně, 30 denních + 12 měsíčních |
| Dokumenty | restic sync bucketu | Storage Box + **Mac Mini** | denně |
| Test obnovy | automatická obnova do dočasné DB + kontrola | – | týdně, výsledek e-mailem |

Mac Mini si zálohy **stahuje sám** (pull), takže kompromitovaný server nemůže smazat lokální kopie.

**Lokální vývoj:** `pnpm i && docker compose up` (Postgres, MinIO, Mailpit, Gotenberg) → `pnpm dev`.
Na Mac Mini to jde pustit stejně.

## 11. Testování a kvalita

- **Unit testy** `packages/domain`: všechna pravidla (fáze, další krok, eskalace, skóre, retence, provize).
- **Integrační testy API** proti reálnému Postgres v Dockeru: oprávnění (kdo co vidí), migrace, ARES (mock).
- **E2E (web, Playwright)**: přihlášení → firma z ARES → obchod → hovor → úkol.
- **Prohlížeče:** E2E v Chromiu (Chrome) a WebKitu (Safari); ruční kontrola na iPhonu v Safari a jako aplikace
  přidaná na plochu (testovací verze na internetu, HTTPS).
- CI na každý push; migrace se v CI aplikují na prázdnou DB i na DB z předchozí verze.

## 12. Plán fáze 1 (rozdělení na kroky se zastávkami)

| Krok | Obsah | Jak otestuješ |
|---|---|---|
| 1a | monorepo, Docker, CI, DB + migrace, přihlášení, role, tým; přestavba na web (React + Vite, PWA), passkey | web: přihlásíš se, vidíš svou roli, Face ID |
| 1b | firmy + kontakty + ARES + viditelnost + propojení, evidence služeb | založíš firmu z IČO, přidáš SIM |
| 1c | pipeline (kanban + seznam, nastavitelné fáze), aktivity, úkoly, pravidla disciplíny | zkusíš posunout obchod bez aktivity |
| 1d | notifikace (web push + e-mail), přehledy, eskalace, volání + formulář po hovoru, PWA instalace | iPhone (aplikace na ploše): zavoláš, vrátíš se, zapíšeš |
| 1e | přehledy a grafy za den / týden / měsíc / čtvrtletí / rok (SPEC 6.12.1), finanční cíl | otevřeš Přehledy, přepneš období, porovnáš s minulým |

## 13. Rozhodnutí (ADR log)

| # | Datum | Rozhodnutí | Stav |
|---|---|---|---|
| A1 | 2026-11-23 | Cloud EU (Hetzner) pro aplikaci, Mac Mini pro AI a zálohy | schváleno |
| A2 | 2026-11-23 | Fastify + tRPC, Drizzle, pg-boss, Gotenberg | schváleno |
| A3 | 2026-11-23 | ~~Přihlášení přes Microsoft Entra ID~~ → vlastní přihlášení + TOTP (Microsoft Authenticator) + Face ID; M365 jen pro poštu a kalendář | rozhodnuto (Q14) |
| A4 | 2026-11-23 | Vlastní backoffice modul + CRM adaptér | rozhodnuto (Q1) |
| A5 | 2026-11-23 | Lokální vytěžování (Ollama na Mac Mini), mimo Docker kvůli GPU | rozhodnuto (Q7) |
| A6 | 2026-11-23 | Automatická cloudová záloha vytěžování (Claude API) při výpadku Mac Mini | rozhodnuto (Q16), podmínka DPA |
| A7 | 2026-11-23 | Pracovní kalendář ČR v `domain`; žádné notifikace o víkendech/svátcích | rozhodnuto (Q17) |
| A8 | 2026-11-23 | Veškerá pošta přes M365 (schránky obchodníků + sdílená schránka), bez další e-mailové služby | schváleno |
| A9 | 2026-11-23 | ~~UI: vlastní komponenty (Expo)~~ → nahrazeno A11 (Mantine) | nahrazeno |
| A10 | 2026-11-23 | Web jako statická SPA za Caddy na stejné doméně jako `/api` (platí i po A11) | rozhodnuto (1a) |
| A11 | 2026-12-05 | Jen web (Q30) → klient z Expo na React + Vite + PWA (service worker, web push), UI knihovna Mantine; Expo/iOS části (Keychain, Face ID, CallKit, Expo Push, EAS) odpadají | schváleno (Q32) |
| A12 | 2026-12-05 | Propojení firem počítaná při zobrazení místo tabulky `company_links`; osoby z rejstříku bez data narození (jen HMAC otisk); ARES přes adaptér `CompanyRegistry` v `packages/integrations` | rozhodnuto (1b) |
| A13 | 2026-12-06 | Modul smí **číst** cizí tabulky jen pro zobrazení (JOIN na název firmy, jméno uživatele); **zápisy a pravidla** jdou vždy přes service vlastníka nebo háčky (`customers.onTransfer`, `pipeline.blockCheck`, `activities.setDealLookup`, `activities.setCallLink`). Event bus zatím není potřeba (v 1d plánovač volá služby modulů přímo); zavede se, až bude jednu událost poslouchat víc modulů. | rozhodnuto (1c, upřesněno 1d) |
| A14 | 2026-12-06 | Skóre disciplíny a týdenní plnění se počítají při zobrazení (8 lidí, levné dotazy); denní snímky `discipline_snapshots` (16:55) pro týdenní souhrn a žebříček (B5) a grafy (1e) | rozhodnuto (1c, snímky 1d) |
| A15 | 2026-12-06 | **Vlastní plánovač v API místo pg-boss** pro úlohy podle času: každých 30 s spočítá termín úlohy v pražském čase (`jobSlot` v `domain`), termín „zamkne“ vložením řádku do `job_runs` (jedinečný klíč úloha + termín) → každá úloha proběhne jednou i po restartu nebo s více servery; po výpadku se denní úloha doběhne v rámci okna. Úlohy: eskalace 8:55, ranní přehled 9:00, snímek skóre 16:55, večerní přehled 17:00, připomínky každých 5 min (vše jen v pracovní dny), úklid 3:00. pg-boss se přidá až pro fronty s opakováním (automatiky, vytěžování). | rozhodnuto (1d) |
| A16 | 2026-12-06 | Upozornění: vždy záznam ve zvonku; push a e-mail jen v pracovní dny (A7) a podle nastavení uživatele; text push bez osobních údajů; neplatné odběry (404/410 nebo 5 chyb) se mažou; `dedupe_key` brání dvojímu odeslání. Web push bez knihovny pro odesílání: šifrování a VAPID z `web-push` (`generateRequestDetails`) + `fetch`. | rozhodnuto (1d) |
