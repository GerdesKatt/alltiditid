---
name: alltiditid-varumarke
description: Varumärkes-, design- och annonsfacit för alltid i tid (alltiditid.se). Använd alltid när du bygger eller ändrar UI, skriver apptexter, gör annonser, Reels, Instagram-bilder, bildprompts, ljud eller delningsbilder för Alltiditid, så att färger, typsnitt, röst och personer (Elin, Elias och de nya ansiktena) alltid är desamma.
---

# alltid i tid: varumärkesfacit

Det här är facit. Allt nytt (vyer, sidor, annonser, Reels, inlägg, prompts, ljud) följer det. Är något oklart: fråga Nils i stället för att hitta på en ny stil. Föreslå aldrig en ny riktning; "Rosa betong" är vald och byggd.

**Källor, i den här ordningen**
1. Designboken (levande, mest detaljerad): https://claude.ai/artifact/53SnSnet3tHCiiHcc1yH39, kopia i projektfilerna `designbok/designbok.html`.
2. Det här facit: `/mnt/project-files/brand/SKILL.md` och i repot `.claude/skills/alltiditid-varumarke/SKILL.md` (med `docs/brand/README.md` som ingång).
3. Koden: `app/globals.css` (tokens), `components/styles.ts` (`badgeLook`, `labelStyle`), `lib/lineFormat.ts` (`lineSwatch`).

När designen ändras: uppdatera designboken, repots `.claude/skills/alltiditid-varumarke/SKILL.md` och den här filen i samma veva.

---

## 1. Identitet

- **Namn:** "alltid i tid", alltid i gemener. Domän alltiditid.se. Instagram: Alltiditid.
- **Slogan:** "För oss som inte kommer sent." Med punkt. Samma i sidhuvud på dator, delningsbild, annonser, Reels och slutskylt. Nils bekräftade 29 nov 2026 att den gäller överallt. Den äldre "För oss som kommer i tid." används inte längre.
- **Budskapet efter slogan:** "Realtid för hela Sverige: lokalt, regionalt och flyg.", helst med ikonerna Lokalt / Regionalt / Flyg.
- **Lova aldrig** "gratis", "utan konto" eller "utan reklam". Nils vill kunna ta betalt senare.
- **Namnformer (varumärkespanelen 4 dec 2026):** "alltid i tid" i bild, ordmärke och löptext. "alltiditid" (ett ord, gemener) är enda formen för sök, handtag, hashtag och länkar: alltiditid.se, @alltiditid, #alltiditid. Skriv aldrig "Alltid i Tid", "AllTidITid" eller "alltid-i-tid".
- **Positionering (north star):** alltid i tid är appen som säger om du hinner, så att du kan gå lugnt i stället för att springa, var du än reser i Sverige. Startsidans rubrik säger det: "Se om du hinner. Innan du springer."
- **Känsla:** kall betong, plåsterrosa, mycket luft. Stockholms tunnelbana en tisdag klockan sju. Urbant, lugnt, självsäkert utan att vara högljutt ("Acne-likt").

## 2. Färger

| Namn | Hex | Användning |
|---|---|---|
| Betong | `#ECECE8` | Yta, ljust läge (`--bg`) |
| Natt | `#111111` | Text, fyllda knappar, yta i mörkt (`#121211`) |
| Rosé | `#F2C4BE` | Varumärket. Bara som yta, alltid med svart text (`--rose`) |
| Sten | `#5F5F5A` | Dämpad text (mörkt `#9A9A94`) |
| Signal | `#B5360E` | Varselfärgen: avvikelser, alltid med ikon + text (mörkt `#FF6B3D`), plus signaturen (pricken över i) |
| Rosé natt | `#2A2120` | Nästa-kortet i mörkt läge, med 2 px rosa kant |
| Gå nu-rosé | `#E8A198` | Kortet när beskedet är Gå nu (mörkt `#43292A`) |

- Rosa = varumärket (blek yta). Orange = varsel: vi lyfter fram när något går fel med tiden (mättad text med ikon). Blanda aldrig ihop.
- **Signaturen (nov 2026):** orange har en enda fast plats utöver varsel: **pricken över det fristående "i"** i ordmärket, appikonen, slutskylten och annonsöverlägget. Favicon (16 px) behåller svart prick, orange blir grumligt i den storleken. Samma orange detalj som i annonserna, så att bild och app hör ihop. Det är den enda dekorativa orangen; lägg aldrig till fler orange detaljer, ytor eller knappar. Pricken är grafik (inte text), men har ändå 5,1:1 mot betong och 6,6:1 (`#FF6B3D`) mot natt. I appen: klassen `.wm-i` (punktlöst ı + pricken ritad med Archivo 800:s mått), i Windows kontrastläge blir pricken textfärg (`forced-color-adjust: none`). På rosé och i annonser används `#FF6B3D`.
- Grå text på rosa klarar inte kontrast; använd svart eller `#4A4744`.
- Mörkt läge: strecket överst, valt flikstreck och Nästa-kortets kant blir rosa.

## 3. Typografi

En familj: **Archivo** (gratis, OFL), i appen via `@fontsource-variable/archivo`.

| Steg | Storlek | Vikt / bredd | Till |
|---|---|---|---|
| `--fs-6` | clamp 44–64 | 800 | Stora siffran ("4 min") |
| `--fs-5` | 22 | 800 | Tid, sidrubrik |
| `--fs-4` | 18 | 800 | Rubrik i kort |
| `--fs-3` | 16 | 400 / 700 | Text, mål |
| `--fs-2` | 14 | 400, smal 80 % | Undertext i täta rader |
| `--fs-1` | 12 | 700, bred 125 %, gemener | Etiketter och flikrad (inga versaler sedan 4 dec 2026) |

Bara vikterna 400, 700, 800. Inga andra storlekar. Tabulära siffror. Hållplatsnamn: `--fs-title` / `--fs-title-long` (över 16 tecken).

**Ordmärket:** "alltid i tid" i Archivo 800, normal bredd, tracking −0,035 em, under ett tunt streck i full bredd. Pricken över det fristående "i" är signalorange (signaturen, se 2). En rad i appen, staplat ("alltid / i tid") i annonser, ikon och slutskylt. Inga versaler.

**App-ikon:** rosa ruta `#F2C4BE`, strecket 60 % upp och 1,8 % tjockt i natt, 10 % sidomarginal, 12 % mot nederkanten, namnet staplat nedtill, pricken över "i" på rad två i ljusare signalorange `#FF6B3D` (filer `-v7`), som syns bättre mot rosé och på små ikoner. Favicon (`favicon-v7.svg`): bara strecket och ett "i" med svart punkt, på hela pixlar.

## 3b. De fem distinkta tillgångarna

Det här är det folk ska känna igen oss på, även utan namnet. **Minst tre av fem syns i allt vi gör** (annons, inlägg, Reel, sida, delningsbild):

1. **Strecket** med texten under.
2. **Den orange pricken** över "i" (signaturen). Minst 2×2 px i alla storlekar utom favicon; i Instagramrutornas lilla ordmärke ritas den större än i proportion om den annars blir en pixel.
3. **Rosé** `#F2C4BE` som yta: slutskylt, rosé rubrikplatta i flödesannonser, Nästa-kortet och din senaste hållplats i appen.
4. **Rubrikformeln "X. Du Y."**: problemet, sedan du. "Bussen är sen. Inte du."
5. **Jingeln** (se 10) i allt med ljud, även korta Stories.

## 4. Strecket och layout

- **Strecket är det enda ornamentet:** en linje i full bredd, lite luft, sedan texten under. Ersätter ramar och rubrikstilar. 1 px för etiketter/listor, 2 px för valt läge, signalfärg bara för störningar. Överst på skärmen 1 px kant till kant (svart ljust, rosa mörkt).
- Hörn alltid 0. Inga skuggor (utom bottenark). Inga chips eller rutor runt paneler; listor som rader under ett streck.
- Avstånd: 4 / 8 / 12 / 16 (sidmarginal mobil) / 24 / 40.
- Tryckytor minst 44 px. En primär knapp per skärm.
- Mät alltid i 390 px (iPhone 13) med en störning och ett långt stationsnamn, och i 320 px. Tre avgångar ska synas i första vyn.
- Spår och läge alltid med ord: "Spår 11", "Läge D".
- Rörelse förklarar, pyntar inte: `cubic-bezier(.2,.8,.2,1)`, 180–380 ms, allt av vid Minska rörelse.

## 5. Linjebrickor (en form per trafikslag)

- Tunnelbana, pendeltåg, spårvagn: fyrkantig kontur, linjens färg som **2 px streck till vänster** (SL röd `#C8102E`, grön `#00843D`, blå `#0072BC`, pendel `#EC619F`, Göteborgs spårvagnar med egen färg).
- Buss: rundad kontur, streck bara för SL:s blåbussar 1–4 och 6 (`#0072BC`).
- Regional- och fjärrtåg: fylld natt.
- Båt: streckad kontur.
- Din sparade linje / ditt flyg: rosa fyllning, formen behålls. Inställd: grå.
- Flyg: flightnumret i mono är radens enda bricka; "T5 · Gate F34" som text.
- Använd `badgeLook()` och `lineSwatch()`, bygg aldrig egna brickor.

## 6. Rösten

Kort, torr, "du", aldrig utropstecken eller emojis, aldrig "hon/han". **Antyd alltid lösningen** ("Signalfel. Igen." underkändes för att den inte gav någon lösning). Låna appens eget språk: tider, "om 3 min", spår.

- I appen: "Du hinner. Gå, spring inte." · "Gå nu, så hinner du." · "Den hinner du inte. Ta nästa." · "Du har tid för en kaffe." · "Framme 18:42. I tid."
- Godkända annonsrubriker: "Spring inte. Nästa går 08:16." · "Bussen är sen. Inte du." · "Alla tittar upp. Du går." · "Signalfel. Bussen går om 3 min." · "Om 2 min. Du är redan här." · "Pendeln 07:58. Du kliver på." · "Boarding 09:05. Du hinner." · "Tunnelbanan. Om 2 min."
- Rubriken ska stämma med bilden, och med vad personen **gör** i den: "Spring inte" går aldrig över någon som springer. Högst cirka 5 ord / 16 tecken per rad.
- Rubrikbank med fler godkända rubriker per trafikslag och stad: `/mnt/project-files/brand/rubrikbank.md`.
- **Röstprinciper:** 1) Problem, sedan du. 2) Antyd alltid lösningen, med en tid eller ett verb. 3) Kort och torr: inga utropstecken, inga emojis, inga löften om pris. Även felmeddelanden i appen säger vad du kan göra ("Hållplatserna laddar inte just nu. Sök i fältet ovanför.").
- Ordval: "kö/kötid" (aldrig "kön"), "Gate" och "security" i flygtexter, "SL" och inte entreprenören, inga sekunder ("under 2 min", sedan "Nu").
- Nämn inte SL eller Västtrafik som om vi vore samarbetspartner.

## 7. Personer (håll ansiktena konstanta)

**Grundregel:** personerna är Nils egna bilder (gjorda i ChatGPT eller fotade). De får **beskäras, byggas ut (outpaint) och animeras**, men **aldrig genereras om**. Runway eller annan AI får aldrig skapa en ny version av en befintlig person; ansiktet driver. Behöver en person en ny scen: skriv en prompt till Nils (se 9) och bifoga referensbilden, han gör bilden.

Alla sökvägar är i `/mnt/project-files/annons/`. Översiktsbild med alla ansikten: `/mnt/project-files/brand/personer.jpg` (i repot `docs/brand/personer.jpg`).

### Elin (huvudperson)
- Kvinna runt 30, axellångt mellanbrunt hår, naturlig, lugn.
- **Garderob:** beige/havrefärgad oversized ullkappa med huva, mörk halsduk, svart tygväska. Aldrig gul kappa (`referens/elin-trappa-gul-kappa.png` är fel och får inte användas).
- **Ansiktsreferens:** `referens/elin-tag-regn-narbild.png` (närbild), `referens/elin-telefon-svart.png`.
- **Scener:** `referens/elin-perrong-signalfel.png` (bästa referensen: alla stirrar på tom skylt, Elin går lugnt mot trappan), `elin-busshallplats-snoblask.png`, `elin-centralen-vandning.png`, `elin-kaj-farja.png`, `elin-perrong-natt.png`, `elin-port-morgon.png`, `elin-rulltrappa-tcentralen.png`, `elin-tag-regn.png`. Beskurna: `beskurna/elin-*`.

### Elias
- Man runt 30, mörkt lockigt hår, lätt skägg.
- **Garderob:** mörkbrun ullkappa, grå stickad tröja, svart axelremsväska.
- **Referenser:** `referens/elias-rulltrappa.png`, `elias-rulltrappa-mobil.png`, `elias-tag-landet.png`, `elias-busskur-landet.png`, `elias-flygplats.png`. Beskuren: `beskurna/elias-rulltrappa-9x16.png`.

### De nya ansiktena (sex personer, nov 2026)
Stillbild + Kling-klipp i `reel/personas/`. Namnen är arbetsnamn för att vi ska kunna prata om dem; byt om Nils vill.

| Arbetsnamn | Fil | Vem | Kännetecken (en orange detalj var) | Rubrik |
|---|---|---|---|---|
| Amira | `1-perrong.png` | Kvinna, grå hijab | Lång svart kappa, orange halsduk under hijaben, T-bana | "Tunnelbanan. Om 2 min." |
| Leo | `2-rulltrappa.png` | Ung man, bakifrån | Svart dunjacka, orange mössa, rulltrappa | "Spring inte. Nästa går 08:16." |
| Samuel | `3-sparvagn.png` | Svart man runt 50, glad | Olivgrön parkas, orange vantar, ryggsäck, Göteborg spårvagn i snö | "Om 2 min. Du är redan här." |
| Noah | `4-buss-landet.png` | Ung man, mörkt lockigt hår | Olivgrön jacka, orange halsduk, landsväg och busskur (använd 1,6–5,0 s av klippet) | "Även här. Bussen är i tid. Du också." |
| Margit | `5-pendel.png` | Äldre kvinna, vitt hår | Marinblå kappa, orange paraply, kliver på pendeln | "Pendeln 07:58. Du kliver på." |
| Priya | `6-flyg.png` | Sydasiatisk kvinna, uppsatt hår | Kamelfärgad kappa, svart halsduk, grå resväska med orange tagg, flygplats | "Boarding 09:05. Du hinner." |

Fler ansikten är välkomna, gärna icke-vita. Blanda in dem i vanliga Reels; gör inga separata "invandrare/äldre"-Reels.

Övriga referenser (inte i klara annonser): `referens/kvinna-tcentralen-bla.png` (ljusblå dunjacka), `referens/man-perrong-vinroed.png` (vinröd kappa). Nils egna foton: `reel/riktiga/` (spärrar, Fruängen-perrongen).

## 8. Annonser

- **Format:** 9:16 (1080×1920) för Reels och Stories, 4:5 (1080×1350) för flöde. Håll text och ansikten utanför nedersta ~20 % och översta ~10 %.
- **Rosé i flödet:** varje 4:5-annons har en rosé yta, antingen en rosé rubrikplatta (strecket och rubriken i natt på rosé) eller en rosé slutruta i karusellen. Typografiska annonser helt utan foto (rosé yta, strecket, svart rubrik, pricken) är godkända och tidlösa; blanda in minst var tredje.
- **Riktiga foton före AI (från dec 2026):** fasa in Nils egna foton (`reel/riktiga/`, verkliga perronger, gärna utan ansikten) med strecket och rubriken ovanpå. Mål: hälften riktiga foton inom tre månader. AI-porträtt används tills dess, men aldrig fler nya personer i AI-stil utan att Nils ber om det.
- **Bildstil:** skandinavisk minimalism, dämpad stadspalett, **exakt en liten signalorange detalj**, filmkorn, dokumentärt och handhållet, rusningstrafik och kaos runt ett lugnt, sympatiskt (aldrig självgott) ansikte. Inga loggor, ingen läsbar text, inga synliga telefonskärmar i fotot.
- **Överlägget (mall `klara/v5/mall-overlagg-v4.png`, senaste exempel `klara/v5/`):** strecket, rubriken under strecket i Archivo 800 bred (112 %), betong `#ECECE8` på mörk toning; nedtill staplat ordmärke, slogan, "Realtid för hela Sverige" och ikonraden Lokalt / Regionalt / Flyg, alltiditid.se till höger.
- **Telefonskärmar:** alltid **ljust läge**, senaste versionen av appen, statusfält fixat (5G, fulla staplar, fullt batteri). Skärmen är **statisk** i Nils POV-stillbild, inte spårad i rörelse. Skärmdumpar: `referens/skarm-*-rb.png`.
- **Reel-struktur:** filmklipp (3,2–3,7 s var, 100 % hastighet) → telefonklipp ("Lägg den på hemskärmen.") → 0,8 s ljus övertoning → slutskylt `klara/reels/v5/slutskylt-rb-v4.png` (rosé, staplat ordmärke, slogan, Realtid för hela Sverige + ikoner, alltiditid.se). Cirka 30 s. Slutskylten och överläggets ordmärke har den orange pricken över "i" (`#FF6B3D`, signaturen).
- **Senaste Reels:** `klara/reels/v5/` (R1–R3 `-v8`, R4 `alltiditid-reel4-nya-ansikten-v2.mp4`), samma klipp som v7 men med signaturpricken i slutskylten.
- **Hashtags:** `#alltiditid #pendling #kollektivtrafik #realtid` (+ ort, t.ex. `#göteborg`). Aldrig `#sl`, `#västtrafik` eller andra trafikbolags namn; det ser ut som ett samarbete.
- **Instagram:** profilbild `instagram-v2/instagram-profil-rosa-1080.png`, flöde `instagram-v2/feed/` med bildtexter (versionerna före signaturen i `feed/arkiv/fore-signatur/`). Nya inlägg: `instagram/verktyg/render-post.mjs` ritar pricken själv.
- **Orange i bild:** fotot har sin egen lilla orange detalj (halsduk, mössa, paraply) när det går; ordmärkets prick är den fasta. Elins och Elias bilder saknar orange i fotot och ska inte göras om för det, pricken räcker.

## 9. Bildprompts till Nils

Ge alltid **ett enda komplett block** som går att klistra in rakt av: stilen en gång överst, sedan numrerade scener, och "Create N separate images, one at a time". Aldrig ett stilblock plus en scen att sätta ihop själv. Be alltid om 9:16. Bifoga referensbild för personen.

Mall:

```
Create 3 separate images, one at a time, each vertical 9:16 (1080x1920).
Style for all: documentary street photography in Sweden, Scandinavian-minimal, muted grey-beige city palette, soft overcast or warm station light, fine film grain, handheld close framing, realistic people, no logos, no readable text or signs, no visible phone screens. Exactly one small signal-orange accent per image. Busy rush-hour crowd around one calm, relatable person who already knows when to go.
Keep the person identical to the attached reference image: same face, hair and clothes.
1. [Person, garderob, plats, vad hon/han gör, vad folkmassan gör]
2. ...
3. ...
```

## 10. Ljud

- **Musik:** piano A, lugn skandinavisk minimalism, cirka 95 bpm: `ljud/musik-badd-A.mp3`.
- **Stadsljud:** klippens eget Kling-ljud, svagt (cirka −22,5 dB), 0,6 s övertoning mellan scener.
- **Jingel i slutskylten:** melodin ur `ljud/jingel-v2/kombo-2a-1a-kvinna.mp3` **från 2,6 s** (de första 2,6 s är stadsbrus, använd aldrig). Filmens ljud tonar ut under jingeln på 1 s, ingen tystnad.
- **Nivå:** hela filmen cirka −16 LUFS, toppar högst −1 dBTP, jingeln högst film +1 LU.
- Företagskonton på Meta får bara använda Meta Sound Collection eller eget ljud.

## 10b. Varumärkesfrysen

Varumärkespanelen (4 dec 2026, snitt 6,6) rekommenderade: inga nya riktningar, ingen ny logotyp, ingen mer orange och inga nya identitetspaneler förrän målet 1 000 användare per vecka är nått eller 60 dagar har gått (tidigast 2 feb 2027). Rapport: https://claude.ai/artifact/P19XQv3N1MJkymtL83rUTn

## 11. Pengar och verktyg

- **Pris först:** innan något som kostar (Runway, andra krediter): nämn modellen, krediter per styck och totalt, ungefär i kronor, och ett billigare alternativ. Vänta på Nils ja.
- Gör allt gratis först (ImageMagick, ffmpeg, Playwright med Archivo).
- Runway: bara utbyggnad (outpaint) och animering av Nils bilder; godkänd videomodell Kling 4.0 Flash.

## 12. Snabbkoll innan du levererar

- [ ] Minst tre av de fem tillgångarna syns (strecket, pricken, rosé, "X. Du Y.", jingeln).
- [ ] Rubriken stämmer med vad personen gör i bilden.
- [ ] "alltiditid" i sök/handtag/hashtag, "alltid i tid" i bild. Inga trafikbolagshashtags.

- [ ] Gemener "alltid i tid", slogan "För oss som inte kommer sent."
- [ ] Bara betong, natt, rosé, sten, signal. Orange bara för varsel (UI), signaturpricken över i, eller en detalj (foto).
- [ ] Archivo, vikterna 400/700/800, typskalan.
- [ ] Text under ett streck, hörn 0, inga skuggor.
- [ ] Du-tilltal, kort, antyder lösningen, inget om gratis/konto.
- [ ] Rätt person, rätt garderob, inte omgenererad.
- [ ] Telefonskärm i ljust läge.
- [ ] Ljud kring −16 LUFS, jingeln från 2,6 s.
