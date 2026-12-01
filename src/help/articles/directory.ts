import type { HelpArticle } from "../types";

/** The Directory: the people you work with — clients, subs & vendors (with their paperwork), and your team. */
export const DIRECTORY: HelpArticle[] = [
  {
    slug: "directory",
    title: "Directory",
    group: "Directory",
    area: null,
    pages: ["/directory", "/team"],
    what: "The **Directory** lists everyone you work with in three tabs: **Clients**, **Subs & vendors** (including the paperwork required from each), and your **Team**, with phone numbers and email addresses.",
    how: [
      "Click **Directory** in the menu. It opens on the first tab your position can see.",
      "Click a tab to switch between Clients, Subs & vendors and Team.",
    ],
    sections: [
      {
        heading: "Team",
        items: [
          { name: "A name", what: "Opens that person's page: contact information, what they can see and change, their jobs, and their sign-in. Click a phone number to call it, or an email address to send an email." },
          { name: "Invite someone / Positions", what: "Admins can invite people at the bottom of the list and set what each position sees with **Positions** at the top, without leaving the Directory." },
        ],
      },
    ],
    tips: ["To add a client or vendor while working elsewhere, select **+ New client…** or **+ New vendor…** at the bottom of the list you are in. You stay on the same page."],
    related: ["clients", "vendors", "team"],
  },
  {
    slug: "vendors",
    title: "Directory: Subs & vendors",
    group: "Directory",
    area: "lists",
    pages: ["/vendors"],
    what: "**Subs & vendors** is your list of suppliers and subcontractors: who you request prices from and send purchase orders to, the cost codes they bid, and whether their paperwork is complete. No setup is required: a vendor is added the first time you type one, or with **+ New vendor…** in any vendor list.",
    how: [
      "Go to **Directory → Subs & vendors**.",
      "Click **Add a vendor**, type the name, and click **Add and open**. The vendor's page opens so you can enter the rest. To paste or upload your full list, use **Have a list?**",
      "Click a vendor (or **Edit** on their row) to open their page: their info, paperwork and insurance.",
      "Set up what paperwork you ask for in **Paperwork settings**.",
    ],
    sections: [
      {
        heading: "The vendor list",
        items: [
          { name: "Paperwork settings", what: "The types of paperwork and insurance coverages you track, which ones new subs are required to provide, and who on your team follows up." },
          { name: "Add a vendor", what: "Type the name and click **Add and open**. The vendor's page opens so you can enter the rest." },
          {
            name: "Have a list? Paste or upload it",
            what: "Paste rows from Excel or upload a CSV or Excel file (QuickBooks and CoConstruct exports are supported), one vendor per line, name first. Existing vendors are kept; only their blank details are filled in.",
          },
          {
            name: "Your bid email message",
            what: "Your own wording in the middle of every bid email. The greeting, the bid's note, the job, the delivery address and your signature are added around it for each bid. Leave it blank to use the built-in message.",
            how: "Type the message and click **Save**, or tick **Use as my standard message** under the message in any bid email.",
          },
          {
            name: "Paperwork (column)",
            what: "**All in**, **Nothing needed**, or what is missing or expiring (W-9 missing · Insurance expires Nov 18). Also shows documents submitted through the vendor portal for your review, and the number of portal sign-ins.",
          },
          { name: "Edit", what: "Opens the vendor's page for editing. A name change updates everywhere: Item List, bids, POs." },
          { name: "Delete", what: "Removes the vendor and their paperwork files. Their bids stay on your jobs." },
        ],
      },
    ],
    related: ["vendor-page", "paperwork-settings", "purchasing", "bids"],
  },
  {
    slug: "vendor-page",
    title: "A sub's or vendor's page and their paperwork",
    group: "Directory",
    area: "lists",
    pages: ["/vendors/*"],
    what: "All information for one sub or vendor on one page: **Company info** (edited here), **Paperwork** and **Insurance** (what you require from this sub, what is on file, and when it expires), the **Jobs and POs** you have with them, and their **Portal sign-ins**.",
    how: [
      "Open the vendor from **Directory → Subs & vendors** (or click **Edit** on their row).",
      "Tick **Need it** on each line you require from this sub. Requirements vary by sub: a framer may need only a W-9, while an HVAC sub may also need insurance.",
      "Drag the W-9 (or any document) onto its line, or click **Add file**.",
      "For insurance, click **Add the policy** on a coverage, enter the carrier, policy # and expiration date, and add the certificate, or select one already on file for this sub.",
    ],
    sections: [
      {
        heading: "Company info",
        items: [
          { name: "Edit", what: "Opens the fields for editing: name, contact, phone, email, address, license #, tax ID, the cost codes they bid, and notes. **Save** keeps you on this page." },
          { name: "Tax ID", what: "For 1099s. All but the last 4 digits are hidden; Edit shows the full number." },
          { name: "Bids on", what: "The cost codes they bid. The vendor is preselected for these codes when you send to vendors or subs. Their trades appear as tags under their name." },
        ],
      },
      {
        heading: "Paperwork and Insurance",
        items: [
          { name: "Need it", what: "Whether you require this document from this sub. Unticked lines stay greyed out and are never flagged. New subs start with the requirements set in Paperwork settings." },
          {
            name: "On file / Good till / days left / Missing / Expired",
            what: "The status of each line. **Missing** and **Expired** show the number of days. Amber means it expires within 30 days.",
          },
          { name: "Add file / Add another", what: "Attaches a file to a document that doesn't expire (a W-9). You can also drag a file onto the line." },
          {
            name: "Add the policy / Add a renewal",
            what: "On a coverage (General liability, Workers' comp…): the carrier, policy # and expiration date, and the certificate (a new file, or **a file already here**; one certificate often covers several policies). Dragging a file onto the line opens the same fields.",
          },
          { name: "Pencil", what: "Corrects the details entered for a document: carrier, number or date." },
          { name: "×", what: "Removes a document from the line. Its file is also removed unless another line uses the same certificate." },
          { name: "They sent it — look it over / It's good", what: "A document submitted through the vendor portal. It counts once you click **It's good**." },
          { name: "Add paperwork / Add a coverage", what: "A new document type (Contractor agreement, Lien waiver…) or coverage (Builder's risk…), added to your list and required from this sub. **Ask every new sub** also requires it for subs added from now on." },
        ],
      },
      {
        heading: "Jobs and POs, sign-ins",
        items: [
          { name: "Jobs and POs", what: "Every PO to this vendor: the job, the PO, what it's for, its status, its total, what they've billed, and what's left." },
          {
            name: "Portal sign-ins",
            what: "People at this vendor who sign in to the vendor portal: they see and accept their POs, see their schedule, and send bills and paperwork. They never see your client prices or budgets.",
            how: "Enter their email and click **Invite** (the link is valid for 7 days). **Turn off** signs them out; **Send password reset** emails them a reset link.",
          },
          { name: "Delete", what: "Removes the vendor and their paperwork files. Their bids and POs stay on your jobs." },
        ],
      },
    ],
    tips: [
      "A reminder appears wherever you assign work: on their bid when you accept it, on their POs and bills, when you select them for a schedule task or warranty request, and on the job's subs list. It is a reminder only and never blocks anything.",
      "The dashboard's **Subs & vendors** card lists every sub with paperwork to follow up on, longest outstanding first, and who is responsible.",
      "No paperwork emails are sent to subs automatically. You decide when to request it.",
    ],
    related: ["vendors", "paperwork-settings", "notifications"],
  },
  {
    slug: "paperwork-settings",
    title: "Paperwork settings",
    group: "Directory",
    area: "lists",
    pages: ["/vendors/paperwork"],
    what: "Your own lists of what you require from subs: **paperwork** (the W-9 is built in; add a Contractor agreement, a Business license…) and the **insurance coverages** you track (General liability, Workers' comp, Auto and Umbrella by default; rename, add or remove any). Each appears as a line on every sub's page, where **Need it** sets what you require from that sub.",
    how: [
      "Go to **Directory → Subs & vendors** and click **Paperwork settings**.",
      "To add one, type its name, tick **New subs need it** if most of your subs will need it, and click **Add**. For a document that expires, tick **Has an expiry date** so a number and date can be entered for it.",
      "Under **Who handles it**, tick the person or position responsible for paperwork follow-up, and click **Save**.",
    ],
    sections: [
      {
        heading: "Your lists",
        items: [
          { name: "New subs need it", what: "Required for every sub added from now on. Existing subs keep their current settings; change them on any sub with **Need it**." },
          { name: "Has an expiry date", what: "The document expires, so each one has a number and date entered (insurance coverages always do; a W-9 never does)." },
          { name: "Remove", what: "Removes a document type or coverage from your list, along with the documents subs have on file for it. The W-9 can't be removed; untick **New subs need it** instead." },
        ],
      },
      {
        heading: "Who handles it",
        items: [
          {
            name: "Positions / People",
            what: "The person responsible for following up on subs' paperwork. They are named beside each sub on the dashboard list. The weekly paperwork email is in Settings → Email notifications (off by default).",
          },
        ],
      },
    ],
    related: ["vendor-page", "notifications"],
  },
];
