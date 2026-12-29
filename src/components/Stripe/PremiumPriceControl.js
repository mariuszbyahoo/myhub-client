import { useEffect, useState } from "react";
import { Button, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { authFetch } from "../Account/authSession";
import runtimeConfig from "../../runtimeConfig";

// Admin control: set a one-time (premium) price on a single video. Creates a Stripe price on the
// account's product and maps it to this video via the backend CreateStripePrice one-time branch
// (writes a ContentPrice row) — which then makes the video purchasable + priced in the premium row.
const PremiumPriceControl = ({ videoId }) => {
  const { t } = useTranslation();
  const [productId, setProductId] = useState("");
  const [amount, setAmount] = useState(15);
  const [status, setStatus] = useState("");

  useEffect(() => {
    let active = true;
    authFetch(`https://${runtimeConfig.apiAddress}/StripeProducts/FetchSubscriptionPlan`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        // FetchSubscriptionPlan returns the product as { id, name, prices: [...] }.
        if (active && d) setProductId(d.id || d.stripeProductId || d.StripeProductId || "");
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const setPremiumPrice = async () => {
    setStatus(t("PpSaving"));
    try {
      const res = await authFetch(`https://${runtimeConfig.apiAddress}/StripeProducts/CreateStripePrice`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          stripeProductId: productId,
          currencyCode: "pln",
          unitAmount: Math.round(amount * 100),
          oneTime: true,
          targetType: 0,
          targetId: videoId,
        }),
      });
      setStatus(res.ok ? t("PpPremiumPriceSet") : t("PpPremiumPriceError"));
    } catch {
      setStatus(t("PpPremiumPriceError"));
    }
  };

  return (
    <div
      style={{
        padding: "1rem",
        marginTop: "1rem",
        borderTop: "1px solid var(--c-border)",
      }}
    >
      <Typography variant="h6">{t("PpSetPremiumPrice")}</Typography>
      <TextField
        type="number"
        label={t("PpPriceZl")}
        value={amount}
        onChange={(e) => setAmount(Number(e.target.value))}
        inputProps={{ name: "premiumPriceAmount", min: 1 }}
        size="small"
        style={{ marginRight: "1rem", width: 140 }}
      />
      <Button variant="contained" className="" disabled={!productId} onClick={setPremiumPrice}>
        {t("PpSetPremiumPrice")}
      </Button>
      {status && <span style={{ marginLeft: "1rem" }}>{status}</span>}
    </div>
  );
};

export default PremiumPriceControl;
