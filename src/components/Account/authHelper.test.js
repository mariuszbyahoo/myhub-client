import { createHash } from "crypto";
import { generateCodeChallenge, generateRandomString } from "./authHelper";

// RFC 7636 section 4.1: the code verifier is 43 to 128 characters from the unreserved set.
const UNRESERVED = /^[A-Za-z0-9\-._~]+$/;
const ALPHANUMERIC = /^[A-Za-z0-9]*$/;
const base64Url = (buffer) =>
  buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// Records how many random bytes were asked for, and lets a test feed fixed bytes.
const spyRandom = (fixed) => {
  const real = window.crypto.getRandomValues.bind(window.crypto);
  return jest.spyOn(window.crypto, "getRandomValues").mockImplementation((array) => {
    if (!fixed) return real(array);
    for (let i = 0; i < array.length; i++) array[i] = fixed.length ? fixed.shift() : 0;
    return array;
  });
};
const bytesRequested = (spy) => spy.mock.calls.reduce((sum, [array]) => sum + array.byteLength, 0);

// Hides window.crypto for one test, the way a browser without the Web Crypto API would.
const withoutCrypto = (fn) => {
  const original = Object.getOwnPropertyDescriptor(window, "crypto");
  Object.defineProperty(window, "crypto", { value: undefined, configurable: true, writable: true });
  try {
    fn();
  } finally {
    Object.defineProperty(window, "crypto", original);
  }
};

// Calls fn without crypto; returns what it threw and how often Math.random ran during the call alone (Jest's own
// matchers call Math.random, so the count is taken before any of them run).
const callWithoutCrypto = (fn) => {
  const mathRandom = jest.spyOn(Math, "random");
  let error;
  let mathRandomCalls;
  withoutCrypto(() => {
    try {
      fn();
    } catch (e) {
      error = e;
    }
    mathRandomCalls = mathRandom.mock.calls.length;
  });
  return { error, mathRandomCalls };
};

afterEach(() => jest.restoreAllMocks());

describe("generateRandomString", () => {
  test("returns the requested number of alphanumeric characters from crypto.getRandomValues, never Math.random", () => {
    const mathRandom = jest.spyOn(Math, "random");
    const random = spyRandom();

    const value = generateRandomString(32);
    const mathRandomCalls = mathRandom.mock.calls.length;

    expect(value).toHaveLength(32);
    expect(value).toMatch(ALPHANUMERIC);
    expect(bytesRequested(random)).toBeGreaterThanOrEqual(32);
    expect(mathRandomCalls).toBe(0);
  });

  test("throws when no secure random generator is available, rather than falling back to Math.random", () => {
    const { error, mathRandomCalls } = callWithoutCrypto(() => generateRandomString(32));
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toMatch(/getRandomValues/);
    expect(mathRandomCalls).toBe(0);
  });

  test("length 0 is the empty string", () => {
    expect(generateRandomString(0)).toBe("");
  });

  test("bytes that would bias the alphabet (248 to 255) are skipped, not folded in", () => {
    // 255 and 250 are dropped; 61 -> "9", 247 % 62 = 61 -> "9", 0 -> "A".
    spyRandom([255, 61, 250, 247, 0]);
    expect(generateRandomString(3)).toBe("99A");
  });

  test("two calls give different values", () => {
    expect(generateRandomString(32)).not.toBe(generateRandomString(32));
  });
});

describe("generateCodeChallenge", () => {
  test("the verifier is 43 to 128 unreserved characters and the challenge is its S256 transform", () => {
    const { codeVerifier, codeChallenge } = generateCodeChallenge();

    expect(codeVerifier.length).toBeGreaterThanOrEqual(43);
    expect(codeVerifier.length).toBeLessThanOrEqual(128);
    expect(codeVerifier).toMatch(UNRESERVED);
    expect(codeChallenge).toBe(base64Url(createHash("sha256").update(codeVerifier, "ascii").digest()));
  });

  test("throws when no secure random generator is available, and produces no verifier", () => {
    let result;
    const { error, mathRandomCalls } = callWithoutCrypto(() => { result = generateCodeChallenge(); });
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toMatch(/getRandomValues/);
    expect(result).toBeUndefined();
    expect(mathRandomCalls).toBe(0);
  });

  test("the verifier is built from at least 32 random bytes", () => {
    const random = spyRandom();
    generateCodeChallenge();
    expect(bytesRequested(random)).toBeGreaterThanOrEqual(32);
  });

  test("two calls give different verifiers and different challenges", () => {
    const a = generateCodeChallenge();
    const b = generateCodeChallenge();
    expect(a.codeVerifier).not.toBe(b.codeVerifier);
    expect(a.codeChallenge).not.toBe(b.codeChallenge);
  });
});
