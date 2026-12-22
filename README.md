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

## Gegevens bewaren

Browsers kunnen lokale opslag wissen (Safari doet dat na 7 dagen zonder bezoek). Daarom:

- **Synchronisatie** (knop onderaan elke pagina): de app maakt een code van 20 tekens, versleutelt alles in de browser (AES-GCM, sleutel afgeleid van de code) en bewaart het versleutelde bestand in Vercel Blob via `api/sync.js`. De server ziet nooit namen of bedragen. Met dezelfde code haal je alles terug op een ander toestel of na het wissen van de browser. Bewaar de code zelf (wachtwoordbeheerder): zonder code is het bestand onleesbaar.
- **Eenmalig instellen in Vercel**: project → Storage → Create Database → Blob → Private → koppel aan het project → Redeploy. Gratis op het Hobby-plan en wordt niet gepauzeerd bij inactiviteit. Zolang dit niet gedaan is, toont de app de stappen en werkt alles lokaal verder.
- **Back-up**: zonder synchronisatie vraagt de app maandelijks om een back-upbestand te downloaden (plan en portefeuille samen).
- **Op het beginscherm**: via Deel → Zet op beginscherm krijgt de app eigen opslag die niet onder de 7-dagenregel van Safari valt.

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
