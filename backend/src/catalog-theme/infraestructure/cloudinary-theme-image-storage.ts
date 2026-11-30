import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { removeMedia, uploadMedia } from 'src/media/cloudinary-media';
import { IThemeImageStorage } from '../application/ports/theme-image-storage';
import { ThemeImagePlace } from '../domain/theme';
import { processThemeImage } from './process-theme-image';

export class CloudinaryThemeImageStorage implements IThemeImageStorage {
  private readonly logger = new Logger(CloudinaryThemeImageStorage.name);

  async save(
    tenantId: string,
    buffer: Buffer,
    place: ThemeImagePlace,
  ): Promise<string> {
    const output = await processThemeImage(buffer, place);
    const imagePath = `${tenantId}/themes/${randomUUID()}.webp`;
    await uploadMedia(imagePath, output);
    return imagePath;
  }

  // Se llama después del cambio en la base; un archivo huérfano es preferible a fallar la petición.
  async remove(imagePath: string): Promise<void> {
    try {
      await removeMedia(imagePath);
    } catch (error) {
      this.logger.warn(
        `Could not remove theme image ${imagePath}: ${(error as Error).message}`,
      );
    }
  }
}
