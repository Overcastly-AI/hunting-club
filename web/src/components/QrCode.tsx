import { useEffect, useMemo, useState } from 'react';

type QrEncoder = typeof import('@huntclub/shared/qr');
let encoder: QrEncoder | undefined;

/**
 * Loads the QR encoder: it is big, so it comes with the first invite (joinParts), not with the
 * page. Once loaded, every QR code draws at once.
 */
export const loadQrEncoder = async (): Promise<QrEncoder> =>
  (encoder ??= await import('@huntclub/shared/qr'));

/**
 * A QR code from the shared renderer (`qrSvg` in @huntclub/shared, which also draws the
 * public site's /join QR, from the same encoder the app uses): dark modules on a light
 * background with the quiet zone phone cameras need. Until the encoder is loaded (it is by the
 * time an invite exists), a square of the code's size holds its place.
 */
export function QrCode(props: { value: string; label: string; size?: number }) {
  const { value, label, size } = props;
  const [qr, setQr] = useState(encoder);
  useEffect(() => {
    if (!qr) void loadQrEncoder().then(setQr);
  }, [qr]);
  const svg = useMemo(
    () => qr?.qrSvg(value, { label, ...(size ? { size } : {}) }),
    [qr, value, label, size],
  );
  return (
    <span
      data-slot="qr-code"
      className="block aspect-square overflow-hidden rounded-md [&_svg]:block [&_svg]:h-auto [&_svg]:w-full"
      {...(svg
        ? { dangerouslySetInnerHTML: { __html: svg } }
        : { role: 'img', 'aria-label': label, 'aria-busy': true })}
    />
  );
}
