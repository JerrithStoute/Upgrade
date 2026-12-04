import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseEstimate } from "./estimate";
import { isoDay, parseProjectData } from "./project-data";
import { ccHousehold, clientNames, zipPlan } from "./zip-plan";
import type { Row } from "./xlsx";

// A made-up CoConstruct "Project Data" page, shaped like the real one (made-up people and job).
const sel = (title: string, body: string) => `<span class='ItemHeading'>${title}</span><br> ${body} <span class='SubSectionHeading'>Change Log:</span><br>`;
const log = (rows: string[][]) =>
  `<table rules=all border=1><tr><th>Date</th><th>Changed By</th><th>What Changed</th><th>From</th><th>To</th></tr> ${rows.map((r) => `<td>${r.join("</td><td>")}</td></tr>`).join("")}</table>`;
const co = (title: string, status: string, date: string, line: string[], approved?: string) =>
  `<P><table width=650 border=0><tr><td align=center><span class=SubSectionHeading>${title}</span><br><strong>Status:</strong> ${status}</td></tr><tr><td><strong>Document Date:</strong> ${date}</td></tr>` +
  `<tr><td><table><tr><td>Builder</td></tr></table><p>Wording of ${title}.</p><p><table><TR CLASS=TableText><TD rowspan=1>${line[0]}</TD><TD>${line[1]}</TD></TD><TD>${line[2]}</TD><TD align=right>${line[3]}</TD><TD align=right>$0.00</TD><TD align=right>${line[3]}</TD></TR></table></p>` +
  (approved
    ? `<p><span class=ItemHeading>Approvals</span><br><table><tr bgcolor=#bbbbbb><td><strong>Status</strong></td><td><strong>By</strong></td><td><strong>Role</strong></td></tr><tr><td>Approved - ${date}</td><td>Pat Builder</td><td>Seller</td></tr><tr><td>Approved - ${approved}</td><td>Sam Client</td><td>Purchaser</td></tr></table></p>`
    : "") +
  `</td></tr></table>`;
const section = (name: string, title: string, body: string) => `<HR><br><span class='SectionHeading'><a name='${name}'>${title}</a></span><p>${body}`;
const HTML =
  `<html><body><span class='MainHeading'>Archive for Sam and Alex Client</span><BR><span class='HeadingInfo'>Generated on 12/1/2026 7:58 AM</span><P>\n12 Oak Lane<br>Springfield, TX 77000<br><p><span class='SectionHeading'>Table of Contents</span>` +
  section("Clients", "Clients", `<table><tr><th>Name</th><th>E-mail</th><th>Phone</th><th>Alt. Phone</th></tr><tr><td>Alex Client</td><td>alex@example.com</td><td>Mobile: (555) 010-0001</td><td></td></tr><tr><td>Sam Client</td><td>sam@example.com</td><td>Mobile: (555) 010-0002</td><td></td></tr></table>`) +
  section(
    "Schedule",
    "Published Schedule",
    `<div class=ItemHeading>Project Start 2/2/2027 Tue</div><br /><table><tr class='InTableLabel'><td><strong>ID</strong></td><td><strong>Name</strong></td><td><strong>Predecessor</strong></td><td><strong>Start</strong></td><td><strong>Work Days</strong></td><td><strong>Finish</strong></td><td><strong>Assignees</strong></td><td><strong>% Complete</strong></td></tr>` +
      [
        ["1", "Foundation", "", "2/2/2027 Tue", "3 days", "2/4/2027 Thu", "", "0%"],
        ["&nbsp;&nbsp;&nbsp;2", "Set forms", "", "2/2/2027 Tue", "1 day", "2/2/2027 Tue", "Pat Builder", "50%"],
        ["&nbsp;&nbsp;&nbsp;3", "Pour slab", "2FS+1d", "2/4/2027 Thu", "0 days", "2/4/2027 Thu", "", "0%"],
        ["4", "Move in", "3", "2/5/2027 Fri", "1 day", "2/5/2027 Fri", "", "0%"],
      ]
        .map((r) => `<tr class='InTableLabel'>${r.map((c) => `<td><strong>${c}</strong></td>`).join("")}</tr>`)
        .join("") +
      `</table>`,
  ) +
  section(
    "Selections",
    "Specs &amp; Selections",
    sel("3000 Rough Structure - 3100 Framing", `<span class=label>Locked:</span> Yes<br> <br><span class=label>Specification:</span><br>2x6 walls<br />9 ft plates<br>`) +
      log([["1/15/26 9:57 AM", "Pat Builder", "Item Created", "", ""]]) +
      sel("4000 Roofing - Roof pitch changes", `<span class=label>Choice:</span> Option #1<br><span class=label>Locked:</span> Yes<br> <span class="label">Price: </span>$1,800.00 <br />`) +
      log([["9/22/26 1:00 PM", "Pat Builder", "Approval Document", "Unassigned", "Roof pitch"]]) +
      `<span class='SubSectionHeading'>Comments:</span><br><table><tr><th>Date</th><th>By</th><th>Comment</th><th>Shared with</th></tr><tr><td>9/22/26 1:01 PM</td><td></td><td>Assigned to Roof pitch. See change log for details.</td><td></td></tr><tr><td>9/23/26 8:00 AM</td><td>Sam Client</td><td>Let&#39;s do it.</td><td>Builder</td></tr></table>` +
      sel("3000 Rough Structure - Dig to pond", `<span class=label>Choice:</span> Option #1<br><span class=label>Locked:</span> Yes<br>`) +
      log([["11/6/26 1:00 PM", "Pat Builder", "Approval Document", "Unassigned", "Dig and pole"]]) +
      sel("3000 Rough Structure - Extra outlets", `<span class=label>Choice:</span> Option #1<br><span class=label>Locked:</span> No<br>`) +
      log([]) +
      sel("5500 Appliances - 5500 Appliances", `<span class=label>Choice:</span> Option #1<br><span class=label>Locked:</span> Yes<br> <span class="label">Allowance: </span>$8,000.00 <br /> <span class="label">Price: </span>$6,739.57 <br />`) +
      log([]),
  ) +
  section("Expenses", "Financial Summary", `<TABLE><TR><TD CLASS="ItemHeading" COLSPAN=5>Base Price</TD><TD CLASS="ItemHeading" ALIGN=RIGHT>$661,900.00</TD></TR></TABLE>`) +
  section("PaymentSummary", "Payment Summary", `<table><tr class="InTableLabel"><td>Date</td><td>Amount</td></tr><tr class="TableText"><td>3/11/26</td><td align="right">$23,150.00</td></tr><tr class="InTableLabel"><td><strong>Payments to date</strong></td><td>$23,150.00</td></tr></table>`) +
  section(
    "ApprovalDocuments",
    "Change Orders",
    co("Roof pitch", "Approved - Paid", "9/22/2026", ["4000 Roofing", "Roof pitch changes", "10/12 pitch", "$1,800.00"], "9/24/2026") +
      co("Dig and pole", "Declined", "11/6/2026", ["3000 Rough Structure", "Dig to pond", "Dig 110 ft", "$3,645.50"]),
  ) +
  section("Messages", "Messages", `<table><tr><th>Date</th><th>By</th><th>Message</th><th>Shared with</th></tr> <tr><td>11/23/26 11:34 AM</td><td>Pat Builder</td><td>Please send paint colors.</td><td>Sam Client</td></tr></table>`) +
  section("Photos", "Photos", `<table><tr><th>Description</th><th>Filename</th><th>Uploaded By</th><th>Upload Date</th></tr> <tr><td></td><td>porch.jpg</td><td>Pat Builder</td><td>10/28/26 1:08 PM</td></tr></table>`) +
  section("Files", "Project Files", `<table><tr><th>Description</th><th>Filename</th><th>Uploaded By</th><th>Upload Date</th></tr> <tr><td>quote</td><td>quote.pdf</td><td>Pat Builder</td><td>8/24/26 2:42 PM</td></tr></table>`) +
  `</body></html>`;

// The matching estimate export (same categories, same order).
const head = { C: "Item Description", D: "Qty.", E: "Units", F: "Unit Cost", G: "Ext. Cost", H: "Cost Type", I: "Acct. Code", J: "Profit", L: "Line Item Total Price", M: "Selection Total Price", N: "Category Total Price" };
const rows: Row[] = [
  head,
  { A: "3000 Rough Structure" },
  { B: "3100 Framing", M: "11400" },
  { C: "Framing labor", D: "1000", E: "s.f.", F: "10", G: "10000", H: "Labor", I: "3160 - Framing Labor", J: "0.14", L: "11400" },
  { A: "4000 Roofing" },
  { B: "Roof pitch changes : 1. Main roof 9/12 to 10/12", M: "1800" },
  { C: "Roof pitch", D: "1", E: "each", F: "1800", G: "1800", H: "Other", I: "4010 - Roofing", J: "0", L: "1800" },
  { A: "3000 Rough Structure" },
  { B: "Dig to pond : 1. Dig 110 ft", M: "3645.5" },
  { C: "Dig", D: "1", E: "each", F: "3645.5", G: "3645.5", H: "Subcontract", I: "3700 - Electrical", J: "0", L: "3645.5" },
  { B: "Extra outlets : 1. DNU", M: "3358" },
  { C: "Outlets", D: "1", E: "each", F: "3358", G: "3358", H: "Subcontract", I: "3700 - Electrical", J: "0", L: "3358" },
  { A: "5500 Appliances" },
  { B: "5500 Appliances (Allowance): 1. Appliances selected", K: "1120", M: "7859.57" },
  { C: "Appliances", D: "1", E: "each", F: "6739.57", G: "6739.57", H: "Materials", I: "5500 - Appliances" },
  { A: "Totals", G: "25543.07", N: "28063.07" },
];

describe("CoConstruct Project Data page", () => {
  const pd = parseProjectData(HTML);
  it("reads the job, address and clients", () => {
    assert.equal(pd.job, "Sam and Alex Client");
    assert.deepEqual([pd.address, pd.city, pd.state, pd.zip], ["12 Oak Lane", "Springfield", "TX", "77000"]);
    assert.deepEqual(pd.clients[0], { name: "Alex Client", email: "alex@example.com", phone: "(555) 010-0001" });
    assert.deepEqual(clientNames(pd), { first: "Sam and Alex", last: "Client" });
  });
  it("reads the schedule: phases, tasks, links with lag, milestones", () => {
    assert.equal(pd.scheduleStart, "2027-02-02");
    const [phase, forms, pour, moveIn] = pd.tasks;
    assert.equal(phase.isPhase, true);
    assert.equal(forms.phase, "Foundation");
    assert.equal(forms.percent, 50);
    assert.equal(forms.assignee, "Pat Builder");
    assert.deepEqual(pour.waitsOn, [{ id: 2, lag: 1 }]);
    assert.equal(pour.days, 0);
    assert.equal(moveIn.isPhase, false);
    assert.equal(moveIn.phase, "Move in");
  });
  it("reads selections: spec text, choice, lock, allowance, change order, real comments only", () => {
    const [framing, roof, , outlets, appliances] = pd.selections;
    assert.equal(framing.choice, null);
    assert.equal(framing.spec, "2x6 walls\n9 ft plates");
    assert.equal(roof.changeOrder, "Roof pitch");
    assert.deepEqual(
      roof.comments.map((c) => c.body),
      ["Let's do it."],
    );
    assert.equal(outlets.locked, false);
    assert.equal(outlets.changeOrder, null);
    assert.equal(appliances.allowance, 8000);
    assert.equal(appliances.price, 6739.57);
  });
  it("reads change orders with status and the client's approval date", () => {
    assert.deepEqual(
      pd.changeOrders.map((c) => [c.title, c.approved, c.approvedOn, c.total]),
      [
        ["Roof pitch", true, "2026-09-24", 1800],
        ["Dig and pole", false, null, 3645.5],
      ],
    );
    assert.equal(pd.changeOrders[0].text, "Wording of Roof pitch.");
  });
  it("reads payments, base price, messages and file lists", () => {
    assert.deepEqual(pd.payments, [{ date: "2026-03-11", amount: 23150 }]);
    assert.equal(pd.basePrice, 661900);
    assert.equal(pd.messages[0].body, "Please send paint colors.");
    assert.equal(pd.photos[0].filename, "porch.jpg");
    assert.equal(pd.files[0].description, "quote");
  });
  it("turns CoConstruct's dates into days", () => {
    assert.equal(isoDay("8/13/26 4:30 PM"), "2026-08-13");
    assert.equal(isoDay("2/2/2027 Tue"), "2027-02-02");
  });
  it("refuses a page that isn't one", () => {
    assert.throws(() => parseProjectData("<html>hello</html>"));
  });
});

describe("Bring in from the ZIP", () => {
  const pd = parseProjectData(HTML);
  const est = parseEstimate(rows);
  const { plan, notes } = zipPlan(est, pd, 14);
  const byName = (name: string) => {
    const c = est.categories.find((x) => x.name === name)!;
    return { p: plan.categories.find((x) => x.row === c.row)!, n: notes.find((x) => x.row === c.row)!.notes };
  };
  it("an approved change order comes in as one, dated the day the client approved it", () => {
    const { p } = byName("Roof pitch changes");
    assert.equal(p.role, "CO");
    assert.equal(p.coTitle, "Roof pitch");
    assert.equal(p.coDate, "2026-09-24");
  });
  it("a declined change order is excluded", () => {
    assert.equal(byName("Dig to pond").p.role, "SKIP");
  });
  it("a choice on no change order is excluded, not made a change order", () => {
    const { p, n } = byName("Extra outlets");
    assert.equal(p.role, "SKIP");
    assert.match(n.join(" "), /Not on any CoConstruct change order/);
  });
  it("an allowance takes CoConstruct's own amount", () => {
    const { p } = byName("5500 Appliances");
    assert.equal(p.role, "ESTIMATE");
    assert.equal(p.selection, true);
    assert.equal(p.allowance, 8000);
  });
  it("plain categories stay on the estimate; the base price is CoConstruct's", () => {
    assert.equal(byName("3100 Framing").p.role, "ESTIMATE");
    assert.equal(plan.basePrice, 661900);
  });
});

it("CoConstruct's two clients become a household, in the order the screen names them", () => {
  const h = ccHousehold(
    [
      { name: "Charlee Jordan", email: "C@x.com ", phone: null },
      { name: "Floyd Jordan", email: null, phone: "985" },
    ],
    "Floyd and Charlee",
  );
  assert.deepEqual(
    h.map((p) => [p.firstName, p.lastName, p.email]),
    [
      ["Floyd", "Jordan", null],
      ["Charlee", "Jordan", "c@x.com"],
    ],
  );
  assert.deepEqual(ccHousehold([{ name: "Sam Client", email: null, phone: null }], "Sam"), []);
});
