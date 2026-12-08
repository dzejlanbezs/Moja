# Leaderboard + Rewards sajt

Stranice: `/leaderboard/`, `/rewards/` i admin panel `/leaderboard/admin/` (radi i `/leaderboards/admin`).
Nema baze ni live trackinga: podaci su u JSON fajlovima, a Node server (`server.js`, bez dodatnih paketa) ih cuva kad ih izmenis iz admin panela.

## Pokretanje lokalno

```bash
ADMIN_PASSWORD='neka-duga-lozinka' npm start     # http://localhost:8080/
```

## Admin panel

Otvori `/leaderboard/admin/` i prijavi se lozinkom iz `ADMIN_PASSWORD`. Iz panela menjas:

- igrace (dodaj / obrisi / izmeni ime i wager), leaderboard se sam sortira po wageru
- nagradu po mestu (i broj mesta), pa se prize pool racuna sam
- datum i vreme kad se leaderboard zavrsava (countdown) i "period" tekst u Race rules
- Rewards: ladder, Overdrive, tekst iznad Discord dugmeta i datum reseta
- Discord link

Klik na "Save" odmah upisuje u fajlove i svi posetioci vide izmene na sledeci refresh.

Bezbednost: lozinka dolazi samo iz env varijable (nema je u kodu; bez nje ili ako je kraca od 8 karaktera admin je iskljucen). Sesije se cuvaju na serveru (nasumican token, na serveru samo hash): isticu posle 12h, ili posle 2h neaktivnosti, a odjava ih odmah opoziva (restart servera odjavljuje sve). Cookie je httpOnly, SameSite=Strict, Secure na https. Admin stranica ima CSP. Pogresna lozinka se usporava, a nakon 5 pogresnih pokusaja IP je blokiran 15 minuta (uz globalno ogranicenje). Admin stranica ima `noindex`. Sve izmene se validiraju na serveru i upisuju atomicno.

## Env varijable

| Varijabla | Znacenje |
| --- | --- |
| `ADMIN_PASSWORD` | **obavezno** za admin panel, min. 8 karaktera (preporuka: duga lozinka) |
| `PORT` | port servera (default `8080`; hostinzi ga obicno sami postave) |
| `DATA_DIR` | folder gde se cuvaju podaci (default `./data`) |
| `PUBLIC_ORIGIN` | opciono, npr. `https://moj-sajt.com`. Potrebno samo za stare browsere bez Fetch Metadata headera; bez njega se takvi zahtevi odbijaju (Host header se nikad ne koristi za proveru) |
| `TRUST_PROXY` | stavi `1` ako je server iza proxy-ja/load balancera (Render, Railway, Fly...), da limit pokusaja gleda pravu IP adresu |

## Deploy

Posto sajt sad ima backend, ne moze na cisto staticni hosting (GitHub Pages, Netlify static...). Treba hosting koji pokrece Node ili Docker: Render, Railway, Fly.io ili VPS.

1. Postavi komandu pokretanja na `npm start` (ili koristi `Dockerfile` iz repoa).
2. Postavi env varijable: `ADMIN_PASSWORD`, `TRUST_PROXY=1` (`PORT` obicno postavi hosting).
3. **Trajni disk (volume):** izmene iz panela se upisuju u `DATA_DIR`. Na vecini hostinga je disk privremen i bez volume-a se izmene brisu na svaki redeploy/restart. Napravi volume i postavi `DATA_DIR` na njegov mount path:
   - Render: Disk -> mount path `/data`, `DATA_DIR=/data`
   - Railway: Volume -> mount `/data`, `DATA_DIR=/data`
   - Fly.io: `fly volumes create data`, mount `/data`, `DATA_DIR=/data`
   - VPS/Docker: `docker run -p 8080:8080 -v moja-data:/data -e ADMIN_PASSWORD=... moja`
4. Prvi put, kad je `DATA_DIR` prazan, server sam kopira pocetne fajlove iz `data/` u njega. Posle toga se citaju iz `DATA_DIR` i redeploy ih ne dira.

Docker:

```bash
docker build -t moja .
docker run -p 8080:8080 -v moja-data:/data -e ADMIN_PASSWORD='neka-duga-lozinka' moja
```

## Rucna izmena fajlova (bez panela)

Isti podaci mogu da se edituju direktno u `DATA_DIR` (po defaultu `data/`):

- `leaderboard.json`: `endsAt` (UTC ISO), `prizes` (nagrada po mestu), `players` (`name`, `wagered`), `period`, `rules`, `ruleCards`
- `rewards.json`: `ladder`, `overdrive`, `claimText`, `resetsAt`
- `settings.json`: `DISCORD_URL` (prazno = koristi se vrednost iz `config/site.js`)

Ostalo se menja u `config/site.js` (`SITE_NAME`, `PLATFORM_NAME`, `CODE`, `STAKE_COM_URL`, `STAKE_US_URL`, `SOCIALS`, `MASK_NAMES`; imena su podrazumevano maskirana, `MASK_NAMES: false` prikazuje puna) i `assets/logo.png` (logo). U tekstovima pravila `{CODE}`, `{PLATFORM}`, `{SITE_NAME}` i `{PERIOD}` se automatski menjaju vrednostima iz konfiga.
