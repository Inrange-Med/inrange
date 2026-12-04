// Reads the values off a lab report (a PDF or a photo, from any lab) into our markers, with Claude. Live when
// ANTHROPIC_API_KEY is set as a function secret; without it the values are typed in. What comes back is a
// first draft: the salesperson checks every line against the report before a range report is made from it
// (routes/rangeReport.ts), so a misread never reaches a patient unchecked. The route loads this file only when a
// report is read: the SDK is not worth carrying on every other request's cold start (lib/storage.ts says why).
import Anthropic from "@anthropic-ai/sdk";
import { env } from "./env.ts";
import { cleanValues, MARKERS, type Value } from "./rangeReport.ts";


const base64 = (bytes: Uint8Array) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["values"],
  properties: {
    values: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["code", "name", "value", "unit", "low", "high"],
        properties: {
          code: { type: "string", enum: [...MARKERS.map((m) => m.code), "OTHER"] },
          name: { type: "string" }, value: { type: "number" }, unit: { type: "string" },
          low: { type: ["number", "null"] }, high: { type: ["number", "null"] },
        },
      },
    },
  },
};

const PROMPT = (sex: string) => `This is a patient's blood test report from a diagnostic lab in India. Copy out every test result that has a numeric value.

For each result give:
- code: the matching code from this list, or OTHER when none matches. Percentages and absolute counts are different tests: the white cell types (neutrophils, lymphocytes, eosinophils, monocytes, basophils) match only as percentages, so an absolute count is OTHER.
${MARKERS.map((m) => `  ${m.code}: ${m.name}${m.unit ? ` (${m.unit})` : ""}`).join("\n")}
- name: the test's name as the report prints it.
- value: the number exactly as printed. Never convert units, round or work a value out yourself.
- unit: the unit as printed, or an empty string.
- low and high: the limits of the reference range the report prints for this test${sex ? `, for a ${sex.toLowerCase()} patient where the report gives separate ranges` : ""}. "Below 200" is high 200 with low null; "above 40" is low 40 with high null. Use null where the report prints no range, or prints several bands (desirable, borderline, high) instead of one normal range.

Leave out anything you cannot read with confidence, results given in words (such as "negative" or "normal"), and anything that is not a test result. A missing line is safe, because a person adds it by hand. A wrong number is not.`;

/** The values on a report file. Throws a sentence the screen can show when it cannot be read. */
export async function readLabReport(bytes: Uint8Array, mime: string, sex: string | null): Promise<Value[]> {
  const client = new Anthropic({ apiKey: env.anthropicApiKey, timeout: 110_000, maxRetries: 1 });
  const data = base64(bytes);
  const file = mime === "application/pdf"
    ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data } }
    : { type: "image" as const, source: { type: "base64" as const, media_type: mime as "image/png" | "image/jpeg", data } };
  let response;
  try {
    response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      // a decline by the model's safety checks is re-run on Anthropic's default fallback inside the same call
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: [file, { type: "text", text: PROMPT(sex ?? "") }] }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) console.error("ANTHROPIC KEY REJECTED: set a new ANTHROPIC_API_KEY");
    else if (e instanceof Anthropic.RateLimitError) throw new Error("The reader is busy. Try again in a minute, or type the values in.");
    else console.error("lab read", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : (e as Error).message);
    throw new Error("The report could not be read. Type the values in.");
  }
  if (response.stop_reason !== "end_turn") {
    console.error("lab read stopped", response.stop_reason);
    throw new Error("The report could not be read in full. Type the values in.");
  }
  const text = response.content.find((b) => b.type === "text");
  const parsed = JSON.parse(text && text.type === "text" ? text.text : "{}") as { values?: Record<string, unknown>[] };
  return cleanValues((parsed.values ?? []).map((v) => ({ ...v, code: v.code === "OTHER" ? "" : v.code })));
}
