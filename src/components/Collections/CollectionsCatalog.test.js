import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// A failed/hung list fetch must show the error state + a Retry that recovers — NEVER an infinite spinner.
// (CollectionsCatalog stands in for the shared pattern also applied to the library + MyContent lists.)
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("../Helpers/fetchJson", () => ({ fetchJson: jest.fn() }));
import { fetchJson } from "../Helpers/fetchJson";
import CollectionsCatalog from "./CollectionsCatalog";

const renderIt = () => render(<MemoryRouter><CollectionsCatalog /></MemoryRouter>);

afterEach(() => jest.clearAllMocks());

test("failed fetch -> error + Retry (not an infinite spinner), and Retry recovers", async () => {
  fetchJson.mockRejectedValueOnce(new Error("timeout")); // hung/failed origin
  renderIt();

  // error shown, spinner gone
  expect(await screen.findByText("MhLoadFailed")).toBeInTheDocument();
  expect(screen.queryByText("PpLoading")).not.toBeInTheDocument();
  const retry = screen.getByText("MhRetry");

  // Retry succeeds -> list renders, error cleared
  fetchJson.mockResolvedValueOnce([{ id: "c1", name: "Course One", videoCount: 2 }]);
  fireEvent.click(retry);
  expect(await screen.findByText("Course One")).toBeInTheDocument();
  expect(screen.queryByText("MhLoadFailed")).not.toBeInTheDocument();
});

test("empty catalogue shows the empty state, not an error", async () => {
  fetchJson.mockResolvedValueOnce([]);
  renderIt();
  expect(await screen.findByText("MhCoursesEmpty")).toBeInTheDocument();
  expect(screen.queryByText("MhLoadFailed")).not.toBeInTheDocument();
});
