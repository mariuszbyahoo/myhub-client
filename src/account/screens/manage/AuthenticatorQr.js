import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import { ACCOUNT_NS } from "../../i18n";

// The otpauth:// URI contains the shared secret, so the QR code is drawn here and never by a remote service.
// Only the module matrix comes from `qrcode` (loaded on demand); it is drawn as an SVG path on white with the
// 4-module quiet zone scanners need, whatever the theme.

const QUIET_ZONE = 4;

/** SVG path of the dark modules of a qrcode matrix ({ size, get(row, col) }). */
export function matrixPath({ size, get }) {
  let path = "";
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (get(row, col)) path += `M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
    }
  }
  return path;
}

const AuthenticatorQr = ({ uri }) => {
  const { t } = useTranslation(ACCOUNT_NS);
  const [qr, setQr] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    import("qrcode")
      .then((module) => {
        const { modules } = (module.default || module).create(uri, { errorCorrectionLevel: "M" });
        const get = (row, col) => modules.get(row, col);
        if (live) setQr({ side: modules.size + 2 * QUIET_ZONE, path: matrixPath({ size: modules.size, get }) });
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [uri]);

  if (failed) return <Alert severity="warning">{t("manage.setup.qrFailed")}</Alert>;
  return (
    <Box sx={{ width: 220, height: 220, my: 2 }}>
      {qr && (
        <svg
          role="img"
          aria-label={t("manage.setup.qrLabel")}
          viewBox={`0 0 ${qr.side} ${qr.side}`}
          width="100%"
          height="100%"
          shapeRendering="crispEdges"
        >
          <rect width={qr.side} height={qr.side} fill="#fff" />
          <path d={qr.path} fill="#000" />
        </svg>
      )}
    </Box>
  );
};

export default AuthenticatorQr;
