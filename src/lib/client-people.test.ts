import { test } from "node:test";
import assert from "node:assert/strict";
import { householdEmails, householdName, joinNames, peopleOf, signatureLines, signersOf, type ClientWithPeople } from "./client-people";

const p = (id: string, firstName: string, lastName: string, more: Partial<NonNullable<ClientWithPeople["people"]>[number]> = {}) => ({
  id,
  firstName,
  lastName,
  email: null,
  phone: null,
  role: null,
  signs: true,
  userId: null,
  ...more,
});
const floyd: ClientWithPeople = { id: "c1", firstName: "Floyd", lastName: "Jordan", email: "Floyd@x.com", phone: null };

test("household name: one person, same last name, different, four or more, typed", () => {
  assert.equal(householdName(floyd), "Floyd Jordan");
  assert.equal(householdName({ ...floyd, people: [p("a", "Charlee", "Jordan")] }), "Floyd and Charlee Jordan");
  assert.equal(householdName({ ...floyd, people: [p("a", "Charlee", "Jordan"), p("b", "Mia", "Jordan")] }), "Floyd, Charlee and Mia Jordan");
  assert.equal(householdName({ ...floyd, people: [p("a", "Ted", "Geller")] }), "Floyd Jordan and Ted Geller");
  assert.equal(householdName({ ...floyd, people: [p("a", "Ted", "Geller"), p("b", "Monica", "Wells")] }), "Jordan, Geller and Wells");
  assert.equal(householdName({ ...floyd, people: [p("a", "Charlee", "Jordan"), p("b", "Ted", "Geller"), p("c", "Monica", "Geller")] }), "Floyd Jordan + 3 others");
  assert.equal(householdName({ ...floyd, name: " Jordan family ", people: [p("a", "Charlee", "Jordan")] }), "Jordan family");
  // Someone who doesn't sign (a lender) isn't part of the name.
  assert.equal(householdName({ ...floyd, people: [p("a", "Charlee", "Jordan"), p("b", "First", "Bank", { signs: false })] }), "Floyd and Charlee Jordan");
});

test("people in order, main contact first; signers default to the main contact", () => {
  const c = { ...floyd, signs: false, people: [p("b", "Ted", "Geller", { sort: 2, signs: false }), p("a", "Charlee", "Jordan", { sort: 1, signs: false })] };
  assert.deepEqual(peopleOf(c).map((x) => x.firstName), ["Floyd", "Charlee", "Ted"]);
  assert.deepEqual(signersOf(c).map((x) => x.firstName), ["Floyd"]);
  assert.deepEqual(signersOf({ ...c, people: [p("a", "Charlee", "Jordan")] }).map((x) => x.firstName), ["Charlee"]);
});

test("everyone signs: done only when every signer has", () => {
  const c = { ...floyd, people: [p("a", "Charlee", "Jordan"), p("b", "Lender", "Bank", { signs: false })] };
  const one = signatureLines(c, [{ personId: null, typed: "Floyd Jordan", signedAt: new Date() }]);
  assert.equal(one.done, false);
  assert.deepEqual(one.waiting.map((x) => x.firstName), ["Charlee"]);
  assert.equal(one.lines.length, 2);
  const both = signatureLines(c, [
    { personId: null, typed: "Floyd Jordan", signedAt: new Date() },
    { personId: "a", typed: "Charlee Jordan", signedAt: new Date() },
  ]);
  assert.equal(both.done, true);
});

test("emails once each, names joined", () => {
  assert.deepEqual(householdEmails({ ...floyd, people: [p("a", "Charlee", "Jordan", { email: "floyd@x.com" }), p("b", "T", "G", { email: "t@g.com" })] }), ["floyd@x.com", "t@g.com"]);
  assert.equal(joinNames(["A"]), "A");
  assert.equal(joinNames(["A", "B", "C"]), "A, B and C");
});
