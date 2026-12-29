import React, { useState, useEffect } from "react";
import { DialogContent, CircularProgress } from "@mui/material";

import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import { useTranslation } from "react-i18next";
import { authFetch } from "./Account/authSession";
import runtimeConfig from "../runtimeConfig";
import { formatDateTime } from "../localeDate";

// The registration column cycles: default order (by e-mail) -> newest first -> oldest first -> default order.
const NEXT_SORT = { "": "registered_desc", registered_desc: "registered_asc", registered_asc: "" };

const UsersList = () => {
  const [users, setUsers] = useState([]);
  const [selectedRole, setSelectedRole] = useState("any");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [totalPages, setTotalPages] = useState(0);
  const [dialogOpened, setDialogOpened] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);
  const [sort, setSort] = useState("");
  // The search text and role as last applied with the search button; paging and sorting keep them.
  const [applied, setApplied] = useState({ search: "", role: "any" });


  const roles = ["Admin", "Subscriber", "NonSubscriber", "any"];

  const { t, i18n } = useTranslation();

  const fetchUsers = async () => {
    setUsersLoading(true);
    try {
      // authFetch (KAN-155): one shared single-flight refresh + one retry on a 401.
      let apiResponse = await authFetch(
        `https://${runtimeConfig.apiAddress}/users?pageNumber=${page}&pageSize=${pageSize}&search=${encodeURIComponent(applied.search)}&role=${encodeURIComponent(applied.role)}${sort ? `&sort=${sort}` : ""}`,
        {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
          },
        }
      );
      if (apiResponse.ok) {
        let data = await apiResponse.json();
        setTotalPages(data.totalPages);
        setUsers(data.users);
      }
    } catch (error) {
      console.log("error happened: ", error);
      console.log("JSON.stringinfy(error): ", JSON.stringify(error));
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, [page, pageSize, sort, applied]);

  const handleDialogClose = () => {
    setDialogOpened(false);
  };

  const handleRoleChange = (event) => {
    setSelectedRole(event.target.value);
  };

  const handleSearchChange = (event) => {
    setSearch(event.target.value);
  };

  // The search button applies the search text and role and starts again on the first page (one request).
  const handleSearch = () => {
    setApplied({ search, role: selectedRole });
    setPage(1);
  };

  const handlePageChange = (newPage) => {
    setPage(newPage);
  };

  // Server-side sort; a new order starts again on the first page.
  const handleSortByRegistration = () => {
    setSort(NEXT_SORT[sort]);
    setPage(1);
  };

  // Local time, date and time to the minute; an empty or unreadable value is "unknown".
  const when = (value) => formatDateTime(value, i18n.language) || t("UsersUnknownDate");
  const sortLabel =
    sort === "registered_desc"
      ? `${t("UsersSortByRegistration")}: ${t("UsersSortNewestFirst")}`
      : sort === "registered_asc"
        ? `${t("UsersSortByRegistration")}: ${t("UsersSortOldestFirst")}`
        : t("UsersSortByRegistration");
  const sortArrow = sort === "registered_desc" ? " ↓" : sort === "registered_asc" ? " ↑" : "";

  const handleDownloadJson = async () => {
    try {
      setDialogOpened(true);
      const response = await authFetch(
        `https://${runtimeConfig.apiAddress}/users/GetAllUsersJson`,
        {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
        }
      );

      if (response.ok) {
        const data = await response.json();
        const blob = new Blob([JSON.stringify(data)], {
          type: "application/json",
        });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "users.json";
        a.click();
        window.URL.revokeObjectURL(url);
      }
    } catch (error) {
      console.log("Download JSON error:", error);
    } finally {
      setDialogOpened(false);
    }
  };

  const handleDownloadExcel = async () => {
    try {
      setDialogOpened(true);
      const response = await authFetch(
        `https://${runtimeConfig.apiAddress}/users/GetAllUsersExcel`,
        {
          method: "GET",
          headers: {
            "Content-Type":
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          },
          credentials: "include",
        }
      );

      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "users.xlsx";
        a.click();
        window.URL.revokeObjectURL(url);
      }
    } catch (error) {
      console.log("Download error:", error);
    } finally {
      setDialogOpened(false);
    }
  };

  // MyHub: rebuilt to myhub_users_list.html — a card row list (avatar initials + email + one badge per role)
  // that stays responsive at 390px (fixes the MUI-table + button-group crowding), a wrapping filter
  // bar and a wrapping pager. Registration, first e-mail confirmation and last sign-in come from /users
  // (unknown for accounts older than the columns); the registration column sorts on the server. Below
  // 600px the two secondary columns are hidden. No display name or stat-tile counts (not in /users).
  const initials = (email) =>
    (email || "?").replace(/@.*/, "").slice(0, 2).toUpperCase();
  // The API sends a user's roles as one comma-separated string; each role gets its own badge, none for no role.
  const roleNames = (roles) =>
    [...new Set((roles || "").split(",").map((r) => r.trim()).filter(Boolean))];
  const badgeClass = (role) => {
    const r = (role || "").toLowerCase();
    if (r.includes("admin")) return "admin";
    if (r.includes("nonsub")) return "none";
    if (r.includes("sub")) return "sub";
    return "none";
  };
  return (
    <div>
      <div className="mh-adm-head">
        <span className="mh-adm-title">{t("UsersList")}</span>
      </div>
      <div className="mh-users-filters">
        <input
          className="mh-search"
          value={search}
          onChange={handleSearchChange}
          placeholder={t("Search")}
          aria-label={t("Search")}
        />
        <select
          className="mh-subp-currency-sel"
          value={selectedRole}
          onChange={handleRoleChange}
          aria-label="role"
        >
          {roles.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
        <button className="mh-chip" onClick={handleSearch} aria-label={t("Search")}>
          🔍
        </button>
      </div>

      {usersLoading ? (
        <div style={{ textAlign: "center", padding: "1.5rem" }}>
          <CircularProgress sx={{ color: "var(--c-gold)" }} />
        </div>
      ) : (
        <>
          <div className="mh-user-list">
            <div className="mh-user-row mh-user-head">
              <div className="mh-user-avatar-slot" />
              <div className="mh-user-info" />
              <div className="mh-user-col">
                <button className="mh-user-sort" onClick={handleSortByRegistration} aria-label={sortLabel}>
                  {t("UsersRegistered")}
                  {sortArrow}
                </button>
              </div>
              <div className="mh-user-col mh-user-col-secondary">{t("UsersEmailConfirmed")}</div>
              <div className="mh-user-col mh-user-col-secondary">{t("UsersLastSignIn")}</div>
              <div className="mh-user-badge-slot" />
            </div>
            {users && users.length > 0 ? (
              users.map((user) => (
                <div className="mh-user-row" key={user.id}>
                  <div className="mh-user-avatar">{initials(user.userEmail)}</div>
                  <div className="mh-user-info">
                    <div className="mh-user-email">{user.userEmail}</div>
                    <div className="mh-user-role">
                      {user.isActive ? t("Yes") : t("No")}
                    </div>
                  </div>
                  <div className="mh-user-col">{when(user.createdAtUtc)}</div>
                  <div className="mh-user-col mh-user-col-secondary">{when(user.emailConfirmedAtUtc)}</div>
                  <div className="mh-user-col mh-user-col-secondary">{when(user.lastSignInAtUtc)}</div>
                  <div className="mh-user-badges">
                    {roleNames(user.role).map((role) => (
                      <span key={role} className={`mh-user-badge ${badgeClass(role)}`}>
                        {role}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <div className="mh-empty" style={{ padding: "1rem" }}>
                —
              </div>
            )}
          </div>
          <div className="mh-pager">
            <span className="mh-pager-info">
              {t("Page")} {page} {t("Of")} {totalPages}
            </span>
            <button className="mh-chip" onClick={() => handlePageChange(page - 1)} disabled={page <= 1}>
              {t("PreviousPage")}
            </button>
            <button className="mh-chip" onClick={() => handlePageChange(page + 1)} disabled={page >= totalPages}>
              {t("NextPage")}
            </button>
            <button className="mh-chip" onClick={handleDownloadJson}>
              {t("DownloadJSON")}
            </button>
            <button className="mh-chip" onClick={handleDownloadExcel}>
              {t("DownloadExcel")}
            </button>
          </div>
          <Dialog open={dialogOpened} onClose={handleDialogClose}>
            <DialogTitle>{t("PleaseWaitGeneratingFile")}...</DialogTitle>
            <DialogContent style={{ textAlign: "center" }}>
              <CircularProgress />
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
};

export default UsersList;
