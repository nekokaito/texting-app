const CLOUDINARY_UPLOAD =
  /^(https:\/\/res\.cloudinary\.com\/[^/]+\/)(image|video)(\/upload\/)([^?#]+)([?#].*)?$/i;
const PREVIEW_TRANSFORM = "c_limit,h_640,w_480,q_auto:eco";

// gets chat media preview urls
export function getChatMediaPreviewUrls(url, isVideo, fallbackUrl) {
  const upload = CLOUDINARY_UPLOAD.exec(url);
  const expectedType = isVideo ? "video" : "image";

  // derive small previews only from public uploads without a path signature
  if (
    !upload ||
    upload[2] !== expectedType ||
    /^s--[^/]+--\//.test(upload[4])
  ) {
    return fallbackUrl ? [fallbackUrl] : [];
  }

  const [, host, type, delivery, path, suffix = ""] = upload;
  const versionOffset = path.search(/(?:^|\/)v\d+\//);
  const assetOffset = versionOffset > 0 ? versionOffset + 1 : 0;
  const existingTransforms = path.slice(0, assetOffset);
  const assetPath = path.slice(assetOffset);
  const previewPath = isVideo
    ? assetPath.replace(/(?:\.[^./]+)?$/, ".jpg")
    : assetPath;
  const transform = isVideo ? PREVIEW_TRANSFORM : `${PREVIEW_TRANSFORM},f_auto`;
  const previewUrl = `${host}${type}${delivery}${existingTransforms}${transform}/${previewPath}${suffix}`;

  // use the original image if Cloudinary cannot generate its smaller variant
  return [
    ...new Set([previewUrl, !isVideo && url, fallbackUrl].filter(Boolean)),
  ];
}
