import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setAuthCookie } from "./Account/authHelper";
import { ConsentProvider, useConsent } from "./ConsentContext/ConsentContext";

let written;
beforeEach(() => {
  written = [];
  jest.spyOn(document, "cookie", "set").mockImplementation((value) => { written.push(value); });
});
afterEach(() => jest.restoreAllMocks());

const expectHardened = (cookie) => {
  expect(cookie).toMatch(/; Secure(;|$)/);
  expect(cookie).toMatch(/; SameSite=Lax(;|$)/);
  expect(cookie).toMatch(/; path=\/(;|$)/);
  expect(cookie).not.toMatch(/domain=/i);
};

test("the OAuth state and PKCE verifier cookies are Secure, SameSite=Lax and host-only", () => {
  setAuthCookie("oa2s", "a|b");
  expect(written).toHaveLength(1);
  expect(written[0]).toMatch(/^oa2s=a%7Cb; /);
  expectHardened(written[0]);
});

test("the consent cookie is Secure, SameSite=Lax and host-only", async () => {
  const Accept = () => <button onClick={useConsent().acceptCookies}>ok</button>;
  render(<ConsentProvider><Accept /></ConsentProvider>);
  await userEvent.click(screen.getByText("ok"));
  expect(written).toHaveLength(1);
  expect(written[0]).toMatch(/^CookieConsent=true; /);
  expectHardened(written[0]);
});
