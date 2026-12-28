import React from 'react';
import {
  AbsoluteFill,
  Html5Audio,
  Img,
  interpolate,
  OffthreadVideo,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { linearTiming, TransitionSeries } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { slide } from '@remotion/transitions/slide';
import { Callout } from './Callout';
import { ClipScreen, Laptop, Mask, Placeholder, Phone, Screen, Tv } from './devices';
import { Logo, StoreIcon } from './Logo';
import { Colors, FPS, Fonts, TRANSITION } from './theme';

// Cortes anclados a la música (ai/musica.mp3, 71.37 s = 2141 frames).
// Grilla de negras de la v3: 16.36 frames/negra (~110 bpm), primera negra en el frame 5.
const BEAT = 16.36;
const BEAT0 = 5;
export const cut = (beat: number) => Math.round(BEAT0 + BEAT * beat);
const TOTAL = 2141;
// Negra donde empieza cada sección: apertura, giro, menú, pagos, pantallas, backoffice, cierre, outro.
const BEATS = [0, 12, 18, 48, 62, 77, 114, 123];
const CUTS = BEATS.map((b, i) => (i === 0 ? 0 : cut(b)));
// Cada sección arranca TRANSITION/2 antes del corte para que el golpe caiga en mitad de la transición.
const START = CUTS.map((c, i) => (i === 0 ? 0 : c - TRANSITION / 2));
const D = START.map((s, i) => (i < START.length - 1 ? START[i + 1] + TRANSITION - s : TOTAL - s));
export const DURATION = TOTAL;

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const t = linearTiming({ durationInFrames: TRANSITION });

type Media = Record<string, boolean>;

const useRise = (from: number) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - from, fps, config: { damping: 18, stiffness: 110 } });
  return { opacity: p, transform: `translateY(${(1 - p) * 40}px)` };
};

const lightBg = `radial-gradient(circle at 80% 20%, ${Colors.primarySoft} 0%, ${Colors.bg} 55%)`;
const dot = <span style={{ color: Colors.primary }}>.</span>;
// El pie del menú lateral (nombre del dueño y email) ocupa x 0..464, y 962..1080 del clip de 1920x1080.
const FOOTER_MASK: Mk = { x: 0, y: 962, w: 464, h: 118, after: 0, bg: '#FFFFFF' };

// Video IA a pantalla completa, sin audio propio, con texto abajo sobre degradado oscuro.
const Full: React.FC<{ src: string; available: Media; from?: number; dark?: boolean; children: React.ReactNode }> = ({
  src,
  available,
  from = 0,
  dark,
  children,
}) => {
  const frame = useCurrentFrame();
  const rise = useRise(24);
  const title = (
    <div
      style={{
        ...rise,
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 100,
        textAlign: 'center',
        padding: '0 200px',
        fontFamily: Fonts.title,
        fontWeight: 800,
        fontSize: 92,
        lineHeight: 1.08,
        letterSpacing: -3,
        color: '#fff',
      }}
    >
      {children}
    </div>
  );
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {available[src] ? (
        <OffthreadVideo
          src={staticFile(src)}
          startFrom={from}
          muted
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: `scale(${1 + frame * 0.0003})`,
            filter: dark ? 'brightness(0.75) saturate(0.7)' : undefined,
          }}
        />
      ) : (
        <Placeholder name={src.split('/').pop() ?? src} variant="full" />
      )}
      <AbsoluteFill style={{ background: 'linear-gradient(0deg, rgba(28,25,23,0.9) 0%, rgba(28,25,23,0.55) 30%, rgba(28,25,23,0) 60%)' }} />
      {title}
    </AbsoluteFill>
  );
};

const Apertura: React.FC<{ available: Media }> = ({ available }) => (
  <Full src="ai/apertura.mp4" available={available} dark>
    ¿Cuánto tiempo pasa tu cliente esperando<span style={{ color: Colors.primary }}>?</span>
  </Full>
);

const Giro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: frame - 4, fps, config: { damping: 12 } });
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 42%, ${Colors.primarySoft} 0%, ${Colors.bg} 60%)`,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 50,
      }}
    >
      <div
        style={{
          ...useRise(8),
          fontFamily: Fonts.title,
          fontWeight: 800,
          fontSize: 150,
          lineHeight: 1.02,
          letterSpacing: -5,
          color: Colors.ink,
          textAlign: 'center',
        }}
      >
        Que no sea
        <br />
        tiempo perdido{dot}
      </div>
      <div style={{ transform: `scale(${0.7 + 0.3 * pop})`, opacity: interpolate(frame, [30, 50], [0, 1], clamp) }}>
        <Logo size={80} />
      </div>
    </AbsoluteFill>
  );
};

const Label: React.FC<{ children: string; dark?: boolean }> = ({ children, dark }) => (
  <div
    style={{
      position: 'absolute',
      top: 56,
      left: 70,
      padding: '12px 28px',
      borderRadius: 999,
      background: dark ? 'rgba(255,255,255,0.12)' : Colors.primarySoft,
      color: dark ? '#fff' : Colors.primary,
      fontFamily: Fonts.title,
      fontWeight: 800,
      fontSize: 30,
      letterSpacing: 1,
      textTransform: 'uppercase',
    }}
  >
    {children}
  </div>
);

// m1 (menú con tema) dura M1 frames a velocidad real y luego entra m2 (combo, extras, carrito y confirmación).
const M1 = 132;
const Menu: React.FC<{ available: Media }> = ({ available }) => (
  <AbsoluteFill style={{ background: lightBg }}>
    <Label>Menú digital</Label>
    <div style={{ position: 'absolute', left: 330, top: 100 }}>
      <Phone height={900}>
        <Sequence durationInFrames={M1} layout="none">
          <ClipScreen src="scenes/mp4/m1-menu.mp4" available={available} variant="phone" />
        </Sequence>
        <Sequence from={M1} layout="none">
          <ClipScreen src="scenes/mp4/m2-pedido.mp4" available={available} variant="phone" />
        </Sequence>
      </Phone>
    </div>
    <div style={{ position: 'absolute', left: 1000, top: 270, width: 780, display: 'flex', flexDirection: 'column', gap: 34 }}>
      <Callout from={14} dimAt={M1 + 2} step={1}>
        Tu menú, con tu marca
      </Callout>
      <Callout from={M1 + 8} dimAt={M1 + 232} step={2}>
        Combos y extras que suman al ticket
      </Callout>
      <Callout from={M1 + 240} step={3}>
        Pedí sin hacer fila
      </Callout>
    </div>
  </AbsoluteFill>
);

// Pagos: celular (p1a elige Mercado Pago y confirma; p1b vuelve cobrado) y notebook (p2 pendiente → cobrado).
// Entre p1a y p1b hay una transición corta: el checkout de Mercado Pago nunca aparece en el video.
const P1A_END = 82;
const P1_TRANSITION = 12;
const P1B_START = P1A_END + P1_TRANSITION;
// La notebook queda en pendiente hasta que el celular muestra el pago; el clip cambia a cobrado en su segundo 1.5.
const P2_FROM = 14;
const P2_PAID = P1B_START + 12;
const PAGE_BG = '#F9F6F1';
// Tapa la barra de desplazamiento y los pedidos de prueba que quedaron debajo del pedido grabado.
const P2_SCROLLBAR: Mk = { x: 1884, y: 130, w: 60, h: 970, after: 0, bg: PAGE_BG };
const p2Rows = (y: number): Mk => ({ x: 468, y, w: 1460, h: 1100 - y, after: 0, bg: PAGE_BG });

const Pagos: React.FC<{ available: Media }> = ({ available }) => {
  const frame = useCurrentFrame();
  const flash = interpolate(frame, [P1A_END - 6, P1A_END + 1, P1B_START - 2, P1B_START + 4], [0, 1, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: lightBg }}>
      <Label>Pagos</Label>
      <div style={{ position: 'absolute', left: 150, top: 124 }}>
        <Phone height={800}>
          <Sequence durationInFrames={P1A_END} layout="none">
            {/* El zoom deja fuera de cuadro la barra de desplazamiento. */}
            <ClipScreen src="scenes/mp4/p1a-elegir.mp4" available={available} variant="phone" zoom={1.025} />
          </Sequence>
          <Sequence from={P1B_START} layout="none">
            <ClipScreen src="scenes/mp4/p1b-pagado.mp4" available={available} variant="phone" />
          </Sequence>
          {flash > 0 ? (
            <AbsoluteFill
              style={{
                opacity: flash,
                background: `radial-gradient(circle at 50% 50%, ${Colors.surface} 0%, ${Colors.primarySoft} 100%)`,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <StoreIcon size={92} />
            </AbsoluteFill>
          ) : null}
        </Phone>
      </div>
      {frame >= P2_FROM ? (
        <div style={{ position: 'absolute', left: 720, top: 180 }}>
          <Laptop width={960}>
            <Sequence from={P2_FROM} durationInFrames={P2_PAID - P2_FROM} layout="none">
              <ClipScreen src="scenes/mp4/p2-pago.mp4" available={available} variant="laptop" rate={0.35}>
                {[FOOTER_MASK, P2_SCROLLBAR, p2Rows(919)].map((m, i) => (
                  <Mask key={i} {...m} startFrame={0} rate={1} />
                ))}
              </ClipScreen>
            </Sequence>
            <Sequence from={P2_PAID} layout="none">
              <ClipScreen src="scenes/mp4/p2-pago.mp4" available={available} variant="laptop" startFrame={60}>
                {[FOOTER_MASK, P2_SCROLLBAR, p2Rows(815)].map((m, i) => (
                  <Mask key={i} {...m} startFrame={60} rate={1} />
                ))}
              </ClipScreen>
            </Sequence>
          </Laptop>
        </div>
      ) : null}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 26, height: 110, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <Callout from={14} to={70}>Paga desde el celular</Callout>
        </div>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <Callout from={86} to={146}>Vos lo ves al instante</Callout>
        </div>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <Callout from={162}>La plata va directo a tu cuenta</Callout>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// Pantallas: arranque breve con el video IA y luego el TV real con el clip del player ya grabado.
const AI_TV_FRAMES = 50;
const Pantallas: React.FC<{ available: Media }> = ({ available }) => {
  const frame = useCurrentFrame();
  if (frame >= AI_TV_FRAMES) {
    return (
      <Sequence from={AI_TV_FRAMES} layout="none">
        <TvReal available={available} />
      </Sequence>
    );
  }
  const opacity = interpolate(frame, [AI_TV_FRAMES - 8, AI_TV_FRAMES], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: '#000', opacity }}>
      {available['ai/tv.mp4'] ? (
        <OffthreadVideo
          src={staticFile('ai/tv.mp4')}
          startFrom={75}
          muted
          style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.75) saturate(0.7)' }}
        />
      ) : (
        <Placeholder name="tv.mp4" variant="full" />
      )}
      <AbsoluteFill style={{ background: 'linear-gradient(0deg, rgba(28,25,23,0.75) 0%, rgba(28,25,23,0) 55%)' }} />
      <Label dark>Pantallas</Label>
    </AbsoluteFill>
  );
};

const TvReal: React.FC<{ available: Media }> = ({ available }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 8], [0.25, 1], clamp);
  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 35% 40%, #44403c 0%, ${Colors.ink} 70%)`, opacity }}>
      <Label dark>Pantallas</Label>
      <div style={{ position: 'absolute', left: 60, top: 200 }}>
        <Tv width={1200}>
          <ClipScreen src="scenes/mp4/t2-player.mp4" available={available} variant="tv" startFrame={36} />
        </Tv>
      </div>
      <div style={{ position: 'absolute', left: 1330, top: 330, width: 520 }}>
        <Callout from={8}>Tus pantallas también venden</Callout>
      </div>
    </AbsoluteFill>
  );
};

// Backoffice: cada clip dura un número entero de negras; `from` es el segundo del clip original donde arranca.
// La máscara tapa el pie del menú lateral (nombre del dueño y email) en todos los clips de backoffice.
type Mk = { x: number; y: number; w: number; h: number; after: number; until?: number; bg: string };
type Clip = { beats: number; src: string; from: number; rate: number; text: string };
const CLIPS: Clip[] = [
  { beats: 8, src: 'b1-ordenes', from: 0.2, rate: 1.3, text: 'Pedidos y cobros en un solo lugar' },
  { beats: 7, src: 'b2-precio', from: 0.15, rate: 0.95, text: 'Promos que se activan solas por día y horario' },
  { beats: 8, src: 'b3-apariencia', from: 0.2, rate: 1.05, text: 'Cambiá el look de tu menú en minutos' },
  { beats: 7, src: 'b4-mostrador', from: 0.4, rate: 1.3, text: 'Tomá pedidos también en el mostrador' },
  { beats: 7, src: 'b5-ventas', from: 0.15, rate: 1.17, text: 'Mirá cuánto vendés y cómo te pagan' },
];

const Backoffice: React.FC<{ available: Media }> = ({ available }) => {
  const base = BEATS[5];
  let acc = 0;
  return (
    <AbsoluteFill style={{ background: lightBg }}>
      <Label>Backoffice</Label>
      {CLIPS.map((c) => {
        const from = cut(base + acc) - START[5];
        acc += c.beats;
        const dur = cut(base + acc) - START[5] - from;
        const startFrame = Math.round(c.from * FPS);
        const src = `scenes/mp4/${c.src}.mp4`;
        return (
          <Sequence key={c.src} from={from} durationInFrames={dur} layout="none">
            <div style={{ position: 'absolute', left: 50, top: 230 }}>
              <Laptop width={1160}>
                <ClipScreen src={src} available={available} variant="laptop" startFrame={startFrame} rate={c.rate}>
                  <Mask {...FOOTER_MASK} startFrame={startFrame} rate={c.rate} />
                </ClipScreen>
              </Laptop>
            </div>
            <div style={{ position: 'absolute', left: 1390, top: 230, height: 700, width: 470, display: 'flex', alignItems: 'center' }}>
              <Callout from={6}>{c.text}</Callout>
            </div>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

// Collage de grabaciones reales; cada clip arranca donde hay movimiento y le alcanza hasta el final de la sección.
const Cierre: React.FC<{ available: Media }> = ({ available }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = (d: number) => spring({ frame: frame - d, fps, config: { damping: 14 } });
  const item = (d: number): React.CSSProperties => ({ position: 'absolute', opacity: pop(d), transform: `translateY(${(1 - pop(d)) * 60}px)` });
  return (
    <AbsoluteFill style={{ background: lightBg }}>
      <div
        style={{
          ...useRise(6),
          position: 'absolute',
          top: 56,
          left: 0,
          right: 0,
          padding: '0 180px',
          textAlign: 'center',
          fontFamily: Fonts.title,
          fontWeight: 800,
          fontSize: 86,
          lineHeight: 1.06,
          letterSpacing: -3,
          color: Colors.ink,
        }}
      >
        Tu local vende más, con menos espera{dot}
      </div>
      <div style={{ ...item(10), left: 30, top: 340 }}>
        <Laptop width={900}>
          <ClipScreen src="scenes/mp4/b1-ordenes.mp4" available={available} variant="laptop" startFrame={18}>
            <Mask {...FOOTER_MASK} startFrame={18} rate={1} />
          </ClipScreen>
        </Laptop>
      </div>
      <div style={{ ...item(18), left: 1330, top: 330 }}>
        <Tv width={560}>
          <ClipScreen src="scenes/mp4/t2-player.mp4" available={available} variant="tv" startFrame={60} />
        </Tv>
      </div>
      <div style={{ ...item(26), left: 960, top: 400, zIndex: 2 }}>
        <Phone height={640}>
          <ClipScreen src="scenes/mp4/m2-pedido.mp4" available={available} variant="phone" startFrame={118} />
        </Phone>
      </div>
    </AbsoluteFill>
  );
};

const Outro: React.FC<{ available: Media }> = ({ available }) => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const pop = spring({ frame: frame - 4, fps, config: { damping: 12 } });
  const left = spring({ frame: frame - 13, fps, config: { damping: 14 } });
  const qr = spring({ frame: frame - 21, fps, config: { damping: 14 } });
  return (
    <AbsoluteFill style={{ background: Colors.ink, alignItems: 'center', justifyContent: 'center', gap: 34 }}>
      <div style={{ transform: `scale(${0.7 + 0.3 * pop})`, opacity: pop }}>
        <Logo size={120} dark />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 64 }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 26,
            opacity: left,
            transform: `translateY(${(1 - left) * 40}px)`,
          }}
        >
          <div
            style={{
              padding: '26px 68px',
              borderRadius: 999,
              background: Colors.primary,
              color: '#fff',
              fontFamily: Fonts.title,
              fontWeight: 800,
              fontSize: 54,
              lineHeight: 1.1,
              boxShadow: '0 18px 50px rgba(234,88,12,0.35)',
            }}
          >
            Pedí tu demo
          </div>
          <div style={{ fontFamily: Fonts.title, fontWeight: 700, fontSize: 44, color: '#fff', letterSpacing: -0.5 }}>
            WhatsApp +54 9 11 6523-3919
          </div>
        </div>
        <div
          style={{
            padding: 18,
            borderRadius: 28,
            background: '#fff',
            boxShadow: '0 20px 60px rgba(0,0,0,0.35)',
            opacity: qr,
            transform: `scale(${0.82 + 0.18 * qr})`,
            position: 'relative',
            width: 244,
            height: 244,
            boxSizing: 'content-box',
          }}
        >
          {available['ai/whatsapp-qr.svg'] ? (
            <Img src={staticFile('ai/whatsapp-qr.svg')} style={{ width: 244, height: 244, display: 'block' }} alt="QR de WhatsApp" />
          ) : (
            <Placeholder name="whatsapp-qr.svg" variant="tv" />
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const fadeP = fade();
const slideP = slide({ direction: 'from-right' });

const SECTIONS: { el: React.FC<{ available: Media }>; into?: ReturnType<typeof fade> | ReturnType<typeof slide> }[] = [
  { el: Apertura },
  { el: Giro, into: fadeP },
  { el: Menu, into: fadeP },
  { el: Pagos, into: fadeP },
  { el: Pantallas, into: fadeP },
  { el: Backoffice, into: slideP },
  { el: Cierre, into: fadeP },
  { el: Outro, into: fadeP },
];

export const Presentacion: React.FC<{ hasMusic: boolean; available?: Media }> = ({ hasMusic, available = {} }) => (
  <AbsoluteFill style={{ background: Colors.bg }}>
    <TransitionSeries>
      {SECTIONS.map(({ el: El, into }, i) => (
        <React.Fragment key={i}>
          {into && <TransitionSeries.Transition presentation={into} timing={t} />}
          <TransitionSeries.Sequence durationInFrames={D[i]}>
            <El available={available} />
          </TransitionSeries.Sequence>
        </React.Fragment>
      ))}
    </TransitionSeries>
    {hasMusic && (
      <Html5Audio
        src={staticFile('ai/musica.mp3')}
        volume={(f) => interpolate(f, [0, 15, DURATION - 15, DURATION], [0, 0.6, 0.6, 0], clamp)}
      />
    )}
  </AbsoluteFill>
);
