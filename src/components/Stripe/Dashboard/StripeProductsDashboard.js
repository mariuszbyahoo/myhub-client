import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  CircularProgress,
  Modal,
  TextField,
  Switch,
} from "@mui/material";
import styles from "./StripeProductsDashboard.module.css";
import StatusPill from "../../Admin/StatusPill";
import ModerationStatusBadge from "../../Admin/ModerationStatusBadge";
import ProductUpsertForm from "./ProductUpsertForm";
import PriceCreationForm from "./PriceCreationForm";
import { useForm, Controller } from "react-hook-form";
import { t } from "i18next";
import ConfirmationDialog from "../../ConfirmationDialog";
import { authFetch } from "../../Account/authSession";
import runtimeConfig from "../../../runtimeConfig";

const StripeProductsDashboardComponent = () => {
  const [stripeProduct, setStripeProduct] = useState(null);
  const [stripePrices, setStripePrices] = useState([]);
  const [isLoadingProduct, setIsLoadingProduct] = useState(true);
  const [isLoadingPrice, setIsLoadingPrice] = useState(true);
  const [isPriceDialogOpened, setIsPriceDialogOpened] = useState(false);
  const [isProductDialogOpened, setIsProductDialogOpened] = useState(false);
  const [merchantAddressData, setMerchantAddressData] = useState(undefined);
  const [merchantAddressSubmitted, setMerchantAddressSubmitted] =
    useState(false);
  const [merchantAddressNotAltered, setMerchantAddressNotAltered] =
    useState(false);
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm();
  const fetchWithCredentials = (url, options) => {
    return authFetch(url, { ...options, credentials: "include" });
  };
  useEffect(() => {
    const fetchData = async () => {
      try {
        // HACK: Add condition to add merchant's address before allowing to edit anything else
        const merchantAddressResponse = await fetchWithCredentials(
          `https://${runtimeConfig.apiAddress}/Merchant`
        );
        const merchantAddressData =
          merchantAddressResponse.status === 200
            ? await merchantAddressResponse.json()
            : undefined;

        setMerchantAddressData(merchantAddressData);

        const productResponse = await fetchWithCredentials(
          `https://${runtimeConfig.apiAddress}/StripeProducts/FetchSubscriptionPlan`
        );
        const productData =
          productResponse.status === 200
            ? await productResponse.json()
            : undefined;
        if (productData) {
          setStripeProduct(productData);
          await reloadPrices(productData.id);
        } else {
        }

        setIsLoadingProduct(false);
      } catch (error) {
        console.error("Error fetching Stripe data:", error);
        setIsLoadingProduct(false);
      }
    };
    setIsLoadingProduct(true);
    fetchData();
  }, [isProductDialogOpened, isPriceDialogOpened]);

  const reloadPrices = async (productId) => {
    setIsLoadingPrice(true);
    const pricesResponse = await fetchWithCredentials(
      `https://${runtimeConfig.apiAddress}/StripeProducts/GetAllPrices?productId=${productId}`
    );
    let pricesList =
      pricesResponse.status === 200 ? await pricesResponse.json() : undefined;
    if (pricesList) {
      pricesList = pricesList.filter((price) => price.isActive);
      setStripePrices(pricesList);
    }
    setIsLoadingPrice(false);
  };

  const openEditDialog = () => {
    setIsProductDialogOpened(true);
  };

  const openPriceDialog = () => {
    setIsPriceDialogOpened(true);
  };

  const toggleActivation = async (priceId) => {
    setIsLoadingProduct(true);
    await fetchWithCredentials(
      `https://${runtimeConfig.apiAddress}/StripeProducts/TogglePriceState?priceId=${priceId}`,
      {
        method: "PUT",
      }
    );
    await reloadPrices(stripeProduct.id);
    setIsLoadingProduct(false);
  };

  const onSubmit = async (submitFormData) => {
    if (
      submitFormData.appartmentNo === "" ||
      isNaN(submitFormData.appartmentNo)
    ) {
      submitFormData.appartmentNo = null;
    } else {
      submitFormData.appartmentNo = parseInt(submitFormData.appartmentNo, 10);
    }
    const merchantAddressResponse = await authFetch(
      `https://${runtimeConfig.apiAddress}/Merchant`,
      {
        method: "PUT",
        body: JSON.stringify(submitFormData),
        headers: [["content-type", "application/json"]],
        credentials: "include",
      }
    );
    if (merchantAddressResponse.status === 200) {
      const wasSubmittedSuccesfully =
        (await merchantAddressResponse.json()) === 1;
      if (wasSubmittedSuccesfully) setMerchantAddressSubmitted(true);
      else setMerchantAddressNotAltered(true);
    }
  };

  const getMerchantAddressContent = () => {
    if (isLoadingPrice) {
      return <></>;
    } else {
      return (
        <>
          <h4>{t("CompanyAddressDesc")}:</h4>
          <form onSubmit={handleSubmit(onSubmit)}>
            <div className={styles.container}>
              <div className={styles.row}>
                <div className={styles.field}>
                  <Controller
                    name="companyName"
                    control={control}
                    defaultValue={
                      merchantAddressData ? merchantAddressData.companyName : ""
                    }
                    rules={{
                      required: t("CompanyNameIsRequired"),
                      minLength: {
                        value: 3,
                        message: t("CompanyNameNotLessThan3Chars"),
                      },
                    }}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        label={t("CompanyName")}
                        error={!!errors.companyName}
                        helperText={
                          errors.companyName ? errors.companyName.message : ""
                        }
                      />
                    )}
                  />
                </div>
                <div className={styles.field}>
                  <Controller
                    name="companyTaxId"
                    control={control}
                    defaultValue={
                      merchantAddressData
                        ? merchantAddressData.companyTaxId
                        : ""
                    }
                    rules={{
                      required: t("TaxIdRequired"),
                      minLength: {
                        value: 3,
                        message: t("TaxIdNotLessThan3Chars"),
                      },
                      pattern: {
                        value: /^[A-Za-z0-9\s]+$/,
                        message: t("InvalidLastName"),
                      },
                    }}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        label={t("CompanyTaxId")}
                        error={!!errors.companyTaxId}
                        helperText={
                          errors.companyTaxId ? errors.companyTaxId.message : ""
                        }
                      />
                    )}
                  />
                </div>
                <div className={styles.field}>
                  <Controller
                    name="isVATExempt"
                    control={control}
                    defaultValue={
                      merchantAddressData
                        ? merchantAddressData.isVATExempt
                        : false
                    }
                    render={({
                      field: { onChange, value },
                      fieldState: { error },
                    }) => (
                      <>
                        <Switch
                          checked={value}
                          onChange={(e) => onChange(e.target.checked)}
                          color="primary"
                        />
                        <label>{t("IsCompanyVATExempt")}</label>
                        {error && (
                          <p className={styles.errorText}>{error.message}</p>
                        )}
                      </>
                    )}
                  />
                </div>
              </div>
              <div className={styles.row}>
                <div className={styles.field}>
                  <Controller
                    name="street"
                    control={control}
                    defaultValue={
                      merchantAddressData ? merchantAddressData.street : ""
                    }
                    rules={{
                      required: t("StreetIsRequired"),
                      minLength: {
                        value: 3,
                        message: t("StreetAtLeast3CharsLong"),
                      },
                      pattern: {
                        value: /^[A-Za-z0-9\sążźśćęłóńĄŻŹŚĆĘŁÓŃ]+$/,
                        message: t("InvalidStreetName"),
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
                <div className={styles.field}>
                  <Controller
                    name="houseNo"
                    defaultValue={
                      merchantAddressData ? merchantAddressData.houseNo : ""
                    }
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
                <div className={styles.field}>
                  <Controller
                    name="appartmentNo"
                    control={control}
                    defaultValue={
                      merchantAddressData
                        ? merchantAddressData.appartmentNo
                        : ""
                    }
                    rules={{
                      min: {
                        value: 1,
                        message: t("AppartmentNumberReqErrorMsg"),
                      },
                      pattern: {
                        value: /^(?!0+$)\d+$/,
                        message: t("AppartmentNumberLghErrorMsg"),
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
              <div className={styles.row}>
                <div className={styles.field}>
                  <Controller
                    name="postCode"
                    control={control}
                    defaultValue={
                      merchantAddressData ? merchantAddressData.postCode : ""
                    }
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
                <div className={styles.field}>
                  <Controller
                    name="city"
                    control={control}
                    defaultValue={
                      merchantAddressData ? merchantAddressData.city : ""
                    }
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
                <div className={styles.field}>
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
            <Button type="submit">{t("SaveCompanyData")}</Button>
          </form>
        </>
      );
    }
  };

  const formsAndDialogs = (
    <>
      <ProductUpsertForm
        stripeProduct={stripeProduct}
        setStripeProduct={(data) => {
          setStripeProduct(data);
        }}
        isDialogOpened={isProductDialogOpened}
        setIsDialogOpened={setIsProductDialogOpened}
      />
      <PriceCreationForm
        isPriceDialogOpened={isPriceDialogOpened}
        setIsPriceDialogOpened={setIsPriceDialogOpened}
        stripeProduct={stripeProduct}
      />
      <ConfirmationDialog
        title={t("Success")}
        message={t("MerchantAddressUpserted")}
        open={merchantAddressSubmitted}
        hasCancelOption={false}
        onConfirm={() => {
          setMerchantAddressSubmitted(false);
        }}
      ></ConfirmationDialog>
      <ConfirmationDialog
        title={t("DataUnchanged")}
        message={t("MerchantAddressHasNotBeenAltered")}
        open={merchantAddressNotAltered}
        hasCancelOption={false}
        onConfirm={() => {
          setMerchantAddressNotAltered(false);
        }}
      ></ConfirmationDialog>
    </>
  );

  // MyHub: rebuilt to myhub_stripe_dashboard.html — header + "Stripe connected" pill, a company-data
  // panel (required admin form, not in the mockup; constrained/themed via .mh-subp-actions), and the
  // subscription product panel with a horizontally-scrollable price list (fixes the mobile overflow the
  // audit found). Presentation only: the Merchant PUT, product/price fetches and TogglePriceState are
  // unchanged.
  const myhubPrices = isLoadingPrice ? (
    <div style={{ textAlign: "center", padding: "1rem" }}>
      <CircularProgress sx={{ color: "var(--c-gold)" }} />
    </div>
  ) : stripePrices && stripePrices.length > 0 ? (
    <div className="mh-rows-scroll">
      <div className="mh-rows">
        <div className="mh-row head">
          <span className="c-id">ID</span>
          <span className="c-price">{t("Price")}</span>
          <span className="c-status">{t("State")}</span>
          <span className="c-action"></span>
        </div>
        {stripePrices.map((price) => (
          <div className="mh-row" key={price.id}>
            <span className="c-id">{price.id}</span>
            <span className="c-price">
              {price.currency.toUpperCase()} {price.unitAmount / 100}
            </span>
            <span className="c-status">
              {price.isActive ? (
                <span className="on">●&nbsp;{t("MhActive")}</span>
              ) : (
                <span className="off">●&nbsp;{t("MhInactive")}</span>
              )}
            </span>
            <span className="c-action">
              <button onClick={() => toggleActivation(price.id)}>
                {price.isActive ? t("Deactivate") : t("Activate")}
              </button>
            </span>
          </div>
        ))}
      </div>
    </div>
  ) : (
    <div className="mh-empty">{t("NoPricesYet")}</div>
  );

  return (
    <div>
      <div className="mh-adm-head">
        <span className="mh-adm-title">{t("MhPricingTitle")}</span>
        {/* Grouped so the header stays title-left / pills-right: .mh-adm-head is space-between, so a
            third direct child would strand the Stripe pill in the middle of the row. */}
        <div className="mh-adm-pills">
          <StatusPill ok>{t("MhStripeConnected")}</StatusPill>
          {/* Sibling of the Stripe pill, same component and tokens (KAN-34). Renders nothing until
              the server's moderation probe lands, and nothing at all for a non-admin. */}
          <ModerationStatusBadge />
        </div>
      </div>
      <div className="mh-adm-sub">{t("MhPricingSub")}</div>

      <div className="mh-panel">
        <div className="mh-panel-head">
          <span className="mh-panel-title">{t("MhCompanyData")}</span>
        </div>
        <div className="mh-subp-actions">{getMerchantAddressContent()}</div>
      </div>

      {stripeProduct ? (
        <div className="mh-panel">
          <div className="mh-panel-head">
            <span className="mh-panel-title">{stripeProduct.name}</span>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="mh-panel-add" onClick={openPriceDialog}>
                <span aria-hidden="true">+</span>{t("AddANewPrice")}
              </button>
              <button className="mh-panel-add" onClick={openEditDialog}>
                <span aria-hidden="true">✎</span>{t("MhEdit")}
              </button>
            </div>
          </div>
          {myhubPrices}
        </div>
      ) : (
        <div className="mh-panel">
          {isLoadingProduct ? (
            <div style={{ textAlign: "center", padding: "1rem" }}>
              <CircularProgress sx={{ color: "var(--c-gold)" }} />
            </div>
          ) : (
            <>
              <div className="mh-panel-title" style={{ marginBottom: 6 }}>
                {t("SubscriptionPlan")}
              </div>
              <p className="mh-adm-sub">{t("CreateYourFirstPlan")}</p>
              {!isProductDialogOpened && (
                <button className="mh-panel-add" onClick={() => setIsProductDialogOpened(true)}>
                  <span aria-hidden="true">+</span>{t("SubscriptionPlan")}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {formsAndDialogs}
    </div>
  );
};

export default StripeProductsDashboardComponent;
