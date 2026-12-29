import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// KAN-131: a 401 on /Processing/complete (the 1 h access token expired during a long R2 upload) used to
// restart the whole upload and re-PUT the file from byte zero. It must re-issue only the complete request,
// once, and only on 401 — CompleteUpload is not idempotent, so a 5xx must never be retried.
// KAN-155: the 401 -> refresh -> retry now lives in the shared authSession module, so these tests drive
// the REAL module (with a signed-in session) and count POST /auth/token instead of a mocked refreshTokens.
const mockNavigate = jest.fn();

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));
jest.mock("./ProgressDialog", () => () => null);
jest.mock("./ConfirmationDialog", () => (props) =>
  props.open ? (
    <div data-testid="confirmation">
      <span data-testid="confirmation-title">{props.title}</span>
      <span data-testid="confirmation-message">{props.message}</span>
    </div>
  ) : null
);
jest.mock("./Helpers/quillHelper", () => ({ quillFormats: [], quillModules: {} }));
jest.mock("react-quill", () => (props) => (
  <textarea data-testid="quill" value={props.value || ""} onChange={(e) => props.onChange(e.target.value)} />
));

import FilmUpload from "./FilmUpload";
import { __resetForTests, onTokenResponse, subscribe } from "./Account/authSession";

// pollJob waits 2.5 s before its first status check.
jest.setTimeout(20000);
const POLL_WAIT = { timeout: 8000 };

const PRESIGN = {
  jobId: "job-1",
  key: "sources/job-1/source.mp4",
  url: "https://r2.example/source",
  thumbnailUrl: "https://r2.example/thumb",
  thumbnailKey: "sources/job-1/thumb.jpg",
};

const respond = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(body ? JSON.stringify(body) : ""),
});

// Every R2 PUT goes through putToR2's XMLHttpRequest; recording send() counts the PUTs.
let r2Puts;
class FakeXHR {
  constructor() {
    this.upload = {};
  }
  open(method, url) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader() {}
  send() {
    r2Puts.push({ method: this.method, url: this.url });
    this.status = 200;
    setTimeout(() => this.onload());
  }
}

// Queues of responses per endpoint; the last entry repeats once the queue runs dry.
let presignResponses;
let completeResponses;
let refreshResponses;
let expiredEvents;
const take = (queue) => (queue.length > 1 ? queue.shift() : queue[0]);
const calls = (fragment) => global.fetch.mock.calls.filter(([url]) => String(url).includes(fragment));
const refreshCalls = () => calls("/auth/token");
const completeBodies = () => calls("/Processing/complete").map(([, init]) => JSON.parse(init.body));

const realCreateElement = document.createElement.bind(document);

beforeEach(() => {
  mockNavigate.mockReset();
  __resetForTests();
  onTokenResponse({ expires_in: 3600 }); // a signed-in admin with a fresh token
  expiredEvents = [];
  subscribe("expired", (e) => expiredEvents.push(e));
  refreshResponses = [respond(200, { access_token: "x", expires_in: 3600 })];
  r2Puts = [];
  presignResponses = [respond(200, PRESIGN)];
  completeResponses = [respond(200, { jobId: "job-1" })];

  global.XMLHttpRequest = FakeXHR;
  global.URL.createObjectURL = jest.fn(() => "blob:preview");
  global.URL.revokeObjectURL = jest.fn();
  // getVideoDuration reads metadata from a detached <video>; jsdom never loads media, so fake it.
  jest.spyOn(document, "createElement").mockImplementation((tag, options) => {
    if (tag !== "video") return realCreateElement(tag, options);
    const el = { duration: 65 };
    Object.defineProperty(el, "src", { set: () => setTimeout(() => el.onloadedmetadata()) });
    return el;
  });
  global.fetch = jest.fn((url) => {
    const u = String(url);
    if (u.includes("/auth/token")) return Promise.resolve(take(refreshResponses));
    if (u.includes("/Processing/presign")) return Promise.resolve(take(presignResponses));
    if (u.includes("/Processing/complete")) return Promise.resolve(take(completeResponses));
    return Promise.resolve(respond(200, { status: "Completed", progressPercent: 100 })); // pollJob
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  __resetForTests();
});

// Render, then fill the form and submit. (No mount-time refresh any more: the module schedules its own.)
const submitUpload = async ({ withThumbnail = false } = {}) => {
  const { container } = render(
    <MemoryRouter>
      <FilmUpload />
    </MemoryRouter>
  );

  // The title's onChange is the component's own handler, so react-hook-form picks the value up on blur —
  // which a real click on Upload triggers first.
  const title = container.querySelector("#title-input");
  fireEvent.change(title, { target: { value: "My film" } });
  fireEvent.blur(title);
  const video = new File(["video-bytes"], "film.mp4", { type: "video/mp4" });
  fireEvent.change(container.querySelector("#select-film"), { target: { files: [video] } });
  if (withThumbnail) {
    const poster = new File(["img"], "poster.jpg", { type: "image/jpeg" });
    fireEvent.change(container.querySelector("#select-thumbnail"), { target: { files: [poster] } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Upload" }));
};

test("happy path: one presign, one source PUT, one thumbnail PUT, one complete", async () => {
  await submitUpload({ withThumbnail: true });

  expect(await screen.findByText("VideoUploadedSuccesfully", {}, POLL_WAIT)).toBeInTheDocument();
  expect(calls("/Processing/presign")).toHaveLength(1);
  expect(r2Puts).toEqual([
    { method: "PUT", url: PRESIGN.url },
    { method: "PUT", url: PRESIGN.thumbnailUrl },
  ]);
  expect(completeBodies()).toHaveLength(1);
  expect(completeBodies()[0]).toMatchObject({
    jobId: PRESIGN.jobId,
    key: PRESIGN.key,
    thumbnailKey: PRESIGN.thumbnailKey,
  });
  expect(refreshCalls()).toHaveLength(0);
});

test("complete 401 then 200 after a refresh re-issues only complete — the file is PUT exactly once", async () => {
  completeResponses = [respond(401), respond(200, { jobId: "job-1" })];

  await submitUpload();

  expect(await screen.findByText("VideoUploadedSuccesfully", {}, POLL_WAIT)).toBeInTheDocument();
  expect(r2Puts).toHaveLength(1);
  expect(calls("/Processing/presign")).toHaveLength(1);
  expect(refreshCalls()).toHaveLength(1);
  const bodies = completeBodies();
  expect(bodies).toHaveLength(2);
  expect(bodies[1]).toEqual(bodies[0]);
  expect(bodies[1]).toMatchObject({ jobId: PRESIGN.jobId, key: PRESIGN.key });
});

test("complete 401 twice: no third attempt, error surfaces via buildUploadError, still one PUT", async () => {
  completeResponses = [respond(401, { code: "auth_expired", message: "Session expired" })];

  await submitUpload();

  // Unknown code -> "UploadRejected" title and the backend message: the buildUploadError path.
  expect(await screen.findByText("Session expired")).toBeInTheDocument();
  expect(screen.getByTestId("confirmation-title")).toHaveTextContent("UploadRejected");
  expect(completeBodies()).toHaveLength(2);
  expect(r2Puts).toHaveLength(1);
  expect(calls("/Processing/presign")).toHaveLength(1);
  expect(refreshCalls()).toHaveLength(1);
  expect(mockNavigate).not.toHaveBeenCalled();
});

test("refresh refused (400) on the complete 401: the session ends once (AuthContext routes to login), no re-upload", async () => {
  completeResponses = [respond(401)];
  refreshResponses = [respond(400, { error: "invalid_grant" })];

  await submitUpload();

  await waitFor(() => expect(expiredEvents).toEqual([{ source: "request" }]));
  expect(refreshCalls()).toHaveLength(1);
  expect(completeBodies()).toHaveLength(1);
  expect(r2Puts).toHaveLength(1);
  expect(calls("/Processing/presign")).toHaveLength(1);
});

test("complete 500 is not retried (CompleteUpload is not idempotent) and surfaces immediately", async () => {
  completeResponses = [respond(500, { message: "Server exploded" })];

  await submitUpload();

  expect(await screen.findByText("Server exploded")).toBeInTheDocument();
  expect(screen.getByTestId("confirmation-title")).toHaveTextContent("Error");
  expect(completeBodies()).toHaveLength(1);
  expect(refreshCalls()).toHaveLength(0);
  expect(r2Puts).toHaveLength(1);
});

test("presign 401 -> refresh -> full restart is still permitted (nothing was uploaded yet)", async () => {
  presignResponses = [respond(401), respond(200, PRESIGN)];

  await submitUpload();

  expect(await screen.findByText("VideoUploadedSuccesfully", {}, POLL_WAIT)).toBeInTheDocument();
  expect(calls("/Processing/presign")).toHaveLength(2);
  expect(refreshCalls()).toHaveLength(1);
  expect(r2Puts).toHaveLength(1);
  expect(completeBodies()).toHaveLength(1);
});
