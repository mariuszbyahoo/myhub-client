import { useTranslation } from "react-i18next";
import { useAuth } from "./AuthContext";

/**
 * Logout link for the desktop navigation.
 * @param {ReactComponentProps} props
 * @returns JSX.Element
 */
const LogoutLinkComponent = (props) => {
  const { logout } = useAuth();
  const { t } = useTranslation();

  const handleClick = (event) => {
    // logout() POSTs to the API and clears the session marker only once the API confirmed.
    event.preventDefault();
    logout("/");
  };

  return (
    <a href="#logout" className={props.className} onClick={handleClick}>
      {t("Logout")}
    </a>
  );
};

export default LogoutLinkComponent;
