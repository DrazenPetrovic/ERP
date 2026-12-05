// Pravi bcrypt hash lozinke za unos u tabelu korisnici.
// Upotreba:  npm run hash -- "nova-lozinka"
import bcrypt from "bcryptjs";

const lozinka = process.argv[2];

if (!lozinka) {
  console.error('Upotreba: npm run hash -- "nova-lozinka"');
  process.exit(1);
}
if (lozinka.length < 8) {
  console.error("Lozinka mora imati najmanje 8 karaktera.");
  process.exit(1);
}

console.log(bcrypt.hashSync(lozinka, 12));
