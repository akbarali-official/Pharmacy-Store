# Multiple branches

The system supports one store or a chain. With a single branch nothing changes: no switcher is shown and every screen works as before.

## Set up a branch
1. Owner → *Branches → Branches & staff* → **+ New branch** (name, address, phone).
2. Move staff to the new branch in the same screen (each staff member belongs to one branch; the owner can work in any branch).
3. Open the stock of the new branch with **Stock Count / Inventory → add stock**, or move stock from another branch using a **transfer**.

## Working in a branch
- Every sale, stock level, purchase, expense, cash session and report belongs to the branch the user is working in.
- The **owner** sees a branch switcher at the top of the menu to work in any branch. Everyone else works in their own branch.

## Stock transfers
1. In the *sending* branch: *Branches → Transfers → New transfer* → choose the destination and the batches/quantities. Stock leaves the sender immediately and is **in transit**.
2. In the *receiving* branch: open Transfers and press **Receive**. The batches (same batch number and expiry) are added to the destination stock.
3. The sender can **Cancel** a transfer while it is in transit; the stock returns to the sender.
Every step is recorded in stock movements and the audit log.

## Cross-branch overview (owner)
*Branches → Overview* compares sales, refunds, net sales and stock value for each branch for any date range.

## Notes
- The public online store is served by the first active branch (the main branch).
- Medicines, categories, suppliers and customers are shared by all branches; stock, sales, cash and expenses are per branch.
- A truly separate pharmacy (a different owner) should get its own deployment and database.
