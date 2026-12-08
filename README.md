# Leaderboard + Rewards sajt

Stranice: `/leaderboard/`, `/rewards/` i admin panel `/leaderboard/admin/` (radi i `/leaderboards/admin`).
Nema baze ni live trackinga: podaci su u JSON fajlovima, a Node server (`server.js`, bez dodatnih paketa) ih cuva kad ih izmenis iz admin panela.

## Pokretanje lokalno

```bash
npm start     # http://localhost:8080/ (lozinka je u admin-password.txt)
```

## Admin panel

Otvori `/leaderboard/admin/` i prijavi se lozinkom iz fajla `admin-password.txt` (ili iz env `ADMIN_PASSWORD`, ako je postavljena; ima prednost). Iz panela menjas:

- igrace (dodaj / obrisi / izmeni ime i wager), leaderboard se sam sortira po wageru
- nagradu po mestu (i broj mesta), pa se prize pool racuna sam
- datum i vreme kad se leaderboard zavrsava (countdown) i "period" tekst u Race rules
- Rewards: ladder, Overdrive, tekst iznad Discord dugmeta i datum reseta
- Discord link

Klik na "Save" odmah upisuje u fajlove i svi posetioci vide izmene na sledeci refresh.

Bezbednost: lozinka je u fajlu `admin-password.txt` u korenu projekta (podrazumevano `dzejlan12`; promeni je u tom fajlu i restartuj app). Fajl se nikad ne servira preko HTTP. **Napomena:** posto je lozinka u fajlu, drzi repo i ZIP privatnim i ne deli ih; ako je kraca od 8 karaktera ili fajla nema (i nema `ADMIN_PASSWORD`), admin je iskljucen. Sesije se cuvaju na serveru (nasumican token, na serveru samo hash): isticu posle 12h, ili posle 2h neaktivnosti, a odjava ih odmah opoziva (restart servera odjavljuje sve). Cookie je httpOnly, SameSite=Strict, Secure na https. Admin stranica ima CSP. Pogresna lozinka se usporava, a nakon 5 pogresnih pokusaja IP je blokiran 15 minuta (uz globalno ogranicenje). Admin stranica ima `noindex`. Sve izmene se validiraju na serveru i upisuju atomicno.

## Env varijable

| Varijabla | Znacenje |
| --- | --- |
| `ADMIN_PASSWORD` | opciono, ima prednost nad `admin-password.txt`, min. 8 karaktera |
| `PORT` | opciono, port servera (default `8080`; hosting ga obicno sam postavi) |
| `DATA_DIR` | opciono, folder za podatke (default `data/` u projektu) |
| `PUBLIC_ORIGIN` | opciono, npr. `https://moj-sajt.com`. Moderni browseri salju `Sec-Fetch-Site` pa ovo nije potrebno. Za stare browsere bez tog headera: ako je postavljeno, `Origin`/`Referer` mora tacno da odgovara; ako nije, mora da odgovara `Host` headeru |
| `TRUST_PROXY` | opciono; default je automatski (proxy se prepoznaje po lokalnoj/privatnoj adresi). `1` = uvek veruj `X-Forwarded-For`, `0` = nikad |

## Hostinger (Node.js Apps), bez env varijabli i bez komandne linije

1. U hPanel-u idi na **Websites -> Add website -> Node.js Apps**.
2. Uploaduj ZIP celog foldera projekta (ili povezi GitHub repo). U ZIP-u moraju biti `server.js`, `package.json`, `admin-password.txt`, kao i foldere `assets`, `config`, `data`, `leaderboard`, `rewards` i `index.html`.
3. Kao **Entry/Startup file** upisi `server.js` (komanda `npm start` takodje radi; nista drugo se ne podesava, `npm install` nije potreban jer nema paketa).
4. Klikni **Deploy**. Sajt je na `/leaderboard/` i `/rewards/`, admin na `/leaderboard/admin/`, prijava lozinkom iz `admin-password.txt`.
5. Lozinku menjas tako sto izmenis `admin-password.txt` (min. 8 karaktera) i ponovo uploadujes/deploy-ujes (ili restartujes app).
6. Izmene iz panela se cuvaju u folderu `data/`. Ako Hostinger pri svakom novom deploy-u zameni ceo folder, pre novog uploada preuzmi `data/` (`leaderboard.json`, `rewards.json`, `settings.json`) ili ga ne zamenjuj.
7. Drzi repo/ZIP privatnim jer u njemu stoji lozinka.

## Deploy (ostali hostinzi)

Posto sajt sad ima backend, ne moze na cisto staticni hosting (GitHub Pages, Netlify static...). Treba hosting koji pokrece Node ili Docker: Render, Railway, Fly.io ili VPS.

1. Postavi komandu pokretanja na `npm start` (ili koristi `Dockerfile` iz repoa).
2. Lozinka je u `admin-password.txt`; na javnim hostinzima je bolje da je umesto toga postavis kao env `ADMIN_PASSWORD` (`PORT` obicno postavi hosting).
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
