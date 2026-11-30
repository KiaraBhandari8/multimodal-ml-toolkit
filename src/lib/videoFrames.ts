const MAX_FRAME_WIDTH = 960;

export type MediaKind = 'image' | 'audio' | 'video';

export function detectMediaKind(mimeType: string): MediaKind | null {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('video/')) return 'video';
  return null;
}

export async function fileToBase64(file: Blob): Promise<{ mimeType: string; data: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        mimeType: file.type || 'application/octet-stream',
        data: base64,
      });
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export async function extractVideoFrames(file: File, count = 3): Promise<File[]> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = objectUrl;
  video.muted = true;
  video.playsInline = true;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('I could not read this video file.'));
    });

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable in this browser.');
    }

    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const timestamps = Array.from({ length: count }, (_, idx) =>
      duration > 0.4 ? (duration * (idx + 0.5)) / count : 0
    );

    const frames: File[] = [];
    for (const ts of timestamps) {
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
        video.currentTime = Math.min(Math.max(ts, 0), Math.max(duration - 0.05, 0));
      });

      const scale = video.videoWidth > MAX_FRAME_WIDTH ? MAX_FRAME_WIDTH / video.videoWidth : 1;
      canvas.width = Math.max(2, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.85)
      );
      if (blob) {
        frames.push(new File([blob], `frame-${frames.length + 1}.jpg`, { type: 'image/jpeg' }));
      }
    }

    if (!frames.length) {
      throw new Error('I could not pull any frames out of this video.');
    }
    return frames;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
