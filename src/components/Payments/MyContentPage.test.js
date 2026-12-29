import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PublicConfigProvider } from "../Config/PublicConfigContext";
import { fetchJson } from "../Helpers/fetchJson";
import MyContentPage from "./MyContentPage";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("../Helpers/fetchJson", () => ({ fetchJson: jest.fn() }));
jest.mock("../Account/DisplayNameField", () => () => null);
jest.mock("../Library/SubscriptionContent", () => () => <div data-testid="subscription" />);

const OWNED = [{ id: "e1", targetType: "Collection", targetId: "c1" }, { id: "e2", targetType: "Video", targetId: "v1" }];

const renderPage = (showCourses, owned = OWNED) => {
  fetchJson.mockImplementation((url) =>
    Promise.resolve(
      url.endsWith("/Entitlements/mine")
        ? owned
        : [{ id: "c1", name: "Kurs Reacta" }]
    )
  );
  return render(
    <PublicConfigProvider value={{ branding: { layout: showCourses === undefined ? {} : { showCourses } } }}>
      <MemoryRouter><MyContentPage /></MemoryRouter>
    </PublicConfigProvider>
  );
};

const hrefs = () => screen.queryAllByRole("link").map((a) => a.getAttribute("href"));

test("an owned collection links to its course page", async () => {
  renderPage(true);
  expect(await screen.findByText("Kurs Reacta")).toBeInTheDocument();
  expect(hrefs()).toEqual(["/collections/c1", "/player/v1"]);
});

test("with the catalogue off the collection keeps its name and loses the link; videos still open", async () => {
  renderPage(false);
  expect(await screen.findByText("Kurs Reacta")).toBeInTheDocument();
  expect(hrefs()).toEqual(["/player/v1"]);
});

const PURCHASE_UI = ["MhFilterAll", "MhFilterPurchased", "MhFilterSubscription", "MhMyContentEmpty", "MhMyContentInfo"];
const shown = (keys) => keys.filter((k) => screen.queryByText(k));

test("catalogue off, nothing bought: the subscription and no purchase UI", async () => {
  renderPage(false, []);
  expect(await screen.findByTestId("subscription")).toBeInTheDocument();
  expect(shown(PURCHASE_UI)).toEqual([]);
});

test("catalogue off with purchases: they stay, with the filter row, next to the subscription", async () => {
  renderPage(false);
  expect(await screen.findByText("Kurs Reacta")).toBeInTheDocument();
  expect(screen.getByTestId("subscription")).toBeInTheDocument();
  expect(shown(PURCHASE_UI)).toEqual(["MhFilterAll", "MhFilterPurchased", "MhFilterSubscription"]);

  fireEvent.click(screen.getByText("MhFilterPurchased"));
  expect(screen.getByText("Kurs Reacta")).toBeInTheDocument();
  expect(screen.queryByTestId("subscription")).not.toBeInTheDocument();

  fireEvent.click(screen.getByText("MhFilterSubscription"));
  expect(screen.queryByText("Kurs Reacta")).not.toBeInTheDocument();
  expect(screen.getByTestId("subscription")).toBeInTheDocument();
  expect(screen.queryByText("MhMyContentEmpty")).not.toBeInTheDocument();
});

test.each([[true], [undefined]])("catalogue on (showCourses: %s): the page as before", async (showCourses) => {
  renderPage(showCourses, []);
  expect(await screen.findByText("MhMyContentEmpty")).toBeInTheDocument();
  expect(shown(PURCHASE_UI)).toEqual(PURCHASE_UI);
  expect(screen.queryByTestId("subscription")).not.toBeInTheDocument();
});

test("catalogue off and purchases failed to load: says so, so paid content never silently disappears", async () => {
  renderPage(false, Promise.reject(new Error("offline")));
  expect(await screen.findByRole("button", { name: "MhRetry" })).toBeInTheDocument();
  expect(screen.getByTestId("subscription")).toBeInTheDocument();
});
