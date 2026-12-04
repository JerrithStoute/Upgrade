import type { HelpArticle } from "../types";

export const SALES: HelpArticle[] = [
  {
    slug: "dashboard",
    title: "Dashboard",
    group: "Getting started",
    area: null,
    pages: ["/dashboard"],
    what: "The **Dashboard** is your home screen: cards showing your jobs, sales, finances and to-dos at a glance. Each person selects and arranges their own cards.",
    how: [
      "Click **Dashboard** in the menu (or the logo).",
      "Click **Customize**, select the cards you want, then click **Save**.",
      "Drag a card by its grip (top right of the card) to move it into a column or into the wide band across the top. The layout saves when you release it.",
    ],
    sections: [
      {
        heading: "Arranging it",
        items: [
          { name: "Customize", what: "Your list of cards. Select the ones you want and click **Save**. **Reset to default** restores the starting cards and layout." },
          { name: "Grip", what: "Drag a card by it to move it. A blue line shows where it will land." },
          { name: "Show all N / Show fewer", what: "Lists inside a card show 4 at first." },
        ],
      },
      {
        heading: "The cards",
        items: [
          { name: "Key numbers", what: "Active projects, their contract value, receivables (invoiced, not paid), your to-dos, and client approvals waiting." },
          { name: "Active projects", what: "Each job being built, with its contract value and schedule progress." },
          { name: "Sales pipeline", what: "Open leads by stage, follow-ups due (red when some are), and your win rate over 12 months." },
          { name: "Subs & vendors", what: "Bills awaiting approval, and every sub with paperwork to follow up (missing, expired, or insurance expiring within 30 days): the item, days outstanding (longest first), and who handles it. Shown if your position can see Purchasing." },
          { name: "Needs attention", what: "Overdue selections and to-dos, change orders waiting on the client, and late invoices. Each links to its job." },
          { name: "My to-dos", what: "Your open to-dos, soonest first.", how: "Click the round button to mark one done." },
          { name: "Upcoming schedule", what: "Tasks starting in the next 7 days." },
          { name: "Recent activity", what: "Recent activity across your jobs." },
          { name: "Job profit / Over / under billing / Cash next 30 days / What clients owe", what: "Report cards for admins and anyone who can see Reports. Off until you select them in Customize. **Bill it** on an under-billed job starts an invoice." },
          { name: "Getting started", what: "For admins: the first steps for a new company: logo, team, first client, first job, plans, takeoff, cost codes, prices, and how often to recheck prices. It disappears when the steps are complete, or when you click its X." },
        ],
      },
    ],
    related: ["getting-started", "leads", "reports"],
  },
  {
    slug: "leads",
    title: "Leads",
    group: "Jobs",
    area: "leads",
    pages: ["/leads", "/leads/new", "/leads/*"],
    what: "**Leads** tracks everyone who might hire you, from the first call to won or lost. Each lead moves through stages (Inquiry, Meeting, Estimate, Proposal sent, Won), with follow-ups to keep it on track. At **Estimate**, a lead becomes a job so you can complete the takeoff and estimate.",
    how: [
      "Click **Leads**, then **+ New lead**. Only a name is required. Enter what you know, and keep the **First follow-up** so it appears in your To-Dos.",
      "After you call or meet with them, open the lead, log the contact, and mark the follow-up **Done**. You're then asked when the next one is.",
      "Schedule a meeting under **Meeting**: it's added to the calendar and the lead moves to Meeting.",
      "When you're ready to price the job, drag the lead to **Estimate** (or click **3. Estimate**). It becomes a client and a job, and you prepare the estimate there.",
      "If they decline, drag the lead to **Lost** and select a reason. Your win rate and Reports use it.",
    ],
    sections: [
      {
        heading: "The Leads page",
        items: [
          { name: "Open leads / Follow-ups due / Win rate / Won", what: "What's in the pipeline, follow-ups due (and leads with none set), and your win rate and wins over 12 months." },
          { name: "Board / List", what: "**Board** shows a column per stage; drag a lead to move it. **List** is a table you can filter by stage and sort by newest, next follow-up, value or stage." },
          { name: "Search", what: "Narrows the board or the list as you type: name, company, phone, email, city, source or whose lead. **Esc** or the **×** clears it." },
          { name: "Everyone / Mine / a person", what: "Whose leads to show." },
          { name: "A lead's card", what: "Name, what they want, value, source, the job number once it's a job, and the next follow-up (\"No follow-up\" in amber when none is set). The number of days is how long it's been in this stage." },
          { name: "Lost", what: "Drag a lead here and select the reason: Price, Went with another builder, Timing, Project cancelled, Stopped responding, Not a fit for us, or type your own." },
        ],
      },
      {
        heading: "A lead's page",
        items: [
          { name: "1. Inquiry … 5. Won", what: "Moves the lead to that stage. Once it's a job, it can't go back before Estimate, and the job moves it along (sending the estimate makes it Proposal sent)." },
          { name: "Lost…", what: "Marks it lost with a reason. Selecting a stage again reopens it." },
          { name: "Follow-up", what: "A to-do for the assigned person. It shows in To-Dos, on the Dashboard and on the calendar.", how: "When it's done, select how (Called, Emailed, Met, Other), note what happened, and click **Done**. Then set the next one with a date, a note and an assignee." },
          { name: "Log", what: "Calls, emails, meetings and notes, plus every stage change.", how: "Select the type, enter what happened, and click **Add**." },
          { name: "Tags under the name", what: "The stage and how many days it has been there, the value and type of job, the source, the lead owner, and the job once it's a job (click it to open the job)." },
          { name: "Meeting", what: "Sets the meeting date and time. It goes on the calendar as a to-do for the lead's owner." },
          { name: "Info / Edit", what: "Phone and email (tap to call or write), job address, the job they want, value, source, whose lead and notes. **Edit** turns the box into fields: name, company, address, what they want, kind of job, rough budget, how they found you, whose lead it is, and notes. **Save** keeps you on the page." },
          { name: "Delete", what: "Top right. Removes a lead that isn't a job. To keep it in your win rate, mark it lost instead." },
        ],
      },
    ],
    tips: ["A job created directly in Projects (still in sales) gets a lead automatically, keeping your pipeline complete."],
    related: ["clients", "projects", "reports", "lead-sources"],
  },
  {
    slug: "clients",
    title: "Directory: Clients",
    group: "Directory",
    area: "leads",
    pages: ["/clients", "/clients/new", "/clients/*", "/clients/*/edit", "/projects/*/client"],
    what: "**Clients** lists the people you build for: their contact details, their jobs, and their sign-in to the client portal, where they follow their job, make selections, approve change orders and view invoices. A client can be a household (a husband and wife, partners, an LLC's owners): each person has their own email, portal sign-in and signature line. A job's **Client** tab shows the same people and info without leaving the job.",
    how: [
      "Click **Directory** (the Clients tab), then **+ New client**. When creating a job, select **+ New client…** at the bottom of its client list instead to stay on the job. (A lead that becomes a job creates its client automatically.)",
      "Enter their name, contact details and address, and click **Create client**.",
      "To add a spouse or anyone else, click **+ Add person** under the people cards (on the client's page or the job's **Client** tab).",
      "On a person's card, click **Invite to portal**, check the email and click **Send invite**. They get an email to choose their own password and agree to The Builder Station's Terms of Service.",
    ],
    sections: [
      {
        heading: "The list",
        items: [
          { name: "Search", what: "Narrows the list as you type: name, company, email, phone or city. **Esc** or the **×** clears it." },
          { name: "Portal", what: "A badge on clients who have a portal sign-in." },
        ],
      },
      {
        heading: "A client's page",
        items: [
          { name: "Tags under the name", what: "Their portal (signed in, invited, or none yet), how many jobs, and where they came from." },
          { name: "Edit name", what: "Beside the client's name at the top: what jobs, proposals and change orders call them. Leave it blank and it's made from the people who sign, like \"Floyd and Charlee Jordan\" or \"Floyd Jordan + 3 others\"." },
          { name: "People", what: "A card per person: name, role (owner, spouse, lender…), email, phone, whether they sign, and their portal sign-in. **Edit** turns the card into fields; **Remove person** takes someone off, and signatures they already gave are kept. The first card is the main contact; removing them makes the next person the main contact (only when someone else is on the client)." },
          { name: "Signs proposals and change orders", what: "Checked: they get their own signature line, and a proposal or change order is approved only when everyone checked has signed. Unchecked (a lender, an attorney): they get the emails and can sign in, but don't sign." },
          { name: "Invite to portal", what: "On a person's card: emails them a link to choose their own password. A pending invite shows **Resend** and **Cancel**. **Reset password** emails a link to choose a new one; **Remove sign-in** deletes their sign-in, and you can invite them again later." },
          { name: "Shared info / Edit", what: "What the household shares: company, address, source and notes (gate codes, preferences). **Save** keeps you where you are." },
          { name: "Jobs", what: "Their jobs, with status, start and contract value. **+ Start a job for them** opens a new job with this client already selected." },
          { name: "Delete", what: "Top right. Only a client with no jobs can be deleted." },
        ],
      },
      {
        heading: "What your client sees first",
        text: [
          "Their portal opens on **Home**: **Needs you** first (change orders to **Review**, selections to **Choose**, invoices to **View**), then **Your home** (build progress, the start date, the schedule, and their project manager with one-tap **call**, **text** and **email**), then **Latest** (shared daily logs and messages, newest first). **Choose** opens that selection on their **Selections** page: one row per selection, filtered by **Needs your choice / Chosen / All**; opening a row lets them select a choice (or \"I do not want this selection\") and click **Make choice**, with **Files** and **Comments** below. Only selections with choices available show on Home. Their **Invoices** page shows the balance due and one row per invoice (unpaid first, in amber); an invoice opens with its balance, due date and your notes at the top, followed by what it's for and payments. **Print / PDF** prints the full invoice. Their **Change orders** page works the same way: approved changes and days added at the top, then one row per change order, with those awaiting them listed first with **Review**. A **proposal** opens with its total, \"good through\" date and the **Approve proposal** box at the top (beside the proposal on a computer); with only one proposal, their **Proposals** tab opens it directly. Their **Photos & files** page shows shared files split into **Photos** (a grid; tap to open full size) and **Documents** (a list to open or download), with folder pills at the top and shared daily logs below. Their **Messages** page lists their conversations (newest first, with the last line of each); on a phone a conversation opens on a separate screen (**← Messages** goes back), and on a computer it shows beside the list. They reply in the box at the bottom, or start one with **New message**. To see the portal as they do, use **Client view** on the job.",
        ],
      },
    ],
    tips: [
      "When you send a proposal, change order or invoice, everyone in the household with an email gets their own copy; anyone with no sign-in yet gets a link to set one up.",
      "Each signer approves from their own sign-in: they type their name and check **I agree to sign electronically**. Each signature line shows its own date and time, and the time, IP address and browser are kept with it.",
      "A proposal past its **Pricing good for** date can't be approved in the portal: the client sees it expired and can ask for an updated one.",
    ],
    related: ["leads", "projects"],
  },
];
