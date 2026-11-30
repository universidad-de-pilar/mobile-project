import { UnprocessableEntityException } from '@nestjs/common';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { LocalThemeImageStorage } from 'src/catalog-theme/infraestructure/local-theme-image-storage';

const solid = (
  width: number,
  height: number,
  format: 'png' | 'jpeg' | 'webp' = 'png',
) =>
  sharp({ create: { width, height, channels: 3, background: '#ff0000' } })
    .toFormat(format)
    .toBuffer();

describe('LocalThemeImageStorage', () => {
  let dir: string;
  const storage = new LocalThemeImageStorage();

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'theme-uploads-'));
    process.env.UPLOADS_DIR = dir;
  });
  afterEach(async () => {
    delete process.env.UPLOADS_DIR;
    await rm(dir, { recursive: true, force: true });
  });

  const metaOf = async (imagePath: string) =>
    sharp(await readFile(join(dir, imagePath))).metadata();

  it.each([
    ['logo', 256, 256],
    ['banner', 1500, 500],
    ['background', 720, 1280],
  ] as const)(
    'guarda %s en WebP con las medidas exactas %ix%i',
    async (place, width, height) => {
      const imagePath = await storage.save(
        't1',
        await solid(40, 90, 'jpeg'),
        place,
      );

      expect(imagePath).toMatch(/^t1\/themes\/[0-9a-f-]{36}\.webp$/);
      const meta = await metaOf(imagePath);
      expect(meta.format).toBe('webp');
      expect({ width: meta.width, height: meta.height }).toEqual({
        width,
        height,
      });
      // El presupuesto de Lighthouse movil exige imagenes de hasta 600 KB.
      expect(meta.size).toBeLessThan(600 * 1024);
    },
  );

  it('recorta en el centro una imagen con otra proporcion', async () => {
    const imagePath = await storage.save('t1', await solid(1000, 200), 'banner');

    const meta = await metaOf(imagePath);
    expect({ width: meta.width, height: meta.height }).toEqual({
      width: 1500,
      height: 500,
    });
  });

  it('falla con MEDIA_UNREADABLE si los bytes no se pueden decodificar y no deja archivos', async () => {
    const corrupt = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(32, 1),
    ]);

    const error: any = await storage
      .save('t1', corrupt, 'logo')
      .catch((e) => e);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(error.getResponse()).toMatchObject({ code: 'MEDIA_UNREADABLE' });
    await expect(stat(join(dir, 't1'))).rejects.toThrow();
  });

  it('borra el archivo y tolera que ya no exista', async () => {
    const imagePath = await storage.save('t1', await solid(50, 50), 'logo');

    await storage.remove(imagePath);
    await expect(stat(join(dir, imagePath))).rejects.toThrow();
    await expect(storage.remove(imagePath)).resolves.toBeUndefined();
  });
});
