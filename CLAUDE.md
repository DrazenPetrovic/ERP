# OKVIR – pravila projekta

ERP sistem koji se daje klijentima kao usluga (SaaS). Vlasnik sam odobrava i kreira korisnike/klijente – nema javne registracije.

Naziv proizvoda je **OKVIR** (naziv "erp" je zauzet za vlasnikovu firmu). Naziv se mijenja samo u `src/config/brand.ts`.

## Tehnologija (ista kao KANCELARIJA_WEB)

- Frontend: React 18 + Vite + TypeScript + Tailwind CSS, ikone `lucide-react`
- Backend: Express (`server.mjs` → `src/app.js`), struktura `routes/` → `controllers/` → `services/`
- Baza: MySQL preko `mysql2/promise` (pool, `dateStrings: true`)
- Prijava: JWT u httpOnly cookie-ju `authToken`; lozinke kao bcrypt hash
- Portovi: backend **3020**, Vite dev **5180** (ostali projekti koriste 3002–3004, 3009, 3011, 5174–5175)
- Pokretanje u razvoju: `npm run dev:server` + `npm run dev`

## Osnovna pravila

1. **Jezik**: korisnički interfejs na srpskom (latinica). Nazivi tabela i kolona na srpskom, bez č ć ž š đ (npr. `nadredjena_id`, `dobavljac`). Kod i varijable na engleskom.
   Baze i tabele vlasnik pravi sam kroz MySQL Workbench – Claude piše samo SQL fajlove i kod, bez skripti koje kreiraju baze.
2. **Izolacija klijenata**: podaci jednog klijenta nikad ne smiju biti vidljivi drugom. Svaki upit ide preko konekcije/baze tog klijenta (vidi "Baza podataka").
3. **Nema tajni u kodu**: lozinke, ključevi i podaci za bazu idu u `.env` (koji je u `.gitignore`). U repo ide samo `.env.example`.
4. **Sve promjene baze kroz migracije** (numerisani SQL fajlovi). Nikad ručno mijenjati strukturu na produkciji.
5. **Novac**: uvijek `DECIMAL(15,2)` (ili `DECIMAL(15,4)` za cijene po jedinici), nikad `FLOAT`/`DOUBLE`.
6. **Datumi**: u bazi `DATETIME` u UTC; **svi datumi se prikazuju kao `dd.mm.yyyy`** – i u tabelama/tekstu (`datum()` iz `src/utils/brojevi.ts`) i u poljima za unos (komponenta `src/components/ui/DatumPolje.tsx`). Nikad `<input type="date">` direktno, jer on prikazuje format po jeziku preglednika.
7. **Ne briše se ništa iz poslovnih dokumenata** (fakture, otpremnice, uplate): koristi se storniranje ili `deleted_at` (soft delete).
8. **Audit log**: svaka izmjena važnih podataka bilježi ko, kada i šta je promijenio.
9. **Prava pristupa po ulogama** (admin klijenta, knjigovođa, magacioner, ...), provjera na serveru, ne samo u interfejsu.
10. **Svi SQL upiti parametrizovani** (prepared statements) – nikad spajanje stringova sa korisničkim unosom.
11. **Boje samo iz palete ispod**, definisane kao CSS varijable na jednom mjestu – bez "ručnih" hex vrijednosti po fajlovima.

## Konvencija naziva: `<objekat>_<radnja>`

Prvi dio = na šta se odnosi (množina, kao tabela), drugi dio = šta radi. Sve malim slovima, bez č ć ž š đ.

| Radnja | Značenje | Primjer |
|---|---|---|
| `unos` | novi zapis | `artikli_unos` |
| `izmjena` | izmjena postojećeg | `artikli_izmjena` |
| `pregled` | lista / pretraga | `artikli_pregled` |
| `detalji` | jedan zapis po id | `artikli_detalji` |
| `brisanje` | soft delete (`deleted_at`) | `artikli_brisanje` |

Isti naziv se koristi svuda gdje je to isti posao:
- MySQL procedura: `artikli_unos`
- ključ stranice u meniju (`src/config/meni.ts`): `artikli_unos`
- React komponenta: `ArtikliUnos` (fajl `src/components/artikli/ArtikliUnos.tsx`)

## Paleta boja

| Uloga | Naziv | Hex | Upotreba |
|---|---|---|---|
| Osnovna 1 | Tamno plava | `#1E3A5F` | sidebar, header, naslovi |
| Osnovna 2 | Plava | `#2563EB` | glavna dugmad, linkovi, aktivna stavka menija |
| Osnovna 3 | Svijetlo siva | `#F4F6F9` | pozadina stranica, zaglavlja tabela |
| Pomoćna 1 | Zelena | `#16A34A` | uspjeh, "plaćeno", potvrde |
| Pomoćna 2 | Crvena | `#DC2626` | greške, dugovanja, brisanje/storno |

Neutralne (ne broje se u paletu): bijela `#FFFFFF` za kartice i forme, tekst `#1F2937`, sporedni tekst i ivice `#6B7280` / `#D1D5DB`.

```css
:root {
  --color-primary-dark: #1E3A5F;
  --color-primary: #2563EB;
  --color-bg: #F4F6F9;
  --color-success: #16A34A;
  --color-danger: #DC2626;
  --color-surface: #FFFFFF;
  --color-text: #1F2937;
  --color-text-muted: #6B7280;
  --color-border: #D1D5DB;
}
```

## Baza podataka (MySQL)

Odluka: **jedan MySQL server, jedna centralna baza + posebna baza za svakog klijenta.**

- `okvir_master` – spisak klijenata, njihovi korisnici za prijavu, pretplate, naziv baze klijenta.
- `okvir_k<id>` (npr. `okvir_k0001`) – poslovni podaci jednog klijenta (artikli, partneri, fakture, magacin...). Sve baze klijenata imaju identičnu strukturu.
- Sve baze su na **istom serveru i istom portu (3306)** – nije potreban poseban port po klijentu.
- Svaki klijent ima svog MySQL korisnika sa pravima samo na svoju bazu.
- Migracije se pokreću skriptom nad svim bazama klijenata odjednom.
- Kreiranje klijenta = upis u `okvir_master` + kreiranje baze + pokretanje migracija + kreiranje MySQL korisnika (jedna skripta).
