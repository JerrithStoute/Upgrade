// The Terms of Service as written by The Builder Station's attorney (Word file of November 23, 2026),
// word for word. A change here that matters to users needs a new TERMS_VERSION (src/lib/terms.ts),
// which asks everyone to accept again at their next sign-in (Terms § 18.1).

export const TERMS_INTRO: string[] = [
  "These Terms of Service, together with Appendix A (this \"Agreement\"), are made and entered into by and between Mint Condition LLC, a Texas limited liability company doing business as The Builder Station (\"Company\"), and each person or entity that accepts this Agreement (\"you\").",
  "Subject to the mutual covenants and agreements set forth herein, and other good and valuable consideration the receipt and sufficiency of which is hereby acknowledged, the parties hereby agree as follows:",
  "PLEASE READ SECTION 16.  IT REQUIRES MOST DISPUTES WITH COMPANY TO BE RESOLVED BY INDIVIDUAL ARBITRATION AND WAIVES CLASS ACTIONS AND JURY TRIALS."
];

export const TERMS_SECTIONS: { h: string; p: string[] }[] = [
  {
    "h": "1. Acceptance and Eligibility",
    "p": [
      "1.1  Acceptance.  You accept this Agreement by checking the acceptance box when you create an account in, or accept an invitation to, Company’s construction management software at app.thebuilderstation.com (together with the website at thebuilderstation.com and their features and content, the \"Services\"), or when the Services ask you to accept this version.  You may browse the public pages of the website, or open a page of the Services that a Customer sends you by link, without an account, and that use is also subject to this Agreement.  You consent to receive this Agreement and all notices electronically, and checking the acceptance box is your electronic signature.",
      "1.2  Age and Capacity.  You must be at least eighteen (18) years old and able to form a binding contract to use the Services.",
      "1.3  Businesses.  If you use the Services on behalf of a business, you represent that you are authorized to bind that business to this Agreement, and \"you\" includes that business.",
      "1.4  Location.  The Services are offered only in the United States.",
      "1.5  Privacy.  Company’s privacy policy, available in the Services (the \"Privacy Policy\"), describes how Company collects, uses, and shares personal information."
    ]
  },
  {
    "h": "2. The Services",
    "p": [
      "2.1  Users.  The Services serve home builders and remodelers that subscribe to them (\"Customers\") and the people each Customer invites:  its own personnel (\"Team Members\"), the homeowners and other clients for whom it builds (\"Clients\"), and its subcontractors and suppliers (\"Vendors\").  This Agreement applies to all of them and to anyone else who uses the Services (collectively, \"Users\").",
      "2.2  Features.  The Services let Customers measure plans, including with tools that find walls, areas, and symbols on a plan automatically (\"Automatic Measurements\"); prepare takeoffs, estimates, and proposals; request bids; and manage jobs, including budgets, purchase orders, bills, invoices, schedules, change orders, selections, daily logs, hours worked, and warranty requests.",
      "2.3  Portals.  Clients and Vendors use portals that show what the Customer shares with them.  Each Customer’s portals, and the sign-in page, invitations, and emails for them, carry the Customer’s name and logo.  Company provides them to the Customer as its software provider, and Clients and Vendors use them under this Agreement.",
      "2.4  Company’s Role.  Company provides the Services only.  Company is not a party to any contract between a Customer and a Client or Vendor, does not perform, supervise, or guarantee any construction work, and does not verify any User’s licenses, insurance, or other paperwork.  Payments that Users enter in the Services are records only; Company does not process them.",
      "2.5  Changes to the Services.  Company may add, change, suspend, or discontinue any feature of the Services at any time."
    ]
  },
  {
    "h": "3. Accounts",
    "p": [
      "3.1  Registration.  To use the Services, a Customer must create an account for its business (an \"Account\"), and each other User who signs in must first accept a Customer’s invitation to its Account.  Each User who signs in uses login credentials of his or her own and will not share them.  You will provide accurate information and keep it current.",
      "3.2  Security.  You are responsible for all activity under your login credentials and for keeping them confidential.  You will notify Company promptly of any unauthorized use of them.",
      "3.3  Administrators.  Each Customer’s administrators invite its other Users, decide what each of them can see and do in the Account, and may remove their access at any time.",
      "3.4  Customer Responsibility.  Each Customer is responsible for (a) the Users it invites or adds to the Services, and their use of the Services; (b) the information it and they enter about Clients, Vendors, and other people; and (c) giving any notice to, and obtaining any consent from, those people that law requires for that information."
    ]
  },
  {
    "h": "4. Subscriptions and Fees",
    "p": [
      "4.1  Subscriptions.  Customers pay for the Services by monthly subscription, at the fees stated on the pricing page in the Services.  Each subscription renews automatically each month until the Customer cancels it.",
      "4.2  Free Trial.  Company may offer a free trial of the Services for the period stated when the trial begins.  When the trial ends, the Customer must purchase a subscription to keep using the Services.",
      "4.3  Cancellation.  A Customer may cancel its subscription at any time in the Services.  Cancellation takes effect at the end of the month already paid, and the Customer keeps access until then.  Except as required by law, fees are non-refundable, including for a partial month.",
      "4.4  Payment.  Each Customer authorizes Company’s payment provider to charge the Customer’s payment method for each month of its subscription.",
      "4.5  Taxes.  Fees exclude taxes.  Each Customer will pay any sales, use, or similar taxes on its subscription, which are collected with the fees.",
      "4.6  Price Changes.  Company will give each Customer at least thirty (30) days’ notice before any increase in its fees takes effect.",
      "4.7  Nonpayment.  If a charge for a subscription fails, Company may suspend the Account until the charge is paid."
    ]
  },
  {
    "h": "5. Customer Data",
    "p": [
      "5.1  Ownership.  As between Company and each Customer, the Customer owns the plans, files, photos, records, and other material that it and the Users it invites submit to its Account, and the measurements, estimates, and documents the Services produce from them (\"Customer Data\").  Each Customer grants Company a non-exclusive license to host, copy, process, transmit, and display its Customer Data to provide the Services and as this Section 5 permits.",
      "5.2  Customer Rights.  Each Customer represents that it has every right needed to submit its Customer Data to the Services and to permit Company to use it under this Agreement, including under its agreements with the architect, designer, or other owner of any plan.",
      "5.3  Company Use.  Company will use Customer Data only to provide the Services and as this Section 5 permits, and will not sell it.  Company personnel will access Customer Data only to provide support that a User requests, to maintain the security and operation of the Services, to use Plan-Reading Data under Section 5.4, or as law requires.",
      "5.4  Plan Reading.  Each Customer permits Company to use the plans in its Account, the measurements Users make on them, and each User’s keeping, undoing, or correcting of an Automatic Measurement (together, \"Plan-Reading Data\") to develop and improve the Services’ reading of plans, including to train artificial intelligence models used in the Services.  Company will not sell Plan-Reading Data or share it with anyone other than the service providers that host and process it for the Services.  Section 5.7 does not require Company to delete artificial intelligence models trained on Plan-Reading Data, or measurements and corrections from Plan-Reading Data that cannot identify a Customer, User, or job.",
      "5.5  Usage.  Company may collect and use data about how Users use the Services, such as which features each User uses on which days, but not the content that Users enter, to operate and improve the Services, and owns that data in aggregated or de-identified form.",
      "5.6  Storage and Security.  Company stores Customer Data in the United States and maintains reasonable administrative, technical, and physical safeguards for it, including encryption in transit and at rest.  Company will notify each affected Customer without unreasonable delay after confirming any unauthorized access to or acquisition of its Customer Data.",
      "5.7  Download and Deletion.  A Customer may download all of its Customer Data from the Services at any time until thirty (30) days after its last subscription, free trial, or participation in the Beta Period ends, when Company will delete it.  A Customer may also ask Company to delete its Customer Data sooner, and Company will do so within thirty (30) days after the request.  Company may keep copies that law requires it to keep, and copies in backup systems until they are deleted in the ordinary course."
    ]
  },
  {
    "h": "6. Measurements, Documents, and Approvals",
    "p": [
      "6.1  Customer Review.  Automatic Measurements, and the takeoffs, material lists, estimates, joist and rafter sizes, and other content the Services produce, are generated from the plans, scales, prices, span tables, and other information that Users enter or select, and may contain errors.  Each Customer is solely responsible for reviewing them before relying on them, and for its bids, proposals, contracts, orders, and construction work.",
      "6.2  Artificial Intelligence.  The Services may use artificial intelligence models, including models that third parties operate, to read plans and to produce content for Users.  Company will not provide Customer Data to any third party whose terms permit it to use Customer Data to train its own models.",
      "6.3  Not Engineering Advice.  The Services do not provide engineering, architectural, or code-compliance advice.  Before relying on a joist or rafter size from the Services, a Customer will confirm it against the plans, the codes that apply to the job, and, where required, the review of a licensed engineer or the building official.",
      "6.4  Documents.  Proposals, change orders, invoices, and other documents the Services produce for a Customer, including any standard wording the Services supply for them, are the Customer’s documents.  The Services do not provide legal advice, and each Customer is responsible for the terms of its documents and its contracts, including whether they permit a charge for price escalation or an allowance overage.",
      "6.5  Client Approvals.  When a Client approves a proposal, change order, or selection in the Services, the Services record the approval for the Customer.  Company does not verify the identity of the person who approves, and the effect of the approval between the Customer and the Client is governed by their contract and applicable law."
    ]
  },
  {
    "h": "7. Time Clock",
    "p": [
      "7.1  Location.  Team Members may clock in and out of jobs in the Services (the \"Time Clock\").  If a Team Member’s device permits it, the Time Clock records the device’s location only when the Team Member clocks in and when he or she clocks out.",
      "7.2  Customer Responsibility.  Each Customer is responsible for its use of Time Clock records, including for paying its Team Members correctly and for any notice or consent that law requires for recording their location."
    ]
  },
  {
    "h": "8. Connections and Email",
    "p": [
      "8.1  QuickBooks.  A Customer may connect its QuickBooks Online or QuickBooks Desktop company to the Services.  While connected, the Services read, and where the connection permits, write, the vendors, customers and jobs, items, bills, invoices, and payments in that company, only to keep those records consistent between QuickBooks and the Services.  The Customer may disconnect at any time.",
      "8.2  Gmail and Outlook.  A User may connect his or her Gmail or Outlook account so that the emails the User sends from the Services are sent from that account.  The connection permits the Services only to send email; it does not permit them to read, search, or delete the User’s email.",
      "8.3  Emails Sent Through the Services.  Each Customer decides which automatic emails the Services send for it and to whom, and is responsible for the emails it and its Team Members send through the Services, including their compliance with law.",
      "8.4  Third-Party Services.  The Services rely on and link to services operated by others, including QuickBooks, Gmail, Outlook, and hosting, email, weather, and map services.  Company is not responsible for those services, and your use of them is governed by their own terms."
    ]
  },
  {
    "h": "9. Communications",
    "p": [
      "You consent to receive messages about the Services by email, and by push notification if you turn notifications on.  Company may send marketing messages by email, and you may opt out of them at any time."
    ]
  },
  {
    "h": "10. Prohibited Conduct",
    "p": [
      "You will not, and a Customer will not permit any User to:",
      "(a)  copy, modify, or reverse engineer the Services, or attempt to derive their source code;",
      "(b)  access the Services by automated means, scrape data from them, or interfere with their operation or security;",
      "(c)  use the Services or their content to build or train, or study the Services in order to build or train, any product, service, or artificial intelligence model that competes with them;",
      "(d)  provide access to the Services to anyone other than Users, or resell them;",
      "(e)  upload malicious code, or content that is false, unlawful, or harassing; or",
      "(f)  use the Services in violation of law."
    ]
  },
  {
    "h": "11. Company Property",
    "p": [
      "11.1  Ownership.  Company and its licensors own the Services, including their software, design, methods, and The Builder Station name and logo, and all improvements to them, but excluding Customer Data.  Company grants you a limited, revocable, non-transferable license to use the Services under this Agreement.",
      "11.2  Feedback.  If you send Company suggestions or feedback, Company may use them without obligation to you."
    ]
  },
  {
    "h": "12. Disclaimers",
    "p": [
      "THE SERVICES ARE PROVIDED \"AS IS\" AND \"AS AVAILABLE.\"  TO THE FULLEST EXTENT PERMITTED BY LAW, COMPANY DISCLAIMS ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, AND NON-INFRINGEMENT.  COMPANY MAKES NO WARRANTY ABOUT ANY MEASUREMENT, ESTIMATE, OR OTHER CONTENT THE SERVICES PRODUCE, ANY USER, OR ANY CONSTRUCTION WORK, OR THAT THE SERVICES WILL BE UNINTERRUPTED OR ERROR-FREE."
    ]
  },
  {
    "h": "13. Limitation of Liability",
    "p": [
      "13.1  Excluded Damages.  TO THE FULLEST EXTENT PERMITTED BY LAW, COMPANY WILL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES; LOST PROFITS, REVENUE, DATA, OR GOODWILL; ANY LOSS ON A BID, PROPOSAL, OR CONTRACT PRICED USING THE SERVICES; OR PERSONAL INJURY OR PROPERTY DAMAGE ARISING FROM ANY CONSTRUCTION WORK, EVEN IF COMPANY WAS ADVISED OF THE POSSIBILITY OF THOSE DAMAGES.",
      "13.2  Cap.  COMPANY’S TOTAL LIABILITY FOR ALL CLAIMS ARISING OUT OF OR RELATING TO THIS AGREEMENT OR THE SERVICES WILL NOT EXCEED THE GREATER OF (A) THE AMOUNTS YOU PAID FOR THE SERVICES IN THE TWELVE (12) MONTHS BEFORE THE CLAIM AROSE, AND (B) ONE HUNDRED DOLLARS ($100)."
    ]
  },
  {
    "h": "14. Indemnification",
    "p": [
      "You will defend, indemnify, and hold harmless Company and its members, managers, officers, employees, and agents from any third-party claim, and related losses, damages, and costs (including reasonable attorneys’ fees), arising from (a) your breach of this Agreement; (b) Customer Data you submit; (c) if you are a Customer, your jobs, contracts, and construction work, and your use of Time Clock records; or (d) your violation of law or of a third party’s rights.  Company may assume the exclusive defense of any claim subject to this Section 14, and you will cooperate."
    ]
  },
  {
    "h": "15. Release",
    "p": [
      "BECAUSE COMPANY IS NOT A PARTY TO CONTRACTS BETWEEN CUSTOMERS AND CLIENTS OR VENDORS, YOU RELEASE COMPANY FROM ALL CLAIMS ARISING FROM DISPUTES WITH OTHER USERS.  IF YOU ARE A CALIFORNIA RESIDENT, YOU WAIVE CALIFORNIA CIVIL CODE SECTION 1542, WHICH STATES: \"A GENERAL RELEASE DOES NOT EXTEND TO CLAIMS THAT THE CREDITOR OR RELEASING PARTY DOES NOT KNOW OR SUSPECT TO EXIST IN HIS OR HER FAVOR AT THE TIME OF EXECUTING THE RELEASE AND THAT, IF KNOWN BY HIM OR HER, WOULD HAVE MATERIALLY AFFECTED HIS OR HER SETTLEMENT WITH THE DEBTOR OR RELEASED PARTY.\""
    ]
  },
  {
    "h": "16. Dispute Resolution",
    "p": [
      "16.1  Informal Resolution.  Before starting arbitration or a court action, you and Company will try to resolve any dispute informally for sixty (60) days after one sends the other written notice describing the dispute.",
      "16.2  Arbitration.  Except as provided in Section 16.6, any dispute arising out of or relating to this Agreement or the Services will be resolved by binding individual arbitration administered by JAMS under its applicable rules and, for a consumer, its Consumer Arbitration Minimum Standards.  The Federal Arbitration Act governs this Section 16.",
      "16.3  Arbitration Fees.  Company will pay the arbitration fees that JAMS’s Consumer Arbitration Minimum Standards require a business to pay, and all fees for any arbitration Company starts.",
      "16.4  Mass Arbitration.  If twenty-five (25) or more substantially similar demands are filed by or with the coordination of the same counsel, they will be administered in batches of no more than fifty (50), and the limitation periods for demands awaiting their batch are tolled.",
      "16.5  Class Action and Jury Waiver.  YOU AND COMPANY MAY BRING CLAIMS AGAINST EACH OTHER ONLY IN AN INDIVIDUAL CAPACITY, AND NOT AS A PLAINTIFF OR CLASS MEMBER IN ANY CLASS, COLLECTIVE, OR REPRESENTATIVE PROCEEDING.  YOU AND COMPANY EACH WAIVE THE RIGHT TO A JURY TRIAL.",
      "16.6  Exceptions.  Either party may bring an individual claim in small claims court, or seek injunctive relief in court to stop infringement or misuse of its intellectual property or a breach of Section 10.",
      "16.7  Opt-Out.  You may opt out of arbitration by email to Company at the address in Section 18.5 within thirty (30) days after you first accept this Agreement.",
      "16.8  Governing Law and Venue.  Texas law governs this Agreement, without regard to its conflict-of-laws rules.  Any dispute not subject to arbitration will be brought in the state courts located in Hardin County, Texas, or the United States District Court for the Eastern District of Texas, Beaumont Division.",
      "16.9  Arbitrability and Severability.  The arbitrator decides any dispute about the interpretation, applicability, or enforceability of this Section 16, except that a court decides any dispute about Sections 16.4 and 16.5.  If Section 16.5 is unenforceable as to a claim, that claim will proceed in court under Section 16.8 after the arbitrable claims are resolved."
    ]
  },
  {
    "h": "17. Termination",
    "p": [
      "A Customer may cancel its subscription under Section 4.3, and its administrators may remove other Users under Section 3.3.  Company may suspend or close any Account, or any User’s access, with notice where practicable, if you breach this Agreement, if required by law, or to protect Users or the Services.  Sections 2.4, 3.4, 4.3 through 4.5, 5, 6, 7.2, 8.3, 11 through 16, and 18, and the confidentiality terms of Appendix A, survive termination."
    ]
  },
  {
    "h": "18. General",
    "p": [
      "18.1  Changes.  Company may change this Agreement by posting the updated version in the Services and updating the \"Last Updated\" date.  For a material change, Company will notify you by email or in the Services at least thirty (30) days before it takes effect and will ask you to accept it.  You may not use the Services after a material change takes effect until you accept it.  A change to Section 16 does not apply to a dispute of which Company had notice before the change took effect.",
      "18.2  Entire Agreement.  This Agreement is the entire agreement between you and Company about the Services, and supersedes any earlier version of this Agreement you accepted.",
      "18.3  Assignment.  You may not assign this Agreement without Company’s written consent.  Company may assign this Agreement in connection with a merger, acquisition, or sale of assets.",
      "18.4  Severability and Waiver.  If any provision of this Agreement is unenforceable, the rest remains in effect.  Company’s failure to enforce a provision is not a waiver.",
      "18.5  Notices and Contact.  Company may give you notice by email to the address associated with your login credentials or in the Services.  You may send notices, complaints, and claims to Company at Mint Condition LLC, P.O. Box 8004, Lumberton, Texas 77657, or legal@thebuilderstation.com.",
      "18.6  Force Majeure.  Company is not liable for any delay or failure to perform caused by events beyond its reasonable control, including outages of third-party services.",
      "18.7  Third-Party Beneficiaries.  This Agreement confers no rights on anyone other than you and Company.",
      "18.8  Interpretation.  \"Including\" means \"including without limitation.\""
    ]
  }
];

export const BETA_INTRO = "This Appendix A applies while Company offers the Services to a limited number of Customers before their general release (the \"Beta Period\"), and controls over the rest of this Agreement during the Beta Period.";

/** Appendix A's table: "Beta Period" rows. */
export const BETA_TERMS: { label: string; text: string }[] = [
  {
    "label": "Access",
    "text": "During the Beta Period, Company offers the Services by invitation only, and may limit, condition, or end any Customer’s participation at any time."
  },
  {
    "label": "Fees",
    "text": "Company does not charge for the Services during the Beta Period.  Company will give each Customer at least thirty (30) days’ notice before the Beta Period ends, after which the Customer must purchase a subscription under Section 4 to keep using the Services."
  },
  {
    "label": "Pre-Release Services",
    "text": "During the Beta Period, the Services are a pre-release version provided for evaluation.  They may contain errors and incomplete features, and may change, be interrupted, or lose data without notice.  Each Customer should keep its own copies of its Customer Data, using the download described in Section 5.7."
  },
  {
    "label": "Customer Data",
    "text": "Customer Data in an Account when the Beta Period ends remains in that Account."
  },
  {
    "label": "Feedback",
    "text": "Each Customer will report errors it finds in the Services and respond to Company’s reasonable requests for feedback about them."
  },
  {
    "label": "Confidentiality",
    "text": "Each Customer will keep confidential, and use only to evaluate the Services, any non-public information about the Services that Company discloses to it during the Beta Period, including their features, performance, and pricing."
  }
];
