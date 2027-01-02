# Rettigheter til salmene

Gjennomgang av Melodiboken (skannet utgave) 29. des. 2026. Dette er en teknisk sjekk, ikke juridisk rådgivning.

## Regelen vi følger

- Vernetiden er 70 år etter utløpet av opphaverens dødsår (åndsverkloven § 11). I 2027 er verk av opphavere som døde i 1956 eller tidligere, frie.
- Tekst, melodi, oversettelse og sats vurderes hver for seg. Alle delene vi bruker, må være frie.
- Det vi ikke kan bekrefte, bruker vi ikke.
- **Melodiboken, `.sib`-filer og skanninger legges aldri i repoet.** Boka er en nyere utgave med mange beskyttede satser. Vi bruker den til å finne kandidater, ikke som kilde til lyd eller utseende.
- Lyden lages fra melodistemmen med vår egen harmonisering, eller fra en fri sats i tabellen.

## Kandidater til startpakken

Opplysningene om opphav er lest i Melodiboken. Dødsår merket * er slått opp på nett. Resten må bekreftes når `psalmstar.json` fylles ut.

| Sang (nr.) | Tekst | Melodi | Sats i boka |
| --- | --- | --- | --- |
| Deilig er jorden (619) | B.S. Ingemann 1850, d. 1862 | Folketone, trykt 1842* | P. Steenberg, d. 1947*: fri |
| Den store, hvite flokk (854) | H.A. Brorson 1765, d. 1764 | Folketone fra Heddal | E. Alnæs, d. 1932: fri |
| Fra fjord og fjære (631) | M.B. Landstad 1856, d. 1880 | H.O.C. Zinck 1801, d. 1832 | L.M. Lindeman, d. 1887: fri |
| Mitt hjerte alltid vanker (643) | H.A. Brorson 1732, d. 1764 | Svensk folketone 1824 | M.L. Takle: beskyttet |
| Jeg er så glad hver julekveld (639) | M. Wexelsen 1859, d. 1911* | P. Knudsen 1859, d. 1863* | T. Andersen: beskyttet |
| Glade jul (632) | B.S. Ingemann 1850, d. 1862 | F. Gruber 1818, d. 1863 | S. Næss: regnes som beskyttet |
| Kirken den er et gammelt hus (564) | N.F.S. Grundtvig 1837, d. 1872 | L.M. Lindeman 1840, d. 1887 | «D.S.», ukjent: brukes ikke |
| Påskemorgen slukker sorgen (673) | N.F.S. Grundtvig 1843, d. 1872 | L.M. Lindeman 1864, d. 1887 | «D.S.», ukjent: brukes ikke |
| Et barn er født i Betlehem (629) | Latinsk, overs. N.F.S. Grundtvig 1820, d. 1872 | L.M. Lindeman 1871, d. 1887 | «D.S.», ukjent: brukes ikke |
| Nærmere deg, min Gud (534) | S. Adams, d. 1848, overs. G. Jensen 1915, d. 1922* | L. Mason 1856, d. 1872 | T. Andersen: beskyttet |

Reserve: Alltid freidig når du går (414), tekst C. Richardt 1867, melodi C.E. Weyse 1838.

## Sanger som er ferdig sjekket

### Den store, hvite flokk (`songs/den-store-hvite-flokk`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | H.A. Brorson (d. 1764), Svane-Sang 1765 | Det Kgl. Biblioteks tekstportal (tekster.kb.dk) | Fri |
| Melodi | Folketone fra Heddal, skrevet ned av L.M. Lindeman (d. 1887) i 1851 | snl.no | Fri |
| Sats | Edvard Grieg (d. 1907), jf. «Album for Mandssang» op. 30 nr. 10, 1878 | Kreditering i Open Hymnal, verkliste på imslp.org | Fri |
| Lyd | Laget av PsalmStar fra notene, uten samplinger | `packages/noter` | Vår egen |

Vi bruker vers 1 og 2 av originalen. Bare rettskrivingen er fornyet («hvide Flok vi see» er blitt «hvite flokk vi se»), ordene er Brorsons. Derfor avviker teksten litt fra Norsk salmebok, som har «å se» og «som fra verdens store trengsel kom». Den nyere teksten og satsen til Eyvind Alnæs i Melodiboken er ikke brukt.

### Kirken den er et gammelt hus (`songs/kirken-den-er-et-gammelt-hus`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | N.F.S. Grundtvig (d. 1872), Sang-Værk til den danske Kirke 1837 | Det Kgl. Biblioteks tekstportal, sang nr. 22 | Fri |
| Melodi | L.M. Lindeman (d. 1887), 1840 | Kreditering i Melodiboken og Open Hymnal | Fri |
| Sats | The Lutheran Hymnary 1913, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Vers 1–3 av originalen med ny rettskriving. Første linje har «den er», som i norsk bruk, der 1837-utgaven har «det er». Ellers er ordene Grundtvigs. Teksten avviker derfor fra Norsk salmebok flere steder, blant annet «Herren, vår Gud, visst ei bebor» i vers 2.

### Glade jul, hellige jul (`songs/glade-jul`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | B.S. Ingemann (d. 1862), Dansk Kirketidende 8. desember 1850 | snl.no, som gjengir den norske formen med Ingemann som forfatter | Fri |
| Melodi | F.X. Gruber (d. 1863), 1818 | snl.no | Fri |
| Sats | Concordia Kinderchöre 1908, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Den norske formen er Ingemanns danske tekst, lett modernisert. Hillestads «Stille natt» fra 1991 er beskyttet og brukes ikke. Noen toner er delt fordi norsk har flere stavelser enn engelsk.

### Nærmere deg, min Gud (`songs/naermere-deg-min-gud`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Sarah F. Adams (d. 1848), 1841 | Kreditering i Open Hymnal | Fri |
| Oversettelse | Gustav Jensen (d. 1922), 1915 | ressursbanken.kyrkja.no og no.wikipedia.org. Ordlyd fra teksten finnes i «Skolens sangbok» 1917 (nb.no) | Fri |
| Melodi og sats | Lowell Mason (d. 1872), 1856 og 1859 | Kreditering i Open Hymnal | Fri |

Vers 1–4. Rettskrivingen er den vanlige i dag.

### Deilig er jorden (`songs/deilig-er-jorden`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | B.S. Ingemann (d. 1862), Dansk Kirketidende 1850 | snl.no | Fri |
| Melodi | Folketone, trykt i Schlesische Volkslieder 1842 | snl.no | Fri |
| Sats | Richard S. Willis (d. 1900), 1850 | Kreditering i Open Hymnal | Fri |

Vers 1–3 i vanlig norsk form. Satsen er tilpasset norsk rytme av oss (`noter/tilpasset/`): frasen «går vi til paradis med sang» er en takt kortere enn i den amerikanske utgaven. P. Steenbergs sats i Melodiboken er ikke brukt.

### Vår Gud han er så fast en borg (`songs/vaar-gud-han-er-saa-fast-en-borg`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Martin Luther (d. 1546), norsk ved M.B. Landstad (d. 1880) | «M.B. Landstads Kirkesalmebog» 1893, nr. 266 (archive.org), kreditert «Luther. Landstad.» | Fri |
| Melodi | Martin Luther (d. 1546), 1529 | Kreditering i Open Hymnal | Fri |
| Sats | Common Service Book 1917, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Vers 2–4 er lest i 1893-boka. Vers 1 står der under notene og er bare delvis lesbart, så ordlyden er sammenholdt med Wikikilden. Rettskrivingen er fornyet. Teksten avviker litt fra Norsk salmebok 1985, som ikke er brukt.

### Som den gyldne sol frembryter (`songs/som-den-gyldne-sol-frembryter`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Thomas Kingo (d. 1703), 1689 | Landstads kirkesalmebog 1893 (archive.org) og Det Kgl. Biblioteks tekstportal | Fri |
| Melodi | Johann Schop (d. 1667), 1642 | Kreditering i Open Hymnal | Fri |
| Sats | Hymnal for Church and Home 1927, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Vers 1–3 av ni. Bare rettskrivingen er fornyet.

### Det hev ei rosa sprunge (`songs/det-hev-ei-rosa-sprunge`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Tysk, 1500-tallet, vers 3 av Friedrich Layriz (d. 1859) | Ivar Grimstads sangtekster (dimu.org), jf. nn.wikipedia.org | Fri |
| Oversettelse | Peter Hognestad (d. 1931), 1919 og 1921 | Samme sted | Fri |
| Melodi og sats | Tysk melodi 1599, sats av Michael Praetorius (d. 1621) | Kreditering i Open Hymnal | Fri |

### Ti salmer fra Landstads kirkesalmebog

Tekstene under er lest på de skannede sidene av 1893-boka. Ordene er bokas, og bare rettskrivingen er fornyet (for eksempel «hvo» til «hvem» og «thi» til «ti»). De avviker derfor fra Norsk salmebok, som ikke er brukt. Der boka skriver «Ukj. Overs.», er oversetteren ukjent.

### Nå takker alle Gud (`songs/naa-takker-alle-gud`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Martin Rinkart (d. 1649), 1636 | «M.B. Landstads Kirkesalmebog» 1893, nr. 76 (archive.org) | Fri |
| Oversettelse | Ukjent («Ukj. Overs.»), trykt 1893 eller før | «M.B. Landstads Kirkesalmebog» 1893, nr. 76 (archive.org) | Fri: navnet er ukjent i boka, og den er over 70 år gammel |
| Melodi | Johann Crüger (d. 1662), 1647 | Kreditering i Open Hymnal | Fri |
| Sats | Evangelical Lutheran Hymn-Book 1931, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Vers 1–3, hele salmen. Notefila ligger i `noter/tilpasset/`: ett sted der tenor og bass synger samme tone, er skrevet på en annen måte. Tonene er de samme.

### Lover den Herre, den mektige konge (`songs/lover-den-herre`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Joachim Neander (d. 1680) | «M.B. Landstads Kirkesalmebog» 1893, nr. 175 (archive.org) | Fri |
| Oversettelse | Ukjent («Ukj. Overs.»), trykt 1893 eller før | «M.B. Landstads Kirkesalmebog» 1893, nr. 175 (archive.org) | Fri: navnet er ukjent i boka, og den er over 70 år gammel |
| Melodi | Ander Theil des Erneuerten Gesangbuch 1665 | Kreditering i Open Hymnal | Fri |
| Sats | William Sterndale Bennett (d. 1875), 1863 | Kreditering i Open Hymnal | Fri |

Vers 1, 2, 4 og 5 av fem.

### Fra himlen høyt jeg kommer her (`songs/fra-himlen-hoeyt-jeg-kommer-her`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Martin Luther (d. 1546), 1535 | «M.B. Landstads Kirkesalmebog» 1893, nr. 129 (archive.org) | Fri |
| Oversettelse | M.B. Landstad (d. 1880) | «M.B. Landstads Kirkesalmebog» 1893, nr. 129 (archive.org) | Fri |
| Melodi | Tysk, Geistliche Lieder, Leipzig 1539 | Kreditering i Open Hymnal | Fri |
| Sats | Common Service Book 1917, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Vers 1, 2, 3, 5, 14 og 15 av femten.

### Av høyheden opprunnen er (`songs/av-hoeyheden-opprunnen-er`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Philipp Nicolai (d. 1608), 1599 | «M.B. Landstads Kirkesalmebog» 1893, nr. 140 (archive.org) | Fri |
| Oversettelse | H.C. Sthen (d. 1610) og M.B. Landstad (d. 1880) | «M.B. Landstads Kirkesalmebog» 1893, nr. 140 (archive.org) | Fri |
| Melodi | Philipp Nicolai (d. 1608), 1599 | Kreditering i Open Hymnal | Fri |
| Sats | Mehrstimmiges Choralbuch 1906, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Vers 1, 2 og 4 av sju.

### O hoved, høyt forhånet (`songs/o-hoved-hoeyt-forhaanet`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Bernhard av Clairvaux (d. 1153) og Paul Gerhardt (d. 1676) | «M.B. Landstads Kirkesalmebog» 1893, nr. 333 (archive.org) | Fri |
| Oversettelse | Fr. Rostgaard (d. 1745) | «M.B. Landstads Kirkesalmebog» 1893, nr. 333 (archive.org) | Fri |
| Melodi | Hans Leo Hassler (d. 1612), 1601 | Kreditering i Open Hymnal | Fri |
| Sats | Johann Sebastian Bach (d. 1750), 1729 | Kreditering i Open Hymnal | Fri |

Vers 1, 2 og 6 av åtte.

### Jeg går i fare hvor jeg går (`songs/jeg-gaar-i-fare-hvor-jeg-gaar`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Hans Adolph Brorson (d. 1764), 1734 | «M.B. Landstads Kirkesalmebog» 1893, nr. 283 (archive.org) | Fri |
| Melodi | Freylinghausens Geistreiches Gesangbuch, Halle 1704 | Kreditering i Open Hymnal | Fri |
| Sats | The Lutheran Hymnary 1913, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Vers 1, 2, 5 og 6 av seks.

### Over Kedron Jesus treder (`songs/over-kedron-jesus-treder`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Thomas Kingo (d. 1703), 1689 | «M.B. Landstads Kirkesalmebog» 1893, nr. 317 (archive.org) | Fri |
| Melodi | Ludvig M. Lindeman (d. 1887) | Kreditering i Open Hymnal | Fri |
| Sats | The Lutheran Hymnary 1913, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Vers 1, 2 og 10 av ti. «Græder» (gråter) er beholdt fordi det rimer på «treder».

### Skriv deg, Jesus, på mitt hjerte (`songs/skriv-deg-jesus-paa-mitt-hjerte`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Thomas Kingo (d. 1703), 1689 | «M.B. Landstads Kirkesalmebog» 1893, nr. 330 (archive.org) | Fri |
| Melodi | Johann Balthasar König (d. 1758), 1738 | Kreditering i Open Hymnal | Fri |
| Sats | Evangelical Lutheran Hymn-Book 1931, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Begge versene i boka.

### Sions vekter hever røsten (`songs/sions-vekter-hever-roesten`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Philipp Nicolai (d. 1608), 1599 | «M.B. Landstads Kirkesalmebog» 1893, nr. 571 (archive.org) | Fri |
| Oversettelse | M.B. Landstad (d. 1880) | «M.B. Landstads Kirkesalmebog» 1893, nr. 571 (archive.org) | Fri |
| Melodi | Philipp Nicolai (d. 1608), 1599 | Kreditering i Open Hymnal | Fri |
| Sats | Common Service Book 1917, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Vers 1–3, hele salmen.

### Enhver som tror og bliver døpt (`songs/enhver-som-tror-og-blir-doept`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Thomas Kingo (d. 1703), 1689 | «M.B. Landstads Kirkesalmebog» 1893, nr. 34 (archive.org) | Fri |
| Melodi | Tysk, Etlich Christlich Lider, Wittenberg 1524 | Kreditering i Open Hymnal | Fri |
| Sats | Mehrstimmiges Choralbuch 1906, uten navngitt arrangør | Kreditering i Open Hymnal | Fri: over 70 år siden utgivelsen |

Begge versene i boka.

### Tolv av de mest kjente norske salmene

Hovedkilden er «Evangeliske toner. Salmer og sange», The Methodist Book Concern, New York 1922 (archive.org: `evangelisketoner00meth`), lest på de skannede sidene. Den er utgitt av Den Norske-Danske Aarskonferanse, uten navngitt arrangør av satsene, og er over 100 år gammel. Mange av tekstene der følger Gustav Jensens forslag til revidert salmebok (Jensen d. 1922). Ordene er bokas, og bare rettskrivingen er fornyet. De kan derfor avvike fra Norsk salmebok, som ikke er brukt.

Notene er skrevet av for hånd og ligger i `noter/avskrevet/`. Kilden står øverst i hver fil.

### Påskemorgen slukker sorgen (`songs/paaskemorgen-slukker-sorgen`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | N.F.S. Grundtvig (d. 1872), 1843 | «Evangeliske toner», New York 1922, nr. 109 (archive.org) | Fri |
| Melodi | L.M. Lindeman (d. 1887), 1864 | «Evangeliske toner», New York 1922, nr. 109 (archive.org) | Fri |
| Sats | Ikke navngitt arrangør, trykt 1922 | «Evangeliske toner», New York 1922, nr. 109 (archive.org) | Fri: over 70 år siden utgivelsen |

Vers 1, 2, 3 og 5 i boka.

### Jeg er så glad hver julekveld (`songs/jeg-er-saa-glad-hver-julekveld`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Marie Wexelsen (d. 1911), 1859 | «Evangeliske toner», New York 1922, nr. 55 (archive.org) | Fri |
| Melodi | Peder Knudsen (d. 1863), 1859 | «Evangeliske toner», New York 1922, nr. 55 (archive.org) | Fri |
| Sats | Ikke navngitt arrangør, trykt 1922 | «Evangeliske toner», New York 1922, nr. 55 (archive.org) | Fri: over 70 år siden utgivelsen |

Alle sju vers. «Ti» er blitt «for» i vers 1. Én samklang i bassen er rettet, fordi boka ser ut til å ha trykkfeil der. Melodien er som i boka.

### Deilig er den himmel blå (`songs/deilig-er-den-himmel-blaa`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | N.F.S. Grundtvig (d. 1872), 1810 og 1853 | «Evangeliske toner», New York 1922, nr. 52 (archive.org) | Fri |
| Melodi | J.G. Meidell (d. 1857), 1853. Boka sier bare «dansk tone» | «Evangeliske toner», New York 1922, nr. 52 (archive.org) | Fri |
| Sats | Ikke navngitt arrangør, trykt 1922 | «Evangeliske toner», New York 1922, nr. 52 (archive.org) | Fri: over 70 år siden utgivelsen |

Vers 1, 2, 5 og 6 i boka.

### Det kimer nå til julefest (`songs/det-kimer-naa-til-julefest`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | N.F.S. Grundtvig (d. 1872), 1817 | «Evangeliske toner», New York 1922, nr. 51 (archive.org) | Fri |
| Melodi | C.C.N. Balle (d. 1855), 1850 | «Evangeliske toner», New York 1922, nr. 51 (archive.org) | Fri |
| Sats | Ikke navngitt arrangør, trykt 1922 | «Evangeliske toner», New York 1922, nr. 51 (archive.org) | Fri: over 70 år siden utgivelsen |

Vers 1, 2, 3 og 6 i boka.

### Jeg synger julekvad (`songs/jeg-synger-julekvad`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | «In dulci jubilo», 1300-tallet, ved M.B. Landstad (d. 1880) og Gustav Jensen (d. 1922) | «Evangeliske toner», New York 1922, nr. 50 (archive.org) | Fri |
| Melodi | Tysk melodi, 1300-tallet | «Evangeliske toner», New York 1922, nr. 50 (archive.org) | Fri |
| Sats | Ikke navngitt arrangør, trykt 1922 | «Evangeliske toner», New York 1922, nr. 50 (archive.org) | Fri: over 70 år siden utgivelsen |

Vers 1, 2 og 4 i boka.

### Her kommer dine arme små (`songs/her-kommer-dine-arme-smaa`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | H.A. Brorson (d. 1764), 1732 | «Evangeliske toner», New York 1922, nr. 67 (archive.org) | Fri |
| Melodi | J.A.P. Schulz (d. 1800), 1786 | «Evangeliske toner», New York 1922, nr. 67 (archive.org) | Fri |
| Sats | Ikke navngitt arrangør, trykt 1922 | «Evangeliske toner», New York 1922, nr. 67 (archive.org) | Fri: over 70 år siden utgivelsen |

Vers 1, 2, 3, 5 og 7 i boka.

### Et barn er født i Betlehem (`songs/et-barn-er-foedt-i-betlehem`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Latinsk, 1300-tallet, ved N.F.S. Grundtvig (d. 1872) og Gustav Jensen (d. 1922) | «Evangeliske toner», New York 1922, nr. 59 (archive.org) | Fri |
| Melodi | L.M. Lindeman (d. 1887) | «Evangeliske toner», New York 1922, nr. 59 (archive.org) | Fri |
| Sats | Ikke navngitt arrangør, trykt 1922 | «Evangeliske toner», New York 1922, nr. 59 (archive.org) | Fri: over 70 år siden utgivelsen |

Alle seks vers i boka.

### Ingen er så trygg i fare (`songs/ingen-er-saa-trygg-i-fare`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Lina Sandell (d. 1903), 1855 | Wikikilden (no.wikisource.org) | Fri |
| Oversettelse | Ukjent, 1883 | Wikikilden (no.wikisource.org) | Fri: ukjent opphav og over 70 år gammel |
| Melodi | Ukjent, etter «Evangeliska sånger» | «Evangeliske toner», New York 1922, nr. 450 (archive.org) | Fri: ukjent opphav og over 70 år gammel |
| Sats | Ikke navngitt arrangør, trykt 1922 | «Evangeliske toner», New York 1922, nr. 450 (archive.org) | Fri: over 70 år siden utgivelsen |

Seks vers. Boka gjentar den siste delen, men her synges den én gang.

### Hvilken venn vi har i Jesus (`songs/hvilken-venn-vi-har-i-jesus`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Joseph Scriven (d. 1886), 1855 | «Evangeliske toner», New York 1922, nr. 213 (archive.org) | Fri |
| Oversettelse | Elevine Heede (d. 1883) | «Evangeliske toner», New York 1922, nr. 213 (archive.org) | Fri |
| Melodi og sats | Som for «What a Friend We Have in Jesus» | Open Hymnal | Fri |

Alle tre vers i boka. Notefila er den samme som for den engelske salmen.

### O bli hos meg (`songs/o-bli-hos-meg`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Henry F. Lyte (d. 1847), 1847 | Norsk Wikipedia, «O bli hos meg» | Fri |
| Oversettelse | Gustav Jensen (d. 1922), 1915 | Norsk Wikipedia, «O bli hos meg» | Fri |
| Melodi og sats | William H. Monk (d. 1889), 1861 | Open Hymnal | Fri |

Vers 1, 2, 3 og 5. Notefila er den samme som for «Abide with Me». Teksten er hentet fra Wikipedia og er ikke sammenlignet med en trykt utgave fra 1915.

### Alltid freidig når du går (`songs/alltid-freidig-naar-du-gaar`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Christian Richardt (d. 1892), 1867, i norsk språkform | Wikikilden, sammenlignet med «De unges sangbog» 1894, nr. 183 (Nasjonalbiblioteket) | Fri |
| Melodi | C.E.F. Weyse (d. 1842), 1838 | «De unges sangbog» 1894, nr. 183 (Nasjonalbiblioteket) | Fri |
| Sats | PsalmStar | Laget av oss | Egen |

Alle tre vers. Satsen i boka er merket «arr. af B.», og vi vet ikke hvem det er. Derfor er bare melodien brukt.

### Gud signe vårt dyre fedreland (`songs/gud-signe-vaart-dyre-fedreland`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Elias Blix (d. 1902), 1891 | «Nokre Salmar» i «M.B. Landstads Kirkesalmebog» 1893, nr. 136 i tillegget (archive.org) | Fri |
| Melodi | C.E.F. Weyse (d. 1842), 1826 | «The Lutheran Hymnary», Minneapolis 1913, nr. 379 (archive.org) | Fri |
| Sats | Ikke navngitt arrangør, trykt 1913 | «The Lutheran Hymnary», Minneapolis 1913, nr. 379 (archive.org) | Fri: over 70 år siden utgivelsen |

Vers 1, 2, 6 og 7. Nynorsken er Blix sin, med fornyet rettskriving («Norig» er blitt «Noreg»).

### Barnesanger fra 1899

Sju sanger er skrevet av for hånd fra «Lege og sange for børn, med melodier» (Hilda Olsen, 1899, Nasjonalbiblioteket digibok_2010101412006, fri for alle). Boka har bare melodien. Satsen er vår egen. Teksten har fått dagens rettskriving.

| Sang | Nr. | Tekst | Melodi | Status |
| --- | --- | --- | --- | --- |
| Så går vi rundt om en enebærbusk (`songs/saa-gaar-vi-rundt-om-en-enebaerbusk`) | 10 | Tradisjonell | Tradisjonell | Fri: ukjent opphav og over 70 år gammel |
| Jeg gikk meg over sjø og land (`songs/jeg-gikk-meg-over-sjoe-og-land`) | 7 | Tradisjonell | Tradisjonell | Fri: ukjent opphav og over 70 år gammel |
| Og reven lå under birkerot (`songs/og-reven-laa-under-birkerot`) | 71 | Bjørnstjerne Bjørnson (d. 1910), 1857 (Synnøve Solbakken; Bjørnson skrev «Birkerod») | Halfdan Kjerulf (d. 1868) | Fri |
| Ride, ride ranke (`songs/ride-ride-ranke`) | 21 | N.U. Krossing (d. 1872) | J.C. Gebauer (d. 1884). Uvisst om dette er melodien som synges mest i Norge i dag | Fri |
| Nå titter til hinannen (`songs/naa-titter-til-hinannen`) | 51 | B.S. Ingemann (d. 1862), 1837 | C.E.F. Weyse (d. 1842), 1837 | Fri |
| O jul med din glede (`songs/o-jul-med-din-glede`) | 91 | Gustava Kielland (d. 1889) | Ukjent, trykt 1899 | Fri |
| Den lille Ole med paraplyen (`songs/den-lille-ole-med-paraplyen`) | 40 | Peter Lemche (d. 1901), 1873 | Ole Jacobsen (d. 1921), 1873 | Fri |

### Barnesanger, viser og allsang lagt til 2. januar 2027

Opphav og dødsår er slått opp på nett 2. januar 2027. Bare melodistemmen er skrevet av fra kilden; besifring, sats og lyd er våre egne. Munthes tekster er ikke kontrollert mot førsteutgavene av «Kom, skal vi synge», bare mot nyere gjengivelser med dagens rettskriving. Ingen av sangene var hørt gjennom da de ble lagt inn.

| Sang | Tekst | Melodi | Kilde for melodien | Status |
| --- | --- | --- | --- | --- |
| Hurra for deg som fyller ditt år (`songs/hurra-for-deg-som-fyller-ditt-aar`) | Margrethe Munthe (d. 1931) | Norsk folketone | no.wikipedia.org | Fri |
| Fader Jakob (`songs/fader-jakob`) | Tradisjonell (norsk, fransk, engelsk) | Fransk folketone | Slik den synges | Fri |
| Bjørnen sover (`songs/bjoernen-sover`) | Tradisjonell | Tradisjonell, forenklet «Gubben Noak» (Bellman, d. 1795) | bethsnotesplus.com | Fri |
| Alle fugler små de er (`songs/alle-fugler-smaa-de-er`) | Hoffmann von Fallersleben (d. 1874), norsk ved Johan Nicolaisen (d. 1929) | Tysk folketone | de.wikipedia.org | Fri |
| Mikkel rev (`songs/mikkel-rev`) | Tradisjonell | Tradisjonell | bethsnotesplus.com | Fri |
| Fola, fola Blakken (`songs/fola-fola-blakken`) | Nordahl Rolfsen (d. 1928), 1892. Strofene er flyttet om, og én linje er utelatt | Edvard Grieg (d. 1907) | Tunkattens songbok 2008 | Fri |
| Ro, ro til fiskeskjær (`songs/ro-ro-til-fiskeskjaer`) | Tradisjonell | Norsk folketone | bethsnotesplus.com | Fri |
| Lille kattepus (`songs/lille-kattepus`) | Tradisjonell | Norsk folketone | bethsnotesplus.com | Fri |
| Blåmann, blåmann, bukken min (`songs/blaamann-blaamann-bukken-min`) | Aasmund O. Vinje (d. 1870) | Anne Haavie (d. 1888) | ojtrumpet.no; teksten fra Norsk billedbok for barn (nb.no) | Fri |
| Per Spelmann (`songs/per-spelmann`) | Folkevise | Folketone | bethsnotesplus.com | Fri |
| Pål sine høner (`songs/paal-sine-hoener`) | Folkevise, trykt 1848 | Folketone | seland-musikk.no | Fri |
| Kjerringa med staven (`songs/kjerringa-med-staven`) | Folkevise. Vers 2–3 har ingen navngitt forfatter, men alderen er ikke belagt med gammel trykt kilde | Folketone | abcnotation.com (Musica Viva) | Fri |
| Å, jeg vet en seter (`songs/aa-jeg-vet-en-seter`) | Margrethe Munthe (d. 1931) | Anonym («Du og jeg og vi to») | seland-musikk.no | Fri |
| Nei, nei, gutt (`songs/nei-nei-gutt`) | Margrethe Munthe (d. 1931) | Ukjent opphav | seland-musikk.no | Fri |
| Jeg snører min sekk (`songs/jeg-snoerer-min-sekk`) | Margrethe Munthe (d. 1931) | Mads Berg (d. 1955) | seland-musikk.no | Fri fra 2026 |
| Vi har ei tulle (`songs/vi-har-ei-tulle`) | Margrethe Munthe (d. 1931) | Hans Matthison-Hansen (d. 1890), «Normandssang» | Seip: Melodier til En liden Visebog for Hjemmet, 1877, nr. 84 (nb.no) | Fri |
| Napoleon med sin hær (`songs/napoleon-med-sin-haer`) | Tradisjonell. Vers 2 som for Kjerringa | Ukjent opphav | abcnotation.com (Musica Viva) | Fri |
| Hvem kan seile foruten vind (`songs/hvem-kan-seile-foruten-vind`) | Tradisjonell (svensk/finlandssvensk) | Folketone | abcnotation.com | Fri |
| Ja, vi elsker dette landet (`songs/ja-vi-elsker`) | Bjørnstjerne Bjørnson (d. 1910), 1859, vers 1, 7 og 8 etter Samlede værker 1910 | Rikard Nordraak (d. 1866) | Wikimedia Commons, «Ja, vi elsker.svg» | Fri |
| Kimer, I klokker (`songs/kimer-i-klokker`) | N.F.S. Grundtvig (d. 1872), 1856, norsk form ved M.B. Landstad (d. 1880), Kirkesalmebog 1873 nr. 131 | Henrik Rung (d. 1871) | Melodier til Sangbog for den danske Folkehøjskole, nr. 137 (archive.org) | Fri |
| Mellom bakkar og berg (`songs/mellom-bakkar-og-berg`) | Ivar Aasen (d. 1896), vers 1, 2, 4 og 5 | L.M. Lindeman (d. 1887) | Barnas tone-ABC: for skole og heim, 1946, s. 68 (nb.no, lest på skjerm; boka selv er vernet, bare melodi og tekst er brukt) | Fri |
| Den fyrste song (`songs/den-fyrste-song`) | Per Sivle (d. 1904) | Lars Søraas d.e. (d. 1925) | Barnas tone-ABC, 1946, s. 72 (som over) | Fri |
| No livnar det i lundar (`songs/no-livnar-det-i-lundar`) | Elias Blix (d. 1902), vers 1, 2, 11 og 12 | L.M. Lindeman (d. 1887) | Nynorsk salmebok, skuleutgåva med tonar, 1929, nr. 303 (nb.no) | Fri |

Vurdert og ikke tatt med 2. januar 2027: «Jeg folder mine hender små» (tekst Thorbjørn Egner), «Bjelleklang» (norsk tekst Juul Hansen, d. 1981), «Nå tennes tusen julelys» (bare nyere norske oversettelser), «Navnet Jesus blekner aldri» (David Welander, d. 1967). Usikre, fordi norsk oversetter eller komponist ikke er bekreftet: «Lille Petter Edderkopp», «Lisa gikk til skolen», «Bæ, bæ, lille lam», «Blinke, blinke, stjerne lill», «På låven sitter nissen», «Se min kjole», «Kjærlighet fra Gud», «Blott en dag». Frie, men ikke laget fordi vi ikke fant frie noter: «Du grønne, glitrende tre», «Mitt hjerte alltid vanker», «Min båt er så liten», «Å leva, det er å elska», «Jesus, det eneste», «Jeg gikk en tur på stien».

### Jesus elsker meg (`songs/jesus-elsker-meg`)

| Del | Opphav | Kilde | Status |
| --- | --- | --- | --- |
| Tekst | Anna B. Warner (d. 1915), 1860 | Open Hymnal | Fri |
| Oversettelse | Ikke navngitt, etter «Den lille Sanger» | «Evangeliske toner», New York 1922, nr. 572 (archive.org) | Fri: ukjent opphav og over 70 år gammel |
| Melodi og sats | William B. Bradbury (d. 1868) | Open Hymnal | Fri |

Notefila er den samme som for «Jesus Loves Me».

### Engelske salmer

Tekst og noter er hentet fra Open Hymnal, og krediteringene er derfra. Alle navngitte opphavere døde i 1933 eller før, så vernetiden på 70 år er ute. Satser fra salmebøker uten navngitt arrangør er over 70 år gamle.

| Sang | Tekst | Melodi | Sats |
| --- | --- | --- | --- |
| Abide with Me (`songs/abide-with-me`) | Henry F. Lyte (d. 1847), vers 1, 2 og 8 | William H. Monk (d. 1889) | William H. Monk |
| Blessed Assurance (`songs/blessed-assurance`) | Fanny Crosby (d. 1915), vers 1–3 | Phoebe P. Knapp (d. 1908) | Phoebe P. Knapp |
| Hark! The Herald Angels Sing (`songs/hark-the-herald`) | Charles Wesley (d. 1788), vers 1–3 | Felix Mendelssohn (d. 1847) | William H. Cummings (d. 1915) |
| It Is Well With My Soul (`songs/it-is-well`) | Horatio G. Spafford (d. 1888), vers 1, 3 og 6 | Philip P. Bliss (d. 1876) | Philip P. Bliss |
| Jesus Loves Me (`songs/jesus-loves-me`) | Anna B. Warner (d. 1915), vers 1–3 | William B. Bradbury (d. 1868) | William B. Bradbury |
| O Little Town of Bethlehem (`songs/o-little-town`) | Phillips Brooks (d. 1893), vers 1, 3 og 5 | Lewis H. Redner (d. 1908) | The Chapel Hymnal 1898 |
| Rock of Ages (`songs/rock-of-ages`) | Augustus M. Toplady (d. 1778), vers 1, 3 og 4 | Thomas Hastings (d. 1872) | Congregational Church Music 1854 |
| What Child Is This? (`songs/what-child-is-this`) | William C. Dix (d. 1898), vers 1–3 | Engelsk folketone | The Sunday School Hymnal and Service Book 1871 |
| Amazing Grace (`songs/amazing-grace`) | John Newton (d. 1807), vers 1–4 | New Britain 1831 | Edwin O. Excell (d. 1921) |
| Holy, Holy, Holy (`songs/holy-holy-holy`) | Reginald Heber (d. 1826), vers 1–4 | John B. Dykes (d. 1876) | Hymns Ancient and Modern 1869 |
| Joy to the World (`songs/joy-to-the-world`) | Isaac Watts (d. 1748), vers 1–4 | Etter G.F. Händel (d. 1759) | Lowell Mason (d. 1872) |
| Joyful, Joyful, We Adore Thee (`songs/joyful-joyful`) | Henry van Dyke (d. 1933), vers 1–3 | L. van Beethoven (d. 1827), ved Edward Hodges (d. 1867) | The Methodist Hymnal 1905 |
| O Come, All Ye Faithful (`songs/o-come-all-ye-faithful`) | Frederick Oakeley (d. 1880), vers 1–3 | John F. Wade (d. 1786) | A Hymnal 1916 |
| Away in a Manger (`songs/away-in-a-manger`) | Vers 1–2 ukjent, 1885. Vers 3 John T. MacFarland (d. 1913) | James R. Murray (d. 1905) | Hymnal for American Youth 1919 |
| Savior, Like a Shepherd Lead Us (`songs/savior-like-a-shepherd`) | Tilskrevet Dorothy A. Thrupp (d. 1847) | William B. Bradbury (d. 1868) | William B. Bradbury |
| What a Friend We Have in Jesus (`songs/what-a-friend`) | Joseph M. Scriven (d. 1886), vers 1–3 | Charles C. Converse (d. 1918) | Book of Hymns and Tunes 1874 |
| Twinkle, Twinkle, Little Star (`songs/twinkle-twinkle-little-star`) | Jane Taylor (d. 1824), 1806, vers 1–3 | Fransk tradisjonell | PsalmStar |
| Jingle Bells (`songs/jingle-bells`) | James L. Pierpont (d. 1893), 1857, vers 1–2 | James L. Pierpont, refrenget i vanlig forenklet form | PsalmStar |
| Silent Night (`songs/silent-night`) | Joseph Mohr (d. 1848), eng. John F. Young (d. 1885), vers 1 og 3. Vers 2 og 4 er anonym oversettelse og er ikke med | Franz X. Gruber (d. 1863) | Concordia Kinderchöre 1908 |
| When the Saints Go Marching In (`songs/when-the-saints`) | Tradisjonell spiritual | Tradisjonell | PsalmStar |
| Swing Low, Sweet Chariot (`songs/swing-low-sweet-chariot`) | Spiritual, 1870-årene | Tradisjonell | PsalmStar |
| He's Got the Whole World in His Hands (`songs/hes-got-the-whole-world`) | Spiritual, trykt 1927 | Tradisjonell | PsalmStar |
| Go, Tell It on the Mountain (`songs/go-tell-it-on-the-mountain`) | Spiritual; versene tilskrevet John W. Work jr. (d. 1925), 1907 | Tradisjonell | PsalmStar |
| Onward, Christian Soldiers (`songs/onward-christian-soldiers`) | Sabine Baring-Gould (d. 1924), 1865, vers 1–3 | Arthur Sullivan (d. 1900), 1871 | PsalmStar |
| Jesus Loves the Little Children (`songs/jesus-loves-the-little-children`) | C. Herbert Woolston (d. 1927), originalteksten uendret etter eiers valg 2. januar 2027 | George F. Root (d. 1895), 1864 | PsalmStar |
| Kumbaya (`songs/kumbaya`) | Spiritual, skrevet ned 1926 | Tradisjonell | PsalmStar |
| I Am Jesus' Little Lamb (`songs/i-am-jesus-little-lamb`) | Henrietta L. von Hayn (d. 1782), eng. William F. Stevenson (d. 1886), 1871, etter Common Service Book 1917 nr. 556 (maskinlest tekst, ikke kontrollert mot skannen), vers 1–3 | Brüder Choral-Buch 1784 | Harriet R. Krauth (d. 1925), 1893 |

«I Am Jesus' Little Lamb» ble tatt ut 2. januar 2027 fordi teksten fra The Lutheran Hymnal 1941 bare er oppgitt som «composite», og kom inn igjen samme dag med William F. Stevensons oversettelse fra 1871.

W.T. Brookes vers i «O Come, All Ye Faithful» og de anonyme versene i «Amazing Grace» er ikke med.

## Åpne noter vi har hentet

Fra Open Hymnal Project, lagt i `noter/open-hymnal/`. Prosjektet følger amerikansk rett og ber brukere i andre land kontrollere selv. Derfor står opphavet her, og dødsår for alle opphavere skal bekreftes før en sang tas med. For satser der boka oppgis i stedet for en person, må vi også sjekke om noen er kreditert i boka.

| Fil | Norsk sang | Engelsk tekst | Melodi | Sats |
| --- | --- | --- | --- | --- |
| den-store-hvite-flokk | Den store, hvite flokk | Sammensatt oversettelse, ukjent | Norsk folketone | Edvard Grieg |
| kirken-den-er-et-gammelt-hus | Kirken den er et gammelt hus | Overs. Carl Døving 1909 | L.M. Lindeman 1840 | The Lutheran Hymnary 1913 |
| beautiful-savior | Samme melodi som Deilig er jorden | Overs. J.A. Seiss 1873 | Schlesisk folketone 1842 | R.S. Willis 1850 |
| silent-night | Glade jul | Overs. J.F. Young 1863, vers 2 og 4 ukjent | F. Gruber 1818 | Concordia Kinderchöre 1908 |
| nearer-my-god-to-thee | Nærmere deg, min Gud | S.F. Adams 1841, H.D. Ganse, E.H. Bickersteth | L. Mason 1856 | L. Mason 1859 |
| o-come-all-ye-faithful | Å, kom, alle kristne | F. Oakeley 1841, W.T. Brooke | J.F. Wade 1743 | A Hymnal 1916 |
| amazing-grace | – | J. Newton 1779, siste vers ukjent | New Britain 1831 | E.O. Excell 1900 |
| holy-holy-holy | – | R. Heber 1826 | J.B. Dykes 1861 | Hymns Ancient and Modern 1869 |
| abide-with-me | O bli hos meg | H.F. Lyte 1847 | W.H. Monk 1861 | W.H. Monk 1861 |
| joy-to-the-world | – | I. Watts 1719 | Etter G.F. Händel | L. Mason 1836 |
| what-a-friend | – | J.M. Scriven 1855 | C.C. Converse 1868 | Book of Hymns and Tunes 1874 |
| joyful-joyful | – | H.J. van Dyke 1907 | L. van Beethoven, tilrettelagt E. Hodges 1824 | The Methodist Hymnal 1905 |

Filene har engelsk tekst. Norsk tekst må legges inn fra en fri utgave og passes til melodien.

## Andre kilder

- **IMSLP: L.M. Lindemans «Melodier til Landstads Salmebog»** (trykt 1873 og 1875, merket Public Domain). Skannede noter til norske salmer. God kilde for melodiform og sats, men må skrives av for hånd.
- **Hymnary.org, «Jeg er så glad hver julekveld»:** melodien er merket som fri, og siden tilbyr MusicXML og MIDI. Vilkårene for selve filene er ikke oppgitt, så de er ikke hentet.
- **IMSLP, «Paaske-Sang» av Lindeman:** filene har lisensen CC BY-NC-SA 3.0 (ikke-kommersiell, del på like vilkår). Brukes ikke.
- **Christian Classics Ethereal Hymnary (ccel.org):** sidene lot seg ikke lese, så vilkårene er ukjente. Brukes ikke.

## Det som må sjekkes før en sang tas med

- **Tekstformen.** Salmetekster er språklig bearbeidet flere ganger, og boka oppgir ikke alltid hvem som gjorde det. Teksten skal sammenlignes med en trykt utgave som er gammel nok til å være fri.
- **Melodiformen.** Små endringer i rytme og toner kan være nyere enn melodien. Bruk en gammel koralbok som kilde.

## Brukes ikke

- «Killebukken», «Ro, ro til fiskeskjær» og «Kjerringa med staven»: de gamle trykte utgavene er for korte, eller har en annen melodi enn den folk kjenner.
- «Mitt hjerte alltid vanker»: teksten av Brorson er fri, men vi har ikke funnet melodien folk kjenner i en gammel nok bok. Landstads kirkesalmebog 1893 viser til en annen melodi.
- «For All the Saints» og «All Creatures of Our God and King»: Ralph Vaughan Williams døde i 1958, så musikken er vernet ut året 2028. «The Old Rugged Cross» (George Bennard, d. 1958) er i samme stilling.
- «Klippe, du som brast for meg» og «Så ta da mine hender»: vi har ikke fått bekreftet hvem som oversatte. «Rock of Ages» er med på engelsk.
- «Å, kom, alle kristne» (650): oversettelsen er fra 1952 (I. Welle), og dødsåret er ikke bekreftet. Den engelske originalteksten er et alternativ.
- «Måne og sol» (107): tekst og melodi er fra 1970-tallet.
- «Navnet Jesus blekner aldri» (108): teksten er fra 1923 (D. Welander), og dødsåret er ikke bekreftet.

## «Deilig er jorden - Db.sib»

Tekst og melodi er frie. Filen sier ikke lesbart hvem som laget satsen, og formatet kan bare åpnes i Sibelius. For å bruke satsen trengs en MusicXML-eksport og navnet på den som arrangerte. Uten det kan melodien brukes med egen harmonisering.
