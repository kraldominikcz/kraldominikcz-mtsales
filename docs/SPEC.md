# mtSALES – specifikace

> **Živý dokument.** Každá nová funkce nebo změna se nejdřív zapíše sem (včetně dopadu),
> teprve po schválení se programuje. Historie změn specifikace je na konci dokumentu.

| | |
|---|---|
| Verze specifikace | 1.9 (schváleny přehledy a grafy – krok 1e) |
| Stav | Schváleno – architektura, pravidla disciplíny, automatické follow-upy |
| Vlastník | manageTOGETHER s.r.o. |

## 1. Kontext

- Firma: manageTOGETHER s.r.o. (Zlín), partner Vodafone, B2B prodej telekomunikačních služeb v ČR.
- Aplikace: **mtSALES** – interní obchodní nástroj (lehké CRM) pro web a iOS:
  zákazníci, nabídky, follow-upy, aktivity, hovory, e-maily, dokumenty, reporty.
- Uživatelé: 8 lidí (obchodníci, manažer, backoffice).
- Rozhraní: čeština.
- Identifikátor iOS aplikace: `cz.managetogether.mtsales`

## 2. Principy vývoje

- **Modulárnost:** každá oblast (kontakty, pipeline, volání, e-mail, dokumenty…) je samostatný modul.
- **Řízení změn:** nová funkce/změna → aktualizace tohoto dokumentu → popis dopadu
  (databáze, jiné moduly, odhad práce) → schválení → implementace.
- Nezařazené nápady se vedou v [`BACKLOG.md`](BACKLOG.md) s prioritou.
- Změny databáze vždy přes migrace, data se nikdy neztrácí.
- Změny po verzích se vedou v [`CHANGELOG.md`](CHANGELOG.md).
- Vývoj po fázích; po každé fázi shrnutí + návod k otestování.
- Testy ke klíčové logice; malé commity s jasným popisem.

## 3. Technologie (výchozí návrh, finální volba v ARCHITECTURE.md)

- TypeScript monorepo
- ~~Expo (React Native) + Expo Router: jeden kód pro iOS i web~~ → **jen webová aplikace (PWA)**, technologie viz ARCHITECTURE (návrh A11)
- Backend: Node.js (TypeScript) + PostgreSQL
- Notifikace: web push + e-mail
- Vše spustitelné přes Docker

### 3.1 Platformy a distribuce (rozhodnuto – Q30, Q32)
**Jen webová aplikace, bez App Store.** Běží v **Safari** (Mac, iPhone, iPad) a **Google Chrome** (Mac, Windows,
Android) v aktuálních verzích a vypadá jako aplikace (PWA):
- „Přidat na plochu“ (Safari) / „Nainstalovat“ (Chrome): vlastní ikona, celá obrazovka bez lišty prohlížeče.
- Web push notifikace: Chrome vždy; na iPhonu a iPadu jen u aplikace přidané na plochu (iOS 16.4+).
  Proto jsou ranní/večerní přehledy a důležité připomínky vždy i e-mailem.
- Aktualizace okamžitě, bez schvalování Applem; žádný Apple Developer účet.
- **Odpadá:** zjištění délky hovoru přes CallKit (jen nativní aplikace) → délka hovoru přibližně (6.6).
- **Face ID / Touch ID:** přes **passkey** (WebAuthn) – návrh v 5 (Q33).
- Testy webu poběží v Chromiu i WebKitu (jádro Safari).
- **Dopad:** klientská aplikace se doporučuje přestavět z Expo na čistý web (React + Vite) – návrh A11 v ARCHITECTURE,
  odhad 1–2 dny (dotčeny jen obrazovky kroku 1a; API, databáze a logika beze změny). PWA (instalace, ikona)
  +1–2 dny v kroku 1d. Fáze 7 bez App Store a TestFlightu.

## 4. Hosting

- **Rozhodnuto (Q3):** aplikace a databáze běží v cloudu v EU (návrh: Hetzner, DE/FI).
- Mac Mini M4 (16 GB RAM, 256 GB SSD) stojí v kanceláři se stabilním garantovaným internetem a slouží:
  - pro **lokální AI** (vytěžování dokumentů, později přepisy hlasových poznámek),
  - jako **druhé místo pro zálohy** (lokální kopie databáze i dokumentů).
- Zálohy se ukládají **v cloudu i lokálně na Mac Mini** (pravidlo 3-2-1).
- Podrobnosti v [`ARCHITECTURE.md`](ARCHITECTURE.md).

## 5. Uživatelé a práva

| Role | Oprávnění |
|---|---|
| Obchodník | plná práce se svými zákazníky; u cizích zákazníků omezený pohled (viz 5.1) |
| Manažer | vidí vše + reporty + nastavení pravidel |
| Backoffice | úkoly backoffice |

- Jeden uživatel může mít **více rolí**. Manažeři jsou zároveň obchodníci (Q13) a platí pro ně
  **stejná pravidla a stejný tlak** jako pro ostatní obchodníky (viz 6.4.1).
- Každý uživatel má volitelně nastaveného **nadřízeného**, kterému chodí eskalace.
- Přihlášení: **vlastní přihlášení aplikace pro všechny** – e-mail + heslo + 2FA kódem z **Microsoft Authenticator**
  (TOTP). **Face ID / Touch ID / Windows Hello přes passkey** (schváleno, Q33): po prvním přihlášení si uživatel
  na zařízení uloží passkey a dál se přihlašuje jen otiskem/obličejem; TOTP zůstává pro první přihlášení
  a nové zařízení. Účet M365 není podmínkou (Q14: nemají ho všichni).

### 5.1 Viditelnost firem mezi obchodníky (Q11)
- Obchodníci **vidí i firmy, které řeší kolegové**, aby nevznikaly duplicity a dalo se navázat na souvislosti.
- Jedna firma = jedno IČO (žádné duplicity). Když obchodník zakládá firmu kolegy, aplikace mu ukáže vlastníka
  a nabídne „požádat o předání“ nebo „spolupracovat“.
- **Propojení firem** – aplikace co nejvíc vytěží data a ukáže souvislosti:
  stejný obor (CZ-NACE z ARES), stejná adresa/budova, stejné osoby (statutáři z ARES, kontaktní osoby
  se stejným jménem, e-mailem nebo telefonem), stejná e-mailová doména, stejná skupina/vlastník.
- **Rozhodnuto (Q15):** u cizí firmy obchodník vidí kartu firmy, kontakty, propojení, vlastníka,
  **služby včetně cen** a datum poslední aktivity. Obchody, nabídky a poznámky vidí jen vlastník a manažeři.

## 6. Funkce

### 6.1 Zákazníci a kontakty
- Firmy (IČO, adresa, …) + kontaktní osoby, načtení údajů podle IČO z ARES.
- Kompletní historie: hovory, e-maily, schůzky, poznámky, nabídky, dokumenty.
- Každý zákazník má přiděleného obchodníka; možnost předat zákazníka i s historií.
- Import stávajících dat z Excelu/CSV.

### 6.1.1 Obohacení dat z Merk.cz (NÁVRH – čeká na OK, Q25–Q27)
Firma má přístup k API Merk.cz. Návrh, jak ho využít (rozsah ověřím v dokumentaci Merku a podle vašeho tarifu):
- **Založení firmy podle IČO:** ARES (oficiální, zdarma) + Merk doplní, co ARES nemá: kontakty firmy
  (telefon, e-mail, web), velikost (počet zaměstnanců, obrat v pásmu), obor, osoby a jejich role.
  U každého údaje se ukládá zdroj a datum (ARES / Merk / ručně); ručně opravený údaj se nepřepisuje.
- **Propojení firem (5.1):** vazby osob a firem z Merku (stejný jednatel nebo vlastník, skupina firem)
  → „Související firmy“ na kartě zákazníka, včetně toho, kdo z kolegů je obsluhuje.
- **Telco potenciál:** z počtu zaměstnanců (a vozového parku, pokud ho Merk v tarifu poskytuje) odhad počtu SIM
  → vstup pro upsell tipy (6.5) a později lead scoring (B4).
- **Hledání nových zákazníků:** filtr podle oboru, kraje/okresu a velikosti → seznam firem → vybrané jedním klikem
  jako leady do pipeline s přiřazeným obchodníkem. Firmy, které už v mtSALES jsou (i u kolegů), se označí.
- **Hlídání změn:** pravidelná aktualizace (návrh 1× měsíčně u aktivních zákazníků) a upozornění obchodníkovi
  na důležitou změnu: insolvence, likvidace, změna jednatele nebo sídla.
- **Technicky:** vyměnitelný adaptér `CompanyDataProvider` (ARES, Merk); odpovědi se ukládají a znovu se
  nedotazují zbytečně (šetří kredity / limity tarifu). API klíč jen v proměnných prostředí serveru.
- **GDPR:** údaje o osobách pocházejí z veřejných rejstříků; kontakty se používají pro B2B obchod (oprávněný zájem),
  u kontaktu je vidět zdroj.
- **Dopad:**
  - DB: nové sloupce u firem (velikost, zaměstnanci, obrat, web, zdroj údajů), tabulka uložených odpovědí
    a změn, rozšíření `company_links`.
  - Moduly: `customers` (obohacení při založení), nový modul `prospecting` (hledání firem), `retention`
    (hlídání změn, fáze 2).
  - Odhad: obohacení a propojení +2–3 dny ke kroku 1b; hledání nových zákazníků +3–4 dny (samostatný krok 1b+);
    hlídání změn ve fázi 2 +1–2 dny.
  - Potřeba: API klíč (zadá se přes zabezpečený formulář, ne do chatu), povolení přístupu na api.merk.cz
    v prostředí vývoje, informace o tarifu (co obsahuje a kolik dotazů měsíčně).

### 6.1.2 Vlastní firemní databáze z veřejných zdrojů (schváleno – Q28; Merk API jen na kontakty)
Místo (nebo vedle) Merku postavit vlastní databázi firem z otevřených dat státu. Data Merku se nekopírují
(podmínky služby a ochrana databáze); vlastní databáze vzniká jen ze zdrojů, které jsou volně k použití.

| Zdroj | Co dává | Využití v mtSALES |
|---|---|---|
| ARES (API, zdarma) | název, sídlo, právní forma, obor CZ-NACE, datum vzniku, stav | karta firmy podle IČO |
| Veřejný rejstřík – otevřená data (justice.cz) | jednatelé, společníci, prokuristé, historie | propojení firem a osob, skupiny firem |
| RES (ČSÚ) | kategorie počtu zaměstnanců, obor | velikost firmy → odhad počtu SIM, hledání firem |
| Insolvenční rejstřík (ISIR) | insolvence | upozornění obchodníkovi, riziko |
| Registr plátců DPH | spolehlivost plátce, bankovní účty | riziko |
| Registr vozidel – otevřená data (ověřím rozsah) | vozidla firem | potenciál pro GPS / IoT SIM |
| Sbírka listin | účetní závěrky (PDF, skeny) | obrat, zisk – vytěžení lokální AI (fáze 4) |
| Weby firem | obecné kontakty (ústředna, info@), web | kontakty firmy – cíleně, ne hromadně |

- **Kontakty na konkrétní lidi** (jména, přímé e-maily, mobily) ve veřejných rejstřících **nejsou**. Získávají se
  z vlastní práce obchodníků, z webů firem, z vizitek (B2) a doporučení, případně z placené služby (Merk).
- **Pravidla pro oslovení:** studené e-maily a obchodní hovory mají v ČR zvláštní pravidla (zákon č. 480/2004 Sb.,
  zákon o elektronických komunikacích, GDPR – informační povinnost a právo vznést námitku). Doporučení:
  krátká konzultace s právníkem / pověřencem před hromadným oslovováním.
- **Dopad:**
  - DB: nový modul `registry` – vlastní tabulky firem, osob a vazeb (miliony záznamů), pravidelné importy.
  - Provoz: noční/týdenní stahování otevřených dat, místo na disku jednotky až desítky GB (cloud server).
  - Odhad: základ (ARES + veřejný rejstřík + RES + ISIR + DPH, propojení, karta firmy) 2–3 týdny;
    hledání nových zákazníků nad vlastní databází +1 týden; kontakty z webů firem +1–2 týdny;
    obraty ze Sbírky listin pomocí AI +2–3 týdny (fáze 4).
  - Údržba: státní zdroje občas mění formát → průběžná péče o importy.
- **Doporučení:** vlastní databáze pro rejstříková data a propojení (zdarma, bez limitů) + Merk API jen tam,
  kde přináší něco, co veřejné zdroje nemají (kontakty, odhady obratu) – pokud se vyplatí jeho cena.

### 6.2 Evidence služeb zákazníka (telco)
- Každé číslo/SIM: tarif, uživatel, cena, operátor, datum konce závazku.
- Totéž pro internet, TV a další služby.
- Evidence konkurence: u koho zákazník je, za kolik.

### 6.3 Pipeline obchodů
- Upravitelné fáze, výchozí: Lead → Kontaktován → Schůzka → Nabídka odeslána → Vyjednávání → Vyhráno / Prohráno.
- Výchozí důvody prohry (upravitelné manažerem): cena, zůstal u současného operátora, závazek u konkurence,
  nereaguje, jiné (s poznámkou).
- Produkty v obchodě (fáze 1): kategorie mobilní tarif, SIM, data, internet, TV, ostatní; množství a cena zadané ručně.
  Napojení na ceník Vodafone (6.14) přijde po nahrání ceníku.
- Zobrazení Kanban + seznam.
- Hodnota obchodu, produkty (mobilní tarify, SIM, internet, TV, …), očekávané datum uzavření.
- U prohraného obchodu povinný důvod.

### 6.4 Úkoly, follow-upy a vymáhání aktivit
- Úkoly s termínem navázané na zákazníka/obchod.
- Každý otevřený obchod **musí** mít naplánovaný další krok, jinak aplikace obchodníka upozorní.
- Připomínky před termínem a upozornění po termínu.
- Eskalace: úkol X dní po termínu → upozornění manažerovi.
- Ranní přehled dne pro každého obchodníka (push + e-mail).
- Obchod nelze posunout do další fáze bez zapsané aktivity.
- **Rozhodnuto (Q11, Q17):** eskalace na nadřízeného po **2 pracovních dnech** po termínu.
- **Víkendy a státní svátky ČR: žádné notifikace** (push ani e-mail). Co se o víkendu stane (např. nezapsaný
  hovor), objeví se v ranním přehledu nejbližšího pracovního dne. Termíny na víkend se počítají jako po termínu
  až od dalšího pracovního dne.

**Jak je to postavené (krok 1d):**
- **Kanály:** každé upozornění je vždy ve **zvonku** v aplikaci; navíc **do telefonu** (web push) a **e-mailem**.
  O víkendech a svátcích jen ve zvonku.
- **Do telefonu** jde jen obecný text bez jmen a názvů firem (např. „Máte nezapsaný hovor“); podrobnosti jsou
  až v aplikaci. Na iPhonu fungují upozornění jen u aplikace **přidané na plochu** (Safari → Sdílet →
  Přidat na plochu, iOS 16.4+); návod je v Účtu.
- **E-mailem** až po zřízení sdílené schránky Microsoft 365 (viz 11). Do té doby se e-maily neposílají,
  zbytek funguje.
- **Účet → Upozornění:** každý si zapne upozornění na svém telefonu/počítači (může jich být víc), vypne
  telefon nebo e-mail a vidí seznam svých zařízení; tlačítko „Poslat zkušební upozornění“.
- **Připomínka úkolu s časem:** 15 minut předem (telefon + zvonek). Úkoly bez času připomíná ranní přehled.
- **Eskalace:** každý pracovní den v 8:55 (před ranním přehledem). Úkol 2 pracovní dny po termínu → nadřízenému,
  jinak ostatním manažerům (6.4.1 bod 11); každý úkol jen jednou. Manažer ji vidí i v ranním přehledu.

### 6.4.2 Ranní a večerní přehled (Q17)
Každý pracovní den dvakrát – **ráno v 9:00** a **večer v 17:00** (Q19) –
přijde každému obchodníkovi (i manažerům) push + e-mail:
- **Rozpracovanost obchodních případů:** počet a hodnota otevřených obchodů podle fáze, obchody bez dalšího kroku,
  obchody bez aktivity déle než X dní, co se dnes posunulo / vyhrálo / prohrálo.
- **Počty aktivit** (den / týden / proti týdennímu cíli): telefonáty, schůzky, vytvořené a odeslané nabídky,
  e-maily, **získaná doporučení** a další typy aktivit.
- **Úkoly:** ráno plán dne a co propadlo; večer co zůstalo nesplněné a nezapsané hovory/schůzky.
- Skóre disciplíny (6.4.1).
- Manažeři navíc dostanou **týmovou verzi** (stejné údaje za každého člena týmu).

**Jak je to postavené (krok 1d):** přehled přijde jako upozornění (zvonek + telefon + e-mail) s krátkým shrnutím
(„3 úkoly na dnes, 1 po termínu, skóre 82“); celý se otevře v aplikaci na stránce přehledu nebo v e-mailu.
Obsahuje: skóre, týdenní plnění, ráno úkoly na dnes a po termínu, večer dnešní aktivity, nesplněné úkoly,
počet úkolů na zítřek a nezapsané hovory; obchody podle fáze (počet a měsíční hodnota), obchody bez aktivity
déle než 14 dní, večer co se dnes posunulo / vyhrálo / prohrálo; manažerům tým a eskalace. **První pracovní den
v týdnu** obsahuje ranní přehled i souhrn minulého týdne za celý tým (6.4.1 bod 12). Přehled dostane každý;
v Účtu si lze vypnout jen jeho posílání do telefonu a e-mailem – ve zvonku zůstane.

### 6.4.3 Získané doporučení (nový typ aktivity)
- Aktivita „Doporučení“ se zapisuje u firmy/kontaktu, který doporučil. Jedním klikem z ní vznikne
  **lead v pipeline** u doporučené firmy (načtené z ARES) se zdrojem „doporučení od …“.
- Počítá se v přehledech a reportech (kolik doporučení kdo získal a kolik z nich se proměnilo v obchod).

### 6.4.1 Disciplína aktivit – „přirozený tlak“ (schváleno – Q18)
Cíl: obchodníci (včetně manažerů) plní aktivity a follow-upy, protože jim to aplikace usnadňuje
a protože jsou výsledky vidět, ne kvůli ručnímu kontrolování.

**Tvrdá pravidla (aplikace nepustí dál):**
1. Posun obchodu do další fáze jen se zapsanou aktivitou od posledního posunu.
2. Prohraný obchod jen s důvodem; vyhraný obchod jen s vyplněnými produkty a hodnotou.
3. Otevřený obchod nelze uložit ani opustit bez **dalšího kroku** (úkol s termínem). Jediná cesta ven je
   naplánovat krok, nebo obchod uzavřít.
4. Po hovoru se hned otevře formulář zápisu. Nezapsaný hovor zůstává „visící“ (připomínka po 15 min
   a v souhrnu na konci dne).

**Měkká pravidla (tlak, ne blokace):**
5. **Domovská obrazovka „Můj den“**: nejdřív věci po termínu, pak dnešní úkoly, nezapsané hovory a obchody bez dalšího kroku.
6. **Režim „Nejdřív dořeš“**: kdo má obchody bez dalšího kroku nebo víc než N úkolů po termínu (výchozí N = 5),
   nemůže zakládat nové obchody, dokud to nedořeší. Prohlížet a volat může dál.
7. **Skóre disciplíny 0–100** pro každého (podíl obchodů s naplánovaným krokem, úkoly po termínu,
   nezapsané hovory, plnění týdenního cíle aktivit). Skóre **vidí celý tým**, manažery nevyjímaje.
8. **Týdenní cíle aktivit** (hovory, schůzky, nabídky) pro každého, nastavuje manažer. V aplikaci je ukazatel plnění.
   Výchozí cíl: **50 hovorů, 8 schůzek, 5 nabídek týdně** na obchodníka (lze měnit každému zvlášť).
9. **Ranní přehled v 9:00 a večerní přehled** (push + e-mail), obsah viz 6.4.2.
10. Nezapsané hovory a schůzky z dneška jsou ve večerním přehledu (samostatná připomínka 16:30 odpadá).
11. **Eskalace po 2 pracovních dnech** jde nadřízenému. Pokud nadřízeného nemá (nebo je to manažer sám),
    jde ostatním manažerům, takže nikdo eskalaci neunikne.
12. **Týdenní souhrn týmu** (pondělí ráno) všem: skóre disciplíny a aktivity každého. Je to základ žebříčku z backlogu (B5).

Vše je nastavitelné manažerem (prahy, časy, cíle, zapnutí/vypnutí pravidel 6–12).
O víkendech a svátcích se neposílá nic (viz 6.4).

**Jak je to postavené (kroky 1c a 1d):**
- Bod 1: aktivita se počítá, jen když byla zapsána **po** posledním posunu. Posun zpět je vždy povolen.
- Bod 3: nový obchod nejde založit bez dalšího kroku; poslední otevřený krok obchodu nejde splnit ani zrušit,
  dokud obchodník nenaplánuje další (aplikace se rovnou zeptá „Co bude dál?“). Uzavřením obchodu se otevřené
  kroky zruší.
- Bod 4 (krok 1d): po návratu z hovoru se otevře „Jak dopadl hovor?“ (viz 6.6). Nezapsaný hovor = kliknutí na
  číslo bez zápisu starší 15 minut: připomínka do telefonu a e-mailem, sekce „Nezapsané hovory“ v Můj den,
  večerní přehled a skóre.
- Bod 6: blokuje se při **víc než N** úkolech po termínu (výchozí N = 5). Obchod bez dalšího kroku díky bodu 3
  vzniknout nemůže.
- Bod 7 – **výpočet skóre** (0–100, zaokrouhleno):
  - 35 % **další kroky včas** = podíl otevřených obchodů, jejichž další krok není po termínu (bez obchodů 100 %);
  - 25 % **úkoly po termínu** = 100 − 20 bodů za každý úkol po termínu (min. 0);
  - 10 % **zapsané hovory** = 100 − 25 bodů za každý nezapsaný hovor (min. 0) – od kroku 1d;
  - 30 % **plnění týdenních cílů** = průměr za hovory, schůzky a nabídky; počítá se **průběžně** – v pondělí
    se čeká 1/5 cíle, v úterý 2/5, v pátek celý (pracovní dny ČR, svátky se nepočítají).
  - (Do kroku 1c bylo 40/30/30 bez hovorů; váhy se posunuly, aby se vešla část za hovory.)
  - Každý pracovní den v 16:55 se skóre všech uloží (snímek) – pro týdenní souhrn, žebříček a grafy (1e).
- Bod 8: cíle nastavuje manažer v Nastavení (výchozí pro všechny + zvlášť pro každého obchodníka).
- Skóre a týdenní plnění všech vidí každý v záložce **Tým**.

### 6.5 Retence podle konce závazků
- Automatické úkoly 6, 3 a 1 měsíc před koncem závazku.
- Přehled „končící závazky“ pro obchodníka i manažera.
- Upsell tipy: zákazník má mobily, ale ne internet/TV → upozornit.

### 6.6 Volání
- Klik na číslo → klasický hovor v telefonu (`tel:` odkaz), žádné VoIP.
- Aplikace zapíše pokus o hovor (kdo, komu, kdy) do historie.
- Po návratu do aplikace hned zobrazí formulář: výsledek, poznámka, další krok, posun v pipeline.
- Když obchodník aktivitu nezapíše, připomene mu to notifikací (např. po 15 min).
- ~~CallKit~~ (jen nativní aplikace, Q30): **přibližná délka hovoru** = doba od kliknutí na číslo do návratu do aplikace;
  ve formuláři je předvyplněná, označená „přibližně“ a dá se opravit.
- **Omezení:** iOS nedovoluje nahrávat hovory ani číst výpis hovorů – neimplementovat.
- Na webu: `tel:` odkaz + ruční zápis.

**Jak je to postavené (krok 1d):**
- Čísla u firmy a u kontaktů jsou klikací. Klik otevře hovor v telefonu a aplikace si zapíše pokus o hovor
  (jen u firmy, kterou obchodník smí upravovat; ostatním se jen vytočí číslo).
- Po návratu do aplikace se hned otevře **„Jak dopadl hovor?“** s firmou, kontaktem a přibližnou délkou;
  stačí doplnit výsledek, poznámku a případně další krok. Tlačítka „Zapíšu později“ a „Nevolal(a) jsem“
  (omylem kliknuté číslo – pokus se zahodí).
- Na počítači, kde aplikace při hovoru do pozadí neodejde, se ukáže lišta „Probíhá hovor – Zapsat hovor“.
- Nezapsaný hovor po 15 minutách → připomínka (telefon + e-mail), odkaz z ní rovnou otevře zápis.

### 6.7 E-mail
- Nabídky se odesílají z aplikace z firemní adresy. Doména: **návrh v Q2, čeká na ověření dostupnosti**.
  E-mail poběží na **Microsoft 365 (Exchange Online / Outlook)**.
- Odpověď zákazníka dojde obchodníkovi, který nabídku poslal, a uloží se do historie kontaktu.
- **Rozhodnuto (Q2):** napojení přes **Microsoft Graph API**. E-mail odchází ze skutečné schránky obchodníka
  (je vidět i v jeho Outlooku v Odeslaných), odpovědi zachytí Graph change notifications (webhook)
  a spárují se podle vlákna (conversationId) a interní hlavičky s ID nabídky.
- Obchodníci **bez M365 schránky** (Q14): dokoupí se licence. Návrh **Microsoft 365 Business Basic**
  (schránka + Teams + OneDrive), minimum **Exchange Online Plan 1** (jen schránka). Pro aplikaci stačí obojí (Q20).
- **Zjištěno (Q34): obchodníci mají schránky `@vodafone.com`, které spravuje Vodafone.** Aplikace se k nim
  nemůže připojit bez souhlasu správců Vodafonu a odesílat z aplikace „jako @vodafone.com“ nelze (podvržený
  odesílatel by skončil ve spamu a porušoval by pravidla Vodafonu). **Návrh (NÁVRH – čeká na OK, Q38–Q40):**
  - **A – doporučeno: vlastní firemní schránka pro aplikaci** (např. `jan.novak@managetogether.cz`):
    nabídky a automatické follow-upy odchází z aplikace z této schránky; odpovědi zákazníků se uloží do aplikace
    **a zároveň se přepošlou do schránky @vodafone.com** (a/nebo si obchodník tuto schránku přidá do Outlooku
    vedle vodafone.com). Potřeba: vlastní doména a Microsoft 365 pro manageTOGETHER (cca 4–6 € / osoba / měsíc).
    **Doména (Q39, návrh):** ne obecný název typu `firemni-reseni.cz` (nevzbuzuje důvěru, snadno se zamění
    s podvodem, spamové filtry ho neznají, nejspíš je obsazený), ani nic s „vodafone“ (ochranná známka). Doporučeno
    **podle pořadí:** 1) subdoména `nabidky.managetogether.cz` (např. `dominik.kral@nabidky.managetogether.cz`) –
    nic se nekupuje, oddělená pověst odesílání, jasně patří partnerovi; 2) přímo `@managetogether.cz`;
    3) samostatná doména se jménem firmy (např. `managetogether-business.cz`). V podpisu „Partner Vodafone Business“.
    Nutné nastavit SPF, DKIM a DMARC (Claude připraví přesné DNS záznamy).
  - **B – doplněk k A: „skrytá kopie do mtSALES“** – každý obchodník má osobní adresu; když píše z Outlooku
    @vodafone.com, dá ji do skryté kopie (BCC) a e-mail se uloží k zákazníkovi. Odpověď zákazníka na takový e-mail
    přijde jen do vodafone.com – do aplikace ji obchodník přepošle (automatické přeposílání ven Vodafone nejspíš
    blokuje).
  - **C – zeptat se Vodafone IT**, zda povolí aplikaci přístup ke schránkám partnerů (Microsoft Graph). Pokud ano,
    funguje vše přímo z @vodafone.com. Málo pravděpodobné, ale stojí za dotaz – text žádosti připraví Claude.
  - **D – bez správce, hned (doporučeno do odpovědi Vodafonu):** nabídky jsou pod značkou Vodafone Business
    s adresou @vodafone.com (viz vzor nabídky), proto e-maily odchází z Outlooku @vodafone.com:
    - aplikace **připraví e-mail** (text ze šablony + PDF nabídky) a obchodník ho jedním klikem otevře
      v Outlooku jako koncept a odešle; **skrytá kopie do mtSALES** je předvyplněná → e-mail se uloží k zákazníkovi,
    - **odpověď zákazníka** obchodník jedním přeposláním na svou adresu mtSALES uloží do historie
      (ruční přeposlání funguje i tam, kde je automatické zakázané),
    - **automatické follow-upy (6.7.1)** v této variantě nejdou odeslat samy: aplikace v daný den připomene
      a připraví text, obchodník odešle jedním klikem; když přijde odpověď (přeposlaná), sekvence se zastaví.
    - Přechod na C nebo A později nic nerozbije – mění se jen adaptér `MailProvider`.
  - **E – osobní doména každého obchodníka (zvoleno – Q41–Q43):** např. `dominik-kral.cz`
    – stejná doména jako osobní web obchodníka (leady z webů, B6) → jednotná osobní značka.
    - **Technicky (doporučeno):** jeden Microsoft 365 účet manageTOGETHER, do něj přidané všechny domény
      obchodníků; každý má schránku na své doméně. Správcem jste vy → plná automatika jako ve variantě A
      (odesílání z aplikace, automatické follow-upy, odpovědi do aplikace + kopie do @vodafone.com).
      Jedno napojení aplikace pro všechny domény. Náklady: doména cca 200–300 Kč/rok + schránka cca 4–6 €/měsíc.
    - **Adresa:** nedoporučeno `vodafone@…` – slovo Vodafone v adrese může porušovat pravidla značky pro partnery
      a zákazníkům i spamovým filtrům připomíná podvodný e-mail. Doporučeno `dominik@dominik-kral.cz` nebo
      `obchod@dominik-kral.cz`, v podpisu „Partner Vodafone Business“.
    - **Vlastnictví:** domény a schránky by měla vlastnit firma (kontinuita při odchodu obchodníka, GDPR –
      firma je správce údajů zákazníků); při odchodu se schránka přesměruje na nástupce.
    - Každá doména potřebuje DNS záznamy SPF, DKIM, DMARC (Claude připraví).
    - **Dopad na aplikaci:** u uživatele se nastaví jeho e-mailová adresa pro komunikaci; jinak beze změny
      (stejný adaptér M365). Fáze 3.
  - **Dopad:** modul `email` – adaptér `MailProvider` má implementace „vlastní M365“ a „BCC/přeposlání“
    (příjem přes webhook / sdílenou schránku); DB: e-mailové zprávy, osobní BCC adresy. Fáze 3, odhad +2–3 dny
    oproti původnímu plánu.
- Pokud vznikne vlastní M365 (varianta A): všechny e-maily zákazníkům jdou ze **schránky obchodníka přes M365**. Odpovědi tak chodí jemu a vše je
  i v Outlooku. Systémové e-maily (přehledy, upozornění pro tým) jdou ze sdílené schránky `mtsales@<doména>`,
  která licenci nepotřebuje. Žádná další e-mailová služba není potřeba.

### 6.7.1 Automatické follow-upy a připomínky (schváleno – Q22)
Nabídky i follow-upy se posílají **z aplikace**, follow-upy i **automaticky**.

**Follow-up sekvence po odeslání nabídky** (šablony a časy nastavuje manažer, obchodník je může u konkrétní nabídky
upravit nebo pozastavit). Výchozí návrh:
1. Den 0: odeslání nabídky ze schránky obchodníka.
2. +3 pracovní dny bez odpovědi: automatický e-mail „Dostal jste naši nabídku?“.
3. +5 pracovních dní: úkol pro obchodníka „Zavolat k nabídce“ (s připomínkou).
4. +10 pracovních dní: druhý automatický e-mail a pak úkol „Rozhodnout: pokračovat / prohráno“.
- Sekvence se **sama zastaví**, když zákazník odpoví (zachyceno přes M365), nabídku přijme/odmítne
  nebo obchodník změní stav.
- Automatické e-maily vypadají jako běžný e-mail obchodníka (jeho podpis, jeho schránka), ne jako hromadná rozesílka.
- Režim pro každou šablonu: **odeslat automaticky** (výchozí, Q22) nebo **připravit koncept ke schválení** (obchodník jen klikne „Odeslat“).

**Připomínky hovorů a schůzek:**
- **Obchodník:** push + e-mail před naplánovaným hovorem/schůzkou (výchozí 15 min před, nastavitelné).
- **Zákazník:** při naplánování hovoru/schůzky dostane **pozvánku do kalendáře** (Outlook/Google/Apple ji umí přijmout)
  a **připomínkový e-mail** (výchozí den předem).
- **Zpráva na telefon (Q23, Q24):** pokud má zákazník **WhatsApp**, přijde připomínka přes **WhatsApp Business**,
  jinak **SMS**. Viz 6.7.2.
- Zákazník může v připomínce kliknout „Potvrdit / Přeplánovat“. Odpověď se zapíše do historie a upozorní obchodníka.

### 6.7.2 WhatsApp Business a SMS (NÁVRH – čeká na OK, Q24)
- Pořadí: **WhatsApp → když doručení selže (zákazník WhatsApp nemá) → SMS**. Aplikace si u kontaktu zapamatuje,
  který kanál funguje, a příště ho použije rovnou.
- WhatsApp Business Platform (oficiální API od Meta): zprávy, které začíná firma, musí být **předem schválené šablony**
  (např. „Dobrý den, připomínáme hovor s {obchodník} zítra v {čas}. Potvrdit / Přeplánovat“). Platí se za zprávu.
- **Souhlas zákazníka:** WhatsApp vyžaduje souhlas se zasíláním zpráv. U kontaktu bude volba
  „Souhlasí s připomínkami přes WhatsApp/SMS“; bez souhlasu jde jen e-mail.
- Zprávy obsahují jen nezbytné údaje (jméno obchodníka, datum, čas), žádné ceny ani obsah nabídek.
- Návrh poskytovatele: jeden poskytovatel pro **WhatsApp i SMS s automatickým přepnutím**, což je jednodušší.
  Alternativa je přímé napojení na Meta + česká SMS brána. Rozhodne se ve fázi 3, v kódu bude vyměnitelný adaptér.
- **Dopad:** modul `automations` + nový adaptér `messaging` (WhatsApp, SMS, přepnutí), u kontaktu souhlas
  a preferovaný kanál, tabulka odeslaných zpráv se stavem doručení. Fáze 3, odhadem +2–3 dny práce.
- **Úkol pro zadavatele:** ověření firmy v Meta Business (Meta Business Manager), telefonní číslo pro WhatsApp Business.

**Pravidla pro zákazníky:**
- Automatické e-maily a připomínky zákazníkům chodí **jen v pracovní dny v pracovní době** (8–17 h),
  nikdy o víkendech a svátcích.
- Automatické e-maily obsahují odkaz „Nepřeji si další připomínky“ (GDPR). Kontakt je pak z automatik vyřazen
  a obchodník dostane upozornění.

**Dopad:** modul `email` + nový modul `automations` (sekvence, kroky, zařazení nabídek do sekvence),
`tasks`, `notifications`, kalendář přes M365 (Graph Calendar). DB: nové tabulky pro sekvence a připomínky.
Patří do **fáze 3**, kterou to zvětší odhadem o třetinu.
- Šablony e-mailů pro follow-upy.
- Volitelně: sledování otevření nabídky.

### 6.8 Nabídky
- Šablony nabídek → PDF s logem.
- **Povinně:** pokud je součástí řešení TV, nabídka musí obsahovat stránku se seznamem TV programů.
- Verze a stavy (koncept, odesláno, přijato, odmítnuto).
- Elektronický podpis nabídky/dodatku zákazníkem (navrhnout službu).
  - **Rozhodnuto (Q8):** firma má **DocuSign**. Pro aplikaci není nutný; napojení bude **volitelné**
    přes adaptér (odeslat k podpisu → stav podpisu → podepsané PDF do dokumentů).
- **Vzor nabídky dodán** (`podklady/02-vzor-nabidky/`, 8 stran, značka Vodafone Business): souhrn (bonus na zařízení,
  měsíčně po slevě, exkluzivní sleva, délka smlouvy, tabulka čísel a tarifů), sezónní akce a bonus na zařízení,
  streaming, tarify (zvolené + další), pevný internet a roaming, Vodafone TV (základ + balíčky), **přehled TV programů**,
  další kroky, obchodní podmínky a kontakt na obchodníka; patička „DŮVĚRNÉ“ na každé straně. Ceny bez DPH.
  PDF bude generované z HTML šablony (Gotenberg) v tomto rozvržení; sekce se zapínají podle obsahu nabídky
  (např. TV a TV programy jen při TV).
- Seznam TV programů dodá zadavatel do `podklady/03-tv-programy/` (Q9). Seznam bude v aplikaci
  verzovaný podle TV balíčku.

### 6.9 Srovnávací kalkulačka
- Nahrání vyúčtování od současného operátora (O2, T-Mobile…).
- Vytěžení čísel, tarifů a cen, porovnání s nabídkou Vodafone, výpočet úspory.
- Z výsledku jedním klikem vytvořit nabídku.

### 6.10 Dokumenty a vytěžování dat
- Nahrávání k zákazníkovi: PDF, skeny, fotky z iPhonu, Excel.
- Vytěžení (OCR + AI): smlouvy, faktury, seznamy SIM, vyúčtování
  → strukturovaná data (čísla, tarify, ceny, konec závazku).
- **Rozhodnuto (Q7, Q16):** vytěžování běží **primárně lokálně na Mac Mini** (lokální OCR + lokální jazykový model).
  **Když Mac Mini neběží, automaticky se zapne záložní zpracování v cloudu** (AI služba přes API), aby obchodník
  nečekal. Které dokumenty šly do cloudu, se zapisuje do audit logu; manažer může zálohu vypnout.
  Před spuštěním zálohy je potřeba smlouva o zpracování osobních údajů (DPA) s poskytovatelem AI.
- Obchodník vytěžená data zkontroluje a potvrdí, než se uloží.
- Fulltextové vyhledávání v dokumentech.

### 6.11 Provize
- Pravidla provizí (nastaví manažer).
- Výpočet podle firemního Excelu se vzorcem, který zadavatel dodá do `podklady/04-provize/` (Q5),
  spolu s manuálem. Pravidla budou verzovaná, aby staré provize zůstaly spočítané podle starých pravidel.
- Obchodník vidí: vydělané provize, čekající provize, potenciál v pipeline.

### 6.12 Reporty
- Pipeline podle obchodníka a fáze, aktivity za období, úspěšnost.
- Končící závazky, provize, cíle a plnění.
- Týdenní automatický report pro manažera.
- Export do Excelu a PDF.

### 6.12.1 Přehledy a grafy podle období (schváleno – Q48–Q51)
Požadavek zadavatele (2026-12-06): grafy a měření **za den, týden, měsíc, čtvrtletí a rok**.
Část reportů z fáze 5 tím přesouváme dopředu – vše, co jde spočítat z dat, která už aplikace má.

**Období:** Dnes · Tento týden · Tento měsíc · Toto čtvrtletí · Tento rok, šipkami i minulá období
(minulý týden, minulý měsíc…). Týden pondělí–neděle, čtvrtletí podle kalendáře (Q1 = leden–březen),
vše v pražském čase a s pracovními dny ČR. U každého čísla **porovnání s minulým obdobím** (▲ +12 %)
a, až budou data, **se stejným obdobím loni** (Q49).

**Čísla (dlaždice nahoře):**
- Aktivity: hovory (z toho dovoláno), schůzky, e-maily, nabídky, doporučení – **proti cíli za období**.
  Cíl za období se odvodí z týdenního: týdenní cíl × pracovní dny v období ÷ 5 (Q50).
- Obchody: nové, vyhrané (počet a **měsíční hodnota**), prohrané, **úspěšnost** (vyhrané ÷ uzavřené),
  průměrná doba od založení do výhry, hodnota otevřených obchodů.
- Disciplína: průměrné skóre za období, úkoly po termínu.

**Grafy:**
1. **Aktivity v čase** – sloupce podle typu, čára = cíl. Rozpad podle období: týden po dnech, měsíc po dnech,
   čtvrtletí po týdnech, rok po měsících.
2. **Trychtýř obchodů** – kolik obchodů a jaká hodnota je v každé fázi.
3. **Vyhrané obchody v čase** – měsíční hodnota vyhraných obchodů (sloupce) a úspěšnost (čára).
4. **Důvody proher** – které důvody se opakují.
5. **Skóre disciplíny v čase** – čára po dnech / týdnech; historie se začne ukládat od nasazení (denní snímek
   v 17:00, krok 1d), zpětně ji dopočítat nejde.
6. **Srovnání obchodníků** – aktivity a skóre vedle sebe (základ žebříčku B5).

**Kde:** nová položka menu **Přehledy** (mezi Obchody a Tým). Obchodník vidí sebe, manažer přepíná
obchodníka / celý tým. Na „Můj den“ přibude malý graf „tento týden po dnech“.
**Kdo co vidí (Q48, návrh):** aktivity a skóre všech vidí každý (stejně jako Tým v 6.4.1);
**peníze** (hodnota vyhraných a otevřených obchodů) jen vlastník a manažeři – v souladu s 5.1.
Na telefonu se grafy skládají pod sebe, dlaždice ve dvou sloupcích.

**Později (zůstává ve fázi 2–5):** končící závazky (2), odeslané a přijaté nabídky (3), provize (5),
export do Excelu a PDF (5), automatický týdenní report e-mailem (1d / 5).

**Dopad:**
- *Databáze:* žádná změna stávajících tabulek; čísla se počítají z aktivit, obchodů a historie fází.
  Nová tabulka `discipline_snapshots` (denní skóre na obchodníka) a indexy pro rychlé dotazy podle data.
  Jen přidání (migrace bez rizika pro data).
- *Moduly:* nový modul `reports` (jen čte, nic nemění); výpočet období a cílů za období v `packages/domain`
  (čisté funkce s testy – použijí je i ranní a večerní přehledy z 1d); nová stránka ve webu.
  Grafy přes knihovnu `@mantine/charts` (stejná rodina jako současné UI, verze 9.8.2).
- *Odhad:* **~4 pracovní dny** (období a cíle 1 den, API 1 den, stránka a grafy 1,5 dne, testy a ladění na
  telefonu 0,5 dne). Graf skóre v čase se naplní až po kroku 1d.
- *Zařazení (Q51, schváleno):* **krok 1e hned po 1d** – 1d přidá plánovač (denní snímky skóre) a ranní/večerní
  přehledy, které použijí stejné výpočty období.

### 6.13 Napojení na stávající CRM / backoffice
- Stávající CRM: **[DOPLNIT název + odkaz na API dokumentaci, pokud existuje]**.
- Úkoly pro backoffice (přenos čísel, dodatky, aktivace SIM…) se předávají do CRM.
- Sledování přenosu čísel: stavy, termíny, upozornění při zaseknutí.
- Integrace přes vyměnitelný adaptér.
- Pokud API není nebo je nevhodné: navrhnout vlastní backoffice modul (fronta úkolů, stavy, komentáře)
  a zhodnotit, co je efektivnější.
- **Rozhodnuto (Q1):** stavíme **vlastní backoffice modul**. Rozhraní adaptéru na externí CRM bude
  připravené. Zadavatel má k CRM token a příkaz pro Claude Code, napojení zhodnotíme ve fázi 6.
  Token se **nikdy nevkládá do chatu ani do repozitáře**, předá se přes zabezpečený formulář prostředí.

## 7. Bezpečnost a GDPR

- Šifrování, přístup podle rolí, audit log (kdo co viděl/změnil).
- Data v EU, pravidelné zálohy.
- Export a výmaz údajů osoby na žádost.
- Žádné osobní údaje v logech.

### 6.14 Ceník a katalog produktů (Q4)
- Ceník Vodafone dodá zadavatel do `podklady/01-cenik-vodafone/`.
- V aplikaci ho spravuje manažer; import z Excelu, **verzovaný** (nabídka si drží verzi ceníku,
  ze které vznikla).

### 6.16 Weby obchodníků – leady, doporučení, recenze (schváleno – Q44–Q47)
Každý obchodník má vlastní web na své doméně (6.7 E, např. `dominik-kral.cz`). Základem je existující
**„Šablona webu obchodníka“** (artefakt zadavatele): úvod se statistikami, O mně, 12 služeb, kalkulačka úspory,
Proč se mnou, **Doporučte nás** (odměna 2 000 Kč), **Recenze**, **Kontakt** (poptávka), patička s provozovatelem
manageTOGETHER s.r.o. Formuláře šablony zatím nikam neodesílají – napojí se na mtSALES.

- **Jedna šablona, data z mtSALES:** v aplikaci sekce „Můj web“ – jméno, kontakty, působnost, roky praxe,
  počet klientů, text O mně, fotka; manažer spravuje společné části (služby, ceny v kalkulačce, odměnu za doporučení).
  Změna se na webu projeví okamžitě, bez programátora.
- **Poptávka a kalkulačka → lead v pipeline** přiděleném majiteli webu (zdroj „web“, výsledek kalkulačky v poznámce),
  okamžité upozornění obchodníkovi (push + e-mail), kontrola duplicit podle IČO/e-mailu (i u kolegů).
- **Doporučení → lead + aktivita „Doporučení“ (6.4.3)** u doporučitele; evidence odměny: nárok vzniká
  po vyhraném obchodu, stav „čeká / vyplaceno“.
- **Recenze:** po vyhraném obchodu (resp. aktivaci) aplikace pošle zákazníkovi žádost o hodnocení (e-mail / SMS /
  WhatsApp) s odkazem na formulář na webu obchodníka → hodnocení se uloží jako „ke schválení“ → obchodník nebo
  manažer schválí → objeví se na webu. Jen se souhlasem se zveřejněním. Navazuje na NPS (B7).
- **Provoz:** všechny weby na stejném serveru jako aplikace (Caddy, automatické HTTPS pro každou doménu),
  formuláře odesílají na `/api/public/…` na stejné doméně webu. Ochrana proti spamu (skryté pole, limit odeslání,
  kontrola rychlosti vyplnění), bez sledovacích cookies → bez cookie lišty.
- **GDPR:** souhlas ve formulářích, stránka „Zásady ochrany osobních údajů“ (provozovatel manageTOGETHER),
  doporučitel potvrzuje souhlas doporučeného; nevyužité leady se po stanovené době anonymizují.
- **Vzhled:** šablona má zatím tyrkysovou a oranžovou → návrh převést na firemní červenou (Q45); ukázkové recenze
  nahradí skutečné z aplikace.
- **Dopad:** nové moduly `websites` (profily webů, generování), `leads` (veřejný příjem poptávek, doporučení,
  antispam), `reviews` (žádosti, schvalování); DB: profily webů, poptávky, doporučení a odměny, recenze.
  Navazuje na pipeline (1c), notifikace (1d) a domény (6.7 E). **Odhad ~2 týdny**, návrh zařadit jako samostatný
  krok hned po fázi 1 (leady potřebují pipeline).

### 6.15 Data na startu (Q6)
- **Začínáme od nuly**, bez hromadného importu. Zákazníky a data přidáváme postupně, přechod z původního
  způsobu práce je postupný. Import z Excelu/CSV (6.1) zůstává, ale ne jako priorita fáze 1.

## 8. Fáze

| # | Fáze | Obsah | Stav |
|---|---|---|---|
| 1 | Základ | přihlášení, role, zákazníci, ARES, evidence služeb, pipeline, úkoly, notifikace, volání, přehledy a grafy (1e) | probíhá – 1a až 1d hotovo, další 1e |
| 2 | Retence | konce závazků + upsell tipy | čeká |
| 3 | E-mail a nabídky | PDF, e-podpis | čeká |
| 4 | Dokumenty | vytěžování, srovnávací kalkulačka | čeká |
| 5 | Provize a reporty | | čeká |
| 6 | CRM / backoffice | napojení + přenos čísel | čeká |
| 7 | Nasazení | cloud v EU, zálohy, instalace webové aplikace na zařízení týmu | čeká |

## 9. Otevřené otázky

| # | Otázka | Odpověď |
|---|---|---|
| Q1 | Jaké CRM používáme a má API? | Vlastní backoffice modul; CRM má token, napojení zhodnotíme ve fázi 6. |
| Q2 | Na čem běží firemní e-mail a z jaké domény posílat nabídky? | Microsoft 365 (Outlook/Exchange). Doménu navrhuje Claude, dostupnost ověří zadavatel. |
| Q3 | Mac Mini, nebo cloud? | Cloud EU pro aplikaci; Mac Mini (kancelář, garantovaný internet) pro lokální AI a zálohy. |
| Q4 | Odkud brát ceník a katalog produktů Vodafone? | Zadavatel dodá do `podklady/`, verzovaně. Včetně vzoru nabídky. |
| Q5 | Jak se počítají provize? | Excel se vzorcem + manuál dodá zadavatel do `podklady/04-provize/`. |
| Q6 | Jaká data máme k importu a v jakém formátu? | Začínáme od nuly, přechod postupný. |
| Q7 | Smí AI zpracovávat dokumenty v cloudu? | Ne, lokálně na Mac Mini, s možností zálohy (viz Q16). |
| Q8 | Služba pro e-podpis? | DocuSign, volitelné napojení. |
| Q9 | Odkud seznam TV programů? | Zadavatel dodá do `podklady/03-tv-programy/`. |
| Q10 | Apple Developer účet, logo? | Účet zatím není – úkol pro zadavatele (viz 11). Loga dodá zadavatel. |
| Q11 | Eskalace, ranní přehled, viditelnost? | Eskalace po 2 dnech, přehled v 9:00, obchodníci vidí firmy kolegů + propojení. |
| Q12 | Způsob 2FA? | Microsoft Authenticator, na iPhonu Face ID po prvním přihlášení. |
| Q13 | Jsou manažeři i obchodníci? | Ano; stejný tlak na všechny. |
| Q14 | Máte M365 tenant a mají všichni licenci (Exchange schránku)? | Ne všichni → vlastní přihlášení pro všechny. |
| Q15 | Co přesně vidí obchodník u firmy kolegy? | Kartu, kontakty, propojení, vlastníka, služby **včetně cen**, poslední aktivitu. |
| Q16 | Záloha lokálního vytěžování? | Když Mac Mini neběží, automaticky cloud. |
| Q17 | Pracovní dny? | Eskalace po 2 dnech; přehled ráno i večer (rozpracovanost + počty aktivit); víkendy a svátky bez notifikací. |
| Q18 | Schvaluješ pravidla disciplíny 6.4.1? | Ano. |
| Q19 | V kolik posílat večerní přehled? | 17:00. |
| Q20 | E-mail pro lidi bez M365? | Dokoupit licenci (návrh Business Basic, minimum Exchange Online Plan 1). |
| Q21 | Schvaluješ architekturu (`ARCHITECTURE.md`)? | Ano. |
| Q22 | Automatické follow-upy a připomínky (6.7.1)? | Ano, výchozí automatické odeslání, u šablony lze přepnout na koncept. |
| Q23 | SMS připomínky zákazníkům? | Ano. |
| Q24 | WhatsApp Business připomínky (6.7.2), SMS jako záloha? | Požadavek zadán, návrh v 6.7.2 čeká na OK. |
| Q25 | Merk.cz: jaký máte tarif – které údaje obsahuje (kontakty, finance, vazby, vozidla, hledání, hlídání) a limit dotazů? | – (upřesní se, až dojde na napojení kontaktů) |
| Q26 | Hledání nových firem? | Ano, nad vlastní databází (6.1.2); oprávnění upřesníme v tom kroku. |
| Q27 | Obohacení a propojení v 1b? | Ano: v 1b ARES + veřejný rejstřík (propojení). |
| Q28 | Vlastní firemní databáze? | **Ano** – rejstříková data a propojení vlastní; Merk API jen na kontakty. |
| Q29 | Které funkce Merku dnes reálně používáte (hledání firem, kontakty, finance, hlídání, export)? | – |
| Q30 | Platformy (3.1)? | **Jen webová aplikace (PWA) v Safari a Chrome, bez App Store.** |
| Q31 | App Store: neveřejná aplikace, nebo Custom App? | Odpadá (Q30). |
| Q32 | Přestavět klienta na React + Vite? | **Ano** (A11). |
| Q33 | Face ID / Touch ID přes passkey? | **Ano.** |
| Q34 | E-mail: vlastní M365, nebo schránky spravované Vodafonem? | **Schránky `@vodafone.com` spravované Vodafonem.** |
| Q38 | Smí obchodník psát zákazníkům z jiné adresy než @vodafone.com? | Pravděpodobně ne – nabídky jsou pod značkou Vodafone Business s @vodafone.com → doporučena varianta D, souběžně dotaz C. |
| Q39 | Máte vlastní doménu (`managetogether.cz`) a e-mail na ní? Chcete ho pro aplikaci zřídit (varianta A)? | – Zadavatel zvažuje samostatnou doménu pro komunikaci k nabídkám (např. `firemni-reseni.cz`); doporučení v 6.7 A. |
| Q40 | Zkusit požádat Vodafone IT o přístup aplikace ke schránkám (varianta C)? | – |
| Q41 | Osobní domény (E): kdo je bude vlastnit? | **Firma.** |
| Q42 | Osobní domény (E): tvar adresy? | Zvažováno `partner.vodafone@jmeno-prijmeni.cz`; doporučeno `jmeno@jmeno-prijmeni.cz` + zobrazované jméno „Jméno Příjmení – Partner Vodafone Business“. Slovo Vodafone v adrese jen s písemným souhlasem Vodafonu. |
| Q43 | Osobní domény (E): poskytovatel e-mailu? | **Jeden Microsoft 365 pro všechny domény.** |
| Q44 | Weby obchodníků: kdo postaví a provozuje? | **Claude ze šablony, obsah z mtSALES.** |
| Q45 | Weby: barvy? | **Firemní červená.** |
| Q46 | Weby: odměny za doporučení? | **Evidovat v aplikaci, výše 2 000 Kč (nastavitelné).** |
| Q47 | Weby: kdy? | **Samostatný krok hned po fázi 1.** |
| Q35 | Testovací verze na internetu (cloud, HTTPS)? | **Ano** – potřeba účet Hetzner (zadavatel) a doména. |
| Q36 | Doména pro aplikaci: `app.<doména>` a `test.<doména>` – vlastníte `managetogether.cz`? | Návrh přijat; ověřit, že doménu vlastníte a máte přístup k DNS. |
| Q37 | Ikona aplikace – varianta A/B/C/D? | – Barvy převzaty z loga manageTOGETHER (červená `#E60000`, šedá `#C1C1C1`); ikona zatím dočasná červená „mt SALES“. |
| Q48 | Přehledy (6.12.1): aktivity a skóre vidí všichni, peníze jen vlastník a manažeři? | **Ano.** |
| Q49 | Přehledy: porovnávat s minulým obdobím i se stejným obdobím loni? | **Obojí.** |
| Q50 | Přehledy: cíle za měsíc/čtvrtletí/rok odvodit z týdenních? Chcete navíc finanční cíl (hodnota vyhraných obchodů za měsíc)? | **Odvodit z týdenních; finanční cíl (měsíční hodnota vyhraných obchodů na obchodníka) přidat.** |
| Q51 | Přehledy: kdy? | **Krok 1e hned po 1d.** |

## 10. Podklady od zadavatele

Všechny podklady (ceníky, vzory, provize, TV programy, loga, manuály, reporty) se nahrávají do složky
[`podklady/`](../podklady/README.md). Popis podsložek je v jejím README.

## 11. Úkoly pro zadavatele (mimo kód)

| Úkol | Kdy je potřeba | Poznámka |
|---|---|---|
| Ověřit doménu a přístup k DNS (Q36) | před testovací verzí na internetu | `app.` a `test.` subdomény |
| Založit účet Hetzner Cloud (Q35) | před testovací verzí na internetu | firemní účet, platba kartou |
| Microsoft 365: **sdílená schránka** pro systémové e-maily (např. `mtsales@…`) + registrace aplikace s právem `Mail.Send` omezeným jen na tuto schránku (s pomocí Claude) | teď – bez ní nechodí přehledy a upozornění e-mailem (krok 1d) | potřeba admin účet M365; tajný klíč aplikace jen do proměnných prostředí na serveru, ne do chatu |
| Microsoft 365: registrace aplikace v Entra ID pro schránky obchodníků (s pomocí Claude) | fáze 3 (e-mail) | potřeba admin účet M365 |
| Dokoupit M365 licence lidem bez schránky (Q20) | před fází 3 | Business Basic nebo Exchange Online Plan 1 |
| Ověření firmy v Meta Business + číslo pro WhatsApp Business | před fází 3 | ověření může trvat několik dní |
| Účet Hetzner Cloud (firemní) | fáze 7, ideálně dřív kvůli testovacímu prostředí | |
| Nahrát podklady do `podklady/` | průběžně, ceník a vzor nabídky před fází 3 | žádné osobní údaje zákazníků, jen anonymizované vzory |

## 12. Historie změn specifikace

| Datum | Verze | Změna |
|---|---|---|
| 2026-11-23 | 0.1 | Výchozí zadání |
| 2026-12-06 | 1.10 | Krok 1d hotov; upřesněno, jak fungují upozornění, přehledy, eskalace a volání (6.4, 6.4.2, 6.6); skóre nově s částí za nezapsané hovory (35/25/10/30); úkol pro zadavatele: sdílená schránka M365 |
| 2026-12-06 | 1.9 | Schváleno 6.12.1 přehledy a grafy (Q48–Q51) včetně finančního cíle; zařazeno jako krok 1e |
| 2026-12-06 | 1.8 | Návrh 6.12.1: přehledy a grafy za den / týden / měsíc / čtvrtletí / rok (Q48–Q51) |
| 2026-12-06 | 1.7 | Krok 1c hotov; upřesněno, jak se počítá skóre disciplíny a jak jsou postavená pravidla 6.4.1 (bez změny zadání) |
| 2026-12-05 | 1.6 | Schváleno: weby obchodníků (Q44–Q47), osobní domény ve vlastnictví firmy s jedním M365 (Q41, Q43); tvar adresy – doporučení (Q42) |
| 2026-12-05 | 1.5 | Weby obchodníků (6.16): šablona + napojení poptávek, doporučení a recenzí na mtSALES |
| 2026-12-05 | 1.4 | E-mail: návrh zadavatele – osobní doména každého obchodníka (varianta E), doporučení a otázky Q41–Q43 |
| 2026-12-05 | 1.3 | Doména pro e-maily k nabídkám: doporučení (subdoména managetogether.cz) |
| 2026-12-05 | 1.2 | E-mail: varianta D bez správce Vodafonu (koncept v Outlooku + skrytá kopie do mtSALES); vzor nabídky dodán (6.8) |
| 2026-12-05 | 1.1 | E-mail: schránky @vodafone.com spravuje Vodafone (Q34) → návrh variant A/B/C (6.7) |
| 2026-12-05 | 1.0 | Rozhodnuto: React + Vite (Q32), passkey (Q33), 1b s ARES + veřejným rejstříkem, vlastní firemní DB + Merk jen na kontakty, testovací verze online, výchozí fáze, důvody prohry, týdenní cíle 50/8/5, kategorie produktů |
| 2026-12-05 | 0.9 | E-mail: upřesnění, kdo spravuje schránky (Q34), náhradní řešení přes BCC adresu |
| 2026-12-05 | 0.8 | Rozhodnutí: jen webová aplikace bez App Store (Q30); návrh passkey (Q33), přibližná délka hovoru, návrh A11 |
| 2026-12-05 | 0.7 | Platformy a distribuce (3.1): App Store + PWA v Safari a Chrome |
| 2026-11-24 | 0.6 | Návrh vlastní firemní databáze z veřejných zdrojů (6.1.2) jako varianta k Merku |
| 2026-11-23 | 0.5 | Návrh napojení na Merk.cz (6.1.1) – obohacení firem, propojení, hledání nových zákazníků, hlídání změn |
| 2026-11-23 | 0.4 | Schváleny Q18–Q23: pravidla disciplíny, večerní přehled 17:00, architektura, automatické follow-upy, SMS připomínky; požadavek na WhatsApp Business (6.7.2) |
| 2026-11-23 | 0.3 | Vlastní přihlášení pro všechny, ceny viditelné i u firem kolegů, ranní + večerní přehled (6.4.2), aktivita Doporučení (6.4.3), návrh automatických follow-upů a připomínek (6.7.1), klidové víkendy a svátky, automatická cloudová záloha vytěžování |
| 2026-11-23 | 0.2 | Odpovědi na Q1–Q13, viditelnost firem (5.1), návrh pravidel disciplíny (6.4.1), ceník (6.14), start od nuly (6.15), podklady, úkoly pro zadavatele |
