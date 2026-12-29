import { useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { ACCOUNT_NS } from "../../i18n";
import { addressErrorKey, REQUIRED_ERROR_KEY } from "../formErrors";
import { useFormSubmit, useManageApi, useManageResource } from "./manageApi";
import { ErrorBanner, Field, Notice, ResourceGate, SectionTitle } from "./parts";

// /account/manage/address: the invoice address, on the API's existing GET/PUT /Address (the same record the
// subscribe page uses). Not an /account endpoint: it authenticates with the access token and reports
// validation as framework messages, so server field errors are shown as this module's own text per field.

const ADDRESS = "/Address";
const EMPTY_GUID = "00000000-0000-0000-0000-000000000000";
const DEFAULT_COUNTRY = "Polska";

const LETTERS = /^[A-Za-z\sążźśćęłóńĄŻŹŚĆĘŁÓŃ]{3,}$/;

// Mirrors AddressDto's server-side rules.
const FIELDS = Object.freeze([
  { name: "firstName", autoComplete: "given-name", pattern: LETTERS },
  { name: "lastName", autoComplete: "family-name", pattern: LETTERS },
  { name: "street", autoComplete: "address-line1", pattern: /^.{3,100}$/ },
  { name: "houseNo", pattern: /^[0-9]+[A-Za-z]?\/?[0-9]*[A-Za-z]?$/ },
  { name: "appartmentNo", pattern: /^(?!0+$)\d{1,9}$/, optional: true },
  { name: "postCode", autoComplete: "postal-code", pattern: /^\d{2}-\d{3}$/ },
  { name: "city", autoComplete: "address-level2", pattern: LETTERS },
]);

/** { field: [i18nKey] } for the values the server would refuse. */
export function validateAddress(values) {
  const invalid = {};
  for (const { name, pattern, optional } of FIELDS) {
    const value = values[name].trim();
    if (!value) {
      if (!optional) invalid[name] = [REQUIRED_ERROR_KEY];
    } else if (!pattern.test(value)) invalid[name] = [addressErrorKey(name)];
  }
  return invalid;
}

const AddressForm = ({ address, onSubmitting, onSaved }) => {
  const { t } = useTranslation(ACCOUNT_NS);
  const api = useManageApi();
  const { submitting, errors, setErrors, run } = useFormSubmit();
  const [values, setValues] = useState(() =>
    Object.fromEntries(FIELDS.map(({ name }) => [name, String(address?.[name] ?? "")]))
  );
  const country = address?.country || DEFAULT_COUNTRY;

  const onSubmit = async (e) => {
    e.preventDefault();
    onSubmitting();
    const invalid = validateAddress(values);
    if (Object.keys(invalid).length) {
      setErrors({ fields: invalid, banner: null });
      return;
    }
    const trimmed = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, value.trim()]));
    const ok = await run(() =>
      api("PUT", ADDRESS, {
        ...trimmed,
        appartmentNo: trimmed.appartmentNo ? Number(trimmed.appartmentNo) : null,
        country,
        // An empty id creates the record. The server ignores userId but requires it in the body.
        id: address?.id || EMPTY_GUID,
        userId: address?.userId || EMPTY_GUID,
      })
    );
    if (ok) onSaved();
  };

  return (
    <Box component="form" noValidate onSubmit={onSubmit}>
      <ErrorBanner errors={errors} />
      {FIELDS.map(({ name, autoComplete, optional }) => (
        <Field
          key={name}
          label={t(`manage.address.${name}`)}
          name={name}
          autoComplete={autoComplete}
          inputProps={name === "appartmentNo" ? { inputMode: "numeric" } : undefined}
          value={values[name]}
          onChange={(value) => setValues((v) => ({ ...v, [name]: value }))}
          errorKeys={errors.fields[name]}
          required={!optional}
        />
      ))}
      <Field label={t("manage.address.country")} name="country" value={country} disabled />
      <Button type="submit" variant="contained" disabled={submitting}>
        {t("manage.save")}
      </Button>
    </Box>
  );
};

const AddressTab = () => {
  const { t } = useTranslation(ACCOUNT_NS);
  const address = useManageResource(ADDRESS); // null when the user has not saved one yet
  const [saved, setSaved] = useState(false);

  // Reloaded after a save: a new record's id is needed, or the next save would create a second one.
  const onSaved = () => {
    setSaved(true);
    address.reload();
  };

  return (
    <>
      <SectionTitle>{t("manage.address.title")}</SectionTitle>
      {saved && <Notice>{t("manage.address.saved")}</Notice>}
      <ResourceGate resource={address}>
        <AddressForm address={address.data} onSubmitting={() => setSaved(false)} onSaved={onSaved} />
      </ResourceGate>
    </>
  );
};

export default AddressTab;
