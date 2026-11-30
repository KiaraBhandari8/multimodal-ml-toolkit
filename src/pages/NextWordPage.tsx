import { useMemo, useState } from 'react';
import { Eraser, LoaderCircle, Sparkles, WandSparkles } from 'lucide-react';
import {
  Button,
  DropZone,
  FieldLabel,
  Notice,
  PageHeader,
  ProbabilityBars,
  RangeSlider,
  SectionCard,
  Select,
  StatTile,
  Textarea,
  cn,
} from '@/src/components/ui/UiPrimitives';
import {
  NgramModel,
  PredictionLevel,
  SAMPLE_HARBOUR_CORPUS,
  appendContinuation,
  appendPredictedToken,
  generateContinuation,
  predictNextTokens,
  readDatasetFile,
  trainNgramModel,
} from '@/src/lib/ngram';

const PREDICTION_MODES: { id: PredictionLevel; label: string }[] = [
  { id: 'word', label: 'Word level' },
  { id: 'char', label: 'Character level' },
];

const CONTEXT_OPTIONS = [2, 3, 4, 5].map((order) => {
  const lookback = order - 1;
  return {
    value: String(order),
    label: `Look back ${lookback} ${lookback === 1 ? 'token' : 'tokens'}`,
  };
});

const formatRate = (rate: number | null | undefined) =>
  rate == null ? '—' : `${(rate * 100).toFixed(1)}%`;

export function NextWordPage() {
  const [corpus, setCorpus] = useState('');
  const [source, setSource] = useState('No dataset loaded yet');
  const [level, setLevel] = useState<PredictionLevel>('word');
  const [order, setOrder] = useState(3);
  const [model, setModel] = useState<NgramModel | null>(null);
  const [trainedOnCorpus, setTrainedOnCorpus] = useState('');
  const [typed, setTyped] = useState('');
  const [training, setTraining] = useState(false);
  const [trainError, setTrainError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [temperature, setTemperature] = useState(0.7);
  const [generating, setGenerating] = useState(false);

  const resetModelState = () => {
    setModel(null);
    setTrainedOnCorpus('');
    setTyped('');
    setTrainError(null);
  };

  const handleUseSample = () => {
    setCorpus(SAMPLE_HARBOUR_CORPUS);
    setSource('Sample dataset · 50 sentences about a harbour town');
    setFileError(null);
    resetModelState();
  };

  const handleFile = async (file: File) => {
    setFileError(null);
    try {
      const { text, name, note } = await readDatasetFile(file);
      setCorpus(text);
      setSource(`${name} · ${note}`);
      resetModelState();
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'I could not read that file.');
    }
  };

  const runTraining = (nextLevel = level, nextOrder = order) => {
    if (!corpus.trim()) {
      setTrainError('Load or paste a dataset first.');
      return;
    }
    setTrainError(null);
    setTraining(true);
    window.setTimeout(() => {
      try {
        const trained = trainNgramModel(corpus, { order: nextOrder, level: nextLevel });
        setModel(trained);
        setTrainedOnCorpus(corpus);
        setTyped('');
      } catch (err) {
        setTrainError(err instanceof Error ? err.message : 'Training failed on that dataset.');
      } finally {
        setTraining(false);
      }
    }, 40);
  };

  const livePrediction = useMemo(() => {
    if (!model) return null;
    return predictNextTokens(model, typed, 6);
  }, [model, typed]);

  const dirty = Boolean(model) && trainedOnCorpus !== corpus;

  return (
    <>
      <PageHeader
        eyebrow="Model 01 · language model"
        title="Next-word predictor"
        description="A real n-gram model built from your dataset, entirely in this browser. It counts how often every word follows every context, then turns those counts into probabilities for what comes next."
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <SectionCard
            eyebrow="Step 01"
            title="Provide the training data"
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
              accept=".txt,.md,.csv,.json,.tsv"
              hint="Drop your dataset here, or click to choose a file"
              detail="Text · Markdown · CSV · JSON"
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
              value={corpus}
              onChange={(e) => {
                const val = e.target.value;
                setCorpus(val);
                setSource(
                  val.trim()
                    ? `Pasted dataset · ${val.length.toLocaleString()} characters`
                    : 'No dataset loaded yet'
                );
              }}
              placeholder="Paste sentences, paragraphs or a whole corpus here. One sentence per line gives the cleanest context boundaries."
              className="thin-scroll min-h-[160px] resize-y bg-background/50 font-mono text-[12.5px] leading-relaxed"
            />

            <p className="mt-3 font-mono text-[11px] text-muted-foreground">{source}</p>
          </SectionCard>

          {fileError ? <Notice>{fileError}</Notice> : null}

          <SectionCard eyebrow="Step 02" title="Train the model">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel>Prediction mode</FieldLabel>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {PREDICTION_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setLevel(m.id);
                        if (model) runTraining(m.id, order);
                      }}
                      className={cn(
                        'rounded-lg border px-3 py-2 text-[13px] transition-colors duration-200 cursor-pointer',
                        level === m.id
                          ? 'border-primary bg-primary/10 text-foreground'
                          : 'border-border text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <FieldLabel>Context window</FieldLabel>
                <Select
                  className="mt-2"
                  value={String(order)}
                  onValueChange={(val) => {
                    const next = Number(val);
                    setOrder(next);
                    if (model) runTraining(level, next);
                  }}
                  options={CONTEXT_OPTIONS}
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
              <Button
                onClick={() => runTraining()}
                disabled={training || !corpus.trim()}
                className="gap-2"
              >
                {training ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
                {model ? 'Retrain' : 'Train model'}
              </Button>
              <p className="font-mono text-[11px] text-muted-foreground">
                {corpus.trim()
                  ? `${corpus.length.toLocaleString()} characters ready`
                  : 'No dataset loaded yet'}
              </p>
            </div>

            {trainError ? (
              <div className="mt-4">
                <Notice>{trainError}</Notice>
              </div>
            ) : null}

            {dirty && model && !trainError ? (
              <div className="mt-4">
                <Notice tone="info">
                  The dataset changed since the last run — retrain to include it.
                </Notice>
              </div>
            ) : null}

            {model ? (
              <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <StatTile label="Tokens" value={model.tokenCount.toLocaleString()} />
                <StatTile
                  label="Vocabulary"
                  value={model.vocab.toLocaleString()}
                  hint={model.level === 'char' ? 'distinct characters' : 'distinct words'}
                />
                <StatTile label="Contexts" value={model.distinctContexts.toLocaleString()} />
                <StatTile label="Sentences" value={model.sentenceCount.toLocaleString()} />
                <StatTile
                  label="Top-1 hit rate"
                  value={formatRate(model.metrics?.top1)}
                  hint={model.metrics ? 'on held-out text' : 'needs 40+ sentences'}
                />
                <StatTile
                  label="Top-3 hit rate"
                  value={formatRate(model.metrics?.top3)}
                  hint={model.metrics ? `${model.metrics.scored} words scored` : 'needs 40+ sentences'}
                />
              </div>
            ) : null}
          </SectionCard>
        </div>

        <div className="lg:sticky lg:top-24 lg:self-start">
          {!model || !livePrediction ? (
            <SectionCard eyebrow="Step 03" title="Predict the next word">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Train a model and this becomes a live predictor: type a phrase and watch the
                probability of every candidate rise and fall.
              </p>
            </SectionCard>
          ) : (
            <SectionCard
              eyebrow="Step 03"
              title="Predict the next word"
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-2 text-muted-foreground"
                  onClick={() => setTyped('')}
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear
                </Button>
              }
            >
              <Textarea
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Start a sentence — or leave it empty to see how the model opens one…"
                className="thin-scroll min-h-[92px] resize-y bg-background/50 font-mono text-[13px] leading-relaxed"
              />

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
                <span>
                  context:{' '}
                  <span className="text-foreground">
                    {livePrediction.contextUsed.length
                      ? livePrediction.contextUsed.join(model.level === 'char' ? '' : ' ')
                      : 'nothing yet'}
                  </span>
                </span>
                <span>{livePrediction.candidates} candidates</span>
                <span>
                  {livePrediction.backedOff ? 'backed off to a shorter context' : 'exact context match'}
                </span>
              </div>

              <div className="mt-5">
                <ProbabilityBars
                  rows={livePrediction.predictions}
                  onPick={(token) => setTyped((prev) => appendPredictedToken(prev, token, model.level))}
                />
                <p className="mt-3 text-[11px] text-muted-foreground">
                  Click any candidate to append it and predict again.
                </p>
              </div>

              <div className="mt-6 border-t border-border pt-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      Temperature
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {temperature.toFixed(2)} ·{' '}
                      {temperature < 0.15
                        ? 'always the top pick'
                        : temperature > 0.85
                        ? 'adventurous'
                        : 'balanced'}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    className="gap-2"
                    disabled={generating}
                    onClick={() => {
                      setGenerating(true);
                      window.setTimeout(() => {
                        const extra = generateContinuation(model, typed, {
                          maxTokens: 20,
                          temperature,
                        });
                        setTyped((prev) =>
                          appendContinuation(prev, extra, model.level).trimEnd() + (prev ? ' ' : '')
                        );
                        setGenerating(false);
                      }, 30);
                    }}
                  >
                    {generating ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <WandSparkles className="h-3.5 w-3.5" />
                    )}
                    Continue 20 tokens
                  </Button>
                </div>

                <RangeSlider
                  className="mt-4"
                  value={temperature}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={setTemperature}
                />
              </div>
            </SectionCard>
          )}
        </div>
      </div>
    </>
  );
}
