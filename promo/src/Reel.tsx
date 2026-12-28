import React from 'react';
import { AbsoluteFill, Html5Audio, interpolate, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ClipScreen, Phone, Tv } from './devices';
import { Logo, StoreIcon } from './Logo';
import { cut } from './Presentacion';
import { Colors, FPS, Fonts } from './theme';

// Versión vertical (1080x1920) para Reels, Stories y TikTok. Cortes secos sobre la misma grilla de negras del video largo.
// Los textos y los equipos quedan entre y=205 e y=1620: arriba y abajo la red social pone sus botones.
export const REEL_DURATION = 900;
const BEATS = [0, 6, 11, 23, 34, 40, 46];
const START = BEATS.map((b, i) => (i === 0 ? 0 : cut(b)));

type Media = Record<string, boolean>;
export type ReelProps = { available: Media };

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
type Props = ReelProps;
export const lightBg = `radial-gradient(circle at 70% 25%, ${Colors.primarySoft} 0%, ${Colors.bg} 60%)`;
// Fondo propio para las pantallas del comercio, así se distinguen de las del cliente.
export const warmBg = `linear-gradient(180deg, #FED7AA 0%, ${Colors.primarySoft} 100%)`;

export const usePop = (from: number) => {
  const { fps } = useVideoConfig();
  return spring({ frame: useCurrentFrame() - from, fps, config: { damping: 16, stiffness: 140 } });
};

export const Title: React.FC<{ children: React.ReactNode; top?: number; color?: string }> = ({ children, top = 300, color = Colors.ink }) => {
  const p = usePop(2);
  return (
    <div
      style={{
        position: 'absolute',
        top,
        left: 70,
        right: 70,
        textAlign: 'center',
        fontFamily: Fonts.title,
        fontWeight: 800,
        fontSize: 92,
        lineHeight: 1.06,
        letterSpacing: -3,
        color,
        opacity: p,
        transform: `translateY(${(1 - p) * 40}px)`,
      }}
    >
      {children}
    </div>
  );
};

export const Accent: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ color: Colors.primary }}>{children}</span>;

export const PhoneStage: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const p = usePop(0);
  return (
    <div style={{ position: 'absolute', top: 530, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: `translateY(${(1 - p) * 60}px)` }}>
      <Phone height={1090}>{children}</Phone>
    </div>
  );
};

// Aclara de quién es la pantalla que se está viendo.
export const Who: React.FC<{ children: string; dark?: boolean }> = ({ children, dark }) => (
  <div style={{ position: 'absolute', top: 205, left: 0, right: 0, display: 'flex', justifyContent: 'center' }}>
    <div
      style={{
        padding: '12px 34px',
        borderRadius: 999,
        background: dark ? Colors.primary : Colors.ink,
        color: '#fff',
        fontFamily: Fonts.title,
        fontWeight: 700,
        fontSize: 38,
      }}
    >
      {children}
    </div>
  </div>
);

const Gancho: React.FC<Props> = ({ available }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {available['ai/apertura.mp4'] ? (
        <OffthreadVideo
          src={staticFile('ai/apertura.mp4')}
          muted
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: '62% 50%',
            transform: `scale(${1 + frame * 0.0006})`,
            filter: 'brightness(0.8) saturate(0.75)',
          }}
        />
      ) : null}
      <AbsoluteFill style={{ background: 'linear-gradient(0deg, rgba(28,25,23,0.9) 0%, rgba(28,25,23,0.65) 38%, rgba(28,25,23,0) 65%)' }} />
      <Title top={1220} color="#fff">
        ¿Cuántas ventas
        <br />
        perdés por <Accent>la fila?</Accent>
      </Title>
    </AbsoluteFill>
  );
};

const Pantalla: React.FC<Props> = ({ available }) => {
  const p = usePop(0);
  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 45%, #44403c 0%, ${Colors.ink} 70%)` }}>
      <Who dark>En tu local</Who>
      <Title color="#fff">
        Tu pantalla invita
        <br />
        <Accent>a pedir</Accent>
      </Title>
      <div style={{ position: 'absolute', top: 690, left: 30, transform: `scale(${0.92 + 0.08 * p})` }}>
        <Tv width={1020}>
          <ClipScreen src="scenes/mp4/t2-player.mp4" available={available} variant="tv" startFrame={36} />
        </Tv>
      </div>
    </AbsoluteFill>
  );
};

const M1 = 58;
// El segundo texto entra cuando se abre el combo con sus extras.
const MENU_SWITCH = 82;
const Menu: React.FC<Props> = ({ available }) => (
  <AbsoluteFill style={{ background: lightBg }}>
    <Who>En el celular de tu cliente</Who>
    <Sequence durationInFrames={MENU_SWITCH} layout="none">
      <Title>
        Escanean y piden
        <br />
        <Accent>sin hacer fila</Accent>
      </Title>
    </Sequence>
    <Sequence from={MENU_SWITCH} layout="none">
      <Title>
        Vendé más
        <br />
        <Accent>en cada pedido</Accent>
      </Title>
    </Sequence>
    <PhoneStage>
      <Sequence durationInFrames={M1} layout="none">
        <ClipScreen src="scenes/mp4/m1-menu.mp4" available={available} variant="phone" />
      </Sequence>
      <Sequence from={M1} layout="none">
        <ClipScreen src="scenes/mp4/m2-pedido.mp4" available={available} variant="phone" startFrame={36} rate={1.1} />
      </Sequence>
    </PhoneStage>
  </AbsoluteFill>
);

// Igual que en el video largo, el checkout de Mercado Pago nunca aparece: lo reemplaza una transición con el ícono.
const P1A_END = 88;
export const P1B_START = 100;
export const PagoPhone: React.FC<Props> = ({ available }) => {
  const frame = useCurrentFrame();
  const flash = interpolate(frame, [P1A_END - 6, P1A_END + 1, P1B_START - 2, P1B_START + 4], [0, 1, 1, 0], clamp);
  return (
    <PhoneStage>
      <Sequence durationInFrames={P1A_END + 4} layout="none">
        <ClipScreen src="scenes/mp4/p1a-elegir.mp4" available={available} variant="phone" zoom={1.025} />
      </Sequence>
      <Sequence from={P1A_END + 4} layout="none">
        <ClipScreen src="scenes/mp4/p1b-pagado.mp4" available={available} variant="phone" />
      </Sequence>
      {flash > 0 ? (
        <AbsoluteFill style={{ opacity: flash, background: Colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <StoreIcon size={130} />
        </AbsoluteFill>
      ) : null}
    </PhoneStage>
  );
};

const Pago: React.FC<Props> = ({ available }) => (
  <AbsoluteFill style={{ background: lightBg }}>
    <Who>En el celular de tu cliente</Who>
    <Sequence durationInFrames={P1B_START} layout="none">
      <Title>
        Te pagan con
        <br />
        <Accent>Mercado Pago</Accent>
      </Title>
    </Sequence>
    <Sequence from={P1B_START} layout="none">
      <Title>
        Y la plata va
        <br />
        <Accent>directo a tu cuenta</Accent>
      </Title>
    </Sequence>
    <PagoPhone available={available} />
  </AbsoluteFill>
);

// El estado del pedido se lee chico dentro de la pantalla: se repite en grande debajo del pedido abierto.
export const BigBadge: React.FC<{ from: number; top?: number; children: string }> = ({ from, top = 1190, children }) => {
  const p = usePop(from);
  return (
    <div style={{ position: 'absolute', top, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: p, transform: `scale(${0.7 + 0.3 * p})` }}>
      <div
        style={{
          padding: '26px 48px',
          borderRadius: 999,
          background: '#15803D',
          color: '#fff',
          fontFamily: Fonts.title,
          fontWeight: 800,
          fontSize: 58,
          letterSpacing: -1,
          boxShadow: '0 24px 60px rgba(28,25,23,0.35)',
        }}
      >
        {children}
      </div>
    </div>
  );
};

const Ordenes: React.FC<Props> = ({ available }) => (
  <AbsoluteFill style={{ background: warmBg }}>
    <Who dark>En tu celular</Who>
    <Title>
      Te llega el pedido
      <br />
      <Accent>ya cobrado</Accent>
    </Title>
    <PhoneStage>
      <ClipScreen src="scenes/mp4/r1-ordenes.mp4" available={available} variant="phone" />
    </PhoneStage>
    <BigBadge from={38}>✓ $7.100 cobrados</BigBadge>
  </AbsoluteFill>
);

const Ventas: React.FC<Props> = ({ available }) => (
  <AbsoluteFill style={{ background: warmBg }}>
    <Who dark>En tu celular</Who>
    <Title>
      Y sabés siempre
      <br />
      <Accent>cuánto vendés</Accent>
    </Title>
    <PhoneStage>
      <ClipScreen src="scenes/mp4/r2-ventas.mp4" available={available} variant="phone" />
    </PhoneStage>
  </AbsoluteFill>
);

// Sin QR: quien mira el reel ya tiene el celular en la mano.
export const Cierre: React.FC<{ first: string; second: string }> = ({ first, second }) => {
  const logo = usePop(0);
  const cta = usePop(12);
  const phone = usePop(22);
  return (
    <AbsoluteFill style={{ background: Colors.ink, alignItems: 'center', justifyContent: 'center', gap: 64, paddingBottom: 120 }}>
      <div style={{ opacity: logo, transform: `scale(${0.7 + 0.3 * logo})` }}>
        <Logo size={120} dark />
      </div>
      <div
        style={{
          opacity: logo,
          textAlign: 'center',
          color: '#fff',
          fontFamily: Fonts.title,
          fontWeight: 800,
          fontSize: 124,
          lineHeight: 1.04,
          letterSpacing: -4,
        }}
      >
        {first}
        <br />
        <Accent>{second}</Accent>
      </div>
      <div
        style={{
          opacity: cta,
          transform: `scale(${0.85 + 0.15 * cta})`,
          padding: '34px 84px',
          borderRadius: 999,
          background: Colors.primary,
          color: '#fff',
          fontFamily: Fonts.title,
          fontWeight: 800,
          fontSize: 84,
          letterSpacing: -2,
        }}
      >
        Pedí tu demo
      </div>
      <div style={{ opacity: phone, transform: `translateY(${(1 - phone) * 40}px)`, textAlign: 'center', color: '#fff', fontFamily: Fonts.title }}>
        <div style={{ fontWeight: 700, fontSize: 52, opacity: 0.75 }}>WhatsApp</div>
        <div style={{ fontWeight: 800, fontSize: 88, letterSpacing: -2 }}>+54 9 11 6523-3919</div>
      </div>
    </AbsoluteFill>
  );
};

const CierreFila: React.FC<Props> = () => <Cierre first="Menos fila." second="Más ventas." />;

const SECTIONS: React.FC<Props>[] = [Gancho, Pantalla, Menu, Pago, Ordenes, Ventas, CierreFila];

export const ReelTimeline: React.FC<Props & { hasMusic: boolean; starts: number[]; sections: React.FC<Props>[] }> = ({ available, hasMusic, starts, sections }) => (
  <AbsoluteFill style={{ background: Colors.bg }}>
    {sections.map((El, i) => (
      <Sequence key={i} from={starts[i]} durationInFrames={(starts[i + 1] ?? REEL_DURATION) - starts[i]}>
        <El available={available} />
      </Sequence>
    ))}
    {hasMusic ? (
      <Html5Audio
        src={staticFile('ai/musica.mp3')}
        volume={(f) => interpolate(f, [0, 10, REEL_DURATION - 45, REEL_DURATION], [0, 0.7, 0.7, 0], clamp)}
      />
    ) : null}
  </AbsoluteFill>
);

export const Reel: React.FC<Props & { hasMusic: boolean }> = (props) => <ReelTimeline {...props} starts={START} sections={SECTIONS} />;
