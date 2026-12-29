import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { fetchJson } from "../Helpers/fetchJson";
import SubscriptionContent from "./SubscriptionContent";

let mockViewer;
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("../Helpers/fetchJson", () => ({ fetchJson: jest.fn() }));
jest.mock("../Account/AuthContext", () => ({
  useAuth: () => ({ isAuthenticated: true, subscriptionEndDateLocal: mockViewer.hasSubscription ? { format: () => "20.01.2027" } : "" }),
}));
jest.mock("./useViewerCapabilities", () => ({ useViewerCapabilities: () => ({ isAdmin: false, owns: () => false, ...mockViewer }) }));

const film = (id, flags) => ({ id, name: id, isPublic: false, includedInSubscription: true, ...flags });
const show = () => render(<MemoryRouter><SubscriptionContent /></MemoryRouter>);

beforeEach(() => fetchJson.mockReset());

test("a subscriber sees the end date and every subscriber film, across pages", async () => {
  mockViewer = { hasSubscription: true };
  fetchJson.mockImplementation((url) => Promise.resolve(
    url.includes("pageNumber=1&")
      ? { films: [film("members"), film("free", { isPublic: true })], hasMore: true }
      : { films: [film("older"), film("vod", { includedInSubscription: false })], hasMore: false }));
  show();
  await screen.findByText("older");
  expect(screen.getByText("20.01.2027")).toBeInTheDocument();
  expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/player/members", "/player/older"]);
});

test("without a subscription: the subscribe button and no film request", () => {
  mockViewer = { hasSubscription: false };
  show();
  expect(screen.getByRole("link", { name: "PpSubscribe" })).toHaveAttribute("href", "/subscribe");
  expect(fetchJson).not.toHaveBeenCalled();
});

test("a failed request offers a retry", async () => {
  mockViewer = { hasSubscription: true };
  fetchJson.mockRejectedValue(new Error("offline"));
  show();
  await waitFor(() => expect(screen.getByRole("button", { name: "MhRetry" })).toBeInTheDocument());
});
