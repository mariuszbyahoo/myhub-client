import { Navigate } from "react-router-dom";
import { usePublicConfig } from "../Config/PublicConfigContext";

// The course screens exist only while the instance shows its catalogue (branding.layout.showCourses).
// Nothing renders until the configuration is known, so a hidden screen never flashes or fetches.
const CoursesRoute = ({ children }) => {
  const { config, ready } = usePublicConfig();
  if (!ready) return null;
  return config.branding.layout.showCourses ? children : <Navigate to="/library" replace />;
};

export default CoursesRoute;
