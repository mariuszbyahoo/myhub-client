import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { quillFormats, quillModules } from "./Helpers/quillHelper";
import { CircularProgress, Input } from "@mui/material";
import ReactQuill from "react-quill";
import ConfirmationDialog from "./ConfirmationDialog";
import { authFetch } from "./Account/authSession";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import AccessControl from "./AccessControl";
import runtimeConfig from "../runtimeConfig";

const FilmEditor = (props) => {
  const [metadata, setMetadata] = useState(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const [videoEditFinished, setVideoEditFinished] = useState(false);
  const [thumbFile, setThumbFile] = useState(undefined);
  const [thumbPreview, setThumbPreview] = useState("");
  const [thumbBusy, setThumbBusy] = useState(false);
  const [thumbBust, setThumbBust] = useState(0); // cache-buster so the editor shows the replaced poster at once
  const [saveError, setSaveError] = useState(false); // inline "couldn't save" — never discards the editor state

  const params = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
    control,
    watch,
    reset,
    setValue,
    clearErrors,
  } = useForm({
    defaultValues: {
      description: "",
      videoTitle: "",
    },
  });

  const description = watch("description");

  if (params.id === ":id") navigate("/library");

  useEffect(() => {
    getMetadata();
  }, [params.id]);
  const getMetadata = async () => {
    const response = await authFetch(
      `https://${runtimeConfig.apiAddress}/Blobs/getMetadata?id=${params.id}`,
      {
        credentials: "include",
      }
    );
    if (response.ok) {
      const responseData = await response.json();
      setMetadata(responseData);
      setValue("videoTitle", responseData.name || "");
      setValue("description", responseData.description || "");
      setIsLoading(false);
    } else {
      navigate("/logout");
    }
  };

  const onSubmit = (data) => {
    editVideoHandler();
  };

  const videoTitleChangeHandler = (e) => {
    setValue("videoTitle", e.target.value);
  };

  const editVideoHandler = () => {
    // Name + description only. Access (public/subscription/price) is a SEPARATE concern, owned by
    // AccessControl -> PUT /Films/{id}/access; the server rejects an invalid combination by construction.
    setSaveError(false);
    const updatedMetadata = {
      ...metadata,
      name: watch("videoTitle"),
      description: watch("description"),
    };
    sendEditRequest(updatedMetadata);
  };

  const sendEditRequest = async (bodyContent) => {
    try {
      const response = await authFetch(
        `https://${runtimeConfig.apiAddress}/Blobs/editMetadata`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(bodyContent),
          credentials: "include",
        }
      );
      if (response.ok) {
        setSaveError(false);
        setVideoEditFinished(true);
        return true;
      }
      // ONLY an auth failure (401) may lead to the re-login flow. authFetch (KAN-155) already refreshed
      // once and retried once; a 401 that survives that means the session is gone, and AuthContext has
      // routed to login.
      if (response.status === 401) return;
      // Any other response (404/4xx/5xx) is NOT an auth problem. Never log the admin out — that used to
      // discard everything typed. Surface an inline error and KEEP the editor state so they can retry.
      console.error(`Received unexpected API response: ${response.status}`);
      setSaveError(true);
    } catch (err) {
      // Network/timeout failure — same rule: keep the editor state, show the inline error.
      console.error(`editMetadata request failed: ${err}`);
      setSaveError(true);
    }
  };

  // Optional poster replacement (myhub editor only). Validate type/size client-side; the backend
  // re-validates and normalizes via ffmpeg, then overwrites the stable thumbnails/{id}.jpg key.
  const thumbnailChangeHandler = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const okType = ["image/jpeg", "image/png", "image/webp"].includes(f.type);
    if (!okType || f.size > 5 * 1024 * 1024) {
      if (thumbPreview) URL.revokeObjectURL(thumbPreview);
      setThumbFile(undefined);
      setThumbPreview("");
      return;
    }
    if (thumbPreview) URL.revokeObjectURL(thumbPreview);
    setThumbFile(f);
    setThumbPreview(URL.createObjectURL(f));
  };

  const replaceThumbnailHandler = async () => {
    if (!thumbFile) return;
    setThumbBusy(true);
    try {
      const form = new FormData();
      form.append("thumbnail", thumbFile);
      const resp = await authFetch(
        `https://${runtimeConfig.apiAddress}/Processing/thumbnail/${params.id}`,
        { method: "POST", body: form }
      );
      if (resp.ok) {
        if (thumbPreview) URL.revokeObjectURL(thumbPreview);
        setThumbFile(undefined);
        setThumbPreview("");
        setThumbBust(Date.now()); // bust the editor's cached poster so the new one shows immediately
        await getMetadata();
      }
    } finally {
      setThumbBusy(false);
    }
  };

  // MyHub: rebuilt to myhub_film_editor.html — back link, header, a themed title input + navy/wrapping
  // ReactQuill, and Cancel + Save actions; the premium-price control renders below (its off-brand
  // red is removed under myhub). Presentation only: the editMetadata PATCH is unchanged. Thumbnail,
  // status card and a delete action are omitted (no backend field/endpoint here).
  return (
    <>
      <Link to="/library" className="mh-back-lnk">← {t("MhBackToFilms")}</Link>
      <div className="mh-adm-title">{t("EditVideoMetadata")}</div>
      <div className="mh-adm-sub">{t("MhEditSub")}</div>
      <form onSubmit={handleSubmit(onSubmit)} className="mh-upl">
        {isLoading ? (
          <div style={{ textAlign: "center", padding: "1.5rem" }}>
            <CircularProgress sx={{ color: "var(--c-gold)" }} />
          </div>
        ) : (
          <div className="mh-form-main">
            <label className="mh-label" htmlFor="title-input">{t("Title")}</label>
            <input
              className="mh-input"
              {...register("videoTitle", {
                required: t("TitleIsRequired"),
                minLength: { value: 3, message: t("TitleMustBeAtLeast3Characters") },
                maxLength: { value: 50, message: t("TitleCannotExceed50Characters") },
              })}
              id="title-input"
              type="text"
              value={watch("videoTitle")}
              onChange={videoTitleChangeHandler}
            />
            {errors.videoTitle && (
              <span style={{ color: "var(--c-error)", fontSize: 12 }}>{errors.videoTitle.message}</span>
            )}

            <label className="mh-label" style={{ marginTop: 12 }}>{t("MhDescription")}</label>
            <div className="mh-charcount">
              {t("UsedDescriptionLength")}: {description ? description.length : "0"} / 5000
            </div>
            <Controller
              name="description"
              control={control}
              defaultValue=""
              rules={{ maxLength: 5000 }}
              render={({ field }) => (
                <ReactQuill
                  theme="snow"
                  value={field.value}
                  onChange={(value) => {
                    if (value.trim().length > 5000) {
                      setError("description", {
                        type: "manual",
                        message: t("DescriptionCannotExceed5000Characters"),
                      });
                    } else {
                      clearErrors("description");
                    }
                    setValue("description", value, { shouldValidate: true });
                  }}
                  modules={quillModules}
                  formats={quillFormats}
                />
              )}
            />
            {errors.description && (
              <span style={{ color: "var(--c-error)", fontSize: 12 }}>
                {t("DescriptionCannotExceed5000Characters")}.
              </span>
            )}

            <label className="mh-label" style={{ marginTop: 16 }}>{t("MhThumbnail")}</label>
            {(thumbPreview || metadata?.thumbnailUrl) && (
              <img
                src={thumbPreview || `${metadata.thumbnailUrl}${thumbBust ? `?v=${thumbBust}` : ""}`}
                alt=""
                className="mh-thumb-preview"
              />
            )}
            <label htmlFor="edit-thumbnail" className="mh-drop">
              <span className="ico" aria-hidden="true">🖼</span>
              {thumbFile ? thumbFile.name : t("PleaseSelectThumbnail")}
            </label>
            <Input
              id="edit-thumbnail"
              type="file"
              inputProps={{ accept: "image/jpeg,image/png,image/webp" }}
              onChange={thumbnailChangeHandler}
            />
            {thumbFile && (
              <button
                type="button"
                className="mh-btn-gold"
                style={{ marginTop: 8, alignSelf: "flex-start" }}
                disabled={thumbBusy}
                onClick={() => replaceThumbnailHandler()}
              >
                {thumbBusy ? "…" : t("MhReplaceThumbnail")}
              </button>
            )}

            {saveError && (
              <div role="alert" style={{ color: "var(--c-error)", fontSize: 13, marginTop: 12 }}>
                {t("MhSaveFailed")}
              </div>
            )}

            <div className="mh-form-actions">
              <button type="button" className="mh-btn-ghost" onClick={() => navigate("/library")}>
                {t("MhCancel")}
              </button>
              <button type="submit" className="mh-btn-gold">{t("EditingFilm")}</button>
            </div>
          </div>
        )}
      </form>
      {!isLoading && metadata && (
        <AccessControl videoId={params.id} metadata={metadata} onSaved={getMetadata} />
      )}
      <ConfirmationDialog
        title={t("Success")}
        message={t("VideoEditedSuccesfully")}
        open={videoEditFinished}
        hasCancelOption={false}
        onConfirm={() => {
          navigate(`/player/${params.id}`);
        }}
      ></ConfirmationDialog>
    </>
  );
};

export default FilmEditor;
