import React from 'react';
import { AbsoluteFill, Img, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { ClipScreen, Phone } from './devices';
import { StoreIcon } from './Logo';
import { cut } from './Presentacion';
import { Accent, BigBadge, Cierre, lightBg, P1B_START, PagoPhone, PhoneStage, ReelTimeline, Title, usePop, warmBg, Who, type ReelProps } from './Reel';
import { Colors, Fonts } from './theme';

// Reel vertical con foco en el menú QR (sin pantallas). Misma duración, música y márgenes que Reel.
const STARTS = [0, 6, 11, 22, 33, 39, 46].map((b, i) => (i === 0 ? 0 : cut(b)));

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// Cartel de mesa dibujado. El QR lleva al WhatsApp de contacto: si alguien lo escanea desde otra pantalla, llega a ventas.
const TableSign: React.FC<{ width: number }> = ({ width }) => (
  <div style={{ width, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
    <div
      style={{
        width,
        boxSizing: 'border-box',
        padding: width * 0.08,
        borderRadius: width * 0.07,
        background: '#fff',
        boxShadow: '0 50px 90px rgba(0,0,0,0.45)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: width * 0.03,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: width * 0.04, fontFamily: Fonts.title, fontWeight: 800, fontSize: width * 0.13, letterSpacing: -2, color: Colors.ink }}>
        <StoreIcon size={width * 0.13} />
        Menú
      </div>
      <Img src={staticFile('ai/whatsapp-qr.svg')} style={{ width: width * 0.84, height: width * 0.84 }} />
      <div style={{ fontFamily: Fonts.title, fontWeight: 700, fontSize: width * 0.07, color: Colors.muted }}>Escaneá, pedí y pagá</div>
    </div>
    <div style={{ width: width * 0.62, height: width * 0.07, borderRadius: `0 0 ${width * 0.04}px ${width * 0.04}px`, background: '#D6D3D1' }} />
  </div>
);

const Mesa: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 40%, #57483c 0%, ${Colors.ink} 75%)` }}>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 1330, bottom: 0, background: 'linear-gradient(180deg, #9A6B43 0%, #6B4426 100%)' }} />
    {children}
  </AbsoluteFill>
);

const Gancho: React.FC<ReelProps> = () => {
  const frame = useCurrentFrame();
  return (
    <Mesa>
      <Title top={230} color="#fff">
        ¿Tu menú QR solo
        <br />
        <Accent>muestra precios?</Accent>
      </Title>
      <div style={{ position: 'absolute', top: 540, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: `scale(${1 + frame * 0.0006})` }}>
        <TableSign width={640} />
      </div>
    </Mesa>
  );
};

// El celular entra, encuadra el QR del cartel y se abre el menú.
const SCAN_END = 38;
const Escaneo: React.FC<ReelProps> = ({ available }) => {
  const frame = useCurrentFrame();
  const enter = usePop(0);
  const open = interpolate(frame, [SCAN_END, SCAN_END + 8], [0, 1], clamp);
  const focus = interpolate(frame, [10, 26], [1.25, 1], clamp);
  const corner = (pos: React.CSSProperties): React.CSSProperties => ({ position: 'absolute', width: 80, height: 80, borderColor: Colors.primary, borderStyle: 'solid', borderWidth: 0, ...pos });
  return (
    <Mesa>
      <Title top={230} color="#fff">
        Este también
        <br />
        <Accent>vende</Accent>
      </Title>
      <div style={{ position: 'absolute', top: 530, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: `translateY(${(1 - enter) * 500}px)` }}>
        <Phone height={1090}>
          <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 45%, #6b5747 0%, #2b2420 80%)', alignItems: 'center', justifyContent: 'center' }}>
            <TableSign width={380} />
            <div style={{ position: 'absolute', width: 440, height: 440, transform: `scale(${focus})` }}>
              <div style={corner({ top: 0, left: 0, borderTopWidth: 10, borderLeftWidth: 10, borderTopLeftRadius: 24 })} />
              <div style={corner({ top: 0, right: 0, borderTopWidth: 10, borderRightWidth: 10, borderTopRightRadius: 24 })} />
              <div style={corner({ bottom: 0, left: 0, borderBottomWidth: 10, borderLeftWidth: 10, borderBottomLeftRadius: 24 })} />
              <div style={corner({ bottom: 0, right: 0, borderBottomWidth: 10, borderRightWidth: 10, borderBottomRightRadius: 24 })} />
            </div>
          </AbsoluteFill>
          {frame >= SCAN_END ? (
            <AbsoluteFill style={{ opacity: open, transform: `translateY(${(1 - open) * 120}px)` }}>
              <Sequence from={SCAN_END} layout="none">
                <ClipScreen src="scenes/mp4/m1-menu.mp4" available={available} variant="phone" />
              </Sequence>
            </AbsoluteFill>
          ) : null}
        </Phone>
      </div>
    </Mesa>
  );
};

const COMBO = 72;
const Menu: React.FC<ReelProps> = ({ available }) => (
  <AbsoluteFill style={{ background: lightBg }}>
    <Who>En el celular de tu cliente</Who>
    <Sequence durationInFrames={COMBO} layout="none">
      <Title>
        Con tu marca
        <br />
        <Accent>y tus fotos</Accent>
      </Title>
    </Sequence>
    <Sequence from={COMBO} layout="none">
      <Title>
        Combos y extras:
        <br />
        <Accent>vendés más</Accent>
      </Title>
    </Sequence>
    <PhoneStage>
      <Sequence durationInFrames={COMBO - 12} layout="none">
        <ClipScreen src="scenes/mp4/m1-menu.mp4" available={available} variant="phone" startFrame={36} />
      </Sequence>
      <Sequence from={COMBO - 12} layout="none">
        <ClipScreen src="scenes/mp4/m2-pedido.mp4" available={available} variant="phone" startFrame={36} rate={1.1} />
      </Sequence>
    </PhoneStage>
  </AbsoluteFill>
);

const Pago: React.FC<ReelProps> = ({ available }) => (
  <AbsoluteFill style={{ background: lightBg }}>
    <Who>En el celular de tu cliente</Who>
    <Sequence durationInFrames={P1B_START} layout="none">
      <Title>
        Piden y pagan
        <br />
        <Accent>desde la mesa</Accent>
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

const Ordenes: React.FC<ReelProps> = ({ available }) => (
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

const Precio: React.FC<ReelProps> = ({ available }) => (
  <AbsoluteFill style={{ background: warmBg }}>
    <Who dark>En tu celular</Who>
    <Title>
      ¿Cambió un precio?
      <br />
      <Accent>No reimprimís nada</Accent>
    </Title>
    <PhoneStage>
      <ClipScreen src="scenes/mp4/r3-precio.mp4" available={available} variant="phone" />
    </PhoneStage>
    <BigBadge from={64} top={1400}>✓ El QR es el mismo</BigBadge>
  </AbsoluteFill>
);

const CierreQr: React.FC<ReelProps> = () => <Cierre first="Un solo QR." second="Más ventas." />;

export const ReelQr: React.FC<ReelProps & { hasMusic: boolean }> = (props) => (
  <ReelTimeline {...props} starts={STARTS} sections={[Gancho, Escaneo, Menu, Pago, Ordenes, Precio, CierreQr]} />
);
