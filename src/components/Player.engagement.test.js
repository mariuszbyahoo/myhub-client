import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import i18n from "../i18n";
import { PublicConfigProvider } from "./Config/PublicConfigContext";

// KAN-165: the player's engagement wiring — resume offer from the metadata's progressSeconds, the view
// report after 10 s of real playback, and progress saves for a signed-in viewer only.

let mockAuthState;
jest.mock("./Account/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));
jest.mock("hls.js", () => {
  const Hls = jest.fn(() => ({ loadSource: jest.fn(), attachMedia: jest.fn(), destroy: jest.fn() }));
  Hls.isSupported = () => false;
  return Hls;
});
jest.mock("./Comments", () => () => null);
jest.mock("./QualitySelector", () => () => null);
jest.mock("./Payments/BuyButton", () => () => null);

import Player from "./Player";
import { __resetForTests } from "./Account/authSession";

const PUBLIC_CONFIG = { paymentsEnabled: true };
const VIDEO_ID = "11111111-1111-1111-1111-111111111111";

const mockApi = (metadata) => {
  global.fetch = jest.fn((url) => {
    const reply = (status, body) =>
      Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => body });
    const u = String(url);
    if (u.includes("/blobs/getMetadata")) return reply(200, metadata);
    if (u.includes("/Playback/")) return reply(200, { url: "https://media.test/v1/master.m3u8" });
    if (u.includes("/view") || u.includes("/me/progress/")) return reply(204, null);
    return reply(200, { films: [] });
  });
};

const calls = (part) => global.fetch.mock.calls.filter(([url]) => String(url).includes(part));

const renderPlayer = () =>
  render(
    <PublicConfigProvider value={PUBLIC_CONFIG}>
      <MemoryRouter initialEntries={[`/player/${VIDEO_ID}`]}>
        <Routes>
          <Route path="/player/:id" element={<Player />} />
        </Routes>
      </MemoryRouter>
    </PublicConfigProvider>
  );

const METADATA = { name: "A film", description: "", createdOn: "2026-01-01T00:00:00Z", durationSeconds: 1000 };

/** Drive real playback on the rendered <video> for `seconds` (0.25 s timeupdates). */
function playFor(video, seconds) {
  for (let i = 0; i < seconds * 4; i += 1) {
    video.currentTime += 0.25;
    fireEvent.timeUpdate(video);
  }
}

function startPlaying(video) {
  Object.defineProperty(video, "paused", { configurable: true, get: () => false });
  fireEvent.play(video);
  fireEvent.playing(video);
}

beforeEach(() => {
  __resetForTests();
  i18n.changeLanguage("en");
  mockAuthState = { isAuthenticated: true, authResolved: true, login: jest.fn() };
});

test("metadata is fetched with credentials and an in-progress position offers Resume / Start over", async () => {
  mockApi({ ...METADATA, progressSeconds: 125 });
  const { container } = renderPlayer();
  await waitFor(() => expect(screen.getByTestId("resume-offer")).toBeInTheDocument());
  expect(calls("/blobs/getMetadata")[0][1]).toEqual(expect.objectContaining({ credentials: "include" }));
  expect(screen.getByText("Resume from 2:05")).toBeInTheDocument();

  const video = container.querySelector("video");
  Object.defineProperty(video, "readyState", { configurable: true, get: () => 4 });
  video.play = jest.fn(() => Promise.resolve());
  fireEvent.click(screen.getByText("Resume from 2:05"));
  expect(video.currentTime).toBe(125);
  expect(video.play).toHaveBeenCalled();
  expect(screen.queryByTestId("resume-offer")).toBeNull();
});

test.each([["pl", "grudnia 2026"], ["en", "December"]])("the upload date follows the app language (%s)", async (lng, month) => {
  await i18n.changeLanguage(lng);
  mockApi({ ...METADATA, createdOn: "2026-12-19T12:00:00Z" });
  const { container } = renderPlayer();
  await waitFor(() => expect(container.querySelector(".mh-player-date")).not.toBeNull());
  expect(container.querySelector(".mh-player-date").textContent).toContain(month);
});

test("no offer for a video past the 95 % in-progress window", async () => {
  mockApi({ ...METADATA, progressSeconds: 990 });
  const { container } = renderPlayer();
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  expect(screen.queryByTestId("resume-offer")).toBeNull();
});

test("signed in: 10 s of real play reports one view, and pausing saves progress", async () => {
  mockApi(METADATA);
  const { container } = renderPlayer();
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  const video = container.querySelector("video");

  startPlaying(video);
  playFor(video, 11);
  await waitFor(() => expect(calls(`/Films/${VIDEO_ID}/view`)).toHaveLength(1));
  expect(calls(`/Films/${VIDEO_ID}/view`)[0][1]).toEqual(expect.objectContaining({ method: "POST" }));

  Object.defineProperty(video, "paused", { configurable: true, get: () => true });
  fireEvent.pause(video);
  await waitFor(() => expect(calls(`/me/progress/${VIDEO_ID}`)).toHaveLength(1));
  const [, opts] = calls(`/me/progress/${VIDEO_ID}`)[0];
  expect(opts.method).toBe("PUT");
  expect(JSON.parse(opts.body)).toEqual({ positionSeconds: 11 });
  expect(calls(`/Films/${VIDEO_ID}/view`)).toHaveLength(1);
});

test("KAN-166: counts, Like/Save and the Related rail from /Films/{id}/related", async () => {
  mockApi({ ...METADATA, viewCount: 1500, likeCount: 3, likedByMe: true, inWatchlist: false });
  const fetchBase = global.fetch;
  global.fetch = jest.fn((url, opts) =>
    String(url).includes("/related")
      ? Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [{ id: "22222222-2222-2222-2222-222222222222", name: "Next film", viewCount: 9, likeCount: 1 }],
        })
      : fetchBase(url, opts)
  );
  renderPlayer();
  await waitFor(() => expect(screen.getByTestId("related-rail")).toBeInTheDocument());
  expect(calls(`/Films/${VIDEO_ID}/related`)[0][0]).toContain("take=8");
  expect(screen.getByText("Next film").closest("a")).toHaveAttribute(
    "href",
    "/player/22222222-2222-2222-2222-222222222222"
  );
  expect(screen.getByText("1.5k views")).toBeInTheDocument();
  expect(screen.getByTestId("like-button")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByTestId("like-count")).toHaveTextContent("3");
  expect(screen.getByTestId("save-button")).toHaveAttribute("aria-pressed", "false");
  expect(calls("/blobs/films")).toHaveLength(0); // the old up-next fetch is gone
});

test("KAN-166: no related videos -> no rail", async () => {
  mockApi(METADATA); // unknown URLs answer { films: [] }, not an array -> empty
  const { container } = renderPlayer();
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  await waitFor(() => expect(calls("/related")).toHaveLength(1));
  expect(screen.queryByTestId("related-rail")).toBeNull();
});

test("anonymous: the view is reported but progress is never saved", async () => {
  mockAuthState = { isAuthenticated: false, authResolved: true, login: jest.fn() };
  mockApi(METADATA);
  const { container } = renderPlayer();
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  const video = container.querySelector("video");

  startPlaying(video);
  playFor(video, 20);
  Object.defineProperty(video, "paused", { configurable: true, get: () => true });
  fireEvent.pause(video);
  await waitFor(() => expect(calls(`/Films/${VIDEO_ID}/view`)).toHaveLength(1));
  expect(calls("/me/progress/")).toHaveLength(0);
});
