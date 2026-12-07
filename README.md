# Leaderboard + Rewards sajt

Dve stranice: `/leaderboard/` i `/rewards/`. Sve se cita iz običnih fajlova, nema baze ni live trackinga.

## Pokretanje

```bash
npm start        # http://localhost:8080/
```

Sajt je cist statican (HTML/CSS/JS) pa moze na bilo koji static hosting. Mora da se otvara preko web servera (ne dvoklikom na `index.html`), jer cita JSON fajlove.

## Sta se edituje

| Sta | Fajl |
| --- | --- |
| Igraci, wager, nagrade po mestu, datum kraja | `data/leaderboard.json` |
| Ladder (Bronze...Infernal Diamond) i Overdrive | `data/rewards.json` |
| Naziv sajta, code (CREED999), Discord link, Stake linkovi, socijalne mreze | `config/site.js` |
| Logo | `assets/logo.png` |

Posle izmene samo osvezi stranicu.

### Leaderboard (`data/leaderboard.json`)

```json
{
  "endsAt": "2026-12-15T08:00:00Z",
  "prizes": [25000, 15000, 10000, 5500, ...],
  "players": [
    { "name": "Player01", "wagered": 552569.26 },
    { "name": "Player02", "wagered": 240712.23 }
  ]
}
```

- `players`: dodaj/obrisi/izmeni igrace. Redosled u fajlu nije bitan, sajt ih sam sortira po `wagered` (najveci je 1. mesto).
- `prizes`: nagrada po mestu. Prvi broj je za 1. mesto, drugi za 2. itd. Broj mesta na tabeli = broj nagrada (default 30). Ukupan prize pool u naslovu je zbir svih nagrada (ili upisi `"prizePool": 75000` da ga zadas rucno).
- `endsAt`: kad se leaderboard zavrsava (UTC, ISO format). Od toga radi countdown.
- `period`, `rules`, `ruleCards`: tekstovi u "Race rules" delu i u prozoru sa pravilima. `{CODE}`, `{PLATFORM}`, `{SITE_NAME}` i `{PERIOD}` se automatski menjaju vrednostima iz konfiga.
- Imena su podrazumevano maskirana (`Pl****01`). Za prikaz punih imena stavi `MASK_NAMES: false` u `config/site.js`.

### Rewards (`data/rewards.json`)

- `ladder`: svaki nivo ima `name`, `wager` (koliko treba da se wageruje), `reward` (koliko se dobija) i `icon` (ime fajla iz `assets/ranks/`, bez `.webp`). Kolona "total" i "Up to $X a month" u naslovu se racunaju automatski.
- `overdrive`: posle `after` wagera, `reward` za svakih `step`, do `upTo`. Maksimum ("UP TO $21,600 A MONTH") se racuna iz toga.
- `claimText`: tekst iznad Discord dugmeta ("To Claim Bonus").
- `resetsAt`: datum za "Monthly rewards reset in" countdown.

### Konfig (`config/site.js`)

- `SITE_NAME`: naziv u header-u/footer-u (tekst).
- `PLATFORM_NAME`: "Stake" (zamenjuje Rainbet svuda).
- `CODE`: `CREED999`. Dugme COPY kopira bas ovu vrednost u clipboard.
- `DISCORD_URL`: kuda vodi dugme "JOIN THE DISCORD".
- `STAKE_COM_URL`, `STAKE_US_URL`: linkovi "Play on ..." dugmadi (prazan `STAKE_US_URL` sakriva .us dugme).
- `SOCIALS`: footer linkovi (prazno polje sakriva link).

### Logo

Zameni `assets/logo.png` svojim logom (isti naziv fajla). Prikazuje se u "Play on ..." dugmetu u header-u i kao favicon. Dobro radi providan PNG, visina se sama podesava.
