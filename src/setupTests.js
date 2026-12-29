// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

// CRA's jsdom has no Web Crypto API; the PKCE verifier and the OAuth state need crypto.getRandomValues.
// Node's own implementation stands in for the browser's, in tests only. Node-environment tests have no window.
if (typeof window !== "undefined" && (!window.crypto || !window.crypto.getRandomValues)) {
  Object.defineProperty(window, "crypto", { value: require("crypto").webcrypto, configurable: true, writable: true });
}
