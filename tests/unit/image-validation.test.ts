// Validação de imagem do servidor (supabase/functions/_shared/image.ts), testada sem Deno.
import { describe, expect, it } from 'vitest';
import { shouldRemoveAfterRegisterError } from '../../supabase/functions/_shared/compensation';
import { inspectImage, MAX_IMAGE_BYTES } from '../../supabase/functions/_shared/image';
import { makeJpeg, makePng } from '../support/images';

describe('inspectImage', () => {
  it('aceita PNG e JPEG válidos e informa tipo real e dimensões', () => {
    expect(inspectImage(makePng(4, 3))).toEqual({
      ok: true,
      info: { mime: 'image/png', ext: 'png', width: 4, height: 3 },
    });
    expect(inspectImage(makeJpeg(640, 480))).toEqual({
      ok: true,
      info: { mime: 'image/jpeg', ext: 'jpg', width: 640, height: 480 },
    });
  });

  it('recusa conteúdo que não é imagem, mesmo com nome/tipo declarado de imagem', () => {
    expect(inspectImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toEqual({
      ok: false,
      error: 'unsupported_type',
    });
    expect(inspectImage(new TextEncoder().encode('%PDF-1.7'))).toMatchObject({ ok: false, error: 'unsupported_type' });
    expect(inspectImage(new Uint8Array())).toMatchObject({ ok: false, error: 'empty' });
  });

  it('recusa metadados sensíveis (EXIF em JPEG, texto em PNG)', () => {
    expect(inspectImage(makeJpeg(4, 3, true))).toMatchObject({ ok: false, error: 'metadata_present' });
    const text = new TextEncoder().encode('GPS\0-23.5,-46.6');
    expect(inspectImage(makePng(4, 3, [['tEXt', text]]))).toMatchObject({ ok: false, error: 'metadata_present' });
  });

  it('recusa arquivo truncado, acima do limite ou com dimensões inválidas', () => {
    expect(inspectImage(makePng().slice(0, 30))).toMatchObject({ ok: false, error: 'malformed' });
    expect(inspectImage(makeJpeg().slice(0, -2))).toMatchObject({ ok: false, error: 'malformed' });
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(makePng());
    expect(inspectImage(big)).toMatchObject({ ok: false, error: 'too_large' });
    expect(inspectImage(makeJpeg(9000, 10))).toMatchObject({ ok: false, error: 'bad_dimensions' });
  });

  it('percorre o arquivo até o terminador: metadados entre varreduras ou bytes extras são recusados', () => {
    const jpeg = makeJpeg(4, 3);
    const com = [0xff, 0xfe, 0x00, 0x08, 0x47, 0x50, 0x53, 0x3a, 0x2d, 0x32];
    const withCom = new Uint8Array([...jpeg.slice(0, -2), ...com, 0xff, 0xd9]);
    expect(inspectImage(withCom)).toMatchObject({ ok: false, error: 'metadata_present' });
    const app13 = [0xff, 0xed, 0x00, 0x04, 0x00, 0x00];
    const withApp = new Uint8Array([...jpeg.slice(0, -2), ...app13, 0xff, 0xd9]);
    expect(inspectImage(withApp)).toMatchObject({ ok: false, error: 'metadata_present' });
    expect(inspectImage(new Uint8Array([...jpeg, 0x47, 0x50, 0x53]))).toMatchObject({ ok: false, error: 'malformed' });
    expect(inspectImage(new Uint8Array([...makePng(), 0x00]))).toMatchObject({ ok: false, error: 'malformed' });
    // Chunk ancilar fora da lista de permissão (perfil ICC com texto) e chunk privado.
    expect(inspectImage(makePng(4, 3, [['iCCP', new Uint8Array([0x61, 0, 0])]]))).toMatchObject({
      ok: false,
      error: 'metadata_present',
    });
    expect(inspectImage(makePng(4, 3, [['prVt', new Uint8Array([1])]]))).toMatchObject({
      ok: false,
      error: 'metadata_present',
    });
    // APP2 (perfil ICC com texto descritivo) e APP0 com miniatura ou identificador diferente.
    const icc = [0xff, 0xe2, 0x00, 0x10, ...[...'ICC_PROFILE'].map((c) => c.charCodeAt(0)), 0, 1, 1];
    const withIcc = new Uint8Array([0xff, 0xd8, ...icc, ...jpeg.slice(2)]);
    expect(inspectImage(withIcc)).toMatchObject({ ok: false, error: 'metadata_present' });
    const thumb = new Uint8Array(jpeg);
    thumb[18] = 1; // miniatura 1x1 declarada no APP0
    expect(inspectImage(thumb)).toMatchObject({ ok: false, error: 'metadata_present' });
    // Bytes literais (FF00) e RST dentro da varredura são aceitos.
    const scan = new Uint8Array([...jpeg.slice(0, -3), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd9]);
    expect(inspectImage(scan)).toMatchObject({ ok: true });
  });
});

describe('shouldRemoveAfterRegisterError', () => {
  it('remove só em recusa conhecida do banco; resultado ambíguo preserva o objeto', () => {
    for (const code of ['42501', '22023', 'PT404', 'PT409', '23505']) {
      expect(shouldRemoveAfterRegisterError(code)).toBe(true);
    }
    for (const code of ['08007', '08006', '40001', 'XX000', '', undefined, null]) {
      expect(shouldRemoveAfterRegisterError(code)).toBe(false);
    }
  });
});

describe('inspectImage com limite próprio (comprovantes financeiros: 10 MB)', () => {
  it('aplica o limite recebido e mantém 5 MB como padrão das fotos', () => {
    const png = makePng(4, 3);
    expect(inspectImage(png, png.length - 1)).toEqual({ ok: false, error: 'too_large' });
    expect(inspectImage(png, png.length).ok).toBe(true);
    expect(MAX_IMAGE_BYTES).toBe(5 * 1024 * 1024);
  });
});
