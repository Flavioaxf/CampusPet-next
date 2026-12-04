import { describe, expect, it } from 'vitest';
import { ImagePrepError, stripJpegHeaderMetadata } from './image-resize';

const seg = (marker: number, payload: number[]) => [0xff, marker, 0, payload.length + 2, ...payload];
const app0 = seg(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const sof = seg(0xc0, [8, 0, 3, 0, 4, 1, 1, 0x11, 0]);
const sos = [...seg(0xda, [1, 1, 0, 0, 0x3f, 0]), 0x12, 0xff, 0x00, 0xff, 0xd9];

describe('stripJpegHeaderMetadata', () => {
  it('remove APP1, APP2 e COM do cabeçalho e preserva APP0, codificação e dados', () => {
    const input = new Uint8Array([
      0xff,
      0xd8,
      ...app0,
      ...seg(0xe2, [0x49, 0x43, 0x43]),
      ...seg(0xe1, [0x45, 0x78, 0x69, 0x66]),
      ...seg(0xfe, [0x47, 0x50, 0x53]),
      ...sof,
      ...sos,
    ]);
    expect(Array.from(stripJpegHeaderMetadata(input))).toEqual([0xff, 0xd8, ...app0, ...sof, ...sos]);
  });

  it('recusa estrutura que não é JPEG', () => {
    expect(() => stripJpegHeaderMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow(ImagePrepError);
    expect(() => stripJpegHeaderMetadata(new Uint8Array([0xff, 0xd8, ...app0]))).toThrow(ImagePrepError);
  });
});
