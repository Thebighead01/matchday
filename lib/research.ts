// Research agent. Two calls:
//  1) Claude + web search builds a dossier on the match (team news, form, context), citing sources.
//  2) Claude (no tools, structured output) turns the dossier into bounded multipliers on each side's
//     attack/defence, which predict.ts applies to the model's expected goals.
// Splitting it keeps the numeric output strictly valid JSON and the reasoning auditable.
import Anthropic from "@anthropic-ai/sdk";
import { db, must } from "./db.ts";
import { env } from "./env.ts";
import { predictMany, type FixtureRow, type ResearchResult } from "./predict.ts";

const TRUSTED_HINT = `Prefer official club sites, the league's site, BBC Sport, Sky Sports, ESPN, The Athletic, Reuters, AP, L'Équipe, Marca, AS, Gazzetta dello Sport, Kicker, and established national outlets. Ignore auto-generated "prediction", "tips" and "predicted lineup" sites: they often contain invented players and wrong kickoff times. If sources disagree on a fact, say so rather than picking one.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "home_attack", "home_defence", "away_attack", "away_defence", "key_absences", "factors", "confidence", "lean"],
  properties: {
    summary: { type: "string", description: "3-5 sentence plain-English read of the match." },
    home_attack: { type: "number", description: "Multiplier on home team's scoring vs the model baseline. 1.0 = no change. Keep within 0.80-1.20." },
    home_defence: { type: "number", description: "Multiplier on goals the home team concedes. >1 = weaker defence than baseline. 0.80-1.20." },
    away_attack: { type: "number" },
    away_defence: { type: "number" },
    key_absences: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["team", "player", "status", "impact"],
        properties: {
          team: { type: "string", enum: ["home", "away"] },
          player: { type: "string" },
          status: { type: "string", description: "out / doubtful / suspended, with reason" },
          impact: { type: "string", enum: ["high", "medium", "low"] },
        },
      },
    },
    factors: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["factor", "favours", "detail"],
        properties: {
          factor: { type: "string" },
          favours: { type: "string", enum: ["home", "away", "neither"] },
          detail: { type: "string" },
        },
      },
    },
    confidence: { type: "string", enum: ["low", "medium", "high"], description: "How solid the evidence is (verified, consistent sources = high)." },
    lean: { type: "string", description: "One line: which way the evidence leans and how strongly. Not a betting instruction." },
  },
} as const;

async function context(f: FixtureRow) {
  const [pred] = await predictMany([f], true);
  const recent = async (team: number) => (must(await db().from("fixtures")
    .select("kickoff,home_id,away_id,home_goals,away_goals,home:teams!fixtures_home_id_fkey(name),away:teams!fixtures_away_id_fkey(name)")
    .or(`home_id.eq.${team},away_id.eq.${team}`).in("status", ["FT", "AET", "PEN"]).lt("kickoff", f.kickoff)
    .order("kickoff", { ascending: false }).limit(6), "recent") as any[])
    .map((r) => `${r.kickoff.slice(0, 10)} ${r.home.name} ${r.home_goals}-${r.away_goals} ${r.away.name}`);
  const h2h = (must(await db().from("fixtures")
    .select("kickoff,home_goals,away_goals,home:teams!fixtures_home_id_fkey(name),away:teams!fixtures_away_id_fkey(name)")
    .or(`and(home_id.eq.${f.home_id},away_id.eq.${f.away_id}),and(home_id.eq.${f.away_id},away_id.eq.${f.home_id})`)
    .in("status", ["FT", "AET", "PEN"]).order("kickoff", { ascending: false }).limit(5), "h2h") as any[])
    .map((r) => `${r.kickoff.slice(0, 10)} ${r.home.name} ${r.home_goals}-${r.away_goals} ${r.away.name}`);
  const inj = pred.injuries.map((i) => `${i.team_id === f.home_id ? f.home.name : f.away.name}: ${i.player} (${i.type}, ${i.reason})`);
  const p = (k: string, s: string) => pred.lines.find((l) => l.market === k && l.sel === s)!;
  return {
    pred,
    text: [
      `Match: ${f.home.name} (home) vs ${f.away.name} (away)`,
      `Competition: ${f.league.name} (${f.league.country})${f.round ? `, ${f.round}` : ""}`,
      `Kickoff (UTC): ${f.kickoff}${f.venue ? `, venue ${f.venue}` : ""}`,
      `Statistical model baseline: expected goals ${pred.baseLh.toFixed(2)} - ${pred.baseLa.toFixed(2)}; 1X2 ${(p("1X2", "1").model * 100).toFixed(0)}% / ${(p("1X2", "X").model * 100).toFixed(0)}% / ${(p("1X2", "2").model * 100).toFixed(0)}%. Rating confidence ${(pred.confidence * 100).toFixed(0)}%.`,
      `Recent results ${f.home.name}: ${(await recent(f.home_id)).join("; ") || "none stored"}`,
      `Recent results ${f.away.name}: ${(await recent(f.away_id)).join("; ") || "none stored"}`,
      `Head-to-head (stored): ${h2h.join("; ") || "none stored"}`,
      `Injury feed: ${inj.join("; ") || "none reported"}`,
    ].join("\n"),
  };
}

export async function runResearch(fixtureId: number, f: FixtureRow): Promise<ResearchResult & { searches: number }> {
  const client = new Anthropic({ apiKey: env.anthropicKey() });
  const model = env.researchModel();
  const ctx = await context(f);

  const system = `You are a football analyst preparing a pre-match dossier for a statistical betting model. The model already knows long-run team strength from results. Your job is to find what it CANNOT see: confirmed injuries and suspensions (and how important those players are), likely rotation (cup games, European fixtures midweek), manager changes, motivation (title race, relegation, dead rubber), travel, weather or pitch issues, and any genuinely recent shift in form. ${TRUSTED_HINT} Today is ${new Date().toISOString().slice(0, 10)}. Only report facts you found in sources dated in the last 10 days unless they are structural. Be concise and specific; name players and dates.`;

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: `${ctx.text}\n\nResearch this match and write the dossier. End with a short section "Net effect" estimating, in plain words, how each side's attack and defence should move relative to the model baseline.` }];
  const sources = new Map<string, string>();
  let dossier = "";
  let searches = 0;

  for (let turn = 0; turn < 6; turn++) {
    const res = await client.messages.create({
      model, max_tokens: 6000, system, messages,
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: env.researchMaxSearches() }],
    });
    for (const b of res.content) {
      if (b.type === "text") dossier += b.text;
      if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content as any[]) if (r.url) sources.set(r.url, r.title ?? r.url);
    }
    searches += (res.usage as any)?.server_tool_use?.web_search_requests ?? 0;
    if (res.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: res.content });
  }
  if (!dossier.trim()) throw new Error("Research returned no text");

  const structured = await client.messages.create({
    model, max_tokens: 3000,
    system: "Convert the analyst dossier into the JSON schema. Multipliers: 1.0 means no change from the statistical baseline. Only move a number when the dossier gives concrete evidence; a key striker out might be 0.90 attack, a first-choice keeper and centre-back both out might be 1.12 defence. Stay within 0.80-1.20. If evidence is thin or contradictory, stay near 1.0 and set confidence low.",
    messages: [{ role: "user", content: `Match: ${f.home.name} (home) vs ${f.away.name} (away)\n\n${ctx.text}\n\nDOSSIER:\n${dossier}` }],
    output_config: { format: { type: "json_schema", schema: SCHEMA as any } },
  });
  const text = structured.content.find((b) => b.type === "text") as Anthropic.TextBlock | undefined;
  if (!text) throw new Error("No structured output");
  const parsed = JSON.parse(text.text) as ResearchResult;
  const result: ResearchResult = { ...parsed, sources: [...sources].slice(0, 12).map(([url, title]) => ({ url, title })) };
  (result as any).dossier = dossier;

  must(await db().from("research").insert({ fixture_id: fixtureId, model, result, cost_searches: searches }), "save research");
  return { ...result, searches };
}
