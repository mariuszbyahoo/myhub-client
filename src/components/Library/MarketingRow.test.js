import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// The Marketing row's data-fetch lives INSIDE the component and hits the ADMIN-gated endpoint on mount.
// (The parent mounts it only for admins — see MyHubLibraryHome.marketing.test.js — so for a non-admin it
// never mounts and this fetch never fires: no /Blobs/marketingFilms request.)

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("./MyHubCard", () => (props) => <div data-testid="tile">{props.video?.name}</div>);
jest.mock("../ConfirmationDialog", () => () => null);

describe("MarketingRow — fetch lives inside the component", () => {
  let originalFetch;
  beforeEach(() => {
    originalFetch = global.fetch;
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ films: [{ id: "v1", name: "Promo One" }] }) })
    );
  });
  afterEach(() => { global.fetch = originalFetch; jest.clearAllMocks(); });

  test("on mount it fetches the ADMIN-gated marketing endpoint and renders its tiles", async () => {
    const MarketingRow = require("./MarketingRow").default;
    render(
      <MemoryRouter>
        <MarketingRow editVideo={() => {}} toggleFeatured={() => {}} isFeatured={() => false} owns={() => false} setNotice={() => {}} busy={false} />
      </MemoryRouter>
    );
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(String(global.fetch.mock.calls[0][0])).toMatch(/\/Blobs\/marketingFilms/i);
    expect(await screen.findByText("Promo One")).toBeInTheDocument();
  });
});
