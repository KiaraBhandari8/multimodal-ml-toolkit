import { useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  Button,
  DropZone,
  FieldLabel,
  Notice,
  PageHeader,
  ProbabilityBars,
  SectionCard,
  Select,
  StatTile,
  Textarea,
  cn,
} from '@/src/components/ui/UiPrimitives';
import {
  ClassifierModel,
  SAMPLE_TICKETS_CSV,
  classifyText,
  guessColumns,
  parseDelimitedTable,
  trainTextClassifier,
} from '@/src/lib/csvClassifier';

const PREVIEW_ROW_LIMIT = 8;
const MAX_TRAIN_ROWS = 5000;

export function CsvClassifierPage() {
  const [raw, setRaw] = useState('');
  const [source, setSource] = useState('No table loaded yet');
  const [textKey, setTextKey] = useState('');
  const [labelKey, setLabelKey] = useState('');
  const [model, setModel] = useState<ClassifierModel | null>(null);
  const [typed, setTyped] = useState('');
  const [trainError, setTrainError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const parsed = useMemo(() => parseDelimitedTable(raw), [raw]);
  const rows = useMemo(() => parsed.rows.slice(0, MAX_TRAIN_ROWS), [parsed]);

  useEffect(() => {
    if (!parsed.headers.length) return;
    const guessed = guessColumns(parsed.headers, rows);
    setTextKey(guessed.textKey || parsed.headers[0]);
    setLabelKey(guessed.labelKey || parsed.headers[parsed.headers.length - 1]);
    setModel(null);
    setTyped('');
    setTrainError(null);
  }, [parsed, rows]);

  const previewRows = parsed.rows.slice(0, PREVIEW_ROW_LIMIT);

  const livePrediction = useMemo(() => {
    if (!model || !typed.trim()) return null;
    return classifyText(model, typed);
  }, [model, typed]);

  const distributionRows = useMemo(() => {
    if (!model) return [];
    const total = model.distribution.reduce((acc, d) => acc + d.count, 0) || 1;
    return model.distribution.map((d) => ({
      token: d.label,
      probability: d.count / total,
    }));
  }, [model]);

  const handleUseSample = () => {
    setRaw(SAMPLE_TICKETS_CSV);
    setSource('Sample table · 32 support tickets across 4 categories');
    setFileError(null);
  };

  const handleFile = async (file: File) => {
    setFileError(null);
    try {
      const text = await file.text();
      setRaw(text);
      setSource(`${file.name} · ${text.length.toLocaleString()} characters`);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'I could not read that file.');
    }
  };

  const handleTrain = () => {
    if (!textKey || !labelKey) {
      setTrainError('Choose which column holds the sentence and which holds the category.');
      return;
    }
    try {
      const trained = trainTextClassifier(rows, textKey, labelKey);
      setModel(trained);
      setTyped('');
      setTrainError(null);
    } catch (err) {
      setModel(null);
      setTrainError(err instanceof Error ? err.message : 'Training failed on that table.');
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Model 02 · text classifier"
        title="CSV category classifier"
        description="Point it at a CSV, choose the sentence column and the category column, and it learns the wording of each category from your rows. Then any sentence you type gets sorted into one of them, with the arithmetic shown."
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <SectionCard
          eyebrow="Step 01"
          title="Load the table"
          action={
            <Button
              variant="ghost"
              size="sm"
              className="gap-2 text-muted-foreground"
              onClick={handleUseSample}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Use sample
            </Button>
          }
        >
          <DropZone
            accept=".csv,.tsv,.txt"
            hint="Drop your CSV here, or click to choose a file"
            detail="Comma, semicolon or tab separated"
            onFile={handleFile}
          />

          <div className="my-4 flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              or paste
            </span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <Textarea
            value={raw}
            onChange={(e) => {
              const val = e.target.value;
              setRaw(val);
              setSource(
                val.trim()
                  ? `Pasted table · ${val.length.toLocaleString()} characters`
                  : 'No table loaded yet'
              );
            }}
            placeholder={`id,text,category\n1,The parcel never arrived,Shipping`}
            className="thin-scroll min-h-[110px] resize-y bg-background/50 font-mono text-[12px] leading-relaxed"
          />

          <p className="mt-3 font-mono text-[11px] text-muted-foreground">{source}</p>

          {trainError ? (
            <div className="mt-4">
              <Notice>{trainError}</Notice>
            </div>
          ) : null}

          {parsed.headers.length ? (
            <>
              <div className="mt-6 overflow-hidden rounded-lg border border-border">
                <div className="thin-scroll max-h-[280px] overflow-auto">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead className="sticky top-0 bg-secondary">
                      <tr>
                        {parsed.headers.map((header) => (
                          <th
                            key={header}
                            className={cn(
                              'whitespace-nowrap border-b border-border px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em]',
                              header === labelKey && 'text-accent',
                              header === textKey && 'text-primary',
                              header !== labelKey && header !== textKey && 'text-muted-foreground'
                            )}
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row, idx) => (
                        <tr key={idx} className="border-b border-border/60 last:border-0">
                          {parsed.headers.map((header) => (
                            <td
                              key={header}
                              className="max-w-[220px] truncate px-3 py-2 align-top text-muted-foreground"
                            >
                              {row[header]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                Showing {previewRows.length} of {parsed.rows.length.toLocaleString()} rows ·{' '}
                {parsed.headers.length} columns
              </p>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div>
                  <FieldLabel>Sentence column</FieldLabel>
                  <Select
                    className="mt-2"
                    value={textKey}
                    onValueChange={setTextKey}
                    placeholder="Choose a column"
                    options={parsed.headers.map((h) => ({
                      value: h,
                      label: h,
                      disabled: h === labelKey,
                    }))}
                  />
                </div>
                <div>
                  <FieldLabel>Category column</FieldLabel>
                  <Select
                    className="mt-2"
                    value={labelKey}
                    onValueChange={setLabelKey}
                    placeholder="Choose a column"
                    options={parsed.headers.map((h) => ({
                      value: h,
                      label: h,
                      disabled: h === textKey,
                    }))}
                  />
                </div>
              </div>

              <Button className="mt-5" onClick={handleTrain} disabled={!textKey || !labelKey}>
                {model ? 'Retrain model' : 'Train model'}
              </Button>
            </>
          ) : (
            <div className="mt-5">
              <Notice tone="info">Load a table and it will appear here, ready to train on.</Notice>
            </div>
          )}
        </SectionCard>

        <div className="space-y-6">
          {fileError ? <Notice>{fileError}</Notice> : null}

          {model ? (
            <SectionCard eyebrow="Learned" title="What the model picked up">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <StatTile label="Trained on" value={`${model.trainingCount} rows`} />
                <StatTile label="Categories" value={model.labels.length} />
                <StatTile
                  label="Vocabulary"
                  value={model.vocabSize.toLocaleString()}
                  hint="words + pairs"
                />
                <StatTile
                  label="Accuracy"
                  value={`${(model.accuracy * 100).toFixed(1)}%`}
                  hint={`guessing would score ${(model.chance * 100).toFixed(1)}%`}
                />
              </div>

              <p className="mt-2.5 font-mono text-[11px] text-muted-foreground">
                Measured by {model.accuracyMethod}.
              </p>

              <div className="mt-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  Rows per category
                </p>
                <div className="mt-3">
                  <ProbabilityBars rows={distributionRows} limit={8} />
                </div>
              </div>

              <div className="mt-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  Strongest words per category
                </p>
                <ul className="mt-3 space-y-2.5">
                  {model.signals.map((sig) => (
                    <li key={sig.label} className="flex flex-wrap items-center gap-2">
                      <span className="min-w-[92px] font-mono text-[11px] text-accent">
                        {sig.label}
                      </span>
                      {sig.terms.length ? (
                        sig.terms.map((term) => (
                          <span
                            key={term}
                            className="rounded border border-border bg-background/60 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                          >
                            {term.replace('·', ' + ')}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11px] text-muted-foreground">
                          no distinctive words yet
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </SectionCard>
          ) : null}

          {!model ? (
            <SectionCard eyebrow="Step 03" title="Classify a sentence">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Once the model is trained, type any sentence here and it will sort it into one of
                your categories, with the reasoning shown as probabilities.
              </p>
            </SectionCard>
          ) : (
            <SectionCard eyebrow="Step 03" title="Classify a sentence">
              <Textarea
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Paste or type a sentence, for example: my card was charged twice this month"
                className="thin-scroll min-h-[100px] resize-y bg-background/50 font-mono text-[13px] leading-relaxed"
              />

              {livePrediction ? (
                <>
                  <div className="mt-5 flex items-baseline justify-between gap-4 rounded-lg border border-primary/40 bg-primary/10 px-4 py-3">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                        Predicted category
                      </p>
                      <p className="mt-1 font-heading text-xl tracking-tight text-foreground">
                        {livePrediction.label}
                      </p>
                    </div>
                    <p className="font-mono text-sm tabular-nums text-primary">
                      {(livePrediction.confidence * 100).toFixed(1)}%
                    </p>
                  </div>

                  <div className="mt-5">
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      Score across all categories
                    </p>
                    <div className="mt-3">
                      <ProbabilityBars
                        rows={livePrediction.scores.map((s) => ({
                          token: s.label,
                          probability: s.probability,
                        }))}
                        limit={10}
                      />
                    </div>
                  </div>

                  <div className="mt-5">
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      Words it recognised
                    </p>
                    {livePrediction.signals.length ? (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {livePrediction.signals.map((sig) => (
                          <span
                            key={sig.token}
                            className="rounded border border-accent/40 bg-accent/10 px-2 py-1 font-mono text-[11px] text-foreground"
                          >
                            {sig.token.replace('·', ' + ')}
                            <span className="ml-1.5 text-muted-foreground">{sig.count}</span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 text-[12px] text-muted-foreground">
                        None of these words appeared in the training table, so the model fell back
                        on how common each category is.
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <p className="mt-4 text-[13px] text-muted-foreground">
                  Start typing and the prediction appears instantly.
                </p>
              )}
            </SectionCard>
          )}
        </div>
      </div>
    </>
  );
}
