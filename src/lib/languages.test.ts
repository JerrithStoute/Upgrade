import { test } from "node:test";
import assert from "node:assert/strict";
import { langOf, looksEnglish, messageFor, parseTranslations, targetsFor } from "./languages";

test("languages: English unless picked", () => {
  assert.equal(langOf(null), "en");
  assert.equal(langOf("xx"), "en");
  assert.equal(langOf("es"), "es");
});

test("languages: only translate for readers in another language", () => {
  assert.deepEqual(targetsFor("en", [null, "en", null]), []);
  assert.deepEqual(targetsFor("en", [null, "es", "es"]), ["es"]);
  assert.deepEqual(targetsFor("es", [null, "es", "vi"]), ["en", "vi"]);
});

test("languages: each reader sees their own language, with the original kept", () => {
  const m = { body: "Llego a las 7", lang: "es", translations: JSON.stringify({ en: "I'll be there at 7" }) };
  assert.deepEqual(messageFor(m, null), { text: "I'll be there at 7", from: "Spanish", original: "Llego a las 7" });
  assert.deepEqual(messageFor(m, "es"), { text: "Llego a las 7", from: null, original: null });
  // No translation for that reader yet: the original.
  assert.equal(messageFor(m, "vi").text, "Llego a las 7");
  // Old messages (no language saved) stay as written.
  assert.equal(messageFor({ body: "Hi" }, "es").text, "Hi");
  assert.deepEqual(parseTranslations("{bad"), {});
  assert.deepEqual(parseTranslations(JSON.stringify({ es: "Hola", xx: "?", fr: "" })), { es: "Hola" });
});

test("looksEnglish: English skips the translator, anything else goes to it", () => {
  assert.equal(looksEnglish("need the guy out thurs for the windows, bring the long ladder"), true);
  assert.equal(looksEnglish("Framing inspection passed. Drywall starts Monday."), true);
  assert.equal(looksEnglish("ok 👍"), true);
  assert.equal(looksEnglish("Necesitamos los 2x6 para el jueves"), false);
  assert.equal(looksEnglish("¿Cuándo llega el camión?"), false);
  assert.equal(looksEnglish("Chúng tôi cần gỗ vào thứ Năm"), false);
});
