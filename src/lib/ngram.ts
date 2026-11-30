export type PredictionLevel = 'word' | 'char';

export interface NgramPrediction {
  token: string;
  count: number;
  probability: number;
}

export interface NgramMetrics {
  top1: number;
  top3: number;
  scored: number;
}

export interface NgramModel {
  order: number;
  level: PredictionLevel;
  counts: Map<string, Map<string, number>>;
  totals: Map<string, number>;
  unigram: Map<string, number>;
  unigramTotal: number;
  tokenCount: number;
  sentenceCount: number;
  distinctContexts: number;
  vocab: number;
  metrics: NgramMetrics | null;
  heldOutSentences: number;
  truncated: boolean;
}

export interface NextPredictionResult {
  predictions: NgramPrediction[];
  candidates: number;
  contextUsed: string[];
  backedOff: boolean;
}

export const END_TOKEN = '</s>';
const CONTEXT_SEP = ' ';
const WORD_REGEX = /[A-Za-z0-9']+|[^\sA-Za-z0-9']/g;
const MAX_EVAL_TOKENS = 600;
const MAX_CORPUS_CHARS = 400_000;

export const SAMPLE_HARBOUR_CORPUS = `The lighthouse stood at the far end of the harbour where the cold water broke against the black rocks.
Every evening the keeper climbed the spiral stairs and lit the lamp before the last light left the sky.
From the top of the tower he could see the whole town spread out below him like a map.
The fishing boats returned to the harbour when the wind turned and the grey clouds gathered over the bay.
On quiet mornings the water was so still that the boats seemed to float on glass.
The old market opened early and the smell of bread drifted down the narrow streets.
People walked slowly along the waterfront and stopped to watch the gulls circle above the pier.
In winter the storms arrived without warning and the waves climbed the sea wall.
The keeper kept a careful record of every ship that passed the lighthouse in the night.
He wrote the names in a small book with a pencil that he sharpened with his pocket knife.
Nobody in the town knew how long the lighthouse had stood there.
Some said it was older than the church and others said it was older than the road.
The children of the town believed that the light could be seen from the other side of the world.
They climbed the hill behind the harbour and watched the beam sweep across the dark water.
When the fog came in the light turned slowly and the horn sounded across the bay.
The sound travelled further than the light and the boats answered with their own horns.
The harbour master kept a list of the boats that were expected to return before the storm.
He stood at the window of his office and counted the lights that moved along the horizon.
The fishermen said that the sea gave nothing away for free.
They mended their nets on the pier and told stories about the weather and the fish.
A good catch could feed a family for a week and pay for a new engine.
A bad season could empty the harbour of half its boats.
The town grew around the harbour because the harbour was the only way in and the only way out.
The road came later and the railway came later still.
The station stood empty for many years before the council turned it into a small museum.
The museum kept the old maps and the brass instruments that the keepers had used.
Visitors came in summer to walk the cliff path and eat ice cream on the sea wall.
They photographed the lighthouse from every angle and bought postcards in the shop.
In autumn the visitors left and the town returned to its own quiet rhythms.
The keeper preferred the autumn because the harbour belonged to the people who lived there.
He knew every boat by the sound of its engine and every family by the name on its gate.
When a boat was late he stood in the tower and watched the water until it appeared.
The light was not a decoration and the horn was not a suggestion.
They were a promise that someone was watching and that the way home was still open.
On the night of the great storm the keeper did not sleep.
The wind tore at the windows of the tower and the rain came sideways across the glass.
Two boats were still out beyond the headland and the light turned and turned and turned.
At midnight the first boat came in and the crew tied up at the pier with shaking hands.
The second boat came in an hour later and the harbour master counted the men twice.
In the morning the town came down to the waterfront and looked at the damage.
The sea wall had held and the lighthouse had held and the boats were tied up safe.
The keeper wrote the date in his book and closed it and went to bed.
Years later the light was automated and the keeper was given a small house in the town.
He still climbed the hill every evening and watched the beam sweep across the water.
He said that the light did not need him any more but that he still needed the light.
The town put a brass plate on the door of the tower with his name and the years he had served.
Visitors read the plate and asked the shopkeeper who the man had been.
The shopkeeper told them the story of the storm and the two boats and the night without sleep.
The town kept its harbour and the harbour kept its lighthouse and the light kept its promise.
And every evening the beam swept across the dark water and the way home stayed open.`;

export function tokenizeWords(text: string): string[] {
  return String(text || '').toLowerCase().match(WORD_REGEX) || [];
}

export function tokenizeChars(text: string): string[] {
  return Array.from(String(text || '').toLowerCase().replace(/\s+/g, ' '));
}

function getTokenizer(level: PredictionLevel) {
  return level === 'char' ? tokenizeChars : tokenizeWords;
}

function splitSentences(text: string): string[] {
  return String(text || '')
    .split(/\r?\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((s) => s.trim())
    .filter((s) => s.replace(/[^A-Za-z0-9]/g, '').length > 1);
}

const joinContext = (tokens: string[]) => tokens.join(CONTEXT_SEP);

function buildModel(
  sentences: string[][],
  order: number,
  level: PredictionLevel
): Omit<NgramModel, 'metrics' | 'heldOutSentences' | 'truncated'> {
  const counts = new Map<string, Map<string, number>>();
  const totals = new Map<string, number>();
  const unigram = new Map<string, number>();
  const ctxLen = order - 1;
  let tokenCount = 0;

  for (const tokens of sentences) {
    tokenCount += tokens.length;
    const padded = [...Array(ctxLen).fill('<s>'), ...tokens, END_TOKEN];
    for (let i = ctxLen; i < padded.length; i += 1) {
      const next = padded[i];
      unigram.set(next, (unigram.get(next) || 0) + 1);
      const key = joinContext(padded.slice(i - ctxLen, i));
      let dist = counts.get(key);
      if (!dist) {
        dist = new Map();
        counts.set(key, dist);
      }
      dist.set(next, (dist.get(next) || 0) + 1);
      totals.set(key, (totals.get(key) || 0) + 1);
    }
  }

  let unigramTotal = 0;
  for (const v of unigram.values()) unigramTotal += v;

  return {
    order,
    level,
    counts,
    totals,
    unigram,
    unigramTotal,
    tokenCount,
    sentenceCount: sentences.length,
    distinctContexts: counts.size,
    vocab: unigram.size,
  };
}

function findContext(model: Pick<NgramModel, 'order' | 'counts' | 'totals'>, tokens: string[]) {
  let ctx = tokens.slice(-(model.order - 1));
  for (;;) {
    const key = joinContext(ctx);
    const dist = model.counts.get(key);
    if (dist) {
      return { dist, total: model.totals.get(key) || 1, context: ctx };
    }
    if (ctx.length === 0) return null;
    ctx = ctx.slice(1);
  }
}

export function predictNextTokens(
  model: Pick<NgramModel, 'order' | 'level' | 'counts' | 'totals' | 'unigram' | 'unigramTotal'>,
  prompt: string,
  limit = 6
): NextPredictionResult {
  const tokens = getTokenizer(model.level)(prompt);
  const maxCtx = model.order - 1;
  const padded =
    tokens.length >= maxCtx
      ? tokens.slice(-maxCtx)
      : [...Array(maxCtx - tokens.length).fill('<s>'), ...tokens];
  const match = findContext(model, padded);

  const rows: NgramPrediction[] = match
    ? [...match.dist.entries()].map(([token, count]) => ({
        token,
        count,
        probability: count / match.total,
      }))
    : [...model.unigram.entries()].map(([token, count]) => ({
        token,
        count,
        probability: count / (model.unigramTotal || 1),
      }));

  rows.sort((a, b) => b.probability - a.probability || b.count - a.count);

  return {
    predictions: rows.slice(0, limit),
    candidates: rows.length,
    contextUsed: match ? match.context : [],
    backedOff: !match || match.context.length < padded.length,
  };
}

function sampleWithTemperature(predictions: NgramPrediction[], temperature: number): NgramPrediction {
  const weights = predictions.map((p) => Math.max(p.probability, 1e-9) ** (1 / temperature));
  const total = weights.reduce((acc, w) => acc + w, 0);
  let r = Math.random() * total;
  for (let i = 0; i < predictions.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return predictions[i];
  }
  return predictions[predictions.length - 1];
}

export function generateContinuation(
  model: NgramModel,
  prompt: string,
  { maxTokens = 24, temperature = 0.7 }: { maxTokens?: number; temperature?: number } = {}
): string {
  const tokens = getTokenizer(model.level)(prompt);
  const generated: string[] = [];

  for (let i = 0; i < maxTokens; i += 1) {
    const { predictions } = predictNextTokens(
      model,
      model.level === 'char' ? tokens.join('') : tokens.join(' '),
      12
    );
    if (!predictions.length) break;
    const chosen =
      temperature <= 0.05 ? predictions[0] : sampleWithTemperature(predictions, temperature);
    if (!chosen || chosen.token === END_TOKEN) break;
    tokens.push(chosen.token);
    generated.push(chosen.token);
  }

  return model.level === 'char' ? generated.join('') : generated.join(' ');
}

function evaluateHeldOut(
  model: Omit<NgramModel, 'metrics' | 'heldOutSentences' | 'truncated'>,
  heldOut: string[][]
): NgramMetrics | null {
  const tokenize = getTokenizer(model.level);
  let budget = MAX_EVAL_TOKENS;
  let top1 = 0;
  let top3 = 0;
  let scored = 0;

  outer: for (const sentenceTokens of heldOut) {
    const text = model.level === 'char' ? sentenceTokens.join('') : sentenceTokens.join(' ');
    const tokens = tokenize(text);
    for (let i = 0; i < tokens.length; i += 1) {
      if (budget <= 0) break outer;
      budget -= 1;
      const prefix = tokens.slice(0, i);
      const { predictions } = predictNextTokens(
        model,
        model.level === 'char' ? prefix.join('') : prefix.join(' '),
        3
      );
      scored += 1;
      if (predictions[0] && predictions[0].token === tokens[i]) top1 += 1;
      if (predictions.some((p) => p.token === tokens[i])) top3 += 1;
    }
  }

  return scored ? { top1: top1 / scored, top3: top3 / scored, scored } : null;
}

export function trainNgramModel(
  corpus: string,
  { order = 3, level = 'word' }: { order?: number; level?: PredictionLevel } = {}
): NgramModel {
  const clampedOrder = Math.max(2, Math.min(5, Number(order) || 3));
  const tokenize = getTokenizer(level);
  const sentences = splitSentences(corpus)
    .map((s) => tokenize(s))
    .filter((tokens) => tokens.length > 0);

  if (!sentences.length) {
    throw new Error('I could not find any usable text to train on.');
  }

  const useHoldout = sentences.length >= 40;
  const heldOut = useHoldout ? sentences.filter((_, idx) => (idx + 1) % 10 === 0) : [];
  const trainSet = useHoldout ? sentences.filter((_, idx) => (idx + 1) % 10 !== 0) : sentences;

  const base = buildModel(trainSet, clampedOrder, level);
  const metrics = heldOut.length ? evaluateHeldOut(base, heldOut.slice(0, 40)) : null;

  return {
    ...base,
    metrics,
    heldOutSentences: heldOut.length,
    truncated: sentences.length === 1,
  };
}

export function formatTokenLabel(token: string): string {
  return token === END_TOKEN ? '⟨end⟩' : token;
}

export function appendPredictedToken(
  current: string,
  token: string,
  level: PredictionLevel
): string {
  if (token === END_TOKEN) return current;
  if (level === 'char') return current + token;
  if (/^[.,!?;:]$/.test(token)) {
    return `${current.replace(/\s+$/, '')}${token} `;
  }
  return `${current && !current.endsWith(' ') ? `${current} ` : current}${token} `;
}

export function appendContinuation(
  current: string,
  continuation: string,
  level: PredictionLevel
): string {
  if (!continuation) return current;
  if (level === 'char') return current + continuation;
  return `${current}${current && !current.endsWith(' ') ? ' ' : ''}${continuation} `;
}

function extractJsonStrings(value: unknown, out: string[]) {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    value.forEach((item) => extractJsonStrings(item, out));
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((v) => extractJsonStrings(v, out));
  }
}

export async function readDatasetFile(
  file: File
): Promise<{ text: string; name: string; note: string }> {
  let text = await file.text();
  let note: string | null = null;

  if (/\.json$/i.test(file.name)) {
    try {
      const strings: string[] = [];
      extractJsonStrings(JSON.parse(text), strings);
      if (strings.length) {
        text = strings.join('\n');
        note = `${strings.length} text values pulled out of the JSON`;
      }
    } catch {
      note = 'Could not read it as JSON — trained on the raw text instead';
    }
  }

  if (text.length > MAX_CORPUS_CHARS) {
    text = text.slice(0, MAX_CORPUS_CHARS);
    note = 'Trimmed to the first 400,000 characters';
  }

  return {
    text,
    name: file.name,
    note: note || `${text.length.toLocaleString()} characters`,
  };
}
