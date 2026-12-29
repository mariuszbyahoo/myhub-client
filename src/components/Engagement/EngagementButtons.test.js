import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// KAN-166: Like / Save on the video page — optimistic toggle, rollback on error, sign-in prompt for anonymous.

let mockAuth;
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("../Account/AuthContext", () => ({ useAuth: () => mockAuth }));
jest.mock("./engagementApi", () => ({ setLike: jest.fn(), setInWatchlist: jest.fn() }));

const { setLike, setInWatchlist } = require("./engagementApi");
const EngagementButtons = require("./EngagementButtons").default;

const VIDEO = "v-1";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const renderButtons = (props = {}) =>
  render(
    <MemoryRouter>
      <EngagementButtons videoId={VIDEO} likedByMe={false} likeCount={41} inWatchlist={false} {...props} />
    </MemoryRouter>
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { isAuthenticated: true, authResolved: true, login: jest.fn() };
});

describe("Like (signed in)", () => {
  test("flips optimistically before the server answers, then takes the server's count", async () => {
    const call = deferred();
    setLike.mockReturnValue(call.promise);
    renderButtons();

    fireEvent.click(screen.getByTestId("like-button"));
    // Optimistic: already liked and counted while the request is still in flight.
    expect(screen.getByTestId("like-button")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("like-count")).toHaveTextContent("42");
    expect(screen.getByTestId("like-button")).toBeDisabled();
    expect(setLike).toHaveBeenCalledWith(VIDEO, true);

    await act(async () => {
      call.resolve({ liked: true, likeCount: 50 });
    });
    expect(screen.getByTestId("like-count")).toHaveTextContent("50"); // the server's total wins
    expect(screen.getByTestId("like-button")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("like-button")).not.toBeDisabled();
  });

  test("rolls back to the previous state when the request fails", async () => {
    const call = deferred();
    setLike.mockReturnValue(call.promise);
    renderButtons({ likedByMe: true, likeCount: 10 });

    fireEvent.click(screen.getByTestId("like-button"));
    expect(screen.getByTestId("like-button")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("like-count")).toHaveTextContent("9");
    expect(setLike).toHaveBeenCalledWith(VIDEO, false);

    await act(async () => {
      call.reject(new Error("HTTP 500"));
    });
    expect(screen.getByTestId("like-button")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("like-count")).toHaveTextContent("10");
    expect(screen.getByRole("status")).toHaveTextContent("MhEngageFailed");
  });

  test("a second click while the first is in flight sends nothing", async () => {
    const call = deferred();
    setLike.mockReturnValue(call.promise);
    renderButtons();
    const btn = screen.getByTestId("like-button");
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(setLike).toHaveBeenCalledTimes(1);
    await act(async () => {
      call.resolve({ liked: true, likeCount: 42 });
    });
  });
});

describe("Save (signed in)", () => {
  test("adds to the watchlist optimistically and rolls back on error", async () => {
    const call = deferred();
    setInWatchlist.mockReturnValue(call.promise);
    renderButtons();

    fireEvent.click(screen.getByTestId("save-button"));
    expect(screen.getByTestId("save-button")).toHaveAttribute("aria-pressed", "true");
    expect(setInWatchlist).toHaveBeenCalledWith(VIDEO, true);

    await act(async () => {
      call.reject(new Error("HTTP 503"));
    });
    expect(screen.getByTestId("save-button")).toHaveAttribute("aria-pressed", "false");
  });
});

describe("anonymous viewer", () => {
  beforeEach(() => {
    mockAuth = { isAuthenticated: false, authResolved: true, login: jest.fn() };
  });

  test("Like opens a sign-in prompt, not an error, and calls no API", () => {
    renderButtons();
    fireEvent.click(screen.getByTestId("like-button"));
    expect(screen.getByTestId("login-prompt")).toHaveTextContent("MhEngageLoginPrompt");
    expect(screen.queryByRole("status")).toBeNull();
    expect(setLike).not.toHaveBeenCalled();
    expect(screen.getByTestId("like-button")).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByText("MhSignIn"));
    expect(mockAuth.login).toHaveBeenCalledWith("/");
  });

  test("Save opens the same prompt and calls no API", () => {
    renderButtons();
    fireEvent.click(screen.getByTestId("save-button"));
    expect(screen.getByTestId("login-prompt")).toBeInTheDocument();
    expect(setInWatchlist).not.toHaveBeenCalled();
  });

  test("nothing happens while auth is still resolving", () => {
    mockAuth = { isAuthenticated: false, authResolved: false, login: jest.fn() };
    renderButtons();
    fireEvent.click(screen.getByTestId("like-button"));
    expect(screen.queryByTestId("login-prompt")).toBeNull();
    expect(setLike).not.toHaveBeenCalled();
  });
});

describe("engagementApi (real)", () => {
  const real = jest.requireActual("./engagementApi");
  const { __resetForTests } = jest.requireActual("../Account/authSession");

  beforeEach(() => __resetForTests());

  test("setLike PUTs with credentials and resolves to the server state", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, status: 200, json: async () => ({ liked: true, likeCount: 7 }) })
    );
    await expect(real.setLike(VIDEO, true)).resolves.toEqual({ liked: true, likeCount: 7 });
    const [url, opts] = global.fetch.mock.calls[0];
    expect(url).toContain(`/Films/${VIDEO}/like`);
    expect(opts).toEqual(expect.objectContaining({ method: "PUT", credentials: "include" }));
  });

  test("a non-2xx rejects (which drives the rollback)", async () => {
    global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 500, json: async () => ({}) }));
    await expect(real.setLike(VIDEO, false)).rejects.toThrow("HTTP 500");
    expect(global.fetch.mock.calls[0][1].method).toBe("DELETE");
    await expect(real.setInWatchlist(VIDEO, true)).rejects.toThrow("HTTP 500");
  });
});
