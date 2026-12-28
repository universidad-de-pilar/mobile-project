import React from 'react';
import { Composition, staticFile } from 'remotion';
import { DURATION, Presentacion } from './Presentacion';
import { Reel, REEL_DURATION } from './Reel';
import { ReelQr } from './ReelQr';
import { FPS } from './theme';

// prepare-media.mjs escribe public/media-manifest.json con los clips presentes (los ausentes se ven como "FALTA CLIP").
const loadManifest = async (): Promise<Record<string, boolean>> => {
  try {
    const res = await fetch(staticFile('media-manifest.json'));
    if (!res.ok) return {};
    const json = (await res.json()) as { files?: Record<string, boolean> };
    return json.files ?? {};
  } catch {
    return {};
  }
};

const mediaProps = async () => {
  const available = await loadManifest();
  return { props: { hasMusic: Boolean(available['ai/musica.mp3']), available } };
};

export const Root: React.FC = () => (
  <>
    <Composition
      id="Presentacion"
      component={Presentacion}
      durationInFrames={DURATION}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ hasMusic: false, available: {} }}
      calculateMetadata={mediaProps}
    />
    <Composition
      id="Reel"
      component={Reel}
      durationInFrames={REEL_DURATION}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={{ hasMusic: false, available: {} }}
      calculateMetadata={mediaProps}
    />
    <Composition
      id="ReelQr"
      component={ReelQr}
      durationInFrames={REEL_DURATION}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={{ hasMusic: false, available: {} }}
      calculateMetadata={mediaProps}
    />
  </>
);
