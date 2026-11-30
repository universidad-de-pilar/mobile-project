import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { uploadsDir } from 'src/media/uploads-dir';
import { IThemeImageStorage } from '../application/ports/theme-image-storage';
import { ThemeImagePlace } from '../domain/theme';
import { processThemeImage } from './process-theme-image';

@Injectable()
export class LocalThemeImageStorage implements IThemeImageStorage {
  private readonly logger = new Logger(LocalThemeImageStorage.name);

  async save(
    tenantId: string,
    buffer: Buffer,
    place: ThemeImagePlace,
  ): Promise<string> {
    const output = await processThemeImage(buffer, place);

    const imagePath = `${tenantId}/themes/${randomUUID()}.webp`;
    const file = join(uploadsDir(), imagePath);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, output);
    return imagePath;
  }

  // Se llama después del cambio en la base; un archivo huérfano es preferible a fallar la petición.
  async remove(imagePath: string): Promise<void> {
    try {
      await rm(join(uploadsDir(), imagePath), { force: true });
    } catch (error) {
      this.logger.warn(
        `Could not remove theme image ${imagePath}: ${(error as Error).message}`,
      );
    }
  }
}
