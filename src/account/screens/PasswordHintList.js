import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { passwordHints } from "../passwordHints";

// Advisory, live-updating password requirements (passwordHints.js). Never blocks a submit: the server's
// Identity policy is authoritative.
const PasswordHintList = ({ password, t }) => (
  <Box component="ul" aria-label={t("register.passwordHintsLabel")} sx={{ m: 0, mt: 1, pl: 2.5 }}>
    {passwordHints(password).map(({ id, met }) => (
      <Typography
        key={id}
        component="li"
        variant="body2"
        data-met={met ? "true" : "false"}
        sx={{ color: met ? "success.main" : "text.secondary" }}
      >
        {t(`passwordHints.${id}`)}
      </Typography>
    ))}
  </Box>
);

export default PasswordHintList;
