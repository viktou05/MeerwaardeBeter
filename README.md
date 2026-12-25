# Later

Persoonlijk financieel overzicht: hoeveel je per maand hebt als je stopt met werken, en of dat genoeg is.
Bevat de vroegere aparte site *MeerwaardeBeter* als onderdeel **Meerwaardebelasting**.

## Onderdelen

- **Vermogen** (startpagina): je totaal van vandaag, de verdeling over spaargeld, ETF’s, aandelen, crypto, pensioenpotjes en vastgoed, en een geschatte plaats tegenover Belgische gezinnen van je leeftijd (`src/plan/peers.ts`, HFCS 2021 van ECB en NBB).
- **Pensioen** (tijdlijn): het maandbedrag vanaf je pensioen tegenover wat je wil, waar het vandaan komt, en je vermogen per leeftijd tot je 90e.
  Ook: de slaagkans uit 400 gesimuleerde beursverlopen met een band op de grafiek, bewaarde scenario's naast elkaar, het maandbedrag per pensioenleeftijd (60–70) en de fiscale ruimte van het jaar (pensioensparen, langetermijnsparen, meerwaardevrijstelling).
- **Pensioengegevens**: geboortejaar, pensioenleeftijd, wettelijk pensioen, gewenst bedrag en aannames (inflatie, rendement).
- **Bezit & schulden**: spaargeld, beleggingen, pensioenpotjes (pensioensparen, groepsverzekering, VAPZ …), vastgoed, leningen, eenmalige bedragen (erfenis, verkoop, grote uitgave) en vastgelegde standen door de tijd.
- **Bescherming**: wat er per maand binnenkomt bij langdurige ziekte of overlijden, tegenover wat je gezin nodig heeft (`src/plan/protection.ts`, RIZIV-maxima vanaf 1/9/2026).
- **Meerwaardebelasting**: opvolging van de Belgische meerwaardebelasting (FIFO, vrijstelling, planner, aangifte, import per broker). De portefeuille telt mee in de tijdlijn.
- **Bestanden ophalen**: per overheidssite, bank en platform de klikweg naar het juiste bestand.

Bij een eerste bezoek biedt de site een rondleiding van zes stappen aan (ook via de link onderaan).

Alles blijft in de browser (localStorage). Koersen worden automatisch opgehaald via `api/quotes.js` (Tradegate en justETF op ISIN, Bitvavo voor crypto, Yahoo als laatste poging; geen API-sleutel nodig), bij het openen hoogstens om de 3 uur; daarvoor gaan enkel ISIN’s en tickers naar de server. Back-up downloaden en laden kan onderaan elke pagina; een back-up van de oude Meerwaarde-site wordt ook herkend.

## Account en gegevens bewaren

Zonder account staat alles alleen in de browser, en browsers kunnen die opslag wissen (Safari na 7 dagen zonder bezoek). Met een account (knop bovenaan) staat er een versleutelde kopie in de cloud en toont elk toestel hetzelfde.

- **Inloggen** met e-mailadres en wachtwoord. Er is geen gebruikerslijst op de server: uit e-mail + wachtwoord leidt de browser een sleutel en een bestandsnaam af (PBKDF2, 600.000 rondes). In dat bestand staat, versleuteld, de **herstelcode** van 20 tekens waarmee de gegevens zelf versleuteld zijn (AES-GCM). De server ziet nooit een e-mailadres, wachtwoord of code, en er worden geen mails verstuurd.
- **Wachtwoord vergeten**: met de herstelcode kies je een nieuw wachtwoord; het oude vervalt. Wachtwoord én code kwijt = de cloudkopie is niet meer te openen.
- **Opslag**: Vercel Blob via `api/sync.js` (`server/syncHandler.js`), gratis op het Hobby-plan en zonder pauze bij inactiviteit. Eenmalig in Vercel: Storage → Create Database → Blob → Private → Redeploy. De gratis limiet is ongeveer 2.000 bewaarbeurten per maand voor alle gebruikers samen; daarom bewaart de app pas 15 seconden na de laatste wijziging.
- **Sidequest** gebruikt hetzelfde eindpunt (via een rewrite in zijn `vercel.json`), met eigen bestandsnamen.
- **Back-up**: zonder account vraagt de app maandelijks om een back-upbestand te downloaden.
- **Beveiliging**: Content-Security-Policy en andere koppen in `vercel.json`, een rem op het aantal verzoeken per adres, grenzen op bestandsgrootte en aantal bestanden.
- **Juridisch**: `public/privacy.html` en `public/voorwaarden.html`. Geen cookies, geen analytics.

## Koersen

`api/quotes.js` zoekt per positie: eerst op ISIN bij Tradegate (en justETF voor fondsen), crypto bij Bitvavo, en daarna Yahoo. Yahoo weigert verzoeken van servers geregeld. Voor Amerikaanse aandelen en ETF's is er daarom Finnhub, een officiële koersdienst met gratis sleutel (60 verzoeken per minuut): maak een account op finnhub.io en zet de sleutel als `FINNHUB_API_KEY` bij de Environment Variables van het Vercel-project, daarna Redeploy. De sleutel blijft op de server. Dollarkoersen worden omgerekend met de referentiekoers van de ECB. Een positie zonder ticker of ISIN (een hele portefeuille als één lijn) wordt niet opgezocht: daar vul je zelf de waarde in.

## Rekenregels van de meerwaardebelasting (`src/engine/tax.ts`)

- 10% op gerealiseerde meerwaarden sinds 1/1/2026, minwaarden enkel aftrekbaar in hetzelfde jaar, kosten en taksen niet aftrekbaar.
- Vrijstelling € 10.000 per jaar. Enkel het ongebruikte deel van de **eerste € 1.000** schuift door, maximaal 5 jaar (samen hoogstens € 15.000). Doorgeschoven bedragen worden eerst gebruikt.
- FIFO **per rekening** (circulaire 2026/C/74). In Instellingen kan je terug naar alle rekeningen samen.
- Getest met de officiële voorbeelden (`src/engine/tax.test.ts`). Schatting, geen fiscaal advies.

## Rekenregels van de projectie (`src/plan/engine.ts`)

- Alles in euro's van vandaag: elk rendement wordt verminderd met de inflatie.
- Potjes groeien met rendement en jaarlijkse storting tot de pensioenleeftijd; dan gaat de afhouding bij uitkering eraf.
- Maandbedrag = wettelijk pensioen + huur + een vaste opname die het kapitaal exact opgebruikt op de eindleeftijd − leningen die dan nog lopen.
- De grafiek toont wat er gebeurt als je je gewenste bedrag uitgeeft, en wanneer het kapitaal dan op is.
- De eigen woning telt mee in het vermogen, niet in het maandbedrag.

Schatting voor eigen gebruik, geen financieel of fiscaal advies.

## Code

- `src/plan/` – datamodel, projectie en tests van het plan
- `src/later/` – de schermen Tijdlijn, Pensioen, Bezit & schulden, Bestanden ophalen
- `src/guides/data.ts` – de klikwegen per instelling (`verified: false` = niet op een officiële hulppagina bevestigd)
- `src/engine/`, `src/import/`, `src/components/` – het deel Meerwaardebelasting

## Lokaal draaien

```bash
npm install
npm run dev
npm test
```

Vercel herkent Vite vanzelf (build `npm run build`, output `dist`). Elke push naar `main` zet een nieuwe versie online.

## Opslag van de accounts: Supabase (of Vercel Blob)

Het eindpunt `/api/sync` bewaart enkel versleutelde bestanden. Waar ze terechtkomen hangt af van de omgevingsvariabelen in Vercel:

- **Supabase** zodra `SUPABASE_SECRET_KEY` ingesteld is (`SUPABASE_URL` is optioneel: zonder geldt het projectadres uit `api/sync.js`). Maak eerst de tabel met `supabase/sync_files.sql` (SQL Editor > plakken > Run). Op het gratis plan van Supabase worden geen verzoeken aangerekend; een project pauzeert wel na een week zonder activiteit.
- **Vercel Blob** als die twee ontbreken. Gratis tot 2.000 schrijfbewerkingen per maand; daarboven blokkeert Vercel de opslag 30 dagen.

Nakijken: `/api/sync?ping=1` zegt welke opslag gebruikt wordt, `?ping=2` of ze bereikbaar is, `?ping=3` doet een volledige proef met een proefbestand (aanmaken, lezen, bijwerken, verwijderen).

Na een verhuis van de opslag zetten ingelogde toestellen hun gegevens vanzelf terug. Het wachtwoordbestand kan enkel met het wachtwoord opnieuw gemaakt worden: de app vraagt het één keer ("Bevestig je wachtwoord").
