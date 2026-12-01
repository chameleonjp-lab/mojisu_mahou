import test from "node:test";
import assert from "node:assert/strict";
import { verifySeal } from "../supabase/functions/mojisu-contract/verify.mjs";
import { locales, strings, detect, fieldCounts } from "../js/i18n.js";
import { tutorialText } from "../js/tutorial-text.js";
import { helpText, helpKeys, helpFieldCount } from "../js/help-text.js";
import { meaning } from "../js/meanings.js";
test("server verifies the sealed sequence and rejects modified content", async () => {
  const ids = [2, 3, 4],
    alg = { name: "ECDSA", namedCurve: "P-256" };
  const pair = await crypto.subtle.generateKey(alg, true, ["sign", "verify"]);
  const data = new TextEncoder().encode(
    JSON.stringify(["mojisu_mahou", 1, ids]),
  );
  const b64 = (buf) => Buffer.from(buf).toString("base64");
  const input = {
    version: 1,
    key: b64(await crypto.subtle.exportKey("raw", pair.publicKey)),
    ids,
    signature: b64(
      await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        pair.privateKey,
        data,
      ),
    ),
  };
  assert.deepEqual(await verifySeal(input), input);
  for (const wrong of [[3, 2, 4], [0, 0], [], [99], [3, 8, 9, 10, 11, 2]])
    await assert.rejects(() => verifySeal({ ...input, ids: wrong }));
});
test("all fifteen locales have controls and phrase meanings", () => {
  assert.equal(locales.length, 15);
  for (const lang of locales) {
    assert(
      Object.values(strings(lang)).every(
        (v) => typeof v === "string" && v.length,
      ),
    );
    for (const key of ["choose","confirm","clock","contact","move","danger","cast"])
      assert.equal(tutorialText(lang)[key].split("|").filter(Boolean).length, 2);
    for (const [actual, expected] of fieldCounts(lang)) assert.equal(actual, expected, lang + " field count");
    assert.equal(helpFieldCount(lang), helpKeys.length, lang + " help field count");
    const help = helpText(lang);
    for (const key of helpKeys) assert(help[key] && !help[key].includes("|"), lang + " help " + key);
    if (lang !== "ja") for (let i = 0; i < 12; i++) assert(meaning(lang, i));
  }
  assert.equal(detect("zh-TW"), "zh-Hant");
  assert.equal(detect("nl-NL"), "ja");
});
