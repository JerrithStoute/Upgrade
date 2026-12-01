import type { HelpArticle } from "../types";

/** Budget, spec homes, inventory and reports — the rest of the Financials chapter. */
export const FINANCIALS_2: HelpArticle[] = [
  {
    slug: "budget",
    title: "Budget",
    group: "Financials",
    area: "budget",
    pages: ["/projects/*/budget"],
    what: "A job's **Budget** tab is one spreadsheet by cost code: what each code was expected to cost, what you have committed to pay, what has been spent, and the projected cost, so you know mid-job whether the job will be profitable. Every number opens its details. No setup is required: an estimate and your bills are enough. Accepted bids, POs and the **Done** boxes make it more accurate.",
    how: [
      "Approve the estimate (or use it as the budget on a spec home). Its costs become the budget. Without an estimate, the budget is the contract price compared with everything spent.",
      "As bills are approved, crews clock time and receipts are entered, **Spent** fills in automatically.",
      "Click any underlined number to see what's behind it, and click any of those to open the bill, invoice, PO or estimate itself.",
      "When a cost code is finished, check **Done** so its projected cost equals the amount actually spent.",
      "Use **+ New** (or select lines with the boxes on the left) to create a bill, expense, PO, change order, invoice or bid request without leaving the page.",
    ],
    sections: [
      {
        heading: "The top strip",
        items: [
          { name: "Budget", what: "The approved estimate's cost plus approved change orders." },
          { name: "Spent", what: "Everything spent on the job so far." },
          { name: "Projected cost", what: "Where the job's cost is heading (each line's projected, added up), and how far over (red) or under (green) the budget that is." },
          { name: "Invoiced", what: "What you've billed the client (sent invoices), out of the contract price." },
          { name: "Projected profit", what: "The contract price less the projected cost. Click it to compare with the profit you estimated." },
          { name: "Unpaid bills", what: "Unpaid costs. Click it to view them and open one to pay it." },
        ],
      },
      {
        heading: "By cost code",
        items: [
          { name: "Budget", what: "That cost code's cost on the approved estimate (before markup), plus change orders. Click it for the estimate lines and change orders behind it." },
          { name: "Committed", what: "What you have committed to pay: the bid you accepted (lumber or a sub), or a PO you sent. A dash means none, which is normal; most jobs run without POs." },
          { name: "Spent", what: "Every bill, receipt, crew week, inventory pull and credit on that cost code. Click it for the list; the panel also has **Add expense here** and **Add bill here**." },
          {
            name: "Done",
            what: "Check it when no more money should go to that cost code. Its projected cost becomes exactly what was spent, so a line that came in under budget shows the savings. It never locks anything: a punch-list bill that arrives later still posts to the line, and the projected cost increases with it. There is no need to uncheck it. Each division shows how many of its lines are done (2/5).",
          },
          {
            name: "Projected",
            what: "The projected cost for the cost code. Done: the amount spent. Otherwise, the committed amount if there is one (over or under budget); if not, the budget, or the amount spent once spending exceeds it. Click it for a one-line explanation.",
          },
          { name: "Over / under", what: "Projected less budget: red is over, green is under." },
          { name: "Price / Invoiced", what: "What the client pays for that cost code (estimate and change orders), and what invoices have billed to it." },
          { name: "Not sorted", what: "Costs, estimate lines and invoice lines with no cost code, kept at the bottom so the totals are always complete. Click **Sort…** to see them; open each one to give it a cost code." },
          { name: "Divisions", what: "Each division has a total line. Click its name (or the arrow) to collapse it." },
        ],
      },
      {
        heading: "Doing things from the Budget",
        items: [
          { name: "+ New", what: "A bill, expense or receipt, purchase order, change order, invoice or bid request for this job. With a line's panel open, the bill, expense or PO starts on that cost code." },
          { name: "Picking lines", what: "Tick the boxes on the left of one or more lines. A bar appears: **Create bill** (one line per cost code, filled in with the remaining amount for each), **Create purchase order** (from the budget's lines for them) or **Send for bids** (opens Bids with those cost codes ticked: their Material list items under What to send, any others under Send to subs, and the vendors who bid them)." },
          { name: "Print", what: "Prints the budget." },
        ],
      },
      {
        heading: "All expenses",
        items: [
          { name: "The list", what: "Collapsed at the bottom: every cost on the job, with date, vendor, cost code, category, description, amount and status." },
          {
            name: "Timesheets / Open bill / Inventory / Spec sale",
            what: "Costs that come from another area link back to it and are changed there: crew time on Timesheets, a vendor bill in Purchasing, inventory on the Material list's inventory screen, carrying costs on the Spec sale tab.",
          },
          { name: "Mark paid / Edit / Delete", what: "For expenses you added by hand." },
        ],
      },
    ],
    tips: [
      "Purchase orders and bids are not required for the budget to work. Without them, the projected cost equals the budget until spending exceeds it.",
      "Crew time only costs something once each person has a pay rate in Settings → Time clock.",
    ],
    related: ["purchasing", "timesheets", "estimate", "reports"],
  },
  {
    slug: "spec-homes",
    title: "Spec homes",
    group: "Financials",
    area: "budget",
    pages: ["/spec", "/projects/*/spec", "/projects/*/spec/offer"],
    what: "Spec homes are houses you build to sell, with no client. Each house's holding costs (loan interest, insurance, utilities) are tracked day by day, along with its break-even and its profit at list price, and any offer received can be analyzed.",
    how: [
      "Start the job as a **Spec home** (or mark a job as one on the **Spec homes** page).",
      "On the job's **Spec sale** tab, add the carrying costs, such as the construction loan's interest and insurance.",
      "When it's listed, click **Edit** on **Listing and selling costs**: list price, commissions, closing costs, prorations. **Save** keeps you on the tab.",
      "When an offer comes in, click **Work out an offer**, enter the price and terms, and review your profit and a counter price.",
      "When it closes, click **Mark sold…**, check the numbers (filled in from the accepted offer), and click **Mark sold**. The selling costs are added to the Budget, so the job's profit is accurate.",
    ],
    sections: [
      {
        heading: "The Spec homes page",
        items: [
          { name: "On the market / Listed at / Carrying, all houses / Profit at list", what: "Houses for sale, their total list price, what they all cost to hold a day, and profit at list if they closed in 30 days." },
          { name: "The table", what: "Each house: list price, days listed, what the house cost, carrying so far, break-even and profit at list. **Offer** opens the offer calculator." },
          { name: "Mark a job as a spec house", what: "Turns an existing job into a spec house." },
        ],
      },
      {
        heading: "The Spec sale tab",
        items: [
          { name: "The house / Carrying so far / Break-even / Profit at list", what: "What the house costs (spent, plus the remainder from the estimate, including sales tax; the same as the estimate's **Est. cost**), holding costs to date and per day, the lowest break-even price, and profit at list." },
          {
            name: "Carrying costs",
            what: "The costs of holding the house. Each month's charge is added to the Budget under its cost code.",
            how: "**+ Add a carrying cost** (below the table): enter a name, choose **Loan interest** (balance and rate) or **An amount** (monthly, yearly, or once), the dates, and the cost code. **Edit** on a line opens it directly below that line.",
          },
          { name: "Draws, paydowns, rate changes", what: "On a loan: record each draw as the bank funds it, along with paydowns and rate changes; interest is calculated on each day's balance. Enter the bank's interest for a month to match your statement." },
          { name: "Listing and selling costs", what: "Shows the list price and date, commissions, typical concessions, each closing cost (% or $) as a list with its total at the list price, and property tax and HOA prorations. **Edit** turns each line into a field, in the same order; tick the box at the bottom to use them on future spec houses." },
          { name: "Offers", what: "Each offer as it was worked out, with its status: Open, Countered, Accepted, Rejected.", how: "**Update** on an offer: select its status and, for a counter, enter your counter price." },
          { name: "Sold it? / Mark sold…", what: "Opens the sale price, closing date, buyer's agent, concessions, repairs and title, filled in from the accepted offer. Carrying costs stop and the selling costs go on the Budget. **Back on the market** undoes it." },
        ],
      },
      {
        heading: "Work out an offer",
        items: [
          { name: "Offer price / Closing date / Buyer's agent / Concessions / Repairs", what: "The offer's terms. Everything updates as you type." },
          { name: "Count interest on the draws still to come", what: "Adds interest on funds still to be drawn to finish the house, until closing." },
          { name: "Profit on this offer / The net sheet", what: "Your profit, and every line from the price to your profit: closing costs, the house, and carrying costs to closing." },
          { name: "What to counter at", what: "Enter the profit you want to see the counter price." },
          { name: "Save offer", what: "Saves it to the house's offers." },
        ],
      },
    ],
    related: ["budget", "projects"],
  },
  {
    slug: "inventory",
    title: "Inventory",
    group: "Financials",
    area: "purchasing",
    pages: ["/inventory", "/projects/*/materials/inventory"],
    what: "**Inventory** tracks materials you keep in stock and their value. Pulling stock to a job charges the job and reduces what its Material list orders; leftovers can be returned to stock, crediting the job.",
    how: [
      "Click **Inventory** in the menu. Add the materials you have in stock with **+ Add to inventory** (select an Item List item so jobs can find it).",
      "On a job's **Material list**, click **Pull from inventory**, type how many of each to pull, and click **Pull these to the job**.",
      "When a job has leftovers, use **Return leftovers to inventory** on the same screen.",
    ],
    sections: [
      {
        heading: "The Inventory page",
        items: [
          { name: "Worth / Items in stock / Moves", what: "The value of stock on hand (count × average cost), the number of items, and every movement." },
          { name: "Find box", what: "Type part of an item's name to filter the list as you type." },
          { name: "+ Add to inventory", what: "Opens a small box at the top of the list: item, quantity, unit if it's new, cost each (blank uses the Item List price) and a note. **Cancel** closes it." },
          { name: "Click an item's name", what: "Opens its recent movements directly below it: added, pulled to a job, returned, counted, with the job, user and note. Click the name again to close it." },
          { name: "Count", what: "Opens a line below the item: enter the current count on the shelf and click **Set count**." },
          { name: "Remove from inventory…", what: "On the Count line. Removes an item from inventory after confirmation. Jobs it was pulled to keep their cost." },
        ],
      },
      {
        heading: "Pulling to a job",
        items: [
          { name: "What this job needs that you have", what: "Filled in with what the job still needs, up to the quantity on hand. Change any number, or clear it." },
          { name: "Everything else in inventory", what: "Other stock you can pull to the job." },
          { name: "Pull these to the job", what: "Charges the job at inventory value; the Material list orders that much less." },
          { name: "Put back", what: "Reverses a pull: the stock returns to the shelf, is removed from the job's cost, and is ordered again." },
          { name: "Return leftovers to inventory", what: "Returns leftover material to stock and credits the job its cost. **Undo** reverses it." },
        ],
      },
    ],
    related: ["material-list", "budget"],
  },
  {
    slug: "reports",
    title: "Reports",
    group: "Financials",
    area: "reports",
    pages: ["/reports", "/reports/*"],
    what: "**Reports** show how the company is performing, calculated from your estimates, change orders, costs, bills, invoices and payments: profit by job, work in progress, cash flow, what clients owe, and your sales.",
    how: ["Click **Reports** in the menu.", "Select a report from the tabs.", "On Job profit, WIP and What clients owe, type in the find box to filter the list by job or client.", "**Print / PDF** prints any report."],
    sections: [
      {
        heading: "The reports",
        items: [
          { name: "Job profit", what: "Each job's contract, budget cost, bid profit, cost to date, projected cost (calculated line by line exactly like the job's Budget tab: accepted bids, POs and **Done** count), and the **fade** (profit lost compared with the bid). Pink rows are fading. Show all sold jobs, active or finished." },
          { name: "WIP (over / under billing)", what: "For active jobs: % complete (cost to date out of the projected cost, the same projected cost as the Budget tab), what has been earned, and whether you have billed ahead of the work (over-billed) or behind it (under-billed). **Bill it** starts an invoice. Select an **As of** date." },
          { name: "Cash flow", what: "Money in and out by month or week: actual for the past, expected from now on (open invoices and unpaid bills by due date). Enter your bank balance to see the lowest projected balance." },
          { name: "What clients owe", what: "Accounts receivable aging: every sent, unpaid invoice by client and how late it is: not due, 1–30, 31–60, 61–90 and over 90 days." },
          { name: "Sales and win rate", what: "Win rate, wins, days from first call to won, the pipeline now, why you lose, and results by lead source and by month." },
        ],
      },
    ],
    related: ["budget", "invoices", "leads", "dashboard"],
  },
];
