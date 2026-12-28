// Lista única de medios que usa la composición (rutas relativas a promo/).
export const REQUIRED_MEDIA = [
  'ai/apertura.mp4',
  'ai/tv.mp4',
  'ai/musica.mp3',
  'ai/whatsapp-qr.svg',
  'scenes/mp4/m1-menu.mp4',
  'scenes/mp4/m2-pedido.mp4',
  'scenes/mp4/t2-player.mp4',
  'scenes/mp4/p1a-elegir.mp4',
  'scenes/mp4/p1b-pagado.mp4',
  'scenes/mp4/p2-pago.mp4',
  'scenes/mp4/b1-ordenes.mp4',
  'scenes/mp4/b2-precio.mp4',
  'scenes/mp4/b3-apariencia.mp4',
  'scenes/mp4/b4-mostrador.mp4',
  'scenes/mp4/b5-ventas.mp4',
  'scenes/mp4/r1-ordenes.mp4',
  'scenes/mp4/r2-ventas.mp4',
  'scenes/mp4/r3-precio.mp4',
];

// Medios que, si faltan, dejan un placeholder "FALTA CLIP" en la composición (la música es opcional).
export const PLACEHOLDER_MEDIA = REQUIRED_MEDIA.filter((f) => f !== 'ai/musica.mp3');
