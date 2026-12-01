// Verification of the signed travel copy authenticates this write-once adventurer.
import { verifySeal } from "./verify.mjs";
const origin = "https://chameleonjp-lab.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};
Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST" || request.headers.get("origin") !== origin)
    return new Response(null, { status: 403, headers });
  try {
    const reader = request.body?.getReader();
    if (!reader) throw Error();
    const decoder = new TextDecoder();
    let body = "",
      size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 3000) {
        await reader.cancel();
        throw Error();
      }
      body += decoder.decode(value, { stream: true });
    }
    const proof = await verifySeal(JSON.parse(body + decoder.decode()));
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const result = await fetch(
      Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/mojisu_seal_v1",
      {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_proof: proof }),
        signal: AbortSignal.timeout(7000),
      },
    );
    if (!result.ok) return new Response(null, { status: 503, headers });
    return new Response(JSON.stringify(await result.json()), { headers });
  } catch {
    return new Response(null, { status: 400, headers });
  }
});
