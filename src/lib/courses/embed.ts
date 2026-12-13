/**
 * Extract a Google Drive file ID from common Drive sharing URLs and return
 * the embeddable `/preview` URL (suitable for PDFs, videos, and files in iframes).
 */
export function googleDrivePreviewUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.hostname !== 'drive.google.com' && parsed.hostname !== 'drive.usercontent.google.com') {
    return null;
  }

  let fileId: string | null = null;

  const filePathMatch = parsed.pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
  if (filePathMatch) {
    fileId = filePathMatch[1];
  } else if (parsed.pathname === '/open' || parsed.pathname === '/uc' || parsed.pathname === '/download') {
    const idParam = parsed.searchParams.get('id')?.trim();
    if (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam)) {
      fileId = idParam;
    }
  }

  if (!fileId) return null;

  const resourceKey = parsed.searchParams.get('resourcekey');
  const base = `https://drive.google.com/file/d/${fileId}/preview`;
  return resourceKey ? `${base}?resourcekey=${encodeURIComponent(resourceKey)}` : base;
}

/**
 * Convert a Canva, Google Slides, Google Docs, Google Drive (PDF/file), or direct URL
 * into an iframe-embeddable URL for the session viewer.
 */
export function resolveMaterialEmbedUrl(tab: 'slides' | 'notes', rawUrl: string): string {
  const raw = rawUrl.trim();
  const drivePreview = googleDrivePreviewUrl(raw);
  if (drivePreview) return drivePreview;

  if (tab === 'slides') {
    if (raw.includes('canva.com') && !raw.includes('embed')) {
      return raw.includes('?') ? `${raw}&embed` : `${raw}?embed`;
    }
    if (raw.includes('docs.google.com/presentation') && (raw.includes('/edit') || raw.includes('/view'))) {
      return raw.replace(/\/(edit|view).*$/, '/embed');
    }
    return raw;
  }

  if (raw.includes('docs.google.com/document') && raw.includes('/pub') && !raw.includes('embedded=true')) {
    return raw.includes('?') ? `${raw}&embedded=true` : `${raw}?embedded=true`;
  }
  if (raw.includes('docs.google.com/document') && (raw.includes('/edit') || raw.includes('/view'))) {
    return raw.replace(/\/(edit|view).*$/, '/preview');
  }
  if (raw.includes('docs.google.com/spreadsheets') && (raw.includes('/edit') || raw.includes('/view'))) {
    return raw.replace(/\/(edit|view).*$/, '/preview');
  }
  return raw;
}
