import { useState } from "react";
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import { useCoolingOff } from "../Config/PublicConfigContext";
import { useAuth } from "../Account/AuthContext";
import { authFetch } from "../Account/authSession";
import { ACCOUNT_PATHS } from "../../account";
import runtimeConfig from "../../runtimeConfig";

// The one-time purchase flow, shared by every buy affordance (BuyButton, the library's premium tile):
// the cooling-off dialogs and the checkout POST that carries the buyer's consent. A component that posts
// to CreateContentSession on its own sells without consent evidence (KAN-270), so none may.
//
// resolvePriceId: returns (or resolves to) the Stripe price id. Called only once the buyer has confirmed;
// a falsy result starts no checkout. label: the confirm button's text, default "PpBuyAccess".
// Returns { buy, redirecting, dialogs }: the click handler, the busy flag, and the element to render.
const useContentCheckout = ({ resolvePriceId, label }) => {
  const { t } = useTranslation();
  const coolingOff = useCoolingOff();
  const { isAuthenticated } = useAuth();
  const [redirecting, setRedirecting] = useState(false);
  // ImmediateWithWaiver only: the buyer MUST consent to immediate delivery before the checkout is
  // opened, and that consent travels to Stripe as session metadata the webhook records on the
  // entitlement. Mode None collects nothing and renders no dialog; DelayedAccess uses the separate
  // choice dialog below, where the same consent is offered rather than demanded.
  const [waiverOpen, setWaiverOpen] = useState(false);
  const [waiverAccepted, setWaiverAccepted] = useState(false);
  // DelayedAccess only (KAN-77): the buyer picks between keeping the withdrawal window and waiving it
  // for access now. `false` — keep the window — is the default, because it is the option that takes
  // nothing away from them; the waiver has to be an act, never something that happens by not choosing.
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [choiceWaives, setChoiceWaives] = useState(false);

  // The click target, and the one place the mode decides what happens:
  //   • anonymous       -> registration, and NEVER the checkout endpoint (KAN-74).
  //                        /StripeCheckout/CreateContentSession has no user to bill and answers 400,
  //                        which the visitor experienced as a dead buy button. This guard stays FIRST,
  //                        ahead of every dialog: nobody consents to a purchase they cannot make.
  //   • ImmediateWithWaiver -> the mandatory-consent dialog. Unchanged.
  //   • DelayedAccess   -> the two-option choice dialog (KAN-77).
  //   • None            -> straight to Stripe, no waiver, no dialog. Unchanged.
  const buy = () => {
    if (!isAuthenticated) {
      window.location = ACCOUNT_PATHS.register;
      return;
    }
    if (coolingOff.requiresWaiver) {
      setWaiverOpen(true);
      return;
    }
    if (coolingOff.offersWaiverChoice) {
      // Reset to "keep the window" on every open, so a waiver picked once and abandoned is not still
      // selected the next time this buyer opens the dialog.
      setChoiceWaives(false);
      setChoiceOpen(true);
      return;
    }
    startCheckout(false);
  };

  const startCheckout = async (waived) => {
    // Backstop, so the guard holds for the waiver-dialog path too and for any future caller: the POST
    // below is the thing that must never happen anonymously.
    if (!isAuthenticated) {
      window.location = ACCOUNT_PATHS.register;
      return;
    }
    setRedirecting(true);
    setWaiverOpen(false);
    setChoiceOpen(false);
    try {
      const priceId = await resolvePriceId();
      if (!priceId) {
        setRedirecting(false);
        return;
      }
      const res = await authFetch(
        `https://${runtimeConfig.apiAddress}/StripeCheckout/CreateContentSession`,
        {
          method: "POST",
          // waiverAccepted is sent ONLY when the buyer actually ticked the box. An absent/false value
          // is the honest "no waiver given", which is what the backend records.
          body: JSON.stringify({ priceId, waiverAccepted: !!waived }),
          headers: [["content-type", "application/json"]],
          credentials: "include",
        }
      );
      if (res.ok) {
        const body = await res.json();
        window.location.href = body.destinationUrl;
        return;
      }
    } catch (err) {
      // fall through to re-enable the button
    }
    setRedirecting(false);
  };

  const dialogs = (
    <>
      {waiverOpen && (
        <Dialog open={waiverOpen} onClose={() => setWaiverOpen(false)}>
          <DialogTitle>{t("CoolingOffPeriod")}</DialogTitle>
          <DialogContent>
            <DialogContentText component="label" sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
              <Checkbox
                checked={waiverAccepted}
                onChange={(e) => setWaiverAccepted(e.target.checked)}
                name="waiverAccepted"
                sx={{ p: 0 }}
              />
              <span>{t("WaiveRightToWithdrawFromContract")}</span>
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setWaiverOpen(false)}>{t("Close")}</Button>
            <Button disabled={!waiverAccepted} onClick={() => startCheckout(true)}>
              {label || t("PpBuyAccess")}
            </Button>
          </DialogActions>
        </Dialog>
      )}
      {choiceOpen && (
        <Dialog open={choiceOpen} onClose={() => setChoiceOpen(false)}>
          <DialogTitle>{t("CoolingOffChoiceTitle")}</DialogTitle>
          <DialogContent>
            <DialogContentText>{t("CoolingOffChoiceIntro")}</DialogContentText>
            <RadioGroup
              name="coolingOffChoice"
              // The radio VALUE is the waiver decision itself, so what is selected and what is sent to
              // the backend cannot drift apart — there is only one piece of state.
              value={choiceWaives ? "waive" : "keep"}
              onChange={(e) => setChoiceWaives(e.target.value === "waive")}
              sx={{ mt: 2, gap: 2 }}
            >
              {[
                { value: "keep", label: "CoolingOffKeepOption", desc: "CoolingOffKeepOptionDesc" },
                { value: "waive", label: "CoolingOffWaiveOption", desc: "CoolingOffWaiveOptionDesc" },
              ].map((option) => (
                <FormControlLabel
                  key={option.value}
                  value={option.value}
                  control={<Radio />}
                  sx={{ alignItems: "flex-start" }}
                  label={
                    <>
                      <div>{t(option.label, { days: coolingOff.coolingOffDays })}</div>
                      {/* The consequence, not a footnote: the buyer is giving up (or keeping) a legal
                          right, so the sentence that says which travels with the option itself. */}
                      <DialogContentText variant="body2">
                        {t(option.desc, { days: coolingOff.coolingOffDays })}
                      </DialogContentText>
                    </>
                  }
                />
              ))}
            </RadioGroup>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setChoiceOpen(false)}>{t("Close")}</Button>
            {/* Never disabled: an option is always selected, so there is nothing to wait for. */}
            <Button onClick={() => startCheckout(choiceWaives)}>{label || t("PpBuyAccess")}</Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  );

  return { buy, redirecting, dialogs };
};

export default useContentCheckout;
