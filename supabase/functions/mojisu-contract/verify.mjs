const lengths = [4, 5, 9, 10, 7, 5, 8, 9, 10, 13, 14, 13];
export async function verifySeal(input) {
  const { version, key, ids, signature } = input;
  if (
    version !== 1 ||
    typeof key !== "string" ||
    key.length !== 88 ||
    typeof signature !== "string" ||
    signature.length !== 88 ||
    !Array.isArray(ids) ||
    ids.length < 1 ||
    ids.length > 6 ||
    new Set(ids).size !== ids.length
  )
    throw Error("invalid");
  if (ids.some((i) => !Number.isInteger(i) || i < 0 || i >= lengths.length))
    throw Error("phrase");
  if (ids.reduce((s, i) => s + lengths[i], 0) > 60) throw Error("length");
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const pub = await crypto.subtle.importKey(
    "raw",
    bytes(key),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  if (
    !(await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pub,
      bytes(signature),
      new TextEncoder().encode(JSON.stringify(["mojisu_mahou", 1, ids])),
    ))
  )
    throw Error("signature");
  return { version, key, ids, signature };
}
