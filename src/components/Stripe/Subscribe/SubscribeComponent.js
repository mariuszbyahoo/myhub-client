import {
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  TextField,
} from "@mui/material";
import { useAuth } from "../../Account/AuthContext";
import { HowToReg } from "@mui/icons-material";
import ShopIcon from "@mui/icons-material/Shop";
import { useEffect, useRef, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { t } from "i18next";
import { useCoolingOff } from "../../Config/PublicConfigContext";
import { authFetch } from "../../Account/authSession";
import { apiFetch } from "../../Helpers/apiFetch";
import { ACCOUNT_PATHS } from "../../../account";
import runtimeConfig from "../../../runtimeConfig";

const SubscribeComponent = () => {
  // Address-form row/field classes: myhub uses a responsive grid (mh-subp-*).
  const rowClass = "mh-subp-row";
  const fieldClass = "mh-subp-field";
  const { isAuthenticated, isUserMenuLoading } = useAuth();
  const coolingOff = useCoolingOff();
  const [priceList, setPriceList] = useState([]);
  const [selectedPriceId, setSelectedPriceId] = useState("");
  const [loading, setLoading] = useState(true);
  const [redirecting, setRedirecting] = useState(false);
  // The buyer's explicit waiver of the withdrawal right. Only ever collected — and only ever
  // meaningful — in ImmediateWithWaiver; in the other modes there is nothing to waive, so the
  // checkbox is not rendered and this stays at its "no consent given" default. Silence is not consent.
  const [waiverAccepted, setWaiverAccepted] = useState(false);
  const [
    isSubscriptionActiveDialogOpened,
    setIsSubscriptionActiveDialogOpened,
  ] = useState(false);
  const [isOrderActiveDialogOpened, setIsOrderActiveDialogOpened] =
    useState(false);
  const [unexpectedErrorOccured, setUnexpectedErrorOccured] = useState(false);
  const [userAddress, setUserAddress] = useState(null);
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm();

  const fetchPageData = async () => {
    setLoading(true);
    let usersAddress = null;
    const addressResponse = await authFetch(
      `https://${runtimeConfig.apiAddress}/Address`,
      {
        method: "GET",
        headers: [["content-type", "application/json"]],
        credentials: "include",
      }
    );
    if (addressResponse.status === 200) {
      var addressVal = await addressResponse.json();
      setUserAddress(addressVal);
    }

    const subscriptionResult = await apiFetch(
      `https://${runtimeConfig.apiAddress}/StripeProducts/FetchSubscriptionPlan`
    );
    if (subscriptionResult.ok) {
      const receivedSubscription = await subscriptionResult.json();
      const prices = receivedSubscription.prices.filter(
        (price) => price.isActive
      );
      setPriceList(prices);
      const plnIndex = receivedSubscription.prices.findIndex(
        (price) => price.currency === "pln"
      );

      if (plnIndex !== -1) {
        setSelectedPriceId(receivedSubscription.prices[plnIndex].id);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchPageData();
  }, [isAuthenticated]);

  // Guard: an unauthenticated visitor is funnelled to registration (the same real entry point the
  // Rejestracja CTA uses) — you must have an account before subscribing. Reuses the ProtectedComponent
  // idea (auth check -> redirect), but targets registration and is gated on the auth check having
  // SETTLED: isUserMenuLoading is true only while /auth/isAuthenticated runs, so we wait for it to have
  // gone true-then-false before trusting !isAuthenticated. Without that gate a logged-in user would be
  // bounced to the register form during hydration (registration, unlike login, is not idempotent). The
  // register entry point carries no post-auth return-to, so none is invented.
  const authSettledRef = useRef(false);
  useEffect(() => {
    if (isUserMenuLoading) authSettledRef.current = true;
  }, [isUserMenuLoading]);
  useEffect(() => {
    if (authSettledRef.current && !isUserMenuLoading && !isAuthenticated) {
      window.location = ACCOUNT_PATHS.register;
    }
  }, [isUserMenuLoading, isAuthenticated]);

  const getActionButton = () => {
    if (isAuthenticated) {
      return (
        <div>
          <p style={{ fontWeight: 700 }}>{t("InvoiceAddressMsg")}:</p>
          <form onSubmit={handleSubmit(onSubmit)}>
            <Controller
              name="id"
              control={control}
              defaultValue={
                userAddress
                  ? userAddress.id
                  : "00000000-0000-0000-0000-000000000000"
              }
              render={({ field }) => <input type="hidden" {...field} />}
            />
            <Controller
              name="userId"
              control={control}
              defaultValue={
                userAddress
                  ? userAddress.userId
                  : "00000000-0000-0000-0000-000000000000"
              }
              render={({ field }) => <input type="hidden" {...field} />}
            />
            <div>
              <div className={rowClass}>
                <div className={fieldClass}>
                  <Controller
                    name="firstName"
                    control={control}
                    defaultValue={userAddress && userAddress.firstName}
                    rules={{
                      required: t("FirstNameRequired"),
                      minLength: {
                        value: 3,
                        message: t("FirstNameAtLeast3Chars"),
                      },
                      pattern: {
                        value: /^[A-Za-z\sążźśćęłóńĄŻŹŚĆĘŁÓŃ]{3,}$/,
                        message: t("InvalidFirstName"),
                      },
                    }}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        label={t("FirstName")}
                        error={!!errors.firstName}
                        helperText={
                          errors.firstName ? errors.firstName.message : ""
                        }
                      />
                    )}
                  />
                </div>
                <div className={fieldClass}>
                  <Controller
                    name="lastName"
                    defaultValue={userAddress && userAddress.lastName}
                    control={control}
                    rules={{
                      required: t("LastNameRequired"),
                      minLength: {
                        value: 3,
                        message: t("LastNameAtLeast3Chars"),
                      },
                      pattern: {
                        value: /^[A-Za-z\sążźśćęłóńĄŻŹŚĆĘŁÓŃ]{3,}$/,
                        message: t("InvalidLastName"),
                      },
                    }}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        label={t("LastName")}
                        error={!!errors.lastName}
                        helperText={
                          errors.lastName ? errors.lastName.message : ""
                        }
                      />
                    )}
                  />
                </div>
              </div>
              <div className={rowClass}>
                <div className={fieldClass}>
                  <Controller
                    name="street"
                    defaultValue={userAddress && userAddress.street}
                    control={control}
                    rules={{
                      required: t("StreetIsRequired"),
                      minLength: {
                        value: 3,
                        message: t("StreetAtLeast3CharsLong"),
                      },
                    }}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        label={t("Street")}
                        error={!!errors.street}
                        helperText={errors.street ? errors.street.message : ""}
                      />
                    )}
                  />
                </div>
                <div className={fieldClass}>
                  <Controller
                    name="houseNo"
                    defaultValue={userAddress && userAddress.houseNo}
                    control={control}
                    rules={{
                      required: t("HouseNumberIsRequired"),
                      pattern: {
                        value: /^[0-9]+[A-Za-z]?\/?[0-9]*[A-Za-z]?$/,
                        message: t("InvalidHouseNumber"),
                      },
                    }}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        label={t("HouseNumber")}
                        error={!!errors.houseNo}
                        helperText={
                          errors.houseNo ? errors.houseNo.message : ""
                        }
                      />
                    )}
                  />
                </div>
                <div className={fieldClass}>
                  <Controller
                    name="appartmentNo"
                    control={control}
                    defaultValue={userAddress && userAddress.appartmentNo}
                    rules={{
                      min: {
                        value: 1,
                        message: t("AppartmentNumberReqErrorMsg"),
                      },
                      pattern: {
                        value: /^(?!0+$)\d+$/,
                        message: t("AppartmentNumberReqErrorMsg"),
                      },
                    }}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        label={t("AppartmentNumber")}
                        error={!!errors.appartmentNo}
                        type="number"
                        InputProps={{ inputProps: { min: 1 } }}
                        helperText={
                          errors.appartmentNo ? errors.appartmentNo.message : ""
                        }
                      />
                    )}
                  />
                </div>
              </div>
              <div className={rowClass}>
                <div className={fieldClass}>
                  <Controller
                    name="postCode"
                    defaultValue={userAddress && userAddress.postCode}
                    control={control}
                    rules={{
                      required: t("PostCodeReq"),
                      pattern: {
                        value: /^\d{2}-\d{3}$/,
                        message: t("PostCodeFormat"),
                      },
                    }}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        label={t("PostCode")}
                        error={!!errors.postCode}
                        helperText={
                          errors.postCode ? errors.postCode.message : ""
                        }
                      />
                    )}
                  />
                </div>
                <div className={fieldClass}>
                  <Controller
                    name="city"
                    defaultValue={userAddress && userAddress.city}
                    control={control}
                    rules={{
                      required: t("CityIsReq"),
                      minLength: {
                        value: 3,
                        message: t("CityLengthMsg"),
                      },
                      pattern: {
                        value: /^[A-Za-z\sążźśćęłóńĄŻŹŚĆĘŁÓŃ]{3,}$/,
                        message: t("CityFormat"),
                      },
                    }}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        label={t("City")}
                        error={!!errors.city}
                        helperText={errors.city ? errors.city.message : ""}
                      />
                    )}
                  />
                </div>
                <div className={fieldClass}>
                  <Controller
                    name="Country"
                    control={control}
                    rules={{ required: t("CountryReq") }}
                    defaultValue="Polska"
                    render={({ field }) => (
                      <TextField
                        {...field}
                        disabled={true}
                        label={t("Country")}
                        error={!!errors.country}
                        helperText={
                          errors.country ? errors.country.message : ""
                        }
                      />
                    )}
                  />
                </div>
              </div>
            </div>
            <p>{t("AddressMsg")}</p>
            {/* Dead until the waiver is ticked, in the one mode that requires it — the server
                records that consent as evidence, so it cannot be inferred from a submit click. */}
            <Button type="submit" disabled={waiverMissing}>
              <ShopIcon /> {t("Subscribe")}
            </Button>
          </form>
        </div>
      );
    } else {
      return (
        <Button
          variant="outlined"
          href={ACCOUNT_PATHS.register}
          onClick={(e) => {
            e.preventDefault();
            window.location = ACCOUNT_PATHS.register;
          }}
        >
          <HowToReg /> {t("Register")}
        </Button>
      );
    }
  };

  const handleWaiverChange = (event) => {
    setWaiverAccepted(event.target.checked);
  };

  // What the backend actually branches on. StripePaymentProviderBase picks the Stripe flow from this
  // flag alone — true = an immediate subscription (/success), false = the deferred cooling-off order
  // (/ordersuccess) — so it must follow the instance MODE, not a checkbox the buyer may never see.
  // Only DelayedAccess wants the deferred flow; None has no cooling-off at all, and
  // ImmediateWithWaiver trades the window for the waiver collected above.
  const hasDeclinedCoolingOffPeriod = coolingOff.requiresWaiver
    ? waiverAccepted
    : coolingOff.declinesCoolingOffByDefault;

  // In ImmediateWithWaiver the consent is a precondition of checkout, not an option.
  const waiverMissing = coolingOff.requiresWaiver && !waiverAccepted;

  const onSubmit = async (addressData) => {
    if (waiverMissing) return;
    addressData.appartmentNo = addressData.appartmentNo
      ? parseInt(addressData.appartmentNo, 10)
      : null; // Convert to integer or null
    const requestBody = {
      address: addressData,
      priceId: selectedPriceId,
      hasDeclinedCoolingOffPeriod: hasDeclinedCoolingOffPeriod,
    };
    openCheckoutSession(requestBody);
  };

  const openCheckoutSession = async (requestBody) => {
    setRedirecting(true);
    const paymentSessionResult = await authFetch(
      `https://${runtimeConfig.apiAddress}/StripeCheckout/CreateSession`,
      {
        method: "POST",
        body: JSON.stringify(requestBody),
        headers: [["content-type", "application/json"]],
        credentials: "include",
      }
    );

    if (paymentSessionResult.ok) {
      const responseBody = await paymentSessionResult.json();
      window.location.href = responseBody.destinationUrl;
    } else if (paymentSessionResult.status === 409) {
      setIsSubscriptionActiveDialogOpened(true);
    } else if (paymentSessionResult.status === 423) {
      setIsOrderActiveDialogOpened(true);
    } else {
      setUnexpectedErrorOccured(true);
    }
    setRedirecting(false);
  };

  const closeUnexpectedErrorOccured = () => {
    setUnexpectedErrorOccured(false);
  };

  const closeSubscriptionActiveDialog = () => {
    setIsSubscriptionActiveDialogOpened(false);
  };

  const closeOrderActiveDialog = () => {
    setIsOrderActiveDialogOpened(false);
  };

  // Shared dialogs (subscription-active / cooling-off / error / redirecting) — identical for both brands.
  const dialogs = (
    <>
      <Dialog
        open={isSubscriptionActiveDialogOpened}
        onCancel={closeSubscriptionActiveDialog}
      >
        <DialogTitle>{t("MembershipActive")}</DialogTitle>
        <DialogContent>
          <DialogContentText>{t("MembershipActiveDesc")}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeSubscriptionActiveDialog}>{t("Close")}</Button>
        </DialogActions>
      </Dialog>
      {/* Rendered only once the SERVER has said this buyer has a cooling-off order in flight (HTTP
          423). Evidence, not configuration: on an instance now set to None a legacy pending order
          still deserves the accurate message, while a buyer without one never sees this wording at
          all. */}
      {isOrderActiveDialogOpened && (
        <Dialog
          open={isOrderActiveDialogOpened}
          onCancel={closeOrderActiveDialog}
        >
          <DialogTitle>{t("WithinCoolingOffPeriod")}</DialogTitle>
          <DialogContent>
            <DialogContentText>
              {t("CurrentlyWithinCoolingOffPeriod")}
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button onClick={closeOrderActiveDialog}>{t("Close")}</Button>
          </DialogActions>
        </Dialog>
      )}
      <Dialog
        open={unexpectedErrorOccured}
        onCancel={closeUnexpectedErrorOccured}
      >
        <DialogTitle>Error</DialogTitle>
        <DialogContent>
          <DialogContentText>{t("UnexpectedErrorOccured")}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeUnexpectedErrorOccured}>{t("Close")}</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={redirecting}>
        <DialogContent>
          <CircularProgress />
        </DialogContent>
      </Dialog>
    </>
  );

  // MyHub: rebuilt to myhub_subscribe.html (centered card, subtitle, 3 benefits, price card + currency
  // selector, cooling-off waiver, full-width gold CTA, Stripe trust line). Same data + handlers; only
  // the presentation changed. The auth address form (getActionButton) has no mockup counterpart — it is
  // rendered below the price card, constrained/themed via .mh-subp-actions.
  const selectedPrice = priceList.find((p) => p.id === selectedPriceId);
  const amount = selectedPrice ? selectedPrice.unitAmount / 100 : null;
  const curLabel = selectedPrice
    ? selectedPrice.currency === "pln"
      ? "zł"
      : selectedPrice.currency.toUpperCase()
    : "";
  return (
    <>
      <div className="mh-subp-wrap">
        <div className="mh-subp-card">
          <div className="mh-subp-head">
            <div className="mh-subp-title">{t("Subscribe")}</div>
            <div className="mh-subp-sub">{t("MhSubSubtitle")}</div>
          </div>
          <div className="mh-subp-benefits">
            <div className="mh-subp-benefit"><span className="chk" aria-hidden="true">✓</span>{t("GetAccessToAllVideos")}</div>
            <div className="mh-subp-benefit"><span className="chk" aria-hidden="true">✓</span>{t("StartSupportingCreator")}</div>
            <div className="mh-subp-benefit"><span className="chk" aria-hidden="true">✓</span>{t("MhBenefitCancelAnytime")}</div>
          </div>
          {loading ? (
            <div style={{ textAlign: "center", padding: "1rem" }}>
              <CircularProgress sx={{ color: "var(--c-gold)" }} />
            </div>
          ) : (
            <>
              <div className="mh-subp-price">
                <div className="mh-subp-amount-row">
                  <span className="mh-subp-amount">{amount}</span>
                  <span className="mh-subp-unit">{curLabel} {t("MhPerMonth")}</span>
                </div>
                {priceList.length > 1 ? (
                  <div className="mh-subp-currency">
                    <select
                      className="mh-subp-currency-sel"
                      value={selectedPriceId}
                      onChange={(e) => setSelectedPriceId(e.target.value)}
                      aria-label={t("SelectSubscriptionCurrency")}
                    >
                      {priceList.map((price) => (
                        <option key={price.id} value={price.id}>
                          {price.currency.toUpperCase()} — {price.unitAmount / 100}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="mh-subp-currency">{t("SelectSubscriptionCurrency")}</div>
                )}
              </div>
              {/* ImmediateWithWaiver ONLY. In DelayedAccess there is nothing to waive (the window is
                  the point), and in None there is no withdrawal right to waive — showing the box
                  there would ask the buyer to give up something they were never offered. The wording
                  itself is unchanged: it is the consent text recorded as evidence. */}
              {coolingOff.requiresWaiver && (
                <label className="mh-subp-waiver">
                  <Checkbox
                    checked={waiverAccepted}
                    onChange={handleWaiverChange}
                    name="waiverAccepted"
                    sx={{ p: 0, color: "var(--c-warning)", "&.Mui-checked": { color: "var(--c-warning)" } }}
                  />
                  <span className="mh-subp-waiver-txt">{t("WaiveRightToWithdrawFromContract")}</span>
                </label>
              )}
              <div className="mh-subp-actions">{getActionButton()}</div>
              <div className="mh-subp-trust">
                <span aria-hidden="true">🔒</span>{t("MhSecureStripe")}
              </div>
            </>
          )}
        </div>
      </div>
      {dialogs}
    </>
  );
};
export default SubscribeComponent;
