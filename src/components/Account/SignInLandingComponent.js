import React, { useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
import { getAuthCookie, isStateValid } from "./authHelper";
import { CircularProgress } from "@mui/material";
import { useTranslation } from "react-i18next";
import runtimeConfig from "../../runtimeConfig";

const SignInLandingComponent = () => {
  const { requestAccessToken, login } = useAuth();
  const [stateFromCookies, setStateFromCookies] = useState(
    getAuthCookie(runtimeConfig.stateCookieName)
  );
  const [error, setError] = useState(null);
  const [errorDescription, setErrorDescription] = useState(null);

  const { t } = useTranslation();

  const isStateValid = (stateFromParams, stateFromCookies) => {
    const areTheyEqual = stateFromParams === stateFromCookies;

    if (!areTheyEqual || !stateFromCookies) {
      login();
    }
    return areTheyEqual;
  };

  useEffect(() => {
    // Verify the state parameter and extract the code and error parameters from the URL
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get("code");
    const state = urlParams.get("state");
    const error = urlParams.get("error");

    if (error) {
      setError(error);
    } else if (isStateValid(state, stateFromCookies)) {
      // If the state is valid, call the requestAccessToken function with the code
      const codeVerifier = getAuthCookie(
        runtimeConfig.codeVerifierCookieName
      );
      requestAccessToken(code, codeVerifier);
    }
  }, [requestAccessToken]);

  let content;
  if (error) {
    content = (
      <>
        <h4>{t("AnErrorOccuredDuringAuthentication")}:</h4>
        <p>
          <strong>{t("Error")}:</strong> {error}
        </p>
      </>
    );
  } else {
    content = <CircularProgress size={300} />;
  }

  return <p style={{ textAlign: "center" }}>{content}</p>;
};

export default SignInLandingComponent;
