import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../Account/AuthContext";
import { CircularProgress } from "@mui/material";
import { Link } from "react-router-dom";
import { t } from "i18next";
import ConfirmationDialog from "../../ConfirmationDialog";
import { useCoolingOff } from "../../Config/PublicConfigContext";
import {
  canWithdrawAny,
  isStaleSnapshotCode,
  orderCancellationBodies,
  pendingUnlockDate,
  resolveSuccessView,
} from "../../Config/coolingOff";
import { authFetch } from "../../Account/authSession";
import runtimeConfig from "../../../runtimeConfig";

const API = `https://${runtimeConfig.apiAddress}`;

// The post-purchase screen for BOTH /success and /ordersuccess. What it says is decided by the
// instance's cooling-off mode and — more importantly — by the buyer's OWN entitlement data, never by
// which URL Stripe redirected to (see AppRoutes).
//
// The 14-day withdrawal copy is rendered ONLY when this buyer actually has a pending unlock. That is
// what makes flipping the admin toggle safe in both directions: a fresh instance (mode None) makes no
// promise it cannot keep, and someone who bought while DelayedAccess was on keeps seeing their real
// unlock date even after the creator switches the instance off.
//
// The withdraw AFFORDANCE is separate from that copy and stricter: it renders only where the server
// said `canWithdraw: true` on the buyer's own entitlement row (KAN-41/KAN-42).
const SuccessComponent = () => {
  const { userEmail, refreshTokens } = useAuth();
  const coolingOff = useCoolingOff();
  const [withdrawDialogOpen, setWithdrawDialogOpen] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  // The state disables the confirm control; the ref also stops a second click that lands before React
  // has re-rendered it as disabled.
  const withdrawingRef = useRef(false);
  const [unlockDate, setUnlockDate] = useState(null);
  const [entitlements, setEntitlements] = useState([]);
  const attemptsRef = useRef(0);
  const timerRef = useRef(null);

  const unlockDateLocal = unlockDate ? unlockDate.toLocaleDateString() : null;

  // KAN-42: the withdraw affordance is gated on the SERVER's per-row answer for what this buyer owns,
  // and on nothing else. Not `withdrawalAllowed` (that is an offer-time hint for NEW buyers), not the
  // instance mode, not dates recomputed here. Switching the instance from DelayedAccess to None must
  // not hide a refund from someone who is still genuinely inside their window.
  //
  // It is a SNAPSHOT — the server evaluated it against UtcNow when it serialised the row — so it is
  // refetched on mount and after every withdrawal rather than held for the life of the session.
  const showWithdraw = canWithdrawAny(entitlements);
  const showEuLawLink = coolingOff.showEuLawLink || !!unlockDate || showWithdraw;

  const withdrawMessage = (
    <>
      {t("NonSubscriberPaymentNavTxt1")}
      {unlockDateLocal ? `: ${unlockDateLocal}` : ""},{" "}
      {t("NonSubscriberPaymentNavTxt2")}.
      {/* The EU consumer-law citation is part of the withdrawal promise, not decoration: it renders
          only where that promise is actually made. It used to be shown to every buyer regardless of
          where they live and of whether the instance offered any withdrawal right. */}
      {showEuLawLink && (
        <>
          <br />
          {t("ForMoreInfoVisit")}:
          <br />
          <a
            href="https://europa.eu/youreurope/citizens/consumers/shopping/guarantees-returns/index_en.htm"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("EUWebsite")}
          </a>
        </>
      )}
    </>
  );

  /** The buyer's owned rows, straight from the server. Best-effort: a failure owns nothing. */
  const fetchEntitlements = () =>
    authFetch(`${API}/Entitlements/mine`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []);

  /**
   * Re-read the snapshot. Called after a withdrawal — including a REFUSED one: a 409
   * cooling_off_window_closed / entitlement_already_withdrawn means our snapshot went stale between
   * render and click, so the server's fresh answer is the only thing worth believing.
   */
  const refreshEntitlements = async () => {
    const fresh = await fetchEntitlements();
    const rows = Array.isArray(fresh) ? fresh : [];
    setEntitlements(rows);
    setUnlockDate(pendingUnlockDate({ entitlements: rows }));
  };

  /**
   * ONE withdrawal request. `body` null is the bodyless SUBSCRIPTION cancellation; a
   * `{ entitlementId }` body withdraws from that one-time content purchase — see
   * orderCancellationBodies() for which of the two this is and why the difference matters.
   */
  const postOrderCancellation = async (body) => {
    const res = await authFetch(`${API}/Users/OrderCancellation`, {
      credentials: "include",
      method: "POST",
      // Spread rather than sent as nulls: the subscription path must carry no body AND no
      // Content-Type, exactly as it did before KAN-72.
      ...(body
        ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : {}),
    });
    if (!res.ok) {
      // Assert on the wire code, never on message text (same rule as the E2E harness).
      const code = await res
        .clone()
        .json()
        .then((b) => b?.code ?? b?.Code ?? null)
        .catch(() => null);
      if (!isStaleSnapshotCode(code)) {
        console.error(`Order cancellation refused (${res.status}${code ? ` ${code}` : ""})`);
      }
    }
  };

  const handleWithdrawConfirm = async () => {
    if (withdrawingRef.current) return;
    withdrawingRef.current = true;
    setWithdrawing(true);
    try {
      // KAN-72: what the buyer actually owns decides the SHAPE of the request. This used to be one
      // unconditional bodyless POST, which is only ever correct for a subscription cancellation and
      // made every one-time withdrawal 409 with no_pending_order.
      const bodies = orderCancellationBodies(entitlements);
      if (bodies.length === 0) {
        console.error("Order cancellation skipped: a withdrawable entitlement carries no id");
      }
      // Sequential on purpose: each of these moves real money, so they are not fired in parallel and
      // a failure stops the ones behind it rather than racing them out.
      for (const body of bodies) {
        await postOrderCancellation(body);
      }
      setWithdrawDialogOpen(false);
      await refreshTokens(false);
    } catch (e) {
      console.error(`Order cancellation failed: ${e}`);
    } finally {
      // Unconditional: whether the withdrawal succeeded, was refused as stale, or threw, the local
      // snapshot is now untrustworthy. Refetching is what stops an enabled button surviving its window.
      await refreshEntitlements();
      // Only after the refetch: until then the old rows could be submitted a second time.
      withdrawingRef.current = false;
      setWithdrawing(false);
    }
  };

  // Brand-aware status views. MyHub uses the navy/gold status-card system (mh-status-*, matches
  // myhub_success_cancel.html); ppp keeps its ORIGINAL markup byte-for-byte (live tenant — must not
  // change). Only the presentation differs; the payment/session logic below is untouched.
  const processingView = (
    <>
      <div className="mh-status-title">{t("ProcessingPayment")}</div>
      <div style={{ marginTop: 18 }}>
        <CircularProgress sx={{ color: "var(--c-gold)" }} />
      </div>
    </>
  );

  const successView = (
    <>
      <div className="mh-status-icon ok" aria-hidden="true">✓</div>
      <div className="mh-status-title">{t("PaymentSucceed")}</div>
      <div className="mh-status-msg">{t("MhPaymentSuccessMsg")}</div>
      <Link className="mh-status-btn" to="../library">{t("ExploreFilms")}</Link>
      <Link className="mh-status-back" to="../library">{t("MhBackToLibrary")}</Link>
    </>
  );

  const coolingSuccessView = (
    <>
      <div className="mh-status-icon ok" aria-hidden="true">✓</div>
      <div className="mh-status-title">{t("PaymentSucceed")}</div>
      <div className="mh-status-msg">{t("GrantingAfter14Days")}</div>
      <div className="mh-info" style={{ textAlign: "left", margin: "20px 0 0" }}>
        <span className="mh-info-ico" aria-hidden="true">ℹ</span>
        <span className="mh-info-txt">
          {/* KAN-70: this box used to open with "To get access now, you must first withdraw". That is
              backwards and dangerous — withdrawing CANCELS the purchase for a refund and revokes
              access, it never grants it, and a buyer reading it could refund themselves out of a
              purchase while expecting instant access. There is also no "get access now" action on
              this screen: access is waived at checkout, not here. The box now states only the unlock
              date and the refund right. */}
          {withdrawMessage}
        </span>
      </div>
      {showWithdraw && (
        <a
          href="#"
          className="mh-status-btn"
          style={{ background: "transparent", color: "var(--c-warning)", border: "1px solid var(--c-warning)" }}
          onClick={(e) => {
            e.preventDefault();
            setWithdrawDialogOpen(true);
          }}
        >
          {t("WithdrawContractCta")}
        </a>
      )}
      <Link className="mh-status-btn" to="../library">{t("ExploreFilms")}</Link>
      <Link className="mh-status-back" to="../library">{t("MhBackToLibrary")}</Link>
    </>
  );

  const failedView = (
    <>
      <div className="mh-status-icon warn" aria-hidden="true">✕</div>
      <div className="mh-status-title">{t("PaymentFailed")}</div>
      <div className="mh-status-msg">{t("MhPaymentFailedMsg")}</div>
      <Link className="mh-status-btn" to="../library">{t("ReturnToLibrary")}</Link>
    </>
  );

  const noPaymentView = (
    <>
      <div className="mh-status-icon warn" aria-hidden="true">✕</div>
      <div className="mh-status-title">{t("NoPaymentSubmitted")}</div>
      <Link className="mh-status-btn" to="../library">{t("ReturnToLibrary")}</Link>
    </>
  );

  const [view, setView] = useState("processing");

  useEffect(() => {
    userEmail && checkSessionStatus();
    return () => timerRef.current && clearTimeout(timerRef.current);
  }, [userEmail]);

  /**
   * What THIS buyer actually got: an active subscription, and/or a pending unlock date read from
   * their own subscription window and entitlements. Both calls are best-effort — a failure here must
   * degrade to "paid, no promise", never to a promise we cannot back with data.
   */
  const readPurchaseState = async () => {
    const [subscriber, subscription, fetched] = await Promise.all([
      authFetch(`${API}/Users/IsASubscriber`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : false))
        .catch(() => false),
      // A 204 means no subscription and carries an empty body — .json() would throw on it.
      authFetch(`${API}/Users/SubscriptionDates`, { credentials: "include" })
        .then((r) => (r.ok && r.status !== 204 ? r.json() : null))
        .catch(() => null),
      fetchEntitlements(),
    ]);
    const rows = Array.isArray(fetched) ? fetched : [];
    return {
      settled: !!subscriber || rows.length > 0,
      pendingUnlock: pendingUnlockDate({ entitlements: rows, subscription }),
      // The server's per-row permission, carried through so the view decision cannot render a
      // withdrawable purchase onto a screen that has no withdraw affordance.
      canWithdraw: canWithdrawAny(rows),
      rows,
    };
  };

  const checkSessionStatus = async () => {
    const queryParams = new URLSearchParams(window.location.search);
    const sessionId = queryParams.get("sessionId");
    if (!sessionId) {
      setView("nopayment");
      return;
    }
    try {
      const res = await authFetch(`${API}/StripeCheckout/Status?sessionId=${sessionId}`, {
        credentials: "include",
      });

      if (res.status === 200) {
        const isPaymentPaid = await res.json();
        const { settled, pendingUnlock, canWithdraw, rows } = isPaymentPaid
          ? await readPurchaseState()
          : { settled: false, pendingUnlock: null, canWithdraw: false, rows: [] };

        const next = resolveSuccessView({
          paid: !!isPaymentPaid,
          settled,
          pendingUnlock,
          canWithdraw,
          attempts: attemptsRef.current,
        });

        if (next === "processing") {
          // The webhook (Stripe -> mailbox -> consumer) writes the subscription/entitlement
          // asynchronously, so keep polling — but BOUNDED. A one-time content purchase never makes
          // the buyer a subscriber, and the old unbounded IsASubscriber poll spun forever on one.
          attemptsRef.current += 1;
          timerRef.current = setTimeout(() => checkSessionStatus(), 2000);
          setView("processing");
          return;
        }

        setUnlockDate(pendingUnlock);
        setEntitlements(rows);
        if (next !== "failed") await refreshTokens(false);
        setView(next);
      } else if (res.status === 403) {
        setView("processing");
      } else {
        setView("failed");
        const errorMessage = await res.text();
        console.error(`Error: ${errorMessage}`);
      }
    } catch (error) {
      setView("failed");
      console.error(`Fetch error: ${error}`);
    }
  };

  const views = {
    processing: processingView,
    success: successView,
    cooling: coolingSuccessView,
    failed: failedView,
    nopayment: noPaymentView,
  };

  return (
    <>
      <div className="mh-status-wrap">
        <div className="mh-status-card">{views[view] || processingView}</div>
      </div>
      {/* Not rendered at all unless a withdraw affordance exists, so its cooling-off wording cannot
          reach the DOM on an instance that offers no withdrawal right. */}
      {showWithdraw && (
        <ConfirmationDialog
          title={t("CoolingOffPeriod")}
          message={withdrawMessage}
          open={withdrawDialogOpen}
          hasCancelOption={true}
          onConfirm={handleWithdrawConfirm}
          confirmDisabled={withdrawing}
          onCancel={() => setWithdrawDialogOpen(false)}
          confirmBtnMsg={"WithdrawContract"}
          cancelBtnMsg={"CloseWindow"}
        ></ConfirmationDialog>
      )}
    </>
  );
};

export default SuccessComponent;
