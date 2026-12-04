# Prescription register

Keep a permanent record of prescription medicines you dispense (required by pharmacy regulations in many countries).

## Add an entry
1. *Prescription Register* → **+ New entry**.
2. Optional: type the **invoice number** and press **Load from invoice** to fill the medicines automatically.
3. Enter the patient, the prescriber (name, registration number, clinic) and the prescription date. Save.

## Rules
- Entries cannot be deleted or edited. A manager can **void** an entry with a reason; voided entries stay in the history.
- Search by patient, prescriber, registration number, phone or invoice. Export to CSV for inspections.
- Pharmacists, managers and owners can add entries; accountants can view and export.

## Database update helper
`node scripts/neon-migrate.js "<connection string>" <name>` compares the database with the schema, creates the migration, refuses to run if anything would be deleted, and applies it. Use the **direct** Neon connection string (pooling off) for the live database.
