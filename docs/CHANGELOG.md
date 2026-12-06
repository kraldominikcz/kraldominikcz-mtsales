# Changelog

Formát podle [Keep a Changelog](https://keepachangelog.com/cs/1.1.0/), verzování [SemVer](https://semver.org/lang/cs/).

## [Unreleased]

### Přidáno – krok 1d: upozornění, přehledy, eskalace, volání
- **Zvonek** v horní liště: nepřečtená upozornění, seznam, klik otevře, co se má dořešit.
- **Upozornění do telefonu (web push)** a **e-mailem**: zapnutí v Účtu pro každé zařízení zvlášť, volba
  telefon / e-mail / ranní a večerní přehled, seznam zařízení, zkušební upozornění. Text do telefonu bez jmen
  a názvů firem. O víkendech a svátcích jen ve zvonku.
- **Návod na instalaci na plochu** (iPhone Safari, Chrome); na iPhonu jen tak fungují upozornění.
- **Ranní (9:00) a večerní (17:00) přehled** v pracovní dny pro všechny: skóre, týdenní plnění, úkoly, dnešní
  aktivity, nezapsané hovory, obchody podle fáze a bez aktivity, dnešní výhry a prohry; manažerům tým
  a eskalace; první pracovní den v týdnu souhrn minulého týdne. Otevře se v aplikaci i v e-mailu.
- **Eskalace** úkolů 2 pracovní dny po termínu (nadřízenému, jinak ostatním manažerům) a **připomínka úkolu
  s časem** 15 minut předem.
- **Volání:** klik na číslo zaznamená hovor; po návratu „Jak dopadl hovor?“ s kontaktem a přibližnou délkou;
  „Nevolal(a) jsem“; na počítači lišta „Probíhá hovor“. Nezapsaný hovor po 15 min připomínka, v Můj den
  sekce **Nezapsané hovory**, ve večerním přehledu a ve skóre.
- **Skóre disciplíny** má novou část „Zapsané hovory“ (váhy 35 / 25 / 10 / 30 %); každý pracovní den se
  ukládá denní snímek skóre (pro souhrny a grafy).
- **Plánovač** v API (eskalace, přehledy, připomínky, snímky, úklid) – každá úloha jednou za termín i po restartu.
- Migrace `0006_notifications_calls` – jen nové tabulky a sloupce, bez zásahu do dat.
- Nové proměnné prostředí: `APP_PUBLIC_URL`, `VAPID_*` (klíče: `pnpm --filter @mtsales/api vapid:generate`),
  `MAIL_PROVIDER`, `GRAPH_*`, `MAIL_FROM`, `SCHEDULER_ENABLED` (viz `.env.example`).

### Přidáno – krok 1c: obchody, aktivity, úkoly, disciplína
- **Obchody (pipeline):** kanban s přetahováním mezi fázemi a seznam (na telefonu seznam po fázích); manažer
  přepíná Moje / Všechny. Výchozí fáze Lead → Kontaktován → Schůzka → Nabídka odeslána → Vyjednávání →
  Vyhráno / Prohráno. Měsíční hodnota z produktů (kategorie, název/tarif, počet, cena za kus).
- **Detail obchodu:** posun fáze, výhra, prohra s důvodem a poznámkou, produkty, další krok, historie fází,
  úprava názvu a očekávaného uzavření.
- **Pravidla disciplíny (SPEC 6.4.1):** posun vpřed jen se zapsanou aktivitou od posledního posunu; výhra jen
  s produkty; prohra jen s důvodem; otevřený obchod má vždy další krok (poslední krok nejde splnit bez
  naplánování dalšího); „Nejdřív dořeš“ – víc než N úkolů po termínu blokuje nové obchody.
- **Aktivity:** hovor (výsledek, délka), schůzka, e-mail, nabídka, doporučení, poznámka; volitelně rovnou další
  krok. Historie firmy na časové ose; kolega bez oprávnění vidí jen datum poslední aktivity.
- **Úkoly:** ruční úkoly k firmě nebo obchodu, zaškrtnutí = hotovo, po termínu červeně.
- **Můj den:** skóre disciplíny s rozpadem, týdenní cíle (hovory, schůzky, nabídky), úkoly po termínu / dnes /
  příštích 7 dní.
- **Tým:** skóre a týdenní plnění všech obchodníků (vidí všichni).
- **Nastavení (manažer):** fáze (pořadí, přejmenování, vypnutí), důvody prohry, limit „Nejdřív dořeš“,
  výchozí a individuální týdenní cíle.
- Předání zákazníka kolegovi převede i otevřené obchody a úkoly.
- Migrace `0004_pipeline_activities_tasks` (nové tabulky) a `0005_seed_pipeline_defaults` (výchozí fáze,
  důvody prohry, nastavení) – bez zásahu do stávajících dat.

### Přidáno – krok 1b: zákazníci, kontakty, služby
- **Zákazníci:** seznam (moji / všichni, hledání bez diakritiky podle názvu, IČO a města, počet SIM, měsíční
  útrata, nejbližší konec závazku), přidání firmy **podle IČO nebo názvu z ARES** (adresa, právní forma, DIČ,
  obor, počet zaměstnanců, datum vzniku, osoby z obchodního rejstříku, firemní společníci).
- **Jedna firma = jedno IČO:** při pokusu o duplicitu aplikace ukáže, který kolega firmu má.
- **Viditelnost (SPEC 5.1):** kartu, kontakty a služby vidí všichni; interní poznámku jen vlastník a manažer;
  upravuje vlastník nebo manažer; předání zákazníka kolegovi; mazání jen manažer.
- **Propojení firem:** stejná osoba (jednatel, společník – i u kolegů), stejná adresa (RÚIAN), skupina firem
  (mateřská, dceřiné, sesterské), firemní e-mailová doména, stejný obor a kraj.
- **Kontakty** (hlavní kontakt, telefon ve tvaru +420, klik = volání / e-mail) a **služby** (čísla a SIM,
  internet, TV, ostatní; operátor včetně konkurence; tarif, uživatel, cena v Kč bez DPH, konec závazku
  s barevným upozorněním 6 / 3 / 1 měsíc).
- **GDPR:** datum narození osob z rejstříku se neukládá (jen otisk pro propojení), zobrazení detailu firmy
  se zapisuje do audit logu.
- Migrace `0002_customers_services` (nové tabulky) a `0003_search_extensions` (unaccent, pg_trgm).
- Nový balíček `packages/integrations` (adaptér ARES, číselníky z ARES).

### Přidáno – přihlášení Face ID / Touch ID a firemní vzhled
- **Passkey (WebAuthn):** po prvním přihlášení lze na zařízení zapnout přihlašování obličejem nebo otiskem prstu
  (Face ID, Touch ID, Windows Hello) – bez hesla a kódu z Authenticatoru. Nabídka v „Můj den“, správa v „Účet“.
  Obnovení přístupu manažerem passkey smaže. Migrace `0001_passkeys` (jen nová tabulka).
- **Firemní vzhled:** logo manageTOGETHER a barvy z loga (červená `#E60000`, šedá `#C1C1C1`); dočasná ikona aplikace
  v červené.

### Změněno – jen webová aplikace (SPEC 3.1, ADR A11)
- Aplikace přestavěna z Expo (React Native) na **webovou aplikaci React + Vite + Mantine** pro Safari a Chrome.
- **PWA:** manifest, ikony (dočasně varianta A z návrhu), service worker – lze „Přidat na plochu“ / „Nainstalovat“,
  otevírá se na celou obrazovku. Odpovědi API se nikdy neukládají do mezipaměti.
- Na telefonu spodní lišta jako v aplikaci, na počítači menu vlevo.
- Odstraněno: Expo, iOS Keychain, Face ID přes nativní modul (nahradí passkey), CallKit.
- Docker image webu: Caddy s dlouhou mezipamětí pro soubory s otiskem, HTML a service worker vždy čerstvé.

### Přidáno – fáze 1a (základ)
- Monorepo (pnpm + Turborepo, TypeScript): `apps/app`, `apps/api`, `packages/db|domain|shared`.
- **Přihlášení:** e-mail + heslo (argon2id) + kód z Microsoft Authenticator (TOTP), 10 záložních kódů,
  povinná změna dočasného hesla při prvním přihlášení, zablokování účtu po 10 neúspěšných pokusech na 15 minut.
- **Relace:** krátkodobý přístupový token (15 min) + obnovovací token (30 dní nečinnosti) s rotací
  a detekcí zneužití; web v httpOnly cookie, iPhone v Keychain.
- **Face ID** na iPhonu: odemčení při startu aplikace a po 5 minutách v pozadí (lze vypnout v Účtu).
- **Role a tým:** obchodník / manažer / backoffice (i více rolí najednou), nadřízený, správa týmu
  pro manažera (založení s dočasným heslem, úprava rolí, deaktivace, obnovení přístupu).
- **Audit log** (přihlášení, změny uživatelů) bez osobních údajů; logy serveru bez hlaviček a vstupních dat.
- **Pracovní kalendář ČR** (svátky vč. Velikonoc, pracovní dny, pravidla eskalace a notifikací) – základ pro fázi 1c/1d.
- Obrazovky: Přihlášení, Můj den (zatím uvítání), Tým, Účet.
- Docker: image API a webu (Caddy), `infra/docker-compose.yml`; CI na GitHub Actions.
- 63 automatických testů (doménová pravidla, přihlášení, oprávnění, HTTP).


### Přidáno
- Specifikace projektu (`docs/SPEC.md`), backlog (`docs/BACKLOG.md`) a tento changelog.
- Odpovědi na otevřené otázky ve specifikaci (v0.2), návrh pravidel disciplíny aktivit.
- Složka `podklady/` pro ceníky, vzory nabídek, provize, loga a další podklady.
- Návrh architektury (`docs/ARCHITECTURE.md`) – čeká na schválení.
- SPEC v0.3: vlastní přihlášení, ranní a večerní přehledy, aktivita Doporučení, klidové víkendy a svátky, automatická cloudová záloha vytěžování, návrh automatických follow-upů a připomínek.
