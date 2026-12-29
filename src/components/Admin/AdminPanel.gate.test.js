import { render, screen } from "@testing-library/react";

// The Moderation tab now carries the instance's OpenAI credential controls (KAN-39), so "who can even
// see this panel" stopped being cosmetic. The real boundary is server-side — every endpoint behind
// these tabs is Admin-policy gated — but the panel must not render the surface to a non-admin either.
const mockUseAuth = jest.fn();
jest.mock("../Account/AuthContext", () => ({ useAuth: () => mockUseAuth() }));
// The sections themselves are irrelevant here and drag in network calls; stub the registry.
jest.mock("./adminSections", () => ({
  __esModule: true,
  default: [{ id: "moderation", label: "Moderation", icon: "!", Component: () => <div>OpenAI API key</div> }],
}));

import AdminPanel from "./AdminPanel";

afterEach(() => jest.clearAllMocks());

test("an admin gets the panel", () => {
  mockUseAuth.mockReturnValue({ userRole: "admin" });
  render(<AdminPanel open onClose={() => {}} />);
  expect(screen.getByText("OpenAI API key")).toBeInTheDocument();
});

test("a signed-in NON-admin gets nothing, even if something opened the panel directly", () => {
  mockUseAuth.mockReturnValue({ userRole: "user" });
  render(<AdminPanel open onClose={() => {}} />);
  expect(screen.queryByText("OpenAI API key")).not.toBeInTheDocument();
});

test("an anonymous visitor gets nothing", () => {
  mockUseAuth.mockReturnValue({ userRole: null });
  render(<AdminPanel open onClose={() => {}} />);
  expect(screen.queryByText("OpenAI API key")).not.toBeInTheDocument();
});
