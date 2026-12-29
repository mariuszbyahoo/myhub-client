/** Offers `text` to the user as a file download. */
export function saveTextFile(fileName, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoked after the click has been handled; some browsers start the download asynchronously.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
