import sharp from 'sharp';
import { mediaUnreadable } from 'src/products/domain/product.errors';
import { ThemeImagePlace } from '../domain/theme';

// Medidas exactas por lugar: el servidor siempre recorta y redimensiona, aunque el cliente ya haya encuadrado.
const PLACE_SPECS: Record<
  ThemeImagePlace,
  { width: number; height: number; quality: number }
> = {
  logo: { width: 256, height: 256, quality: 80 },
  banner: { width: 1500, height: 500, quality: 78 },
  background: { width: 720, height: 1280, quality: 70 },
};

export const processThemeImage = async (
  buffer: Buffer,
  place: ThemeImagePlace,
): Promise<Buffer> => {
  const { width, height, quality } = PLACE_SPECS[place];
  try {
    // Igual que las imágenes de producto: un archivo chico puede decodificar a un bitmap enorme (~40 MP).
    return await sharp(buffer, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width, height, fit: 'cover', position: 'centre' })
      .webp({ quality })
      .toBuffer();
  } catch {
    throw mediaUnreadable();
  }
};
