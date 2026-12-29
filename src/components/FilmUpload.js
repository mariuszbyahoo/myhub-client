import { useState } from "react";
import { Input } from "@mui/material";
import ReactQuill from "react-quill";
import ProgressDialog from "./ProgressDialog";
import ConfirmationDialog from "./ConfirmationDialog";
import { quillModules, quillFormats } from "./Helpers/quillHelper";
import { Controller, useForm } from "react-hook-form";
import { authFetch } from "./Account/authSession";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import runtimeConfig from "../runtimeConfig";

// Machine-readable upload rejections from /Processing/presign and /Processing/complete. Every 4xx body
// is { code, message }; each code gets its own i18n string so the feedback is actionable — in particular
// 413 (file too large) and 409 (storage quota) are distinct problems with distinct fixes.
const UPLOAD_ERROR_I18N = {
  upload_extension_not_allowed: { title: "ValidationError", message: "UploadExtensionNotAllowed" },
  upload_content_type_not_allowed: { title: "ValidationError", message: "UploadContentTypeNotAllowed" },
  upload_size_required: { title: "ValidationError", message: "UploadSizeRequired" },
  upload_thumbnail_extension_not_allowed: {
    title: "ValidationError",
    message: "UploadThumbnailExtensionNotAllowed",
  },
  upload_thumbnail_content_type_not_allowed: {
    title: "ValidationError",
    message: "UploadThumbnailContentTypeNotAllowed",
  },
  upload_file_too_large: { title: "UploadFileTooLargeTitle", message: "UploadFileTooLarge" },
  upload_storage_quota_exceeded: {
    title: "UploadStorageQuotaExceededTitle",
    message: "UploadStorageQuotaExceeded",
  },
};

const FilmUpload = (props) => {
  const [videoTitle, setVideoTitle] = useState("");
  const [video, setVideo] = useState();
  const [thumbnail, setThumbnail] = useState(); // optional creator-supplied poster (jpg/png/webp, <=5MB)
  const [thumbnailPreview, setThumbnailPreview] = useState("");
  const [videoFormat, setVideoFormat] = useState("TwoD"); // 2D -> R2 HLS; VR -> R2 HLS (360-tuned ladder)
  const [videoType, setVideoType] = useState("Premium"); // Premium (paid) / Free
  // VR descriptor fields (only sent when videoFormat === "VR"). Screen type "dome"=180°, "sphere"=360°.
  const [stereoMode, setStereoMode] = useState("sbs");
  const [screenType, setScreenType] = useState("sphere");

  const [progressPercent, setProgressPercent] = useState(0);
  const [progressDialogTitle, setProgressDialogTitle] = useState("");
  const [isProgressDialogOpened, setIsProgressDialogOpened] = useState(false);

  const [confirmationDialogTitle, setConfirmationDialogTitle] = useState("");
  const [confirmationDialogMessage, setConfirmationDialogMessage] = useState("");
  const [isConfirmationDialogOpened, setIsConfirmaitonDialogOpened] = useState(false);
  const { t } = useTranslation();
  const navigate = useNavigate();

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
  } = useForm();

  // (KAN-155) The mount-time refreshTokens() that used to live here is gone: the shared auth module
  // refreshes on its own schedule (expires_in - 60 s), and every call below goes through authFetch.

  const description = watch("description");
  const apiAddress = runtimeConfig.apiAddress;

  const videoTitleChangeHandler = (e) => setVideoTitle(e.target.value);

  const getVideoDuration = (file) =>
    new Promise((resolve, reject) => {
      const el = document.createElement("video");
      const url = URL.createObjectURL(file);
      el.preload = "metadata";
      el.src = url;
      el.onloadedmetadata = () => {
        URL.revokeObjectURL(url);
        resolve(el.duration);
      };
      el.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Error loading video metadata"));
      };
    });

  const formatLength = (seconds) => {
    const s = Math.max(0, Math.floor(seconds || 0));
    const hh = String(Math.floor(s / 3600)).padStart(2, "0");
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  };

  const videoChangeHandler = (e) => {
    const selectedFile = e.target.files && e.target.files[0];
    if (selectedFile && selectedFile.name.toLowerCase().endsWith(".mp4")) {
      setVideo(selectedFile);
    } else {
      setVideo(undefined);
      setConfirmationDialogTitle(t("ValidationError"));
      setConfirmationDialogMessage(t("OnlyMP4FilesAreAllowed"));
      setIsConfirmaitonDialogOpened(true);
    }
  };

  // Optional poster. Validate type/size client-side; the backend re-validates and normalizes it via
  // ffmpeg. Invalid selections are rejected without touching the (required) video file.
  const thumbnailChangeHandler = (e) => {
    const selected = e.target.files && e.target.files[0];
    if (!selected) return;
    const okType = ["image/jpeg", "image/png", "image/webp"].includes(selected.type);
    if (!okType || selected.size > 5 * 1024 * 1024) {
      if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview);
      setThumbnail(undefined);
      setThumbnailPreview("");
      setConfirmationDialogTitle(t("ValidationError"));
      setConfirmationDialogMessage(t("PleaseSelectThumbnail"));
      setIsConfirmaitonDialogOpened(true);
      return;
    }
    if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview);
    setThumbnail(selected);
    setThumbnailPreview(URL.createObjectURL(selected));
  };

  // PUT a blob straight to R2 via a presigned URL (never through the API — no 2 GB ceiling). Uses XHR so
  // the progress bar can track the actual upload. onProgress receives 0..100.
  const putToR2 = (url, blob, contentType, onProgress) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", url);
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () =>
        xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`R2 upload failed: ${xhr.status}`));
      xhr.onerror = () => reject(new Error("R2 upload network error"));
      xhr.send(blob);
    });

  // Turn a failed presign/complete response into an Error that carries user-facing text. Known codes get
  // their translated string, an unknown code falls back to the backend `message`, and anything else to the
  // generic error — the user never sees a bare status code. The technical detail stays in Error.message
  // for the console.
  const buildUploadError = async (resp, stage) => {
    let raw = "";
    let body = null;
    try {
      raw = (await resp.text()) || "";
      body = raw ? JSON.parse(raw) : null;
    } catch { /* not JSON — `raw` still goes to the console line below */ }

    const code = body && typeof body.code === "string" ? body.code : "";
    const mapped = UPLOAD_ERROR_I18N[code];
    const translated = mapped ? t(mapped.message) : "";
    const backendMessage = body && typeof body.message === "string" ? body.message : "";

    const err = new Error(
      `${stage} failed: ${resp.status}${code ? ` (${code})` : ""}${raw ? ` — ${raw.slice(0, 300)}` : ""}`
    );
    err.status = resp.status;
    err.uploadCode = code;
    err.userTitle = mapped ? t(mapped.title) : code ? t("UploadRejected") : t("Error");
    err.userMessage =
      (translated && translated !== mapped.message ? translated : "") ||
      backendMessage ||
      t("UnexpectedErrorOccured");
    // A 4xx is the server refusing this particular file, not a transient failure: the form keeps its
    // contents so the creator can swap the file and retry without retyping everything.
    err.isUploadRejection = resp.status >= 400 && resp.status < 500;
    return err;
  };

  // Presigned direct-to-R2 upload: presign (server picks the key + jobId) -> PUT the file straight to R2
  // (progress tracks the PUT) -> complete (enqueues the transcode). The file never transits the API, so
  // there is no through-API size ceiling. VR fields, videoType, and the poster all ride the flow.
  const startUpload = async () => {
    const duration = await getVideoDuration(video);

    // 1. presign — JwtBearer(stac) via the credentials cookie; server chooses sources/{jobId}/source.ext.
    // sizeBytes is REQUIRED by the API (KAN-10): without it presign answers 400 upload_size_required.
    // It is also what the per-file limit and the storage-quota check are evaluated against.
    const presignBody = {
      fileName: video.name,
      contentType: video.type || "video/mp4",
      sizeBytes: video.size,
      videoFormat,
      ...(thumbnail ? { thumbnailFileName: thumbnail.name, thumbnailContentType: thumbnail.type || "image/jpeg" } : {}),
    };
    // authFetch (KAN-155): one refresh + one retry on a 401. A 401 that survives it means the session
    // is gone (AuthContext routes to login), so stop before anything is uploaded.
    const presignResp = await authFetch(`https://${apiAddress}/Processing/presign`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(presignBody),
    });
    if (presignResp.status === 401) return null;
    if (!presignResp.ok) throw await buildUploadError(presignResp, "Presign");
    const presign = await presignResp.json();

    // 2. PUT the source straight to R2 — the progress bar tracks this upload.
    setProgressDialogTitle(`${t("UploadingVideo") || "Uploading"}...`);
    await putToR2(presign.url, video, video.type || "video/mp4", setProgressPercent);
    // 2b. PUT the poster too, if the creator supplied one (also direct-to-R2).
    if (thumbnail && presign.thumbnailUrl) {
      await putToR2(presign.thumbnailUrl, thumbnail, thumbnail.type || "image/jpeg", null);
    }

    // 3. complete — the bytes are in R2 now, so from here on nothing may re-upload them.
    return completeUpload(presign, duration);
  };

  // complete — enqueue the transcode for the server-chosen key, carrying videoType, the VR fields, and the
  // poster key. (jobId rides to VideoMetadata.JobId via the transcode job.) Its own unit so an expired
  // token (a long upload outlives the 1 h access token) re-issues only this request, never the R2 PUTs.
  //
  // The retry is gated on 401 specifically, and happens at most once: CompleteUpload is NOT idempotent
  // (it creates the job row and enqueues the transcode). A 401 is rejected by authentication before the
  // handler runs, so nothing was created and resending the same jobId/key is safe. A 5xx or a network
  // failure may have completed server-side — retrying that could create a duplicate job and a second
  // transcode, so those surface as errors instead.
  const completeUpload = async (presign, duration) => {
    const completeBody = {
      jobId: presign.jobId,
      key: presign.key,
      fileName: video.name,
      sizeBytes: video.size, // required here too — complete re-validates size against the quota
      title: videoTitle,
      description: description || "",
      length: formatLength(duration),
      videoType,
      videoFormat,
      ...(presign.thumbnailKey ? { thumbnailKey: presign.thumbnailKey } : {}),
      ...(videoFormat === "VR" ? { stereoMode, screenType, is3d: stereoMode !== "off" } : {}),
    };
    // authFetch re-sends the same request once after a 401 refresh, and never a third time; any other
    // status is returned untouched (never retried).
    const completeResp = await authFetch(`https://${apiAddress}/Processing/complete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(completeBody),
    });
    if (!completeResp.ok) throw await buildUploadError(completeResp, "Complete");
    return (await completeResp.json()).jobId;
  };

  // Poll job status until Completed/Failed, surfacing progress %.
  const pollJob = async (jobId) => {
    // eslint-disable-next-line no-constant-condition
    while (true) {
      await new Promise((r) => setTimeout(r, 2500));
      // A 401 here already went through one refresh + retry in authFetch; looping on it (as before) could
      // spin forever on a dead session, so it now surfaces like any other failed status check.
      const resp = await authFetch(`https://${apiAddress}/Processing/${jobId}`);
      if (!resp.ok) {
        throw new Error(`Status check failed: ${resp.status}`);
      }
      const data = await resp.json();
      if (data.progressPercent != null) setProgressPercent(data.progressPercent);
      setProgressDialogTitle(`${t("Transcoding") || "Transcoding"}... (${data.status})`);
      if (data.status === "Completed" || data.status === "Failed") return data;
    }
  };

  const onSubmit = async () => {
    if (!video) {
      setConfirmationDialogTitle(t("Error"));
      setConfirmationDialogMessage(t("VideoFileIsRequiredToSelect"));
      setIsConfirmaitonDialogOpened(true);
      return;
    }
    // Set when the API refuses the file (4xx): the progress dialog still closes, but the form keeps its
    // contents so the creator can pick another file instead of retyping the metadata.
    let wasRejected = false;
    try {
      setProgressPercent(0);
      setProgressDialogTitle(`${t("PreparingToUpload")}...`);
      setIsProgressDialogOpened(true);

      const jobId = await startUpload();
      if (!jobId) return;

      setProgressDialogTitle(`${t("Transcoding") || "Transcoding"}...`);
      const final = await pollJob(jobId);

      if (final.status === "Completed") {
        setConfirmationDialogTitle(`${t("Success")}!`);
        setConfirmationDialogMessage(t("VideoUploadedSuccesfully"));
      } else {
        setConfirmationDialogTitle(t("Error"));
        setConfirmationDialogMessage(final.errorMessage || t("UnexpectedErrorOccured"));
      }
      setIsConfirmaitonDialogOpened(true);
    } catch (error) {
      wasRejected = !!error?.isUploadRejection;
      setConfirmationDialogTitle(error?.userTitle || t("Error"));
      setConfirmationDialogMessage(error?.userMessage || t("UnexpectedErrorOccured"));
      setIsConfirmaitonDialogOpened(true);
      console.error(error);
    } finally {
      // Always leave the uploading state, whatever happened.
      setIsProgressDialogOpened(false);
      setProgressPercent(0);
      if (!wasRejected) {
        setVideoTitle("");
        reset({ description: "" });
        setVideo(undefined);
        if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview);
        setThumbnail(undefined);
        setThumbnailPreview("");
      }
    }
  };

  // MyHub: rebuilt to myhub_upload.html — a responsive 2-column form (stacks at 390px), format/access
  // as card tiles, a styled file-drop label, a themed/wrapping ReactQuill toolbar (fixes the overflow),
  // and Cancel + Upload actions. Presentation only: the transcode upload pipeline (startUpload/pollJob/
  // onSubmit) and the validation are unchanged.
  return (
    <>
      <div className="mh-adm-title">{t("UploadANewVideo")}</div>
      <div className="mh-adm-sub">{t("MhUploadSub")}</div>
      <form onSubmit={handleSubmit(onSubmit)} className="mh-upl">
        <div className="mh-form-2col">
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
              value={videoTitle}
              onChange={videoTitleChangeHandler}
            />
            {errors.videoTitle && (
              <span style={{ color: "var(--c-error)", fontSize: 12 }}>{errors.videoTitle.message}</span>
            )}

            <label className="mh-label" style={{ marginTop: 12 }}>{t("VideoFormat") || "Format"}</label>
            <div className="mh-tiles">
              <div className={`mh-tile${videoFormat === "TwoD" ? " active" : ""}`} onClick={() => setVideoFormat("TwoD")}>
                <div className="mh-tile-name">2D</div>
                <div className="mh-tile-sub">→ Cloudflare R2</div>
              </div>
              <div className={`mh-tile${videoFormat === "VR" ? " active" : ""}`} onClick={() => setVideoFormat("VR")}>
                <div className="mh-tile-name">VR</div>
                <div className="mh-tile-sub">→ Cloudflare R2</div>
              </div>
            </div>

            {videoFormat === "VR" && (
              <>
                <label className="mh-label" style={{ marginTop: 12 }}>{t("MhStereoMode")}</label>
                <div className="mh-tiles">
                  <div className={`mh-tile${stereoMode === "sbs" ? " active" : ""}`} onClick={() => setStereoMode("sbs")}>
                    <div className="mh-tile-name">SBS</div>
                    <div className="mh-tile-sub">{t("MhStereoSbs")}</div>
                  </div>
                  <div className={`mh-tile${stereoMode === "tb" ? " active" : ""}`} onClick={() => setStereoMode("tb")}>
                    <div className="mh-tile-name">TB</div>
                    <div className="mh-tile-sub">{t("MhStereoTb")}</div>
                  </div>
                  <div className={`mh-tile${stereoMode === "off" ? " active" : ""}`} onClick={() => setStereoMode("off")}>
                    <div className="mh-tile-name">Mono</div>
                    <div className="mh-tile-sub">{t("MhStereoOff")}</div>
                  </div>
                </div>

                <label className="mh-label">{t("MhScreenType")}</label>
                <div className="mh-tiles">
                  <div className={`mh-tile${screenType === "sphere" ? " active" : ""}`} onClick={() => setScreenType("sphere")}>
                    <div className="mh-tile-name">360°</div>
                    <div className="mh-tile-sub">{t("MhScreenSphere")}</div>
                  </div>
                  <div className={`mh-tile${screenType === "dome" ? " active" : ""}`} onClick={() => setScreenType("dome")}>
                    <div className="mh-tile-name">180°</div>
                    <div className="mh-tile-sub">{t("MhScreenDome")}</div>
                  </div>
                  <div className={`mh-tile${screenType === "flat" ? " active" : ""}`} onClick={() => setScreenType("flat")}>
                    <div className="mh-tile-name">Flat</div>
                    <div className="mh-tile-sub">{t("MhScreenFlat")}</div>
                  </div>
                </div>
              </>
            )}

            <label className="mh-label">{t("VideoType") || "Access"}</label>
            <div className="mh-tiles">
              <div className={`mh-tile${videoType === "Premium" ? " active" : ""}`} onClick={() => setVideoType("Premium")}>
                <div className="mh-tile-name">Premium</div>
              </div>
              <div className={`mh-tile${videoType === "Free" ? " active" : ""}`} onClick={() => setVideoType("Free")}>
                <div className="mh-tile-name">Free</div>
              </div>
            </div>

            <label className="mh-label">{t("MhDescription")}</label>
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
          </div>

          <div className="mh-form-side">
            <label className="mh-label">{t("SelectMP4File")}</label>
            <label htmlFor="select-film" className="mh-drop">
              <span className="ico" aria-hidden="true">↑</span>
              {video ? video.name : t("MhDropFile")}
            </label>
            <Input id="select-film" type="file" onChange={videoChangeHandler} />

            {/* Optional poster. Left blank, the backend frame-extracts one from the video. */}
            <label className="mh-label" style={{ marginTop: 16 }}>{t("PleaseSelectThumbnail")}</label>
            <label htmlFor="select-thumbnail" className="mh-drop">
              <span className="ico" aria-hidden="true">🖼</span>
              {thumbnail ? thumbnail.name : t("PleaseSelectThumbnail")}
            </label>
            <Input
              id="select-thumbnail"
              type="file"
              inputProps={{ accept: "image/jpeg,image/png,image/webp" }}
              onChange={thumbnailChangeHandler}
            />
            {thumbnailPreview && (
              <img src={thumbnailPreview} alt="" className="mh-thumb-preview" />
            )}
          </div>
        </div>

        <div className="mh-form-actions">
          <button type="button" className="mh-btn-ghost" onClick={() => navigate("/library")}>
            {t("MhCancel")}
          </button>
          <button type="submit" className="mh-btn-gold">{t("Upload")}</button>
        </div>
      </form>

      <ProgressDialog
        max={100}
        progress={progressPercent}
        open={isProgressDialogOpened}
        title={progressDialogTitle}
      ></ProgressDialog>
      <ConfirmationDialog
        title={confirmationDialogTitle}
        message={confirmationDialogMessage}
        open={isConfirmationDialogOpened}
        hasCancelOption={false}
        onConfirm={() => setIsConfirmaitonDialogOpened((prev) => !prev)}
      ></ConfirmationDialog>
    </>
  );
};

export default FilmUpload;
