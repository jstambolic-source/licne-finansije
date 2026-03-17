# Lične finansije (lokalna web aplikacija)

Jednostavna aplikacija za praćenje ličnih finansija na **dnevnom, mesečnom i godišnjem nivou**.

## Kako se pokreće

1. Otvori `index.html` (dupli klik).
2. Unosi transakcije u formi levo.
3. Desno biraj **Dnevno / Mesečno / Godišnje** i period.

## Funkcionalnosti

- Unos transakcije: **datum, tip (prihod/rashod), kategorija, iznos, opis**
- Izveštaji po periodu (tabovi):
  - KPI: **Prihodi / Rashodi / Saldo**
  - **Po kategorijama** (neto saldo po kategoriji)
  - Lista transakcija + **Izmeni / Obriši**
- Čuvanje podataka: `localStorage` (u browseru)
- Backup:
  - **Izvezi** podatke u `.json`
  - **Uvezi** podatke iz `.json`

## Napomena

Podaci su lokalni za browser/računar na kom radiš. Ako obrišeš podatke browsera ili promeniš browser, transakcije neće biti tu dok ne uradiš uvoz iz backup fajla.

