const REQUEST_TIMEOUT_MS = 45_000;
const MAX_SINGLE_ASSET_BYTES = 50 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;

export async function fetchWithTimeout(url, options, signal, readResponse) {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      ...options,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
    return await readResponse(response);
  } catch (error) {
    if (timeout.aborted) {
      throw new Error(`Request timed out after ${REQUEST_TIMEOUT_MS / 1000} seconds.`);
    }
    throw error;
  }
}

function imageMimeType(blob, url) {
  const type = blob.type.split(";", 1)[0];
  if (type && type !== "application/octet-stream") return type;
  const extension = url.split(/[?#]/, 1)[0].split(".").pop().toLowerCase();
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "png" || extension === "gif") return "image/" + extension;
  return type;
}

async function prepareImage(blob, url, signal) {
  const bitmap = await createImageBitmap(blob);
  try {
    signal?.throwIfAborted();
    const pixels = bitmap.width * bitmap.height;
    if (!Number.isSafeInteger(pixels) || pixels > MAX_IMAGE_PIXELS) {
      throw new Error(`Image exceeds the ${MAX_IMAGE_PIXELS.toLocaleString()} pixel limit.`);
    }

    const mimeType = imageMimeType(blob, url);
    if (["image/jpeg", "image/png", "image/gif"].includes(mimeType)) {
      const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.slice(6);
      return { blob, mimeType, extension };
    }

    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not create an image conversion canvas.");
    ctx.drawImage(bitmap, 0, 0);
    const png = await canvas.convertToBlob({ type: "image/png" });
    return { blob: png, mimeType: "image/png", extension: "png" };
  } finally {
    bitmap.close();
  }
}

// One encoding works for Chrome's JSON messages and JSZip in Firefox content scripts.
function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function fetchImage(url, remainingBytes, signal) {
  if (!Number.isSafeInteger(remainingBytes) || remainingBytes <= 0) {
    throw new Error("EPUB image budget exceeded.");
  }
  const raw = await fetchWithTimeout(
    url,
    { headers: { Accept: "image/*,*/*;q=0.8" } },
    signal,
    async (response) => {
      if (!response.ok) throw new Error(`Asset request failed: ${response.status}`);
      const limit = Math.min(MAX_SINGLE_ASSET_BYTES, remainingBytes);
      if (Number(response.headers.get("content-length")) > limit) {
        await response.body?.cancel();
        throw new Error("Image exceeds the download size limit.");
      }
      const blob = await response.blob();
      if (blob.size > limit) throw new Error("Image exceeds the download size limit.");
      return blob;
    }
  );
  signal?.throwIfAborted();
  const { blob, mimeType, extension } = await prepareImage(raw, url, signal);
  signal?.throwIfAborted();
  if (blob.size > remainingBytes) throw new Error("EPUB image budget exceeded.");
  const base64 = await toBase64(blob);
  return { base64, size: blob.size, mimeType, extension };
}
