import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ACCOUNT_PATHS } from "../../account";

const RegisterComponent = (props) => {
  const { t } = useTranslation();

  return (
    <Link to={ACCOUNT_PATHS.register} className={props.className}>
      {t("Register")}
    </Link>
  );
};

export default RegisterComponent;
