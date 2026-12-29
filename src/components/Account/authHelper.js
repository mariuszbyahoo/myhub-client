import CryptoJS from "crypto-js";

// Random characters for the PKCE verifier and the OAuth state, from crypto.getRandomValues (RFC 7636 section 7.1).
// A byte of 248 or more is skipped so every character is equally likely (248 = 4 * 62). No fallback: without the
// Web Crypto API there is no sign-in rather than a guessable one.
function generateRandomString(length) {
  const characters =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const crypto = window.crypto;
  if (!crypto || typeof crypto.getRandomValues !== "function") {
    throw new Error("crypto.getRandomValues is not available");
  }
  let result = "";
  while (result.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length - result.length));
    for (let i = 0; i < bytes.length && result.length < length; i++) {
      if (bytes[i] < 248) result += characters.charAt(bytes[i] % 62);
    }
  }
  return result;
}

function generateCodeChallenge() {
  const codeVerifier = generateRandomString(43);
  const wordArray = CryptoJS.enc.Utf8.parse(codeVerifier); // new line
  const hash = CryptoJS.SHA256(wordArray); // use wordArray instead of codeVerifier
  const codeChallenge = CryptoJS.enc.Base64.stringify(hash)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return { codeVerifier, codeChallenge };
}

function getAuthCookie(name) {
  const nameWithEquals = `${name}=`;
  const decodedCookie = decodeURIComponent(document.cookie);
  const cookieArray = decodedCookie.split(";");
  for (let i = 0; i < cookieArray.length; i++) {
    let cookie = cookieArray[i];
    while (cookie.charAt(0) === " ") {
      cookie = cookie.substring(1);
    }
    if (cookie.indexOf(nameWithEquals) === 0) {
      return cookie.substring(nameWithEquals.length, cookie.length);
    }
  }
  return "";
}

function setAuthCookie(name, value) {
  const expiresInMinutes = 60 * 10;
  let expires = "";
  const date = new Date();
  date.setTime(date.getTime() + expiresInMinutes * 1000);
  expires = "expires=" + date.toUTCString();
  document.cookie = `${name}=${encodeURIComponent(
    value
  )}; ${expires}; path=/; Secure; SameSite=Lax`;
}

function deleteCookie(name) {
  document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
}

export {
  generateRandomString,
  setAuthCookie,
  getAuthCookie,
  generateCodeChallenge,
  deleteCookie,
};
