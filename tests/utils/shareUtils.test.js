import { describe, expect, it, vi } from 'vitest';

describe('ShareUtils', () => {
  it('creates a URL that decompresses to the same text', async () => {
    const text = JSON.stringify({ text: 'é→😀', list: Array.from({ length: 300 }, (_, i) => i * 7919) });
    const url = new URL(await ShareUtils.generateShareUrl(text));
    const payload = url.hash.replace('#share=', '');
    expect(payload).toMatch(/^[\w-]+$/);
    expect(await ShareUtils.decompress(payload)).toBe(text);
  });

  it('encodes bytes in URL-safe base64 without padding', () => {
    const bytes = new Uint8Array([251, 255, 254, 1]);
    expect(ShareUtils.bytesToBase64Url(bytes)).toBe('-__-AQ');
    expect([...ShareUtils.base64UrlToBytes('-__-AQ')]).toEqual([...bytes]);
  });

  it('reports a browser without compression streams', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    vi.stubGlobal('DecompressionStream', undefined);
    await expect(ShareUtils.compress('{}')).rejects.toThrow('CompressionStream is not supported');
    await expect(ShareUtils.decompress('AA')).rejects.toThrow('DecompressionStream is not supported');
  });
});
