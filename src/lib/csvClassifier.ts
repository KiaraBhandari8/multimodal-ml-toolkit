export interface ParsedTable {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: string;
}

export interface CategoryScore {
  label: string;
  probability: number;
}

export interface MatchedSignal {
  token: string;
  count: number;
}

export interface CategorySignals {
  label: string;
  terms: string[];
}

export interface ClassifierModel {
  labels: string[];
  counts: Map<string, number>;
  tokenCounts: Map<string, Map<string, number>>;
  labelTotals: Map<string, number>;
  priors: Map<string, number>;
  vocabSize: number;
  accuracy: number;
  accuracyMethod: string;
  chance: number;
  heldOutCount: number;
  trainingCount: number;
  distribution: { label: string; count: number }[];
  signals: CategorySignals[];
}

export interface ClassificationPrediction {
  label: string;
  confidence: number;
  scores: CategoryScore[];
  signals: MatchedSignal[];
}

export const SAMPLE_TICKETS_CSV = `ticket_id,message,category
1041,The charge on my card does not match the invoice I received,Billing
1042,I was billed twice for the same order this month,Billing
1043,Please send me a refund for the cancelled subscription,Billing
1044,My invoice shows an amount I never agreed to pay,Billing
1045,I need a copy of my last payment receipt for my records,Billing
1046,Why was my card charged again after I cancelled,Billing
1047,The discount code was not applied to my final bill,Billing
1048,I want to update the card I use for monthly payments,Billing
1049,Where is my package it should have arrived last week,Shipping
1050,The tracking link says delivered but nothing arrived at my door,Shipping
1051,My parcel arrived with the box completely crushed,Shipping
1052,Can I change the delivery address before it ships,Shipping
1053,The courier left the package with a neighbour without asking me,Shipping
1054,My order has been stuck in transit for ten days now,Shipping
1055,Two items are missing from the shipment I received today,Shipping
1056,I need the delivery to arrive before Friday morning,Shipping
1057,I cannot log in to my account after changing my password,Account
1058,The verification code never arrives on my phone,Account
1059,Please delete my account and all of my personal data,Account
1060,I want to change the email address linked to my profile,Account
1061,My profile still shows my old company name everywhere,Account
1062,Someone else has access to my account and I want it closed,Account
1063,I forgot which email I used when I signed up,Account
1064,Please merge my two accounts into one profile,Account
1065,The app crashes every time I open the settings screen,Technical
1066,The export button does nothing when I click it,Technical
1067,I get an error message whenever I try to upload a file,Technical
1068,The dashboard loads very slowly on my laptop,Technical
1069,The chart shows the wrong numbers for last month,Technical
1070,My notifications stopped working after the last update,Technical
1071,The search returns no results even for items I know exist,Technical
1072,The page freezes when I scroll through a long list,Technical`;

const DELIMITERS = [',', ';', '\t', '|'];
const TOKEN_REGEX = /[a-z0-9']+/g;
const LOO_THRESHOLD = 80;

function detectDelimiter(headerLine: string): string {
  let best = ',';
  let maxCount = 0;
  for (const delim of DELIMITERS) {
    const count = headerLine.split(delim).length - 1;
    if (count > maxCount) {
      maxCount = count;
      best = delim;
    }
  }
  return best;
}

export function parseDelimitedTable(raw: string): ParsedTable {
  const clean = String(raw || '').replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/)[0] || '';
  const delimiter = detectDelimiter(firstLine);

  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }

  if (field.length || row.length) {
    row.push(field);
    records.push(row);
  }

  const nonEmpty = records.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (!nonEmpty.length) {
    return { headers: [], rows: [], delimiter };
  }

  const headers = nonEmpty[0].map((h, idx) => h.trim() || `Column ${idx + 1}`);
  const rows = nonEmpty.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      obj[header] = (r[idx] ?? '').trim();
    });
    return obj;
  });

  return { headers, rows, delimiter };
}

export function guessColumns(
  headers: string[],
  rows: Record<string, string>[]
): { textKey: string | null; labelKey: string } {
  const stats = headers.map((header) => {
    const values = rows.map((r) => r[header] ?? '');
    const totalLen = values.reduce((acc, v) => acc + v.length, 0);
    return {
      header,
      distinct: new Set(values).size,
      avgLength: totalLen / (values.length || 1),
    };
  });

  const maxDistinct = Math.max(2, Math.floor(rows.length * 0.6));
  const candidateLabel = stats
    .filter((s) => s.distinct >= 2 && s.distinct <= maxDistinct && s.avgLength < 32)
    .sort((a, b) => a.avgLength - b.avgLength || a.distinct - b.distinct)[0];

  const labelKey = candidateLabel ? candidateLabel.header : headers[headers.length - 1];
  const candidateText = stats
    .filter((s) => s.header !== labelKey)
    .sort((a, b) => b.avgLength - a.avgLength)[0];

  return {
    textKey: candidateText ? candidateText.header : null,
    labelKey,
  };
}

function extractFeatures(text: string): string[] {
  const words = String(text || '').toLowerCase().match(TOKEN_REGEX) || [];
  const features = [...words];
  for (let i = 0; i < words.length - 1; i += 1) {
    features.push(`${words[i]}·${words[i + 1]}`);
  }
  return features;
}

function fitNaiveBayes(examples: { text: string; label: string }[]) {
  const counts = new Map<string, number>();
  const tokenCounts = new Map<string, Map<string, number>>();
  const labelTotals = new Map<string, number>();
  const vocab = new Set<string>();

  for (const { text, label } of examples) {
    counts.set(label, (counts.get(label) || 0) + 1);
    if (!tokenCounts.has(label)) {
      tokenCounts.set(label, new Map());
    }
    const labelMap = tokenCounts.get(label)!;
    for (const token of extractFeatures(text)) {
      vocab.add(token);
      labelMap.set(token, (labelMap.get(token) || 0) + 1);
      labelTotals.set(label, (labelTotals.get(label) || 0) + 1);
    }
  }

  const priors = new Map<string, number>(
    [...counts.entries()].map(([label, c]) => [label, c / examples.length])
  );

  return {
    labels: [...counts.keys()].sort(),
    counts,
    tokenCounts,
    labelTotals,
    priors,
    vocabSize: vocab.size || 1,
  };
}

function matchedSignals(
  model: Pick<ClassifierModel, 'tokenCounts'>,
  features: string[],
  predictedLabel: string
): MatchedSignal[] {
  const labelMap = model.tokenCounts.get(predictedLabel);
  if (!labelMap) return [];
  const seen = new Set<string>();
  const found: MatchedSignal[] = [];

  for (const token of features) {
    if (seen.has(token)) continue;
    const count = labelMap.get(token);
    if (count) {
      seen.add(token);
      found.push({ token, count });
    }
  }

  return found.sort((a, b) => b.count - a.count).slice(0, 6);
}

export function classifyText(
  model: Pick<ClassifierModel, 'labels' | 'tokenCounts' | 'labelTotals' | 'priors' | 'vocabSize'>,
  text: string
): ClassificationPrediction {
  const features = extractFeatures(text);
  const rawScores = model.labels.map((label) => {
    const labelMap = model.tokenCounts.get(label)!;
    const total = model.labelTotals.get(label) || 1;
    let logProb = Math.log(model.priors.get(label) || 1e-9);
    for (const token of features) {
      const count = labelMap.get(token) || 0;
      logProb += Math.log((count + 1) / (total + model.vocabSize));
    }
    return { label, logProb };
  });

  const maxLog = Math.max(...rawScores.map((s) => s.logProb));
  const exps = rawScores.map((s) => Math.exp(s.logProb - maxLog));
  const sumExp = exps.reduce((acc, v) => acc + v, 0) || 1;

  const scores: CategoryScore[] = rawScores
    .map((s, idx) => ({ label: s.label, probability: exps[idx] / sumExp }))
    .sort((a, b) => b.probability - a.probability);

  return {
    label: scores[0].label,
    confidence: scores[0].probability,
    scores,
    signals: matchedSignals(model, features, scores[0].label),
  };
}

function evaluateHoldout(
  model: ReturnType<typeof fitNaiveBayes>,
  heldOut: { text: string; label: string }[]
): number {
  let correct = 0;
  for (const row of heldOut) {
    if (classifyText(model, row.text).label === row.label) {
      correct += 1;
    }
  }
  return correct / heldOut.length;
}

function evaluateLeaveOneOut(examples: { text: string; label: string }[]): number {
  let correct = 0;
  for (let i = 0; i < examples.length; i += 1) {
    const subModel = fitNaiveBayes(examples.filter((_, idx) => idx !== i));
    if (classifyText(subModel, examples[i].text).label === examples[i].label) {
      correct += 1;
    }
  }
  return correct / examples.length;
}

function topSignalsPerLabel(model: ReturnType<typeof fitNaiveBayes>): CategorySignals[] {
  return model.labels.map((label) => ({
    label,
    terms: [...model.tokenCounts.get(label)!.entries()]
      .filter(([token]) => token.length > 3)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([token]) => token),
  }));
}

export function trainTextClassifier(
  rows: Record<string, string>[],
  textKey: string,
  labelKey: string
): ClassifierModel {
  const examples = rows
    .map((r) => ({
      text: String(r[textKey] ?? '').trim(),
      label: String(r[labelKey] ?? '').trim(),
    }))
    .filter((r) => r.text && r.label);

  if (examples.length < 8) {
    throw new Error('I need at least 8 rows that have both text and a category.');
  }

  if (new Set(examples.map((r) => r.label)).size < 2) {
    throw new Error('The category column needs at least two different values.');
  }

  const useLoo = examples.length <= LOO_THRESHOLD;
  const heldOut = useLoo ? [] : examples.filter((_, idx) => (idx + 1) % 5 === 0);
  const trainSet = heldOut.length
    ? examples.filter((_, idx) => (idx + 1) % 5 !== 0)
    : examples;

  const fitted = fitNaiveBayes(trainSet);
  const accuracy = useLoo ? evaluateLeaveOneOut(examples) : evaluateHoldout(fitted, heldOut);
  const accuracyMethod = useLoo
    ? `leave-one-out, re-training on ${examples.length - 1} rows each time`
    : `${heldOut.length} rows never seen during training`;

  return {
    ...fitted,
    accuracy,
    accuracyMethod,
    chance: 1 / fitted.labels.length,
    heldOutCount: heldOut.length,
    trainingCount: trainSet.length,
    distribution: [...fitted.counts.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count),
    signals: topSignalsPerLabel(fitted),
  };
}
