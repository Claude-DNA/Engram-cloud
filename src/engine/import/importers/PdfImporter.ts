import { chunkText } from '../ChunkManager';
import { generateUUIDv7 as generateId } from '../../../lib/uuid';
import type { ImportChunk } from '../types';

import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

/** Extract PDF text locally; never decode the binary PDF as text or send it to a service. */
async function extractPdfText(file: File): Promise<string> {
  const { PDFParse } = await import('pdf-parse');
  PDFParse.setWorker(workerUrl);
  const parser = new PDFParse({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    return (await parser.getText()).text;
  } finally {
    await parser.destroy();
  }
}

export async function parse(file: File, jobId: string): Promise<ImportChunk[]> {
  const text = await extractPdfText(file);
  if (!text.trim()) return [];

  const subChunks = chunkText(text, jobId, false);
  return subChunks.map((c, i) => ({
    ...c,
    id: generateId(),
    index: i,
    metadata: { source: 'pdf', fileName: file.name },
  }));
}
