import { render, screen, fireEvent } from "@testing-library/react";

// KAN-24: setting a ONE-TIME price succeeded but "Access updated." rendered in the error-styled box, so a
// working save read as a failure. Feedback now carries a variant — success is green, only real failures
// are red — and appears as a popup/toast rather than an inline red box.

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
// The confirm dialog is not under test: expose a button that fires onConfirm while it is open.
jest.mock("./ConfirmationDialog", () => ({ open, onConfirm }) =>
  open ? <button onClick={onConfirm}>confirm</button> : null
);

import AccessControl from "./AccessControl";

// A free film -> "Vod" is the transition that creates a one-time price (the flow from the bug report).
const FREE_FILM = { id: "video-1", isPublic: true };

const goToVodAndSave = () => {
  render(<AccessControl videoId="video-1" metadata={FREE_FILM} />);
  fireEvent.click(screen.getByRole("radio", { name: /^MhStateVod/ }));
  fireEvent.click(screen.getByText("MhSaveAccess"));
  fireEvent.click(screen.getByText("confirm"));
};

beforeEach(() => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: true }));
});

test("a successful one-time price save shows a GREEN success toast, not the error styling", async () => {
  goToVodAndSave();

  const toast = await screen.findByRole("status");
  expect(toast).toHaveTextContent("MhAccessSaved");
  expect(toast).toHaveClass("mh-toast", "success");
  expect(toast).not.toHaveClass("error");
  // ...and it is a popup, not the inline red notice box the bug rendered.
  expect(document.querySelector(".mh-notice")).toBeNull();
});

test("a failed save still renders red", async () => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 500 }));
  goToVodAndSave();

  const toast = await screen.findByRole("alert");
  expect(toast).toHaveTextContent("MhAccessError");
  expect(toast).toHaveClass("mh-toast", "error");
});
