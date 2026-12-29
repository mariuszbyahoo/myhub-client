import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));
let mockAuth;
jest.mock("../Account/AuthContext", () => ({ useAuth: () => mockAuth }));
const mockAuthFetch = jest.fn();
jest.mock("../Account/authSession", () => ({ authFetch: (...args) => mockAuthFetch(...args) }));

import "../../i18n";
import StripeOnboardingRefresh from "./StripeOnboardingRefresh";
import { isStripeOnboardingRefreshPath, isStripeOnboardingUrl, openStripeOnboarding } from "./onboardingLink";

const reply = (status, body) => ({
  ok: status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});
const GOOD = "https://connect.stripe.com/setup/s/abc";
const BAD = [
  "https://evil.example/setup",
  "https://connect.stripe.com.evil.example/",
  "https://connect.stripe.com@evil.example/",
  "http://connect.stripe.com/setup",
  "//connect.stripe.com/setup",
  "javascript:alert(1)//https://connect.stripe.com/",
  "",
  undefined,
];

const originalLocation = window.location;
beforeEach(() => {
  mockAuth = { userRole: "admin" };
  mockNavigate.mockReset();
  mockAuthFetch.mockReset();
  mockAuthFetch.mockResolvedValue(reply(200, { url: GOOD }));
  jest.spyOn(console, "error").mockImplementation(() => {});
  delete window.location;
  window.location = { assign: jest.fn() };
});
afterEach(() => {
  console.error.mockRestore();
  window.location = originalLocation;
});

const renderScreen = () =>
  render(
    <MemoryRouter>
      <StripeOnboardingRefresh />
    </MemoryRouter>
  );

const clickContinue = () => fireEvent.click(screen.getByRole("button", { name: "Continue Stripe onboarding" }));

test("both refresh routes are recognised", () => {
  expect(isStripeOnboardingRefreshPath("/admin/payments/onboarding-refresh")).toBe(true);
  expect(isStripeOnboardingRefreshPath("/stripeonboardingrefresh/")).toBe(true);
  expect(isStripeOnboardingRefreshPath("/stripeOnboardingReturn")).toBe(false);
});

test("only https://connect.stripe.com/ URLs are accepted", () => {
  expect(isStripeOnboardingUrl(GOOD)).toBe(true);
  for (const url of BAD) expect(isStripeOnboardingUrl(url)).toBe(false);
});

test.each(BAD)("a link to %p is never followed", async (url) => {
  mockAuthFetch.mockResolvedValue(reply(200, { url }));
  expect(await openStripeOnboarding()).toEqual({ ok: false, status: "stripe_integration" });
  expect(window.location.assign).not.toHaveBeenCalled();
});

test("concurrent callers share one request", async () => {
  await Promise.all([openStripeOnboarding(), openStripeOnboarding()]);
  expect(mockAuthFetch).toHaveBeenCalledTimes(1);
});

test("opening the page requests nothing", () => {
  renderScreen();
  expect(mockAuthFetch).not.toHaveBeenCalled();
});

test("Continue sends an admin to a fresh link", async () => {
  renderScreen();
  clickContinue();
  await waitFor(() => expect(window.location.assign).toHaveBeenCalledWith(GOOD));
  expect(mockAuthFetch).toHaveBeenCalledWith(expect.stringMatching(/\/StripeAccounts\/onboarding-link$/), { method: "POST" });
});

test.each([
  ["Stripe failure", () => Promise.resolve(reply(502, { status: 502, code: "stripe_integration" })), "/error?status=stripe_integration"],
  ["not applicable", () => Promise.resolve(reply(409, { status: 409, code: "not_applicable" })), "/error?status=409"],
  ["no answer", () => Promise.reject(new TypeError("Failed to fetch")), "/error"],
])("%s -> the error screen", async (_name, answer, target) => {
  mockAuthFetch.mockImplementation(answer);
  renderScreen();
  clickContinue();
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(target));
});

test("a non-admin is offered nothing", () => {
  mockAuth = { userRole: "nonsubscriber" };
  renderScreen();
  expect(screen.queryByRole("button")).toBeNull();
});
