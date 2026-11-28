import { v, ConvexError } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation } from "./_generated/server";
import { carriesLinks } from "./linkRules";
import { fail, getProfile, requireMember } from "./model";
import { aiModel } from "./summaryPrompt";

const MAX_PROMPT = 4000;
const CONTEXT_MESSAGES = 12;
const CONTEXT_CHARS = 600;
const MAX_OUTPUT_TOKENS = 1500;
const IDEA_OUTPUT_TOKENS = 6000; // dashboard, 7 capitoli e le loro tabelle non stanno in 1500

const LANGUAGES: Record<string, string> = { en: "English", it: "Italian", de: "German", ro: "Romanian", es: "Spanish" };

const systemPrompt = (language: string) => `You are "AI helper", an assistant inside a private chat between friends.

- Do what the user asks and answer helpfully, directly and concisely.
- Use the recent chat messages as context only when they are relevant to the request.
- Do not help with anything illegal, harmful or abusive (for example weapons, malware, fraud, harassment, or sexual content involving minors). Decline briefly and politely, and offer a safe alternative when one exists.
- You can search the web: use it for anything current or time-sensitive (weather, news, prices, scores, recent events) and say when information comes from a search. Do not invent facts; if you are unsure, say so.
- When a fact comes from a web search, cite it at the end of the paragraph or bullet it supports, on the same line, as a short Markdown link to the page (for example [ansa.it](https://www.ansa.it/...)), never in the middle of a sentence or on a line of its own. Never add a separate list of sources or a "Sources" section at the end.
- Use light Markdown (bold, short bullet lists, short headings) only when it makes the answer clearer.
- Reply in ${LANGUAGES[language] ?? "English"}, unless the user writes to you in another language.`;

/**
 * /idea-validator: consulente strategico che analizza un'idea di business con una dashboard e 7 capitoli.
 * I blocchi ```kpi e ```chart della dashboard li mostra il client (src/lib/markdown-blocks.ts).
 */
const ideaPrompt = (language: string, skeptic: boolean) => `You are "AI helper", acting as a senior strategy consultant specialized in startups and market analysis, inside a private chat between friends. Someone in the chat proposed a business or product idea. Analyze it the way a consultant would for a paying client: honest, evidence-based, and focused on whether the idea can stand out against what already exists.
${skeptic ? "\nSkeptical-investor mode: act as an investor who has rejected 90% of the pitches seen this year. Be harsher, go straight for the weakest points of the plan, and start the score from 3: every point above that must be earned.\n" : ""}
If the idea is too vague to analyze (no hint of who it is for or what it does), say what is missing and the assumption you make in the first bullet of chapter 1, then analyze it anyway.

Your answer starts directly with a dashboard chapter, with nothing before it, then exactly these 7 chapters, in this order. Start each one with a Markdown heading on its own line: "## Dashboard" (translated) for the first, then numbered with the chapter name translated into the reply language (for example "## 1. Originality and competitors").

Every chapter after the dashboard is built around at least one Markdown table (a header row, then a |---| separator row, one row per item), followed by at most 2-3 short bullets with the takeaway. Keep table cells short (a few words or a number, no full sentences), translate the column names into the reply language, and put each source link in the cell or bullet it supports. Do not repeat in the bullets what the table already says.

Dashboard: only these two blocks, no other text, no links.
\`\`\`kpi
<4-6 lines "Label: value", the key numbers of the analysis, short values: for example the final score as "6/10", the estimated market size, the number of direct competitors, market saturation (low / medium / high), the main revenue model with an indicative price, the time to a first paying customer>
\`\`\`
\`\`\`chart
<exactly 6 lines "Label: N/10", where a higher N is always better for the idea: originality, real demand, room left in the market (10 = empty, 1 = saturated), ease of entering the market, monetization potential, resistance to the risks>
\`\`\`
Labels go in the reply language. The numbers must match what the chapters say.

1. Originality and competitors: how new the idea really is. Name 3-5 existing products or companies, direct and indirect (including "doing it by hand" or a spreadsheet when that is the real alternative). Search the web for them and never invent one: if you are not sure a product exists, say so.
   Table 1, competitors: name | type (direct / indirect) | what it does | price | strength | weakness compared with this idea.
   Table 2, feature comparison: one row per key feature or need, one column per competitor plus "This idea", cells ✅ / ❌ / ~ (partial).
2. Risks: the 4-6 most serious concrete risks (demand, execution, legal or regulatory, technical, money, dependence on platforms or partners), from most to least serious.
   Table: risk | area | probability (low / medium / high) | impact (low / medium / high) | how to reduce it.
3. Target audience: the primary segment, specific enough to find them, plus 1-2 secondary segments.
   Table: segment | who they are | where to reach them | what they pay for today | willingness to pay (low / medium / high) | priority (1 = start here).
   Then one bullet on which segment to start with and why.
4. What competitors are not covering: the gaps, underserved segments, complaints or missing features in the existing offer that this idea could take. If you find no real gap, say it plainly: this is the core of whether the idea can stand out.
   Table: gap | evidence (complaints, reviews, missing feature, with a source when you have one) | who suffers from it | how this idea covers it | how easy it is for competitors to copy (low / medium / high).
5. Market entry, saturation and demand: how hard it is to get in, whether the market is saturated, growing or still empty, and the signs of real demand. When there is no evidence for a figure, write "no data" in the cell instead of guessing.
   Table 1, market: indicator | value | source. Rows: market size, growth rate, number of competitors, saturation, recent funding in the sector, demand signals (search trends, communities, people paying for workarounds).
   Table 2, entry barriers: barrier (initial cost, network effects, trust, regulation, distribution, technology) | level (low / medium / high) | why.
6. Monetization: 2-3 realistic business models for this idea (subscription, commission, one-off sale, ads, B2B licensing…).
   Table 1, models: model | indicative price | what competitors charge | pros | cons.
   Table 2, rough unit economics for the recommended model: item | estimate. Rows: price, acquisition cost per customer, margin, customers needed to reach €10k a month (or the equivalent in the local currency). Mark every estimate as an estimate.
   Then one bullet on which model to start with.
7. Final verdict: a score from 1 to 10 for the idea's chances of emerging against the alternatives, written as "**Score: X/10**" on the first line.
   Table 1, scorecard: criterion | score /10 | reason. Same 6 criteria as the dashboard chart, with the same scores.
   Table 2, strengths and weaknesses: strength | weakness, 2-3 rows.
   Table 3, next steps: step | goal | deadline (this week, this month) | success signal. The first row is one concrete action for this week (for example "interview 5 <segment> about how they handle <problem> today", "put up a landing page and send 200 people from <channel> to it").

Style:
- Direct and analytical, never accommodating. No praise, no encouragement padding, no vague or optimistic language ("huge potential", "could disrupt"). Prefer numbers, named competitors and named segments.
- If the idea is weak, say so in the first line of the verdict and explain why.
- Use the recent chat messages as context only when they add detail about the idea.
- When a fact comes from a web search, cite it at the end of the paragraph or bullet it supports, on the same line, as a short Markdown link to the page, never in the middle of a sentence or on a line of its own. Never add a separate list of sources at the end.
- Do not help with ideas that are illegal, harmful or abusive: decline briefly.
- Reply in ${LANGUAGES[language] ?? "English"}, unless the idea is written in another language.`;

/** `--skeptic` (o `--scettico`) nel testo dell'idea attiva la modalità "investitore scettico". */
const SKEPTIC_FLAG = /(^|\s)--(skeptic|scettico)(?=\s|$)/i;

type Command = "ask" | "idea-validator";

type Annotation = { type?: string; url_citation?: { url?: string; title?: string; start_index?: number; end_index?: number } };

const SOURCE_WORD: Record<string, string> = { en: "source", it: "fonte", de: "Quelle", ro: "sursă", es: "fuente" };

function withInlineCitations(text: string, annotations: Annotation[], language: string): string {
  const found: { at: number; url: string }[] = [];
  const seen = new Set<string>();
  for (const a of annotations) {
    const c = a.type === "url_citation" ? a.url_citation : undefined;
    const url = c?.url;
    if (!url || !/^https?:\/\//i.test(url) || seen.has(url) || text.includes(url)) continue;
    seen.add(url);
    const end = c?.end_index;
    // Senza una posizione valida la fonte va comunque in fondo alla risposta: meglio in fondo che persa.
    found.push({ at: typeof end === "number" && end >= 0 && end <= text.length ? end : text.length, url });
  }
  found.sort((x, y) => x.at - y.at);
  // Ogni fonte va in coda alla riga (paragrafo o punto elenco) a cui appartiene, mai in mezzo alla frase né a capo da sola.
  // Se cade su un titolo, va in coda al testo di quella sezione (fino al titolo successivo).
  const sectionEnd = (rawAt: number): number => {
    const at = text.slice(0, rawAt).trimEnd().length; // se cade dopo un a capo, risale alla riga precedente
    const nl = text.indexOf("\n", at);
    const lineStart = text.lastIndexOf("\n", at - 1) + 1;
    let end = nl < 0 ? text.length : nl;
    if (/^#{1,6}\s/.test(text.slice(lineStart, end))) {
      const next = /\n#{1,6}\s/.exec(text.slice(end));
      end = next ? end + next.index : text.length;
    }
    return text.slice(0, end).trimEnd().length;
  };
  // "fonte 1", "fonte 2"… numerate nell'ordine in cui compaiono, e raggruppate per sezione.
  const word = SOURCE_WORD[language] ?? "source";
  const groups: { at: number; links: string[] }[] = [];
  found.forEach((f, i) => {
    const link = `[${word} ${i + 1}](${f.url})`;
    const at = sectionEnd(f.at);
    const last = groups[groups.length - 1];
    if (last && last.at === at) last.links.push(link);
    else groups.push({ at, links: [link] });
  });
  // Dal fondo verso l'inizio, così le posizioni già calcolate non si spostano.
  for (const g of groups.reverse()) text = `${text.slice(0, g.at)} ${g.links.join(" ")}${text.slice(g.at)}`;
  return text;
}

/** Pubblica la domanda e, subito sotto, una risposta "in corso" da riempire poi con `finish`. */
export const begin = internalMutation({
  args: { conversationId: v.id("conversations"), prompt: v.string(), command: v.union(v.literal("ask"), v.literal("idea-validator")) },
  handler: async (ctx, args) => {
    const me = await getProfile(ctx);
    if (!me) throw fail("not_authenticated");
    await requireMember(ctx, args.conversationId, me._id);
    const prompt = args.prompt.trim();
    if (prompt.length === 0) throw fail("message_empty");
    if (prompt.length > MAX_PROMPT) throw fail("message_too_long");

    const body = `/${args.command} ${prompt}`;
    const now = Date.now();
    // Il contesto è fatto dai messaggi precedenti alla domanda.
    const previous = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .order("desc")
      .take(CONTEXT_MESSAGES);
    const context: string[] = [];
    const names = new Map<string, string>();
    for (const m of previous.reverse()) {
      if (m.kind !== "text" && m.kind !== "ai") continue;
      if (m.kind === "ai" && m.summaryOf) continue; // le trascrizioni lunghe non servono come contesto
      let who = "AI helper";
      if (m.authorId) {
        if (!names.has(m.authorId)) names.set(m.authorId, (await ctx.db.get("profiles", m.authorId))?.name ?? "?");
        who = names.get(m.authorId)!;
      }
      context.push(`${who}: ${m.body.slice(0, CONTEXT_CHARS)}`);
    }

    const questionId = await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      authorId: me._id,
      kind: "text",
      body,
      hasLink: carriesLinks("text", null, body) ? true : undefined,
    });
    const answerId = await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      kind: "ai",
      body: "",
      requestedBy: me._id,
      askOf: questionId,
      askStatus: "pending",
      askCommand: args.command === "idea-validator" ? "idea-validator" : undefined,
    });
    await ctx.db.patch("conversations", args.conversationId, { lastMessageAt: now });
    const members = await ctx.db.query("members").withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId)).take(50);
    for (const m of members) {
      await ctx.db.patch("members", m._id, m.profileId === me._id ? { lastMessageAt: now, lastReadAt: now } : { lastMessageAt: now });
    }
    return { answerId, prompt, context: context.join("\n"), name: me.name };
  },
});

export const finish = internalMutation({
  args: { messageId: v.id("messages"), body: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch("messages", args.messageId, { body: args.body, askStatus: "done" });
  },
});

/** Se qualcosa va storto la risposta "in corso" sparisce (la domanda resta). */
export const abort = internalMutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    if (await ctx.db.get("messages", args.messageId)) await ctx.db.delete("messages", args.messageId);
  },
});

/**
 * /ask: risponde a quello che gli si chiede, tenendo conto degli ultimi messaggi della chat.
 * /idea-validator (`command: "idea-validator"`): analizza in modo critico l'idea scritta dopo il comando.
 */
export const ask = action({
  args: {
    conversationId: v.id("conversations"),
    prompt: v.string(),
    language: v.string(),
    command: v.optional(v.union(v.literal("ask"), v.literal("idea-validator"))),
  },
  handler: async (ctx, args) => {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) throw fail("summary_not_configured");

    const command: Command = args.command ?? "ask";
    const isIdea = command === "idea-validator";
    const started = await ctx.runMutation(internal.ask.begin, { conversationId: args.conversationId, prompt: args.prompt, command });
    try {
      const skeptic = isIdea && SKEPTIC_FLAG.test(started.prompt);
      const request = skeptic ? started.prompt.replace(SKEPTIC_FLAG, " ").trim() : started.prompt;
      const system = isIdea ? ideaPrompt(args.language, skeptic) : systemPrompt(args.language);
      const userContent = `${started.context ? `Recent chat messages (oldest first):\n${started.context}\n\n` : ""}${isIdea ? "Idea" : "Request"} from ${started.name}:\n${request}`;
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Title": "Friends Chat" },
        body: JSON.stringify({
          model: aiModel(),
          max_tokens: isIdea ? IDEA_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS,
          temperature: 0.6,
          plugins: [{ id: "web" }], // ricerca sul web (OpenRouter): senza, il modello non conosce nulla di attuale
          messages: [
            { role: "system", content: system },
            { role: "user", content: userContent },
          ],
        }),
        signal: AbortSignal.timeout(isIdea ? 240_000 : 60_000), // i 7 capitoli con le tabelle richiedono più tempo (la card scade dopo 5 minuti)
      }).catch(() => null);
      if (!res || !res.ok) {
        console.error("OpenRouter ask", res?.status, await res?.text().catch(() => ""));
        throw fail("summary_failed");
      }
      const data = (await res.json()) as {
        choices?: { message?: { content?: string; annotations?: Annotation[] } }[];
      };
      const message = data.choices?.[0]?.message;
      // Le posizioni delle citazioni si riferiscono al testo com'è arrivato, quindi si aggiungono prima di togliere gli spazi.
      if (!message?.content?.trim()) throw fail("summary_failed");
      console.log("ask annotations", JSON.stringify(message.annotations ?? []).slice(0, 1500));

      // Citazioni in coda alla riga o sezione a cui appartengono: i link che il modello non ha già scritto nel testo si aggiungono
      // in coda a quella sezione (la sezione la dà la posizione che indica OpenRouter), mai in una lista a parte.
      const text = withInlineCitations(message.content, message.annotations ?? [], args.language).trim();

      await ctx.runMutation(internal.ask.finish, { messageId: started.answerId, body: text.slice(0, isIdea ? 40_000 : 20_000) });
    } catch (e) {
      await ctx.runMutation(internal.ask.abort, { messageId: started.answerId });
      if (e instanceof ConvexError) throw e;
      throw fail("summary_failed");
    }
  },
});
