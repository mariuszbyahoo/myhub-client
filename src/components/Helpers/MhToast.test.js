import { render, screen, act } from "@testing-library/react";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));

import MhToast from "./MhToast";

// The point of the component (KAN-24): the variant is the ONLY thing that colours the box, and nothing
// falls back to the error look — a success or an unlabelled message must never read as a failure.

test("success renders the green variant and a polite status", () => {
  render(<MhToast open message="Access updated." variant="success" />);
  const toast = screen.getByRole("status");
  expect(toast).toHaveClass("mh-toast", "success");
  expect(toast).toHaveAttribute("aria-live", "polite");
});

test("error renders the red variant and an assertive alert", () => {
  render(<MhToast open message="Boom." variant="error" />);
  const toast = screen.getByRole("alert");
  expect(toast).toHaveClass("mh-toast", "error");
  expect(toast).toHaveAttribute("aria-live", "assertive");
});

// KAN-63: a refusal the admin must act on that is NOT destructive — a settings body the server
// rejected, where nothing was written. Rusty, not red, and it waits for a human like an error does.
test("warning renders the rusty variant and waits for a human, like an error", () => {
  render(<MhToast open message="The server rejected that host." variant="warning" />);
  const toast = screen.getByRole("alert");
  expect(toast).toHaveClass("mh-toast", "warning");
  expect(toast).not.toHaveClass("error");
  expect(toast).toHaveAttribute("aria-live", "assertive");
});

test("warning does NOT auto-dismiss, but success still does", () => {
  jest.useFakeTimers();
  try {
    const onClose = jest.fn();
    const { rerender } = render(<MhToast open message="Rejected." variant="warning" onClose={onClose} />);
    act(() => jest.advanceTimersByTime(10000));
    expect(onClose).not.toHaveBeenCalled();

    rerender(<MhToast open message="Saved." variant="success" onClose={onClose} />);
    act(() => jest.advanceTimersByTime(10000));
    expect(onClose).toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

test("a missing or unknown variant falls back to neutral info, never error", () => {
  const { rerender } = render(<MhToast open message="FYI." />);
  expect(screen.getByRole("status")).toHaveClass("info");
  expect(screen.getByRole("status")).not.toHaveClass("error");

  rerender(<MhToast open message="FYI." variant="danger" />);
  expect(screen.getByRole("status")).toHaveClass("info");
});

test("renders nothing when closed or empty", () => {
  const { rerender, container } = render(<MhToast open={false} message="Hidden." variant="success" />);
  expect(container).toBeEmptyDOMElement();

  rerender(<MhToast open message="" variant="success" />);
  expect(container).toBeEmptyDOMElement();
});
