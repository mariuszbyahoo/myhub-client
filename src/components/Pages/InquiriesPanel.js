import { useCallback, useEffect, useState } from "react";
import styles from "./PagesAdmin.module.css";
import { authFetch } from "../Account/authSession";
import { INQUIRY_FIELDS } from "./render/InquiryFormSection";
import runtimeConfig from "../../runtimeConfig";

/** What visitors sent through this page's forms: read-only, newest first (the API sends up to 200), all of it as CSV. */
export default function InquiriesPanel({ slug }) {
  const base = `https://${runtimeConfig.apiAddress}/admin/pages/${slug}/inquiries`;
  const [list, setList] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await authFetch(base, { credentials: "include" });
      if (res.ok) setList(await res.json()); else setError(`Failed to load inquiries (${res.status}).`);
    } catch { setError("Failed to load inquiries."); }
  }, [base]);
  useEffect(() => { load(); }, [load]);

  const download = async () => {
    const res = await authFetch(`${base}.csv`, { credentials: "include" });
    if (!res.ok) { setError(`Export failed (${res.status}).`); return; }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-inquiries.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={styles.section}>
      <div className={styles.sectionHead}>
        <strong>Inquiries{list ? ` (${list.length})` : ""}</strong>
        <div className={styles.spacer} />
        <button className={styles.btn} type="button" onClick={load}>Refresh</button>
        <button className={styles.btn} type="button" onClick={download} disabled={!list?.length}>Export CSV</button>
      </div>
      {error && <p className={styles.status}>{error}</p>}
      {list?.length === 0 && <p className={styles.muted}>None yet.</p>}
      {list?.length > 0 && (
        <table className={styles.table}>
          <thead><tr><th>Sent</th><th>Form</th><th>Inquiry</th></tr></thead>
          <tbody>
            {list.map((i) => (
              <tr key={i.id}>
                <td>{new Date(i.createdUtc).toLocaleString()}</td>
                <td>#{i.sectionId}</td>
                <td>{INQUIRY_FIELDS.filter((f) => i.values[f.name]).map((f) => <div key={f.name}>{f.name}: {i.values[f.name]}</div>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
