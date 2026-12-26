import { useEffect, useRef, useState } from "react";
import {
  capturePhotoFromCamera,
  pickDocumentFromDevice,
  pickMediaFromGallery,
  recordVideoFromCamera,
  releaseAttachment,
} from "../services/attachmentService";
import { inspectAttachment, mediaUploadGate } from "../services/mediaService";

// handles picking and sending chat attachments
export function useChatAttachments({
  attachment,
  onAttachmentSelected,
  onCloseMenu,
  onError,
}) {
  const picking = useRef(false);
  const mounted = useRef(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => () => releaseAttachment(attachment), [attachment]);

  // lock before opening the picker so repeated taps cannot launch it twice
  const select = async (pick) => {
    if (picking.current || mediaUploadGate.isActive()) return;
    picking.current = true;
    setPickerOpen(true);
    onCloseMenu?.();
    onError("");
    let selected;
    try {
      selected = await pick();
      if (!selected) return;
      const { kind, mimeType } = await inspectAttachment(selected);
      if (!mounted.current || mediaUploadGate.isActive()) return;
      onAttachmentSelected({ ...selected, kind, mimeType });
      selected = null;
    } catch (error) {
      if (mounted.current)
        onError(error.message || "Unable to add attachment. Please try again.");
    } finally {
      releaseAttachment(selected);
      picking.current = false;
      if (mounted.current) setPickerOpen(false);
    }
  };

  return {
    pickerOpen,
    capturePhoto: () => select(capturePhotoFromCamera),
    recordVideo: () => select(recordVideoFromCamera),
    pickMedia: () => select(pickMediaFromGallery),
    pickDocument: () => select(pickDocumentFromDevice),
  };
}
