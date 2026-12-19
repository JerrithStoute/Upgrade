import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { makeBuilderInvite } from "../../src/lib/builder-invites";
import { FLOW_COMPANY, FLOW_EMAIL } from "./cleanup";
import { systemDb } from "../../src/lib/db";

/**
 * One builder's first day, the way they'd click it: sign up from an invitation, look at the sample job,
 * add a client and a job, build an estimate, write a change order, invoice the client, enter a bill,
 * report a problem, and remove the sample job. Each step builds on the one before (one page, in order),
 * so a step that breaks stops the run there — and says which.
 */

test.describe.configure({ mode: "serial" });

let page: Page;
let job = ""; // the job's address, once made

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
});
test.afterAll(async () => {
  await page.close();
});

/** The newest email to `to` in the test inbox (.outbox — this PC saves emails instead of sending them). */
function lastEmailTo(to: string) {
  const dir = path.join(process.cwd(), ".outbox");
  const mails = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as { to: string; at: string; subject: string; text: string })
    .filter((m) => m.to === to)
    .sort((a, b) => b.at.localeCompare(a.at));
  return mails[0];
}

/** Types into a box that saves when you leave it (the estimate's cells). */
async function typeIn(box: ReturnType<Page["locator"]>, value: string) {
  await box.click();
  await box.fill(value);
  await box.press("Tab");
}

test("a new builder signs up from an invitation and confirms their email", async () => {
  const invite = await makeBuilderInvite({ email: FLOW_EMAIL, name: "Flo Tester", companyName: FLOW_COMPANY });
  await page.goto(`/signup?invite=${encodeURIComponent(invite)}`);
  await expect(page.getByRole("heading", { name: "Start your company" })).toBeVisible();
  await page.locator("[name=companyName]").fill(FLOW_COMPANY);
  await page.locator("[name=name]").fill("Flo Tester");
  await page.locator("[name=password]").fill("flow-test-password-2026");
  await expect(page.locator("[name=sampleJob]")).toBeChecked();
  // The Terms: a link to read them, and the box to agree (Terms § 1.1).
  await expect(page.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/terms");
  await page.locator("[name=terms]").check();
  await page.locator("form button[type=submit]").click();
  await expect(page.getByText(FLOW_EMAIL).first()).toBeVisible();

  // The confirmation email, from the test inbox.
  await expect.poll(() => lastEmailTo(FLOW_EMAIL)?.text ?? "").toContain("/verify?token=");
  const link = /https?:\/\/[^\s]+\/verify\?token=[^\s]+/.exec(lastEmailTo(FLOW_EMAIL).text)![0];
  await page.goto(new URL(link).pathname + new URL(link).search);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/\/dashboard/);
});

test("the sample job is there to explore", async () => {
  await page.getByRole("link", { name: "Explore the sample job" }).click();
  await expect(page.getByText("This is a sample job")).toBeVisible();
  await page.getByRole("link", { name: "Estimate", exact: true }).click();
  await expect(page.getByText("$331,036.13").first()).toBeVisible();
});

test("adds a lead, edits it right on its page, logs a call, and finds it by typing", async () => {
  await page.goto("/leads/new");
  await page.locator("[name=firstName]").fill("Lee");
  await page.locator("[name=lastName]").fill("Prospect");
  await page.getByRole("button", { name: "Add lead" }).click();
  await expect(page).toHaveURL(/\/leads\/c[a-z0-9]+$/);
  const main = page.locator("main");
  await main.getByRole("button", { name: "Edit" }).click();
  await main.locator("[name=phone]").fill("555-0177");
  await main.getByRole("button", { name: "Save" }).click();
  await expect(main.getByRole("link", { name: /555-0177/ })).toBeVisible();
  await main.getByPlaceholder("What happened", { exact: true }).fill("Called about a garage");
  await main.getByRole("button", { name: "Add", exact: true }).click();
  await expect(main.getByText("Called about a garage")).toBeVisible();
  await page.goto("/leads?view=list");
  await page.getByPlaceholder(/Search by name/).fill("555-0177");
  await expect(page.locator("#lead-list tr[data-find]:visible")).toHaveCount(1);
});

test("adds a client", async () => {
  await page.goto("/clients/new");
  await page.locator("[name=firstName]").fill("Casey");
  await page.locator("[name=lastName]").fill("Flowers");
  await page.locator("[name=address]").fill("42 Test Road");
  await page.getByRole("button", { name: "Create client" }).click();
  await expect(page).toHaveURL(/\/clients\/c[a-z0-9]+$/);
  await expect(page.getByText("Casey Flowers").first()).toBeVisible();
});

test("edits the client right on their page, then starts a job from it", async () => {
  const main = page.locator("main");
  // The first card is the main contact's (phone and email are on each person's card).
  await main.getByRole("button", { name: "Edit", exact: true }).first().click();
  await main.locator("[name=phone]").fill("555-0142");
  await main.getByRole("button", { name: "Save" }).click();
  await expect(main.getByRole("link", { name: /555-0142/ })).toBeVisible();
  await expect(page).toHaveURL(/\/clients\/c[a-z0-9]+$/);
  await main.getByRole("link", { name: "+ Start a job for Casey" }).click();
  await expect(page).toHaveURL(/\/projects\/new\?client=/);
});

test("starts a job for that client", async () => {
  await page.getByRole("radio", { name: /^Custom home/ }).click();
  await page.locator("[name=name]").fill("Flowers Residence");
  await expect(page.locator("[name=clientId] option:checked")).toHaveText("Casey Flowers");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/c[a-z0-9]+$/);
  job = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { name: "Flowers Residence" })).toBeVisible();
});

test("edits the job's details right on its Overview", async () => {
  await page.goto(job);
  const main = page.locator("main");
  await main.getByRole("button", { name: "Edit", exact: true }).first().click();
  await main.locator("[name=description]").fill("Two-story with a walkout");
  await main.getByRole("button", { name: "Save" }).click();
  await expect(main.getByText("Two-story with a walkout")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${job}$`));
});

test("finds that job on the Projects list by typing the client's name", async () => {
  await page.goto("/projects");
  await page.getByPlaceholder(/Search by job/).fill("casey flowers");
  await expect(page.getByText("1 match")).toBeVisible();
  await expect(page.locator("#project-list tr[data-find]:visible").first()).toContainText("Flowers Residence");
});

test("uploads a plan, adds a takeoff from the new-takeoff panel, renames the plan from Edit and deletes it", async () => {
  await page.goto(`${job}/plans`);
  await expect(page.getByText("Drag plan files here, or click to select")).toBeVisible();
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
  await page.getByLabel("Choose plan files").setInputFiles({ name: "Flow plans.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(page.getByRole("link", { name: "Measure" })).toBeVisible();

  // The new-takeoff panel: type chips, short settings, Cancel and Add at the top, a one-line item add.
  await page.getByRole("link", { name: "Measure" }).click();
  await page.getByRole("button", { name: "New takeoff" }).click();
  await page.getByRole("menuitem", { name: "Walls" }).click();
  const panel = page.locator("form").filter({ has: page.getByText("New takeoff", { exact: true }) });
  await expect(panel.getByRole("link", { name: "Cancel" })).toBeVisible();
  await expect(panel.getByText("Plates", { exact: true })).toBeVisible();
  // Each trim box lists only its own trim: a new company starts with the generic Baseboard.
  const base = panel.getByLabel("Baseboard item");
  await expect(base).toHaveValue("Baseboard");
  expect(await base.locator("option").allTextContents()).not.toContain("Window stool");
  await panel.getByLabel("Type").selectOption("BEAM");
  await expect(panel.getByLabel("Plies")).toBeVisible();
  await panel.getByLabel("Type").selectOption("AREA");
  await panel.getByLabel("Name", { exact: true }).fill("Flow LVP");
  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await panel.getByLabel("Item", { exact: true }).fill("Flow plank");
  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Flow plank", exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Add takeoff" }).first().click();
  // It's on the list, and the find box narrows the list to it; its edit panel has Make a copy.
  await page.getByLabel("Find a takeoff").fill("flow l");
  await expect(page.getByText("Found", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Edit Flow LVP" }).click();
  const edit = page.locator("form").filter({ has: page.getByText("Edit Flow LVP", { exact: true }) });
  await expect(edit.getByRole("button", { name: "Make a copy" })).toBeVisible();
  // Its items: click one to change it in place; Remove… asks first.
  await page.getByRole("button", { name: /^Flow plank/ }).click();
  const item = page.locator("form").filter({ has: page.getByLabel("Unit cost") });
  await item.getByLabel("Unit cost").fill("2.5");
  await item.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Flow plank.*\$2\.50/ })).toBeVisible();
  await page.getByRole("button", { name: /^Flow plank/ }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove…" }).click();
  await expect(page.getByText(/^No items./)).toBeVisible();
  await edit.getByRole("button", { name: "Save", exact: true }).first().click();
  await expect(page.getByText('Saved "Flow LVP"')).toBeVisible();

  // Doors: each Doors takeoff has its own list — a door added to one isn't on the next one made.
  for (const name of ["Flow int doors", "Flow ext doors"]) {
    await page.getByRole("button", { name: "New takeoff" }).click();
    await page.getByRole("menuitem", { name: "Doors" }).click();
    const made = page.locator("form").filter({ has: page.getByText("New takeoff", { exact: true }) });
    await made.getByLabel("Name", { exact: true }).fill(name);
    await made.getByRole("button", { name: "Add takeoff" }).first().click();
    await expect(page.getByText("No doors on this list yet. Add the first one below.")).toBeVisible();
    if (name === "Flow int doors") {
      await page.getByLabel("Door size").fill("2868");
      await page.getByLabel("Door size").press("Enter");
      await expect(page.getByRole("button", { name: /^Take 2868 .* off the list$/ })).toBeVisible();
    }
  }
  await expect(page.getByRole("button", { name: /^Take 2868 .* off the list$/ })).toHaveCount(0);

  await page.goto(`${job}/plans`);
  await page.getByRole("link", { name: /^Edit Flow plans/ }).click();
  await page.getByLabel("Plan name").fill("Flow permit set");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("link", { name: "Flow permit set", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Edit Flow permit set" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete plan…" }).click();
  await expect(page.getByRole("link", { name: "Flow permit set", exact: true })).toHaveCount(0);
});

test("draws a wall, then edits one piece of it on its own: break off, add and remove points, delete a piece", async () => {
  await page.goto(`${job}/plans`);
  const pdf = Buffer.from(
    "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 792 612]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
  );
  await page.getByLabel("Choose plan files").setInputFiles({ name: "Flow walls.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(page.getByRole("link", { name: "Flow walls", exact: true })).toBeVisible();
  await page.goto(`${job}/plans`);
  await page.getByRole("link", { name: "Measure" }).first().click();
  await page.getByLabel("Scale", { exact: true }).selectOption({ index: 1 });
  await expect(page.getByText("This sheet has no scale")).toHaveCount(0);
  await page.getByRole("button", { name: "New takeoff" }).click();
  await page.getByRole("menuitem", { name: "Walls" }).click();
  const panel = page.locator("form").filter({ has: page.getByText("New takeoff", { exact: true }) });
  await panel.getByLabel("Name", { exact: true }).fill("Flow wall");
  await panel.getByRole("button", { name: "Add takeoff" }).first().click();
  await page.getByRole("button", { name: /^Flow wall/ }).first().click();

  // A wall run of 3 pieces: ┐ shape, left to right.
  const svg = page.locator("svg.touch-none").first();
  const box = (await svg.boundingBox())!;
  const at = (fx: number, fy: number) => [box.x + box.width * fx, box.y + box.height * fy] as const;
  const corners = [at(0.2, 0.3), at(0.5, 0.3), at(0.5, 0.6), at(0.8, 0.6)];
  await page.keyboard.press("m");
  for (const [x, y] of corners) await page.mouse.click(x, y);
  await page.keyboard.press("Enter");
  const shapes = page.locator("[data-shape]:not([data-shape^=pending])");
  await expect(shapes).toHaveCount(1);
  // (The plan can shift as the toolbar fills in: where it is now.)
  await page.keyboard.press("v");
  // The middle of the middle (up-and-down) piece, on screen, from the wall's own points.
  const mid = await shapes
    .first()
    .locator("polyline")
    .first()
    .evaluate((el: SVGPolylineElement) => {
      const [, a, b] = Array.from(el.points);
      const m = new DOMPoint((a.x + b.x) / 2, (a.y + b.y) / 2).matrixTransform(el.getScreenCTM()!);
      return [m.x, m.y] as const;
    });

  // Pick it, click its middle piece: the chip for that piece.
  await page.mouse.click(...mid);
  await expect(page.getByRole("button", { name: "Break off" })).toBeVisible();
  // + Point: a point added on the piece (5 handles now).
  await page.getByRole("button", { name: "Point", exact: true }).click();
  await expect(page.locator("[data-handle]")).toHaveCount(5);
  // A point clicked (not dragged): Remove point takes it back out.
  await page.locator("[data-handle='2']").click();
  await page.getByRole("button", { name: "Remove point" }).click();
  await expect(page.locator("[data-handle]")).toHaveCount(4);

  // Break off the middle piece: three walls, the piece picked (2 points).
  await page.mouse.click(...mid);
  await page.getByRole("button", { name: "Break off" }).click();
  await expect(shapes).toHaveCount(3);
  await expect(page.locator("[data-handle]")).toHaveCount(2);
  // Undo puts the one wall back.
  await page.keyboard.press("Control+z");
  await expect(shapes).toHaveCount(1);

  // Delete just the middle piece: two walls left; Break here at a corner splits one more.
  await page.mouse.click(...mid);
  await page.getByRole("button", { name: "Delete piece" }).click();
  await expect(shapes).toHaveCount(2);

  await page.goto(`${job}/plans`);
  await page.getByRole("link", { name: /^Edit Flow walls/ }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete plan…" }).click();
  await expect(page.getByRole("link", { name: "Flow walls", exact: true })).toHaveCount(0);
});

test("opens Daily Logs: one card with New log and the Photos folder link", async () => {
  await page.goto(`${job}/daily-logs`);
  await expect(page.getByRole("link", { name: "New log" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Photos folder" })).toBeVisible();
});

test("writes a daily log, edits it and deletes it", async () => {
  await page.goto(`${job}/daily-logs/new`);
  await page.getByLabel("Work done").fill("Flow set the sill plates");
  await page.getByLabel("Weather", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("High °F").fill("60");
  await page.getByLabel("Low °F").fill("40");
  await page.getByRole("button", { name: "Save log" }).first().click();
  await expect(page.getByText("Flow set the sill plates")).toBeVisible();
  await page.getByRole("link", { name: /^Edit the log for/ }).first().click();
  await expect(page.getByRole("heading", { name: "Edit log" })).toBeVisible();
  await page.getByLabel("Issues / delays").fill("Flow waiting on anchor bolts");
  await page.getByRole("button", { name: "Save log" }).last().click();
  await expect(page.getByText("Flow waiting on anchor bolts")).toBeVisible();
  await page.getByRole("link", { name: /^Edit the log for/ }).first().click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete log…" }).click();
  await expect(page.getByText("Flow set the sill plates")).toHaveCount(0);
});

test("adds a to-do on the job, finds it, checks it off and deletes it", async () => {
  await page.goto(`${job}/todos`);
  await page.getByRole("link", { name: "Add to-do" }).click();
  await page.getByLabel("Title").fill("Flow call the framer");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Flow call the framer")).toBeVisible();
  await page.getByPlaceholder("Find a to-do…").fill("zzz");
  await expect(page.getByText("None match.")).toBeVisible();
  await page.getByPlaceholder("Find a to-do…").fill("framer");
  await page.getByRole("button", { name: "Mark done" }).first().click();
  await expect(page.getByText("Flow call the framer")).toHaveCount(0);
  await page.getByRole("link", { name: "Done", exact: true }).click();
  page.once("dialog", (d) => d.accept());
  await page.locator("li", { hasText: "Flow call the framer" }).getByRole("button", { name: "Delete…" }).click();
  await expect(page.getByText("Flow call the framer")).toHaveCount(0);
});

test("drops a file on the Files tab, finds it, makes it internal and deletes it", async () => {
  await page.goto(`${job}/files`);
  await page.getByLabel("Folder").selectOption("Permits");
  // Dropped on the drop zone, the way someone drags it in from their computer: it uploads right away.
  const drop = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(["%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF"], "Flow permit.pdf", { type: "application/pdf" }));
    return dt;
  });
  const zone = page.getByRole("button", { name: "Drag files here, or click to browse" });
  await zone.dispatchEvent("dragover", { dataTransfer: drop });
  await zone.dispatchEvent("drop", { dataTransfer: drop });
  const row = page.locator("li", { hasText: "Flow permit.pdf" });
  await expect(row).toBeVisible();
  await expect(row.getByText("Permits", { exact: true })).toBeVisible();
  await page.getByPlaceholder("Find a file…").fill("zzz");
  await expect(page.getByText("None match.")).toBeVisible();
  await page.getByPlaceholder("Find a file…").fill("flow permit");
  await row.getByRole("button", { name: "Client" }).click();
  await expect(row.getByRole("button", { name: "Internal" })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "Delete…" }).click();
  await expect(page.getByText("Flow permit.pdf")).toHaveCount(0);
});

test("marks up a saved photo, sees the original, and undoes the markup", async () => {
  await page.goto(`${job}/files`);
  await page.getByLabel("Folder").selectOption("Photos");
  const drop = await page.evaluateHandle(async () => {
    const c = document.createElement("canvas");
    c.width = c.height = 60;
    const g = c.getContext("2d")!;
    g.fillStyle = "#c33";
    g.fillRect(0, 0, 60, 60);
    const blob = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "Flow photo.png", { type: "image/png" }));
    return dt;
  });
  const zone = page.getByRole("button", { name: "Drag files here, or click to browse" });
  await zone.dispatchEvent("drop", { dataTransfer: drop });
  const row = page.locator("li", { hasText: "Flow photo" });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Mark up" }).click();
  const editor = page.getByRole("dialog", { name: "Mark up photo" });
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(editor).toHaveCount(0);
  await expect(row.getByText("Marked up")).toBeVisible();
  await expect(row.getByRole("link", { name: "Original" })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "Undo markup…" }).click();
  await expect(row.getByText("Marked up")).toHaveCount(0);
  page.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "Delete…" }).click();
  await expect(page.getByText("Flow photo")).toHaveCount(0);
});

test("starts a team conversation on the job's Team tab, replies, finds it and deletes it", async () => {
  await page.goto(`${job}/messages`);
  await page.getByRole("link", { name: /^Team/ }).click();
  await expect(page).toHaveURL(/view=team/);
  await page.getByLabel("Subject").fill("Flow framing question");
  await page.getByLabel("First message").fill("Are the trusses ordered?");
  await page.getByRole("button", { name: "Start conversation" }).click();
  await expect(page.getByRole("heading", { name: "Flow framing question" })).toBeVisible();
  await page.getByLabel("Reply").fill("Yes, Thursday.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Yes, Thursday.").last()).toBeVisible();
  await page.getByPlaceholder("Find a conversation…").fill("zzz");
  await expect(page.getByText("None match.")).toBeVisible();
  await page.getByPlaceholder("Find a conversation…").fill("thursday");
  await expect(page.locator("#thread-list li", { hasText: "Flow framing question" })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete…" }).click();
  await expect(page.getByRole("heading", { name: "Flow framing question" })).toHaveCount(0);
  // It was never on the With client tab.
  await page.goto(`${job}/messages`);
  await expect(page.locator("#thread-list li", { hasText: "Flow framing question" })).toHaveCount(0);
});

test("writes the client, hides the message before its email goes, and shows it again", async () => {
  await page.goto(`${job}/messages`);
  await page.getByRole("link", { name: /^New conversation/ }).click();
  await page.getByLabel("Subject").fill("Flow wrong client");
  await page.getByLabel("First message").fill("Your tile is $4,200.");
  await page.getByRole("button", { name: "Start conversation" }).click();
  await expect(page.getByRole("heading", { name: "Flow wrong client" })).toBeVisible();
  const msg = () => systemDb.message.findFirstOrThrow({ where: { body: "Your tile is $4,200." }, select: { hiddenFromClient: true, emailDueAt: true } });
  // The client's email waits 2 minutes.
  expect((await msg()).emailDueAt).not.toBeNull();
  await expect(page.getByText("Client email pending")).toBeVisible();
  await page.getByRole("button", { name: "Hide from client" }).click();
  await expect(page.getByText("Hidden from client").first()).toBeVisible();
  expect(await msg()).toEqual({ hiddenFromClient: true, emailDueAt: null });
  await page.getByRole("button", { name: "Show to client" }).click();
  await expect(page.getByRole("button", { name: "Hide from client" })).toBeVisible();
  expect((await msg()).hiddenFromClient).toBe(false);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete…" }).click();
  await expect(page.getByRole("heading", { name: "Flow wrong client" })).toHaveCount(0);
});

test("starts a Company conversation with one teammate from Messages, and their reply shows as new", async () => {
  const me = await systemDb.user.findFirstOrThrow({ where: { email: FLOW_EMAIL }, select: { id: true, companyId: true } });
  const mate = await systemDb.user.create({ data: { companyId: me.companyId, email: "flows-rosa@example.test", passwordHash: "-", name: "Rosa Flow", role: "STAFF" } });
  try {
    await page.goto("/dashboard");
    await page.getByRole("navigation").getByRole("link", { name: /^Messages/ }).first().click();
    await expect(page.getByRole("heading", { name: "Messages" })).toBeVisible();
    await page.getByRole("link", { name: "New team conversation" }).click();
    await page.getByLabel("About").selectOption("");
    await page.getByLabel("Subject").fill("Flow office closed");
    await page.getByLabel("Rosa Flow").check();
    await page.getByLabel("First message").fill("Closed Friday for the holiday.");
    await page.getByRole("button", { name: "Start conversation" }).click();
    await expect(page.getByRole("heading", { name: "Flow office closed" })).toBeVisible();
    await expect(page.getByText("Company ·").first()).toBeVisible();
    const thread = await systemDb.messageThread.findFirstOrThrow({ where: { subject: "Flow office closed" }, include: { members: true } });
    expect(thread.projectId).toBeNull();
    expect(thread.members.map((m) => m.userId).sort()).toEqual([me.id, mate.id].sort());
    // Rosa answers: it's new for me — a dot, and a count on the menu — until I open it.
    const at = new Date();
    await systemDb.message.create({ data: { companyId: me.companyId, threadId: thread.id, authorId: mate.id, body: "Thanks, noted.", createdAt: at } });
    await systemDb.messageThread.update({ where: { id: thread.id }, data: { lastMessageAt: at } });
    await page.goto("/messages");
    const row = page.locator("li", { hasText: "Flow office closed" });
    await expect(row.getByLabel("Unread")).toBeVisible();
    await expect(page.getByRole("navigation").getByRole("link", { name: /^Messages\s*1/ }).first()).toBeVisible();
    if (process.env.FLOWS_SHOT_INBOX) await page.locator("main").screenshot({ path: process.env.FLOWS_SHOT_INBOX });
    await row.getByRole("link").click();
    await expect(page.getByText("Thanks, noted.")).toBeVisible();
    await page.goto("/messages");
    await expect(page.locator("li", { hasText: "Flow office closed" }).getByLabel("Unread")).toHaveCount(0);
    page.once("dialog", (d) => d.accept());
    await page.locator("li", { hasText: "Flow office closed" }).getByRole("link").click();
    await page.getByRole("button", { name: "Delete…" }).click();
    await expect(page.getByRole("heading", { name: "Flow office closed" })).toHaveCount(0);
  } finally {
    await systemDb.user.delete({ where: { id: mate.id } });
  }
});

test("reads a teammate's Spanish message in English, with the original a click away", async () => {
  test.skip(!process.env.ANTHROPIC_API_KEY, "Translation needs ANTHROPIC_API_KEY (it calls the AI service, under a tenth of a cent).");
  // A teammate who reads English (made here, removed at the end); I read Spanish for this step.
  const me = await systemDb.user.findFirstOrThrow({ where: { email: FLOW_EMAIL }, select: { companyId: true } });
  const mate = await systemDb.user.create({ data: { companyId: me.companyId, email: "flows-pablo@example.test", passwordHash: "-", name: "Pablo Flow", role: "STAFF" } });
  try {
    await page.goto("/account");
    await page.getByLabel("Language").selectOption("es");
    await page.locator("#language").getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Language saved.")).toBeVisible();
    await page.goto(`${job}/messages?view=team`);
    await page.getByLabel("Subject").fill("Flow trusses");
    await page.getByLabel("First message").fill("¿Ya pidieron las cerchas? Necesito 2x6 de 16 pies para el jueves.");
    await page.getByRole("button", { name: "Start conversation" }).click();
    await expect(page.getByRole("heading", { name: "Flow trusses" })).toBeVisible({ timeout: 60_000 });
    const thread = page.url();
    // Back to English: the message reads in English, sizes as written, and the Spanish is one click away.
    await page.goto("/account");
    await page.getByLabel("Language").selectOption("en");
    await page.locator("#language").getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Language saved.")).toBeVisible();
    await page.goto(thread);
    const line = page.getByText("Translated · Español · Show original");
    await expect(line).toBeVisible();
    await expect(page.getByText(/trusses/i).last()).toBeVisible();
    await expect(page.getByText(/2x6.*Thursday/).last()).toBeVisible();
    if (process.env.FLOWS_SHOT_TRANSLATE) await page.locator("main").screenshot({ path: process.env.FLOWS_SHOT_TRANSLATE });
    await line.click();
    await expect(page.getByText("¿Ya pidieron las cerchas?").last()).toBeVisible();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete…" }).click();
    await expect(page.getByRole("heading", { name: "Flow trusses" })).toHaveCount(0);
  } finally {
    await systemDb.user.delete({ where: { id: mate.id } });
  }
});

test("opens the Bids tab with its sections in order", async () => {
  await page.goto(`${job}/bids`);
  for (const name of ["What to send and to whom", "Send to subs", "Sent", "Compare and take"])
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
});

test("opens the Material list and switches prices off and on", async () => {
  await page.goto(`${job}/materials`);
  await expect(page.getByRole("link", { name: "Send to vendors" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Print" })).toBeVisible();
  await page.getByRole("link", { name: "No prices" }).click();
  await expect(page).toHaveURL(/prices=0/);
  await page.getByRole("link", { name: "Prices", exact: true }).click();
  await expect(page).not.toHaveURL(/prices=0/);
});

test("builds an estimate: a line, saved, adds up", async () => {
  await page.goto(`${job}/estimate`);
  await page.getByRole("button", { name: "Create estimate" }).click();
  await page.getByRole("button", { name: "Blank division" }).click();
  // A new division opens its first item's details, as it would for anyone — closed, to work in the sheet.
  await expect(page.getByRole("dialog", { name: "New item details" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "New item details" })).toBeHidden();
  const expand = page.getByRole("button", { name: "Expand", exact: true }).first();
  if (await expand.isVisible()) await expand.click();
  await page.getByRole("button", { name: "+ Add item" }).first().click();
  await typeIn(page.getByLabel("Quantity").first(), "10");
  await typeIn(page.getByLabel("Unit cost").first(), "100");
  await typeIn(page.getByLabel("Markup %").first(), "20");
  // 10 × $100, plus 20%.
  await expect(page.getByText("$1,200.00").first()).toBeVisible();
  await page.getByRole("button", { name: "Save changes" }).click();
  // It asks: over this version, or as a new one.
  await page.getByRole("button", { name: /^Save over v1/ }).click();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  // Still there after a fresh load — it saved.
  await page.reload();
  await expect(page.getByText("$1,200.00").first()).toBeVisible();
  await expect(page.locator("tfoot").getByText("TOTALS", { exact: false })).toBeVisible();
  // Rename, right on its line at the top.
  await page.getByRole("link", { name: "Rename" }).click();
  await page.getByLabel("Estimate name").fill("Flow estimate");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Flow estimate" })).toBeVisible();
  // A new version: a copy at today's prices, or exactly as it was.
  await page.getByText("New version").click();
  await expect(page.getByRole("button", { name: /Copy v1 — today's prices/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Copy v1 exactly/ })).toBeVisible();
  await page.getByText("New version").click();
});

test("sets a cost code's type: its lines on open estimates follow, approved ones don't", async () => {
  const me = await systemDb.user.findFirstOrThrow({ where: { email: FLOW_EMAIL }, select: { companyId: true } });
  // A code the approved sample estimate uses as Material; the flow estimate's line put on it too.
  const approved = await systemDb.estimateItem.findFirstOrThrow({
    where: { estimate: { companyId: me.companyId, status: "APPROVED" }, costCodeId: { not: null }, costType: "MATERIAL", costCode: { active: true } },
    select: { id: true, costCode: true },
  });
  const code = approved.costCode!;
  const open = await systemDb.estimateItem.findFirstOrThrow({ where: { estimate: { companyId: me.companyId, name: "Flow estimate" } }, select: { id: true } });
  await systemDb.estimateItem.update({ where: { id: open.id }, data: { costCodeId: code.id, costType: "MATERIAL" } });
  await systemDb.costCode.update({ where: { id: code.id }, data: { costType: "MATERIAL" } });

  await page.goto("/settings/cost-codes");
  await page.getByLabel(`Type for ${code.code ? `${code.code} ${code.name}` : code.name}`, { exact: true }).selectOption("SUBCONTRACTOR");
  await expect(page.getByLabel("Saved").first()).toBeVisible();
  await expect.poll(async () => (await systemDb.estimateItem.findUniqueOrThrow({ where: { id: open.id } })).costType).toBe("SUBCONTRACTOR");
  expect((await systemDb.estimateItem.findUniqueOrThrow({ where: { id: approved.id } })).costType).toBe("MATERIAL");
  // Still set after a fresh load.
  await page.reload();
  await expect(page.getByLabel(`Type for ${code.code ? `${code.code} ${code.name}` : code.name}`, { exact: true })).toHaveValue("SUBCONTRACTOR");
});

test("opens Selections: its line at the top and Other selections", async () => {
  await page.goto(`${job}/selections`);
  await expect(page.getByText("still to choose")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Other selections" })).toBeVisible();
  await expect(page.getByRole("link", { name: "New selection" })).toBeVisible();
});

test("writes a change order", async () => {
  await page.goto(`${job}/change-orders/new`);
  await page.locator("[name=title]").fill("Upgrade the front door");
  await page.locator("textarea[name=description]").fill("Client asked for a fiberglass front door.");
  await page.getByRole("button", { name: "Create change order" }).click();
  await expect(page).toHaveURL(/\/change-orders\/c[a-z0-9]+/);
  await expect(page.getByText("Upgrade the front door").first()).toBeVisible();
  // Its page: the money big at the top, and the way back.
  await expect(page.getByText("New contract total", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Review and send →" })).toBeVisible();
  await expect(page.getByRole("link", { name: "← Change orders" })).toBeVisible();
  // A line: + New item, then click it to change its price.
  await page.getByRole("button", { name: "+ New item" }).click();
  await page.getByLabel("New item").fill("Fiberglass front door");
  await page.getByLabel("Amount").fill("1200");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  // The saved line (not the box it was typed in).
  const doorLine = page.getByRole("row", { name: /Fiberglass front door.*\$1,200\.00/ });
  await doorLine.click();
  await page.getByLabel("Amount").fill("1500");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("+$1,500.00").first()).toBeVisible();
  // A draft's title and description are open in Details.
  await expect(page.getByText("Details", { exact: true })).toBeVisible();
  // Print / PDF: what the client sees, beside the paper.
  await page.getByRole("link", { name: "Review and send →" }).click();
  await expect(page.getByRole("heading", { name: "What the client sees" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send for approval" })).toBeVisible();
  await expect(page.getByText("New contract total")).toBeVisible();
  await page.getByLabel("Effect on contract").uncheck();
  await expect(page.getByText("New contract total")).toHaveCount(0);
  await page.getByLabel("Effect on contract").check();
  await expect(page.getByText("New contract total")).toBeVisible();
  await page.getByRole("link", { name: "Back to change order" }).click();
  // On the list: the money up top, and Find narrows it.
  await page.goto(`${job}/change-orders`);
  await expect(page.getByText("Pending approval", { exact: true })).toBeVisible();
  await page.getByPlaceholder("Find a change order…").fill("front door");
  await expect(page.getByRole("link", { name: "Upgrade the front door" })).toBeVisible();
  await page.getByPlaceholder("Find a change order…").fill("zzz");
  await expect(page.getByText("None match.")).toBeVisible();
});

test("signs a change order for the company after the client approves, then removes the signature", async () => {
  await page.goto(`${job}/change-orders/new`);
  await page.locator("[name=title]").fill("Builder signs this one");
  await page.getByRole("button", { name: "Create change order" }).click();
  await expect(page).toHaveURL(/\/change-orders\/c[a-z0-9]+/);
  const coUrl = page.url();
  await page.getByRole("button", { name: "+ New item" }).click();
  await page.getByLabel("New item").fill("Extra outlet");
  await page.getByLabel("Amount").fill("150");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("row", { name: /Extra outlet/ })).toBeVisible();
  await page.getByRole("link", { name: "Review and send →" }).click();
  // Before the client approves: the company's line waits.
  await page.getByRole("button", { name: "Send for approval" }).click();
  await page.goto(`${coUrl}/print`);
  await expect(page.getByText("Signs after the client")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Sign for / })).toHaveCount(0);
  // The client said yes on paper; now the builder signs.
  await page.goto(coUrl);
  await page.getByRole("button", { name: "Record approval" }).click();
  await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();
  await page.goto(`${coUrl}/print`);
  await page.getByRole("button", { name: /^Sign for / }).click();
  await page.getByLabel(/Type your name to sign/).fill("Flow Builder");
  await page.getByRole("button", { name: "Sign", exact: true }).click();
  await expect(page.getByText(/✓ Signed /)).toBeVisible();
  await expect(page.getByText("Flow Builder").first()).toBeVisible();
  // Taken off again.
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove signature" }).click();
  await expect(page.getByText(/✓ Signed /)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Sign for / })).toBeVisible();
  // Voided, so it doesn't count toward the contract.
  await page.goto(coUrl);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Void…" }).click();
  await expect(page.getByText("Void", { exact: true }).first()).toBeVisible();
});

test("invoices the client", async () => {
  await page.goto(`${job}/invoices/new`);
  await page.locator("[name=title]").fill("Deposit");
  await page.locator("[name=itemDescription]").first().fill("Contract deposit");
  await page.locator("[name=itemQuantity]").first().fill("1");
  await page.locator("[name=itemUnitPrice]").first().fill("5000");
  await page.getByRole("button", { name: "Create invoice" }).click();
  await expect(page).toHaveURL(/\/invoices\/c[a-z0-9]+/);
  await expect(page.getByText("$5,000.00").first()).toBeVisible();

  // Add a line and change it, right on the invoice.
  await page.getByRole("link", { name: "+ Add a line" }).click();
  await page.getByLabel("Description").fill("Extra trim");
  await page.getByLabel("Unit price").fill("200");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("cell", { name: "$5,200.00" })).toBeVisible();
  await page.getByRole("row", { name: /Extra trim/ }).getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Unit price").fill("300");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("cell", { name: "$5,300.00" })).toBeVisible();

  // Details edit in place.
  await page.getByRole("link", { name: "Edit" }).last().click();
  await expect(page.getByLabel("Title")).toHaveValue("Deposit");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Change the details")).toHaveCount(0);

  // It's on the Invoices list in the menu, and the find box narrows to it.
  await page.goto("/invoices");
  await page.getByLabel("Search").fill("deposit");
  await expect(page.getByRole("link", { name: "Deposit" }).first()).toBeVisible();
  await page.getByLabel("Search").fill("zz nothing like this");
  await expect(page.getByText("None match.")).toBeVisible();

  // Opening one from the list (even by its job) lands on the invoice, and its back link returns to the list.
  await page.goto("/invoices?status=DRAFT");
  await page.locator("tr", { hasText: "Deposit" }).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/invoices\/c[a-z0-9]+$/);
  await expect(page.getByRole("link", { name: /invoices$/ }).filter({ hasText: "#" })).toBeVisible();
  await page.getByRole("link", { name: "← All invoices" }).click();
  await expect(page).toHaveURL(/\/invoices\?status=DRAFT$/);

  // A second draft, so Next has somewhere to go: the list's first invoice says "1 of 2", Next opens the second.
  await page.goto(`${job}/invoices/new`);
  await page.locator("[name=title]").fill("Second draw");
  await page.locator("[name=itemDescription]").first().fill("Framing");
  await page.locator("[name=itemQuantity]").first().fill("1");
  await page.locator("[name=itemUnitPrice]").first().fill("1000");
  await page.getByRole("button", { name: "Create invoice" }).click();
  await expect(page).toHaveURL(/\/invoices\/c[a-z0-9]+$/);
  await page.goto("/invoices?status=DRAFT");
  const rows = await page.locator("#invoice-list [data-href]").count();
  await page.locator("#invoice-list [data-href]").first().getByRole("link").last().click();
  await expect(page.getByText(`1 of ${rows}`)).toBeVisible();
  await page.getByRole("link", { name: "Next →" }).click();
  await expect(page.getByText(`2 of ${rows}`)).toBeVisible();
});

test("picks how change orders go on invoices, and the change order defaults keep it", async () => {
  await page.goto("/settings/invoices");
  await expect(page.getByText("One line per cost code")).toBeVisible();
  await page.getByLabel(/One line per item/).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/saved=1/);
  await expect(page.getByLabel(/One line per item/)).toBeChecked();
  // Saving Settings → Change orders doesn't undo it.
  await page.goto("/settings/change-orders");
  await page.getByRole("button", { name: /^Save/ }).first().click();
  await expect(page).toHaveURL(/saved=1/);
  await page.goto("/settings/invoices");
  await expect(page.getByLabel(/One line per item/)).toBeChecked();
  // Back to the usual.
  await page.getByLabel(/One line per cost code/).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByLabel(/One line per cost code/)).toBeChecked();
});

test("adds to inventory, counts it, and removes it", async () => {
  await page.goto("/inventory");
  await page.getByRole("link", { name: "+ Add to inventory" }).click();
  await page.getByLabel("Item").fill("Flow test studs");
  await page.getByLabel("How many").fill("10");
  await page.getByLabel("Unit").fill("ea");
  await page.getByLabel("Cost each").fill("5");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const row = page.locator("tbody", { hasText: "Flow test studs" });
  await expect(row).toContainText("$50.00");
  await row.getByRole("link", { name: "Count" }).click();
  await page.getByLabel("Count of Flow test studs").fill("8");
  await page.getByRole("button", { name: "Set count" }).click();
  await expect(page.locator("tbody", { hasText: "Flow test studs" })).toContainText("$40.00");
  await page.locator("tbody", { hasText: "Flow test studs" }).getByRole("link", { name: "Flow test studs" }).click();
  await expect(page.getByText("Counted −2")).toBeVisible();
  await page.locator("tbody", { hasText: "Flow test studs" }).getByRole("link", { name: "Count" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove from inventory…" }).click();
  await expect(page.getByText("Flow test studs")).toHaveCount(0);
});

test("enters a sub's bill, approves it, pays it, and deletes it", async () => {
  await page.goto(`${job}/purchasing/bills/new`);
  await page.locator("[name=vendor]").fill("Flow Framing");
  await page.getByLabel("For", { exact: true }).fill("Wall framing");
  await page.getByLabel("Amount").fill("1200");
  await page.getByRole("button", { name: "Save bill" }).click();
  await expect(page).toHaveURL(/\/bills\/c[a-z0-9]+$/);
  await expect(page.getByRole("heading", { name: /Bill from Flow Framing/ })).toBeVisible();
  // Edit opens the form in place; Cancel closes it.
  await page.getByRole("link", { name: "Edit" }).first().click();
  await expect(page.getByText("Change this bill")).toBeVisible();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page.getByText("Change this bill")).toHaveCount(0);
  await page.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("link", { name: "Mark paid…" }).click();
  await page.getByLabel("Check # / reference").fill("5150");
  await page.getByRole("button", { name: "Mark paid", exact: true }).click();
  await expect(page.getByText("Check · 5150")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Un-approve…" }).click();
  await expect(page.getByRole("button", { name: "Approve" })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete bill…" }).click();
  await expect(page).toHaveURL(/\/purchasing$/);
});

test("opens the Catalog and Settings homes, and a page in each", async () => {
  await page.goto("/catalog");
  await expect(page.getByRole("heading", { name: "Catalog", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Item List.*\d+ items?/ })).toBeVisible();
  await page.getByRole("link", { name: /Item List/ }).click();
  await expect(page.getByRole("heading", { name: "Item List", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "← Catalog" }).click();
  await expect(page).toHaveURL(/\/catalog$/);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.getByRole("link", { name: /Lead sources/ }).click();
  await expect(page.getByRole("link", { name: "← Settings" })).toBeVisible();
});

test("makes an estimate template, sets its notes, duplicates it and deletes both", async () => {
  await page.goto("/catalog/estimate-templates");
  await page.getByRole("link", { name: "New template" }).click();
  await page.getByLabel("Template name").fill("Flow test estimate");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { name: "Flow test estimate" })).toBeVisible();
  await expect(page.getByRole("link", { name: "← Estimate templates" })).toBeVisible();
  await page.locator("section", { hasText: "Copied into each new estimate" }).getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Introduction").fill("Flow test note");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Flow test note")).toBeVisible();
  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(page.getByRole("heading", { name: "Flow test estimate (copy)" })).toBeVisible();
  for (const name of ["Flow test estimate (copy)", "Flow test estimate"]) {
    await page.goto("/catalog/estimate-templates");
    await page.getByRole("link", { name, exact: true }).click();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete template…" }).click();
    await expect(page).toHaveURL(/\/catalog\/estimate-templates$/);
  }
  await expect(page.getByText("Flow test estimate")).toHaveCount(0);
});

test("makes a schedule template with two tasks, renames it and deletes it", async () => {
  await page.goto("/catalog/schedule-templates");
  await page.getByRole("link", { name: "New template" }).click();
  await page.getByLabel("Template name").fill("Flow test schedule");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { name: "Flow test schedule" })).toBeVisible();
  await expect(page.getByRole("link", { name: "← Schedule templates" })).toBeVisible();
  await page.getByRole("button", { name: "Add a task" }).click();
  await page.getByLabel("Task name").last().fill("Flow permits");
  await page.getByRole("button", { name: "Add a task" }).click();
  await page.getByLabel("Task name").last().fill("Flow site prep");
  await expect(page.getByText("Not saved yet")).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Not saved yet")).toHaveCount(0);
  await expect(page.getByText("2 tasks")).toBeVisible();
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page.getByLabel("Template name").fill("Flow test schedule 2");
  await page.locator("form", { has: page.getByLabel("Template name") }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Flow test schedule 2" })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete template…" }).click();
  await expect(page).toHaveURL(/\/catalog\/schedule-templates$/);
  await expect(page.getByText("Flow test schedule")).toHaveCount(0);
});

test("makes a takeoff template with a takeoff and an item, then deletes it", async () => {
  await page.goto("/catalog/takeoff-templates");
  await page.getByRole("link", { name: "New template" }).click();
  await page.getByLabel("Name").fill("Flow test template");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { name: "Flow test template" })).toBeVisible();
  await expect(page.getByRole("link", { name: "← Takeoff templates" })).toBeVisible();
  // Empty: the Add takeoff box is open to start.
  await expect(page.getByText("Add a takeoff")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Flow slab");
  await page.getByRole("button", { name: "Add takeoff" }).first().click();
  await expect(page.getByText("Flow slab", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "+ Add an item" }).click();
  await expect(page.getByText("Add an item", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page.getByText("Add an item", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page.getByLabel("Description").fill("Made by the flow test");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Made by the flow test")).toBeVisible();
  // A second takeoff, moved above the first (Alt + ↑ on its handle): jobs get them in this order.
  await page.getByRole("link", { name: "Add takeoff" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Flow walls");
  await page.getByRole("button", { name: "Add takeoff" }).first().click();
  await expect(page.getByText("Flow walls", { exact: true })).toBeVisible();
  await expect(page.locator("[id^=condition-]").first()).toContainText("Flow slab");
  await page.getByRole("button", { name: /^Move Flow walls/ }).press("Alt+ArrowUp");
  await expect(page.locator("[id^=condition-]").first()).toContainText("Flow walls");
  await expect(async () => {
    await page.reload();
    await expect(page.locator("[id^=condition-]").first()).toContainText("Flow walls", { timeout: 1000 });
  }).toPass();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete template…" }).click();
  await expect(page).toHaveURL(/\/catalog\/takeoff-templates$/);
  await expect(page.getByText("Flow test template")).toHaveCount(0);
});

test("adds a span table, switches it to code spans, and deletes it", async () => {
  await page.goto("/catalog/span-tables");
  await page.getByRole("link", { name: "Add span table" }).click();
  await expect(page.getByText("Add a span table")).toBeVisible();
  await page.getByLabel("Name").fill("Flow test joists");
  await page.getByRole("button", { name: "Add table" }).click();
  await expect(page.getByText("Add a span table")).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Flow test joists/ })).toContainText("2x8");
  await page.getByRole("link", { name: "Edit Flow test joists" }).click();
  await page.getByRole("button", { name: "Code spans" }).click();
  await expect(page.getByRole("columnheader", { name: "Longest span" })).toBeVisible();
  await page.getByRole("button", { name: "Save table" }).click();
  await expect(page.getByRole("row", { name: /Flow test joists/ })).toContainText("Code spans");
  await page.getByRole("link", { name: "Edit Flow test joists" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete table…" }).click();
  await expect(page.getByText("Flow test joists")).toHaveCount(0);
});

test("adds, finds, edits and deletes a member size", async () => {
  await page.goto("/catalog/member-sizes");
  await page.getByRole("link", { name: "Add size" }).click();
  await expect(page.getByText("Add a member size")).toBeVisible();
  await page.getByLabel("Name").fill("Flow test 2x14");
  await page.getByLabel("Kind").selectOption({ label: "Dimensional lumber" });
  await page.getByRole("button", { name: "Add size" }).click();
  await expect(page.getByText("Add a member size")).toHaveCount(0);
  const find = page.getByPlaceholder("Find a size…");
  await find.fill("flow test 2x14");
  await expect(page.getByText("1 match")).toBeVisible();
  await find.fill("nothing like this zzq");
  await expect(page.getByText("None match.")).toBeVisible();
  await find.fill("");
  await page.getByRole("link", { name: "Edit Flow test 2x14" }).click();
  await expect(page.getByRole("button", { name: "Save size" })).toBeVisible();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Save size" })).toHaveCount(0);
  await page.getByRole("link", { name: "Edit Flow test 2x14" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete size…" }).click();
  await expect(page.getByText("Flow test 2x14")).toHaveCount(0);
});

test("adds, finds, edits and removes an item on the Item List", async () => {
  await page.goto("/catalog/items");
  // Items the program adds: one line until Set up…
  await page.getByRole("link", { name: "Set up…" }).click();
  await expect(page.getByLabel("Category for Windows")).toBeVisible();
  await page.getByRole("link", { name: "Done" }).click();
  await expect(page.getByLabel("Category for Windows")).toHaveCount(0);

  await page.getByRole("link", { name: "Add item" }).click();
  await expect(page.getByText("Add an item")).toBeVisible();
  const box = page.locator("form", { hasText: "Add an item" });
  await box.getByLabel("Name").fill("Flow test board");
  await box.getByLabel("Category", { exact: true }).fill("Flow test stuff");
  await box.getByLabel("Unit cost").fill("12.5");
  await box.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByText("Add an item")).toHaveCount(0);

  const find = page.getByPlaceholder("Find an item, SKU or vendor…");
  await find.fill("flow test board");
  await expect(page.getByText("1 match")).toBeVisible();
  await find.fill("nothing like this zzq");
  await expect(page.getByText("None match.")).toBeVisible();
  await find.fill("");

  await page.getByRole("link", { name: "Edit Flow test board" }).click();
  await expect(page.getByRole("button", { name: "Save item" })).toBeVisible();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Save item" })).toHaveCount(0);

  await page.getByRole("link", { name: "Rename or merge…" }).last().click();
  await expect(page.getByLabel("Rename or merge into")).toBeVisible();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page.getByLabel("Rename or merge into")).toHaveCount(0);

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete Flow test board" }).click();
  await expect(page.getByText("Flow test board")).toHaveCount(0);
});

test("opens every report", async () => {
  for (const [path, tab] of [
    ["/reports", "Job profit"],
    ["/reports/wip", "WIP (over / under billing)"],
    ["/reports/cash-flow", "Cash flow"],
    ["/reports/aging", "What clients owe"],
    ["/reports/sales", "Sales and win rate"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
    await expect(page.getByRole("link", { name: tab })).toBeVisible();
    await expect(page.getByRole("button", { name: "Print / PDF" })).toBeVisible();
  }
  await page.goto("/reports");
  await page.getByLabel("Search").fill("zz nothing like this");
  await expect(page.getByText("None match.")).toBeVisible();
});

test("opens the Bills list", async () => {
  await page.goto("/bills");
  await expect(page.getByRole("heading", { name: "Bills" })).toBeVisible();
  await expect(page.getByRole("link", { name: /To pay/ })).toBeVisible();
});

test("enters a bill against the job", async () => {
  await page.goto(`${job}/budget`);
  // + New → Expense / receipt opens a side panel; saving closes it and the cost is on the budget.
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("button", { name: "Expense / receipt" }).click();
  const panel = page.getByRole("complementary", { name: "Details" });
  await panel.locator("[name=vendor]").fill("Flow Lumber Co");
  await panel.locator("[name=amount]").fill("750");
  await panel.locator("[name=description]").fill("Framing nails");
  await panel.getByRole("button", { name: "Add expense" }).click();
  await expect(panel).toHaveCount(0);
  // Every number opens what makes it up: Spent lists the expense, linked to it.
  await page.getByRole("button", { name: /^Spent/ }).click();
  await page.getByRole("complementary", { name: "Details" }).getByRole("button", { name: "Not sorted" }).click();
  await expect(page.getByRole("complementary", { name: "Details" }).getByRole("link", { name: "Flow Lumber Co" })).toBeVisible();
  await page.getByRole("complementary", { name: "Details" }).getByRole("button", { name: "Close" }).click();
  await page.getByText("All expenses").click();
  await expect(page.getByText("$750.00").first()).toBeVisible();
});

test("logs a warranty request, sends someone, and closes it", async () => {
  await page.goto(`${job}/warranty`);
  await page.getByRole("link", { name: "Add a request" }).click();
  await page.getByLabel("What needs fixing?").fill("Door sticks");
  await page.getByLabel("Where in the house?").fill("Back door");
  await page.getByRole("button", { name: "Add request" }).click();
  await expect(page).toHaveURL(/\/warranty\/c[a-z0-9]+$/);
  // Who's fixing it: Edit opens the rows as boxes, Save closes them again.
  await page.locator("section").filter({ hasText: "Who's fixing it" }).getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Someone on your team").selectOption({ label: "Flo Tester" });
  await page.getByLabel("Day", { exact: true }).fill("2026-11-02");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Scheduled", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Mon, Nov 2")).toBeVisible();
  await page.getByRole("link", { name: "Mark done…" }).click();
  await page.getByLabel("What was done").fill("Planed the door and adjusted the hinges.");
  await page.getByRole("button", { name: "Mark done", exact: true }).click();
  await expect(page.getByText("Planed the door and adjusted the hinges.")).toBeVisible();
  await page.goto("/warranty?show=done");
  await expect(page.getByRole("link", { name: "Door sticks" })).toBeVisible();
});

test("sets up doors in the Catalog: less detail, and a part for the odd door", async () => {
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Catalog", exact: true }).first().click();
  await expect(page).toHaveURL(/\/catalog$/);
  await page.getByRole("link", { name: /^Doors/ }).click();
  await expect(page.getByText("A usual door is named 2868 Int Prehung Hollow 2x4 Jamb")).toBeVisible();
  // Don't track the core.
  // A long list of choices shows its first few until "+N more".
  await expect(page.getByRole("button", { name: "Take Attic Access off Type" })).toHaveCount(0);
  await page.getByRole("button", { name: /^\+\d+ more$/ }).click();
  await expect(page.getByRole("button", { name: "Take Attic Access off Type" })).toBeVisible();
  await page.getByLabel("Ask for Core").uncheck();
  // A Material part: Wood as the usual, in the name only when it isn't.
  await page.getByRole("button", { name: "+ Add a part of your own…" }).click();
  await page.getByPlaceholder("Material").fill("Material");
  await page.getByRole("button", { name: "Add part" }).click();
  await page.getByLabel("Add a material choice").fill("Wood");
  await page.getByLabel("Add a material choice").press("Enter");
  await page.getByLabel("Add a material choice").fill("Metal");
  await page.getByLabel("Add a material choice").press("Enter");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("A usual door is named 2868 Int Prehung 2x4 Jamb")).toBeVisible();
  await expect(page.getByRole("button", { name: "Take Metal off Material" })).toBeVisible();
});

test("schedules a task, opens Delay this job and Templates from the toolbar, then deletes the schedule", async () => {
  await page.goto(`${job}/schedule`);
  // No schedule yet: starting from a template is right there.
  await expect(page.getByText("Start from a template", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Add task" }).click();
  await page.locator("[name=name]").fill("Flow pour footings");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.locator(":text(\"Flow pour footings\"):visible").first()).toBeVisible();
  await expect(page.getByText("Schedule ends", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Delay this job…" }).click();
  await expect(page.getByRole("button", { name: "Delay the job" })).toBeVisible();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Delay the job" })).toHaveCount(0);
  await page.locator("summary", { hasText: "Templates" }).click();
  await expect(page.getByRole("button", { name: "Save as template" })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete schedule…" }).click();
  await expect(page.getByText("No schedule yet.", { exact: false })).toBeVisible();
});

test("turns the job's schedule off and back on", async () => {
  await page.goto(`${job}/schedule`);
  await page.getByRole("button", { name: "Turn off the schedule for this job" }).click();
  await expect(page.getByText("The schedule is off for this job")).toBeVisible();
  await page.goto(job);
  await expect(page.getByText("Upcoming tasks")).toHaveCount(0);
  await page.goto(`${job}/schedule`);
  await page.getByRole("button", { name: "Turn on the schedule" }).click();
  await expect(page.getByText("Start from a template", { exact: true })).toBeVisible();
});

test("adds a sub from a schedule task without leaving, and drops their W-9 on their page", async () => {
  await page.goto(`${job}/schedule?add=1`);
  await page.locator("[name=name]").fill("Frame the house");
  await page.locator("select[name=vendorId]").selectOption("__new__");
  const dialog = page.getByRole("dialog", { name: "New sub or vendor" });
  await dialog.getByPlaceholder("Smith Framing").fill("Flow Framing");
  await dialog.getByRole("button", { name: "Save and pick" }).click();
  await expect(dialog).toBeHidden();
  // Picked, what was typed still there, and the paperwork they owe (your usual set) under it.
  await expect(page.locator("select[name=vendorId] option:checked")).toHaveText("Flow Framing");
  await expect(page.locator("[name=name]")).toHaveValue("Frame the house");
  await expect(page.getByText("W-9 missing · General liability missing · Workers' comp missing")).toBeVisible();
  // Their page: the W-9 goes on its line.
  await page.goto("/vendors");
  await page.getByRole("link", { name: "Flow Framing" }).first().click();
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
  await page.getByLabel("Add a file to W-9").setInputFiles({ name: "w9.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(page.locator("li").filter({ hasText: /^W-9/ }).getByText("On file")).toBeVisible();
  // A policy typed in, on the same certificate: carrier, policy #, expiry.
  const gl = page.locator("li").filter({ hasText: /^General liability/ });
  await gl.getByRole("button", { name: "Add the policy" }).click();
  await gl.getByLabel("Carrier").fill("Texas Mutual");
  await gl.getByLabel("Policy number").fill("GL-1001");
  await gl.getByLabel("General liability expires").fill("2030-06-30");
  await gl.getByLabel("Or a file already on this vendor").selectOption({ label: "w9.pdf" });
  await gl.getByRole("button", { name: "Save" }).click();
  await expect(gl.getByText("Valid until Jun 30, 2030")).toBeVisible();
  // A sub you don't need it from: one click.
  const wc = page.locator("li").filter({ hasText: /^Workers' comp/ });
  await wc.getByLabel("Need it").uncheck();
  await expect(wc.getByText("Not needed")).toBeVisible();
  // Their info, edited right here.
  await page.getByRole("button", { name: "Edit" }).click();
  await page.locator("input[name=address]").fill("12 Mill Road");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("12 Mill Road")).toBeVisible();
  await expect(page).toHaveURL(/\/vendors\/c[a-z0-9]+$/);
});

test("opens a teammate from Directory → Team and edits them right there", async () => {
  await page.goto("/directory");
  await page.getByRole("navigation", { name: "Directory" }).getByRole("link", { name: "Team" }).click();
  await page.locator("main").getByRole("link", { name: "Flo Tester" }).click();
  await expect(page).toHaveURL(/\/team\/c[a-z0-9]+$/);
  await page.getByRole("button", { name: "Edit" }).click();
  await page.locator("input[name=title]").fill("Owner");
  await page.locator("input[name=payRate]").fill("45");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("$45.00 / hr")).toBeVisible();
  await expect(page).toHaveURL(/\/team\/c[a-z0-9]+$/);
  await page.getByRole("link", { name: "← Team" }).click();
  await expect(page.getByText("Owner").first()).toBeVisible();
});

test("the Terms of Service are the final ones, linked from the menu", async () => {
  await page.goto("/dashboard");
  const terms = page.getByRole("link", { name: "Terms", exact: true }).first();
  await expect(terms).toHaveAttribute("href", "/terms");
  await page.goto("/terms");
  await expect(page.getByRole("heading", { name: "Terms of Service" })).toBeVisible();
  await expect(page.getByText("1.1 Acceptance.")).toBeVisible();
  await expect(page.getByText("Draft — to be reviewed")).toHaveCount(0);
  await page.goto("/dashboard");
});

test("someone who hasn't accepted the current Terms is asked to first, then goes on", async () => {
  await systemDb.user.updateMany({ where: { email: FLOW_EMAIL, loginUserId: null }, data: { termsVersion: null, termsAcceptedAt: null } });
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/accept-terms/);
  await page.locator("[name=terms]").check();
  await page.getByRole("button", { name: "Accept and continue" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  const row = await systemDb.user.findFirst({ where: { email: FLOW_EMAIL }, select: { termsVersion: true, termsAcceptedAt: true } });
  expect(row?.termsVersion).toBeTruthy();
  expect(row?.termsAcceptedAt).toBeTruthy();
});

test("reports a problem", async () => {
  await page.getByRole("button", { name: /Report a problem/ }).click();
  await page.getByLabel("What happened").fill("Workflow test — please ignore.");
  await page.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Thank you. Your report has been sent.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).last().click();
});

test("asks AI a question from the round button and gets steps from the manual", async () => {
  test.skip(!process.env.ANTHROPIC_API_KEY, "Ask needs ANTHROPIC_API_KEY (it calls the AI service, about a tenth of a cent).");
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  const ai = page.getByRole("dialog", { name: "Ask AI" });
  const box = ai.getByLabel("Ask a question");
  await box.fill("How do I send a change order to the client?");
  await box.press("Enter");
  await expect(ai.getByText("From the help manual:")).toBeVisible({ timeout: 60_000 });
  await expect(ai.getByRole("button", { name: /change order/i }).last()).toBeVisible();
  if (process.env.FLOWS_SHOT) await page.screenshot({ path: process.env.FLOWS_SHOT });
  await page.getByRole("button", { name: "Close Ask AI" }).click();
  await expect(ai).toHaveCount(0);
  // Help's search box hands a question to the same window.
  await page.getByRole("button", { name: "Help" }).click();
  const help = page.getByRole("dialog", { name: "Help" });
  await help.getByLabel("Search help or ask a question").fill("How do I add paint to a wall takeoff?");
  await help.getByLabel("Search help or ask a question").press("Enter");
  await expect(ai.getByText("How do I add paint to a wall takeoff?")).toBeVisible();
  await expect(ai.getByText("From the help manual:")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Close Ask AI" }).click();
});

test("drafts a change order intro, uses it, and turns Writing help off for change orders", async () => {
  test.skip(!process.env.ANTHROPIC_API_KEY, "Writing help needs ANTHROPIC_API_KEY (it calls the AI service, about a cent).");
  await page.goto(`${job}/change-orders/new`);
  await page.locator("[name=title]").fill("Add a pot filler");
  await page.getByRole("button", { name: "Create change order" }).click();
  await expect(page).toHaveURL(/\/change-orders\/c[a-z0-9]+/);
  const co = page.url();
  await page.getByRole("button", { name: "+ New item" }).click();
  await page.getByLabel("New item").fill("Pot filler faucet over the range, chrome");
  await page.getByLabel("Amount").fill("650");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("row", { name: /Pot filler faucet/ })).toBeVisible();
  // Empty intro: Draft writes one from the change order; Use this puts it in the box, still yours to edit.
  await page.getByRole("button", { name: "+ Add intro text" }).click();
  await page.getByRole("button", { name: "Draft", exact: true }).click();
  await expect(page.getByRole("button", { name: "Use this" })).toBeVisible({ timeout: 90_000 });
  if (process.env.FLOWS_SHOT_DRAFT) await page.locator("#co-intro").locator("..").screenshot({ path: process.env.FLOWS_SHOT_DRAFT });
  await page.getByRole("button", { name: "Use this" }).click();
  await expect(page.locator("#co-intro")).not.toHaveValue("");
  await expect(page.locator("#co-intro")).toHaveValue(/pot filler/i);
  // With text in the box, the button offers to tidy it instead.
  await expect(page.getByRole("button", { name: "Make this clearer" })).toBeVisible();
  // Settings → Company: switched off, the button is gone; typing still works.
  await page.goto("/settings/company");
  const sw = page.getByRole("switch", { name: "Change orders" });
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await page.waitForLoadState("networkidle");
  await page.goto(co);
  await page.getByRole("button", { name: "+ Add intro text" }).click();
  await expect(page.locator("#co-intro")).toBeVisible();
  await expect(page.getByRole("button", { name: "Draft", exact: true })).toHaveCount(0);
  await page.goto("/settings/company");
  await page.getByRole("switch", { name: "Change orders" }).click();
  await expect(page.getByRole("switch", { name: "Change orders" })).toHaveAttribute("aria-checked", "true");
  await page.waitForLoadState("networkidle");
});

test("starts a spec home and sets its listing right on the Spec sale tab", async () => {
  await page.goto("/projects/new?kind=spec");
  await page.locator("[name=name]").fill("Lot 7 Spec");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/c[a-z0-9]+/);
  const spec = new URL(page.url()).pathname.replace(/\/estimate$/, "");
  await page.goto(`${spec}/spec`);
  const listing = page.locator("#listing");
  await listing.getByRole("link", { name: "Edit" }).click();
  await listing.locator("[name=listPrice]").fill("389900");
  await listing.getByRole("button", { name: "Save" }).click();
  await expect(listing.getByText("$389,900")).toBeVisible();
  await expect(listing.locator("[name=listPrice]")).toHaveCount(0);
  await page.locator("#carrying").getByRole("link", { name: "+ Add a carrying cost" }).click();
  await page.locator("#new-carrying [name=name]").fill("Utilities");
  await page.locator("#new-carrying [name=amount]").fill("140");
  await page.locator("#new-carrying").getByRole("button", { name: "Add" }).click();
  await expect(page.locator("#carrying").getByText("Utilities", { exact: true })).toBeVisible();
});

test("removes the sample job", async () => {
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Explore the sample job" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove sample job" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("button", { name: "Add a sample job" })).toBeVisible();
});
