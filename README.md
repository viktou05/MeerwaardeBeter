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
