import { useEffect, useMemo, useState } from 'react';
import { LoaderCircle, ScanEye } from 'lucide-react';
import {
  Button,
  DropZone,
  FieldLabel,
  Notice,
  PageHeader,
  SectionCard,
  Textarea,
} from '@/src/components/ui/UiPrimitives';
import {
  MediaKind,
  detectMediaKind,
  extractVideoFrames,
  fileToBase64,
} from '@/src/lib/videoFrames';

const DEFAULT_CATEGORIES =
  'person, animal, vehicle, food, landscape, indoor scene, document, artwork';

interface MediaAnalysisResult {
  category: string;
  confidence: number;
  description: string;
  observations?: string[];
  transcript?: string;
}

function MediaPreview({
  kind,
  url,
  name,
}: {
  kind: MediaKind | null;
  url: string | null;
  name: string;
}) {
  if (!url) return null;
  if (kind === 'audio') {
    return (
      <div className="mt-4 rounded-lg border border-border bg-background/50 p-3">
        <p className="mb-2 truncate font-mono text-[11px] text-muted-foreground">{name}</p>
        <audio src={url} controls className="w-full" />
      </div>
    );
  }
  if (kind === 'video') {
    return (
      <video
        src={url}
        controls
        className="mt-4 max-h-[260px] w-full rounded-lg border border-border bg-black"
      />
    );
  }
  return (
    <img
      src={url}
      alt={name}
      referrerPolicy="no-referrer"
      className="mt-4 max-h-[260px] w-full rounded-lg border border-border object-contain"
    />
  );
}

export function MediaAnalyzerPage() {
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<MediaKind | null>(null);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [stage, setStage] = useState('');
  const [result, setResult] = useState<MediaAnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const parsedCategories = useMemo(
    () =>
      categories
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
    [categories]
  );

  const working = status === 'working';

  const handleAnalyze = async () => {
    if (!file || !kind) return;
    if (parsedCategories.length < 2) {
      setError('Add at least two categories, separated by commas.');
      setStatus('error');
      return;
    }

    setStatus('working');
    setError(null);
    setResult(null);

    try {
      let encodedFiles: { mimeType: string; data: string }[] = [];
      let requestKind: 'image' | 'audio' | 'frames' = kind === 'video' ? 'frames' : kind;

      if (kind === 'video') {
        setStage('Pulling frames out of your video…');
        const frames = await extractVideoFrames(file, 3);
        setStage('Uploading the sampled frames…');
        encodedFiles = await Promise.all(frames.map((f) => fileToBase64(f)));
        requestKind = 'frames';
      } else {
        setStage('Uploading your file…');
        encodedFiles = [await fileToBase64(file)];
      }

      setStage(
        kind === 'audio'
          ? 'Transcribing the audio, then interpreting it…'
          : 'Looking at what is happening…'
      );

      const response = await fetch('/api/analyze-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: encodedFiles,
          kind: requestKind,
          categories: parsedCategories,
        }),
      });

      const data = await response.json();
      if (!response.ok || data?.error) {
        throw new Error(data?.error || 'Something went wrong while analysing that file.');
      }

      setResult(data as MediaAnalysisResult);
      setStatus('done');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong while analysing that file.'
      );
      setStatus('error');
    } finally {
      setStage('');
    }
  };

  const confidencePct = result ? Math.round((Number(result.confidence) || 0) * 100) : 0;

  return (
    <>
      <PageHeader
        eyebrow="Model 03 · multimodal"
        title="Media analyzer"
        description="Hand it an image, an audio clip or a video and it tells you what is happening, then files it under a category you choose. Your uploads stay private to this app."
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <SectionCard eyebrow="Step 01" title="Give it something to look at">
          <DropZone
            accept="image/*,audio/*,video/*"
            hint="Drop an image, audio clip or video here"
            detail="JPG · PNG · WEBP · MP3 · WAV · M4A · MP4 · MOV"
            onFile={(selected) => {
              setFile(selected);
              setKind(detectMediaKind(selected.type));
              setResult(null);
              setError(null);
              setStatus('idle');
            }}
          />

          {file ? <MediaPreview kind={kind} url={previewUrl} name={file.name} /> : null}

          {file && !kind ? (
            <div className="mt-4">
              <Notice>I can read image, audio and video files only.</Notice>
            </div>
          ) : null}

          <div className="mt-6">
            <FieldLabel>Categories to sort into</FieldLabel>
            <Textarea
              value={categories}
              onChange={(e) => setCategories(e.target.value)}
              className="thin-scroll mt-2 min-h-[70px] resize-y bg-background/50 font-mono text-[12.5px] leading-relaxed"
            />
            {parsedCategories.length ? (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {parsedCategories.map((cat) => (
                  <span
                    key={cat}
                    className="rounded border border-border bg-background/60 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                  >
                    {cat}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-[11px] text-muted-foreground">
                Separate at least two categories with commas.
              </p>
            )}
          </div>

          <Button
            className="mt-5 w-full gap-2 sm:w-auto"
            onClick={handleAnalyze}
            disabled={!file || !kind || working}
          >
            {working ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ScanEye className="h-3.5 w-3.5" />
            )}
            {working ? 'Analysing…' : 'Describe and classify'}
          </Button>

          {working && stage ? (
            <p className="mt-3 font-mono text-[11px] text-muted-foreground">{stage}</p>
          ) : null}

          {error ? (
            <div className="mt-4">
              <Notice>{error}</Notice>
            </div>
          ) : null}

          <ul className="mt-6 space-y-1.5 text-[11px] leading-relaxed text-muted-foreground">
            <li>
              · Images are read directly, so the description comes from what is visible in the frame.
            </li>
            <li>· Video is sampled into three frames and described from those.</li>
            <li>· Audio is transcribed first, then described and classified from the transcript.</li>
          </ul>
        </SectionCard>

        <div className="lg:sticky lg:top-24 lg:self-start">
          {!result ? (
            <SectionCard eyebrow="Step 02" title="What is happening">
              <p className="text-sm leading-relaxed text-muted-foreground">
                The description and the category it was sorted into will appear here.
              </p>
            </SectionCard>
          ) : (
            <SectionCard eyebrow="Step 02" title="What is happening">
              <div className="rounded-lg border border-primary/40 bg-primary/10 px-4 py-3">
                <div className="flex items-baseline justify-between gap-4">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      Category
                    </p>
                    <p className="mt-1 font-heading text-xl tracking-tight text-foreground">
                      {result.category || 'Unclassified'}
                    </p>
                  </div>
                  <p className="font-mono text-sm tabular-nums text-primary">{confidencePct}%</p>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-700"
                    style={{ width: `${Math.max(3, Math.min(100, confidencePct))}%` }}
                  />
                </div>
              </div>

              <div className="mt-5">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  Description
                </p>
                <p className="mt-2 whitespace-pre-line text-[14px] leading-relaxed text-foreground">
                  {result.description || 'No description came back.'}
                </p>
              </div>

              {result.observations && result.observations.length ? (
                <div className="mt-5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                    Why that category
                  </p>
                  <ul className="mt-2 space-y-2">
                    {result.observations.map((obs, idx) => (
                      <li
                        key={idx}
                        className="flex gap-2.5 text-[13px] leading-relaxed text-muted-foreground"
                      >
                        <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-accent" />
                        <span>{obs}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {result.transcript ? (
                <div className="mt-5 border-t border-border pt-5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                    Transcript
                  </p>
                  <p className="thin-scroll mt-2 max-h-40 overflow-auto whitespace-pre-line font-mono text-[12px] leading-relaxed text-muted-foreground">
                    {result.transcript}
                  </p>
                </div>
              ) : null}
            </SectionCard>
          )}
        </div>
      </div>
    </>
  );
}
