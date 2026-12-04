import { LegalPage } from "../legal";

export const metadata = { title: "Privacy Policy" };

/**
 * The Privacy Policy — a plain version written from the attorney's notes for it (Terms of Service
 * Implementation Notes § 8) and what the program actually does, to use until the attorney's own
 * version arrives; then this page's text is replaced with theirs. It must stay true to the program:
 * a new outside service, a new kind of information kept, or a new use means a change here first.
 */
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="December 4, 2026"
      draft={false}
      intro={[
        'This Privacy Policy explains how Mint Condition LLC, doing business as The Builder Station ("we," "us"), collects, uses, and shares information through our construction management software at app.thebuilderstation.com and our website at thebuilderstation.com (the "Services"). Words with capitals that aren\'t defined here, like "Customer," "Client," "Vendor," "Team Member," and "Plan-Reading Data," mean what they mean in our Terms of Service.',
        "We don't sell personal information, and we don't show ads.",
      ]}
      sections={[
        {
          h: "1. Who this covers, and our role",
          p: [
            "The Services are used by home builders and remodelers (our Customers) and the people each Customer invites: its Team Members, its Clients (the homeowners it builds for), and its Vendors (its subcontractors and suppliers).",
            "When a Customer enters information about its Clients, Vendors, jobs, and team, we hold and process that information on the Customer's behalf, to provide the Services to it. The Customer decides what goes in its account and who can see it. If you are a Client or Vendor and have a question about information a builder keeps about you, please contact that builder first; we'll help them answer it.",
          ],
        },
        {
          h: "2. Information we collect",
          p: [
            "Account information: your name, email address, phone number, job title, password (stored only in scrambled form), and two-step sign-in settings; for a Customer, its company name, address, phone, license number, and logo.",
            "Customer Data: what Users put into the Services, such as plans and other files, photos, takeoffs and measurements, estimates, proposals, contracts, change orders, selections, schedules, budgets, purchase orders, bills, invoices and payment records, daily logs, messages, warranty requests, and to-dos.",
            "Information about Clients and Vendors that a Customer enters, such as names, addresses, phone numbers, and email addresses, and, for Vendors, insurance certificates, W-9 forms, and taxpayer identification numbers. When a Client asks for warranty work, the Customer may share the Client's name, address, and phone number with the Vendor doing that work.",
            "Hours worked: time-clock entries, and the location described in Section 3.",
            "Sign-in and security records: when each User signs in, from which internet (IP) address, and changes to passwords and sign-in settings.",
            "Electronic signatures: when a Client approves a proposal or change order in the Services, we keep the name the Client typed as their signature, the date and time, the internet (IP) address it came from, and the type of browser and device used, as the record of that signature. We collect this only at the moment of signing. It is not shown to other Users; we keep it so the Customer and the Client can show who signed and when, and we provide it to the Customer on request.",
            "Problem and error reports: when a User sends a problem report, what they write, the page they were on, and any picture they attach; and, when the Services hit an error, an automatic report of the error, the page, and the User it happened to.",
            "Usage counts: which areas of the Services each User opens on which days. We count where people go, not what they type.",
            "Phone notifications: if you turn notifications on, the address your browser or phone gives us for delivering them.",
            "Connections: if a User connects Gmail, Outlook, or QuickBooks, the access keys those services give us (stored encrypted), as described in Section 5.",
            "Website requests: if you ask for an invitation on our website, the name, company, email address, and anything else you enter.",
          ],
        },
        {
          h: "3. Location",
          p: [
            "Time clock: if a Team Member's device allows it, the Time Clock records the device's location only at the moment the Team Member clocks in and the moment he or she clocks out. It does not track location in between.",
            "Job sites: to show a job on a map, fill in its weather, and find nearby job sites, we send the job's address or map location to the U.S. Census Bureau's address lookup, the National Weather Service, a ZIP code lookup service, and the map services that draw the map.",
            "Photos: photos taken with a phone often carry the place and time they were taken. Uploaded photos are stored as they are, so that information stays in the file.",
          ],
        },
        {
          h: "4. How we use information",
          p: [
            "To provide the Services: to run each Customer's account, show its Users what they are allowed to see, send the emails and notifications they choose, keep connected services in step, and keep backups.",
            "To keep the Services secure and working: to verify sign-ins, prevent abuse, find and fix errors, and answer problem reports.",
            "To improve the Services: to learn which features are used, and, as described in Section 6, to improve how the Services read plans.",
            "To communicate with you: about your account and the Services and, if you don't opt out, about new features. Every marketing email lets you opt out.",
            "As the law requires.",
          ],
        },
        {
          h: "5. Gmail, Outlook, and QuickBooks",
          p: [
            "Gmail and Outlook: a User may connect his or her Gmail or Outlook account so that emails the User sends from the Services go from that account. We ask Google and Microsoft only for permission to send email and to learn the account's email address. We can't read, search, or delete your email, and we don't use anything from your account for advertising or share it with anyone.",
            "The Builder Station's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
            "QuickBooks: a Customer may connect its QuickBooks Online or QuickBooks Desktop company. While connected, the Services read, and where the connection permits, write, the vendors, customers and jobs, items, bills, invoices, and payments in that company, only to keep those records the same in QuickBooks and the Services. The Customer can disconnect at any time.",
          ],
        },
        {
          h: "6. Plan-Reading Data",
          p: [
            "As our Terms of Service allow, we use the plans in Customers' accounts, the measurements Users make on them, and whether Users keep, undo, or correct the Services' automatic measurements, to make the Services better at reading plans, including by training artificial intelligence models used in the Services.",
            "Our staff may look at Plan-Reading Data for that purpose. We don't sell it or share it with anyone except the service providers that host and process it for the Services. When a Customer's data is deleted, we may keep the models trained on it, and measurements and corrections that can no longer identify a Customer, User, or job.",
          ],
        },
        {
          h: "7. Who we share information with",
          p: [
            "Within a Customer's account: what a User can see is set by the Customer's administrators. Clients and Vendors see only what the Customer shares with them in their portals.",
            "Service providers that run the Services for us, under their own obligations to protect it: Render (hosting and database, in Ohio), Cloudflare (file storage and the sign-up robot check), Resend (sending email), the browser and phone makers' notification services (Google, Apple, Microsoft, and Mozilla), the U.S. Census Bureau, the National Weather Service, a ZIP code lookup service, OpenStreetMap and Esri (maps), and, when billing begins, our payment provider (Stripe), which receives the payment details you give it directly.",
            "Services you connect: Google, Microsoft, and Intuit (QuickBooks), as described in Section 5.",
            "We don't give Customer Data to any outside artificial intelligence provider whose terms let it train its own models on that data.",
            "We may also share information if the law requires it, to protect the rights or safety of Users or others, or as part of a merger, acquisition, or sale of our business, in which case this Policy continues to apply to it.",
          ],
        },
        {
          h: "8. Cookies",
          p: [
            "We use only the cookies the Services need to work: one that keeps you signed in, one that remembers your builder's sign-in page, and one used while a builder previews a Client's portal. Your browser also keeps small settings on your device, such as which tab you last used. We don't use advertising or tracking cookies, or outside analytics services.",
          ],
        },
        {
          h: "9. How long we keep information",
          p: [
            "We keep a Customer's data while its subscription, free trial, or beta participation continues. A Customer can download all of its data at any time, and up to thirty (30) days after it ends, when we delete it. A Customer can also ask us to delete it sooner, and we will within thirty (30) days.",
            "Backups are made each night and replaced in the ordinary course; we keep about thirty (30) days of them. We may keep information longer where the law requires it.",
            "If a Customer removes a User, the User can no longer sign in; what the User entered stays part of the Customer's records.",
            "An electronic signature record stays with the proposal or change order it belongs to for as long as the Customer keeps that document, even if the person who signed is later removed from the Client's record, because it is the record of an agreement.",
          ],
        },
        {
          h: "10. Security",
          p: [
            "Information is stored in the United States. It is encrypted when it travels over the internet and when it is stored. Passwords are stored only in scrambled form, access keys for connected services are encrypted, two-step sign-in is available to every User, and every company's data is kept apart from every other company's. No system is perfectly secure; if we confirm that someone got into a Customer's data without permission, we'll tell the Customer without unreasonable delay.",
          ],
        },
        {
          h: "11. Your choices and rights",
          p: [
            "You can see and change your own name, phone, password, two-step sign-in, email connection, and notification settings in the Services at any time.",
            "You can ask us for a copy of your personal information, or to correct or delete it, by writing to the address below. If the information is part of a builder's records (for example, a Client's address on a job), we'll work with that builder to answer you. Depending on where you live, you may have other rights under state law; we'll honor them as the law requires, and won't treat you differently for using them.",
          ],
        },
        {
          h: "12. Children",
          p: ["The Services are for people eighteen (18) and older. We don't knowingly collect information from children."],
        },
        {
          h: "13. Changes to this Policy",
          p: [
            'We may update this Policy and will change the "Last updated" date when we do. If a change is material, we will tell you by email or in the Services before it takes effect.',
          ],
        },
        {
          h: "14. Contact us",
          p: ["Mint Condition LLC, doing business as The Builder Station, P.O. Box 8004, Lumberton, Texas 77657, or legal@thebuilderstation.com."],
        },
      ]}
    />
  );
}
