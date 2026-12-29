import { createEvent, fireEvent, render, screen } from "@testing-library/react";

const mockLogout = jest.fn();
jest.mock("./AuthContext", () => ({ useAuth: () => ({ logout: mockLogout }) }));
const mockClearSession = jest.fn();
jest.mock("./authSession", () => ({ clearSession: () => mockClearSession() }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));

import LogoutLinkComponent from "./LogoutLink";

beforeEach(() => {
  mockLogout.mockReset();
  mockClearSession.mockReset();
});

const click = () => {
  render(<LogoutLinkComponent />);
  const link = screen.getByRole("link", { name: "Logout" });
  const event = createEvent.click(link);
  fireEvent(link, event);
  return { link, event };
};

test("logs out through AuthContext and leaves the session marker to it", () => {
  const { link, event } = click();
  expect(link).toHaveAttribute("href", "#logout");
  expect(event.defaultPrevented).toBe(true);
  expect(mockLogout).toHaveBeenCalledWith("/");
  expect(mockClearSession).not.toHaveBeenCalled();
});
