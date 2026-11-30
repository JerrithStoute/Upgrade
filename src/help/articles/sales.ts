import type { HelpArticle } from "../types";

export const SALES: HelpArticle[] = [
  {
    slug: "dashboard",
    title: "Dashboard",
    group: "Getting started",
    area: null,
    pages: ["/dashboard"],
    what: "The **Dashboard** is your home screen: cards with your jobs, sales, money and to-dos at a glance. Each person picks and arranges their own cards.",
    how: [
      "Click **Dashboard** in the menu (or the logo).",
      "Click **Customize** to tick the cards you want, then **Save**.",
      "Drag a card by its grip (top right of the card) to move it: into a column, or into the wide band across the top. It saves when you let go.",
    ],
    sections: [
      {
        heading: "Arranging it",
        items: [
          { name: "Customize", what: "Your list of cards. Tick the ones you want and click **Save**. **Reset to default** puts back the starting cards and layout." },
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
          { name: "Subs & vendors", what: "Bills waiting for approval, and every sub with paperwork to follow up (missing, expired, or insurance running out within 30 days): what, how many days it's been, longest first, and who handles it. Shows if your position sees Purchasing." },
          { name: "Needs attention", what: "Overdue selections and to-dos, change orders waiting on the client, and late invoices. Each links to its job." },
          { name: "My to-dos", what: "Your open to-dos, soonest first.", how: "Click the round button to mark one done." },
          { name: "Upcoming schedule", what: "Tasks starting in the next 7 days." },
          { name: "Recent activity", what: "What's happened lately across your jobs." },
          { name: "Job profit / Over / under billing / Cash next 30 days / What clients owe", what: "Report cards for admins and anyone who sees Reports. Not on until you tick them in Customize. **Bill it** on an under-billed job starts an invoice." },
          { name: "Getting started", what: "Admins: the first steps for a new company: logo, team, first client, first job, plans, takeoff, cost codes, prices, and how often to recheck prices. It goes away when they're done, or with its X." },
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
    what: "**Leads** tracks everyone who might hire you, from the first call to won or lost. Each lead moves through stages (Inquiry, Meeting, Estimate, Proposal sent, Won) with follow-ups so nobody falls through the cracks. At **Estimate**, a lead becomes a job so you can do the takeoff and estimate.",
    how: [
      "Click **Leads**, then **+ New lead**. Only a name is needed; fill in what you know, and keep the **First follow-up** so it lands in your To-Dos.",
      "When you call or meet them, open the lead and log it, and mark the follow-up **Done**. It asks when the next one is.",
      "Set a meeting under **Meeting**: it goes on the calendar and the lead moves to Meeting.",
      "Ready to price it? Drag the lead to **Estimate** (or click **3. Estimate**). It becomes a client and a job, and you estimate it there.",
      "If they say no, drop it on **Lost** and pick why. Your win rate and Reports use it.",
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
          { name: "Lost", what: "Drop a lead here and pick the reason: Price, Went with another builder, Timing, Project cancelled, Stopped responding, Not a fit for us, or type your own." },
        ],
      },
      {
        heading: "A lead's page",
        items: [
          { name: "1. Inquiry … 5. Won", what: "Moves the lead to that stage. Once it's a job, it can't go back before Estimate, and the job moves it along (sending the estimate makes it Proposal sent)." },
          { name: "Lost…", what: "Marks it lost with a reason. Picking a stage again reopens it." },
          { name: "Follow-up", what: "A to-do for whoever's on it; it shows in To-Dos, on the Dashboard and the calendar.", how: "When it's done, pick how (Called, Emailed, Met, Other), note what happened, and click **Done**. Then set the next one with a date, a note and who." },
          { name: "Log", what: "Calls, emails, meetings and notes, plus every stage change.", how: "Pick the kind, type what happened, and click **Add**." },
          { name: "Tags under the name", what: "The stage and how many days it's been there, the value and kind of job, where they came from, whose lead it is, and the job once it's a job (click it to open the job)." },
          { name: "Meeting", what: "Sets the meeting date and time. It goes on the calendar as a to-do for the lead's owner." },
          { name: "Info / Edit", what: "Phone and email (tap to call or write), job address, the job they want, value, source, whose lead and notes. **Edit** turns the box into fields: name, company, address, what they want, kind of job, rough budget, how they found you, whose lead it is, and notes. **Save** keeps you on the page." },
          { name: "Delete", what: "Top right. Removes a lead that isn't a job. To keep it in your win rate, mark it lost instead." },
        ],
      },
    ],
    tips: ["A job started directly in Projects (still being sold) gets a lead added by itself, so your pipeline stays complete."],
    related: ["clients", "projects", "reports", "lead-sources"],
  },
  {
    slug: "clients",
    title: "Directory: Clients",
    group: "Directory",
    area: "leads",
    pages: ["/clients", "/clients/new", "/clients/*", "/clients/*/edit"],
    what: "**Clients** lists the people you build for: their contact details, their jobs, and their sign-in to the client portal, where they follow their job, make selections, approve change orders and view invoices.",
    how: [
      "Click **Directory** (the Clients tab), then **+ New client**. Making a job? Pick **+ New client…** at the bottom of its client list instead — you stay on the job. (A lead that becomes a job makes its client by itself.)",
      "Fill in their name, contact details and address, and click **Create client**.",
      "On the client's page, their email is already in the **Client portal** box: click **Invite**. They get an email to choose their own password and agree to The Builder Station's Terms of Service.",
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
          { name: "Info / Edit", what: "Name, company, email, phone, address, source and notes (gate codes, preferences). **Edit** turns the box into fields; **Save** keeps you on their page." },
          { name: "Client portal: Invite", what: "Emails them a link to choose their own password. A waiting invite shows with **Resend** and **Cancel**." },
          { name: "Send password reset", what: "For a client who forgot their password. **Remove sign-in** deletes their portal sign-in; you can invite them again later." },
          { name: "Jobs", what: "Their jobs, with status, start and contract value. **+ Start a job for them** opens a new job with this client already picked." },
          { name: "Delete", what: "Top right. Only a client with no jobs can be deleted." },
        ],
      },
      {
        heading: "What your client sees first",
        text: [
          "Their portal opens on **Home**: **Needs you** first — change orders to **Review**, selections to **Choose**, invoices to **View** — then **Your home** (how far along it's built, the start date, the schedule, and their project manager with one-tap **call**, **text** and **email**), then **Latest** (daily logs you share and messages, newest first). **Choose** opens that selection on their **Selections** page: one row per selection, filtered by **Needs your choice / Chosen / All**; a row opens to pick a choice (or \"I do not want this selection\") and **Make choice**, with **Files** and **Comments** under it. Only selections with choices to pick from show on Home. Their **Invoices** page shows the balance due and one row per invoice (still owed first, amber); an invoice opens with its balance, due date and your notes on top, then what it's for and payments. **Print / PDF** prints the full invoice as before. Their **Change orders** page works the same way: approved changes and days added on top, then one row per change order, the ones waiting on them first with **Review**. A **proposal** opens with its total, \"good through\" date and the **Approve proposal** box on top (beside the proposal on a computer); with only one proposal, their **Proposals** tab opens it straight away. Their **Photos & files** page shows the files you share split into **Photos** (a grid; tap to open full size) and **Documents** (a list to open or download), with folder pills on top and the daily logs you share below. Their **Messages** page lists their conversations (newest first, with the last line of each); on a phone a conversation opens on its own screen (**← Messages** goes back), on a computer it shows beside the list. They reply in the box at the bottom, or start one with **New message**. To see it as they do, use **Client view** on the job.",
        ],
      },
    ],
    tips: [
      "When you send a proposal, change order or invoice to a client with no sign-in yet, the email includes a link to set one up.",
      "A proposal past its **Pricing good for** date can't be approved in the portal: the client sees it expired and can ask for an updated one.",
    ],
    related: ["leads", "projects"],
  },
];
