import { useEffect } from "react";
import { CircularProgress } from "@mui/material";
import { useAuth } from "./AuthContext";

// Login entry point for the engine-rendered MyHub hub (/about). The hub's "Log in" link targets this
// SPA route because the PKCE flow cannot be started from the server-rendered marketing page — the
// state / code_verifier cookie NAMES live only in the SPA build config (REACT_APP_*_COOKIE_NAME) and
// are invisible to the backend. So the hub delegates here; we kick off login() on mount and hand the
// user back to /library once authenticated.
const LoginLanding = () => {
  const { login } = useAuth();
  useEffect(() => {
    login("/library");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <p style={{ textAlign: "center" }}>
      <CircularProgress size={120} />
    </p>
  );
};

export default LoginLanding;
