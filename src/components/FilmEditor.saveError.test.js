import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// A save that fails for a NON-auth reason (500/404/network) must NOT log the admin out — that used to
// discard everything typed (BUG-EDITMETADATA-404 fallout). It must show an inline error and keep the
// editor mounted. Only a 401 may lead to the re-login flow.
const mockNavigate = jest.fn();
const mockRefresh = jest.fn();

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
  useParams: () => ({ id: "video-1" }),
}));
jest.mock("./Account/AuthContext", () => ({ useAuth: () => ({ refreshTokens: mockRefresh }) }));
jest.mock("./AccessControl", () => () => null);
jest.mock("./ConfirmationDialog", () => () => null);
jest.mock("./Helpers/quillHelper", () => ({ quillFormats: [], quillModules: {} }));
jest.mock("react-quill", () => (props) => (
  <textarea data-testid="quill" value={props.value || ""} onChange={(e) => props.onChange(e.target.value)} />
));

import FilmEditor from "./FilmEditor";

const renderIt = () => render(<MemoryRouter><FilmEditor /></MemoryRouter>);

beforeEach(() => {
  mockNavigate.mockReset();
  mockRefresh.mockReset();
  global.fetch = jest.fn((url) => {
    if (String(url).includes("editMetadata")) {
      return Promise.resolve({ ok: false, status: 500 }); // the failing save
    }
    // getMetadata load succeeds so the editor renders
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ id: "video-1", name: "Valid Title", description: "<p>Body</p>" }),
    });
  });
});

test("a 500 on save renders the inline error and does NOT navigate away", async () => {
  renderIt();

  // Editor loaded (metadata fetch resolved) -> Save button present.
  const save = await screen.findByText("EditingFilm");

  fireEvent.click(save);

  // Inline error shown...
  expect(await screen.findByText("MhSaveFailed")).toBeInTheDocument();
  // ...and the admin was NOT logged out / navigated anywhere (the regression).
  expect(mockNavigate).not.toHaveBeenCalled();
  // A non-401 failure must not trigger the token-refresh/logout flow either.
  expect(mockRefresh).not.toHaveBeenCalled();
});
