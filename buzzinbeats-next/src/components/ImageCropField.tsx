"use client";

import { useEffect, useRef, useState } from "react";
import Cropper from "cropperjs";

const MAX_SELECT_BYTES = 10 * 1024 * 1024;
const OUTPUT_WIDTH = 1280;

export default function ImageCropField({
  name,
  label,
  aspectRatio,
  existingImageUrl,
  required,
  shape = "square",
  sizeClassName = "h-24 w-24",
  onApply,
  outputWidth = OUTPUT_WIDTH,
  hoverIcon = "edit",
  applyButtonClassName,
  horizontalActions = false,
  brandLayout = false,
  previewStageClassName,
}: {
  name: string;
  label: string;
  aspectRatio: number;
  existingImageUrl?: string | null;
  required?: boolean;
  /** Visual shape of the preview/trigger button. Defaults to "square" (the
   * original behavior used by product/cover image fields). */
  shape?: "square" | "circle";
  /** Tailwind size classes for the preview/trigger button, e.g. "h-40 w-40". */
  sizeClassName?: string;
  /** Material Symbols icon name shown on hover. */
  onApply?: (url: string) => void;
  outputWidth?: number;
  hoverIcon?: string;
  applyButtonClassName?: string;
  /** Optional shared preview stage for keeping neighboring upload actions aligned. */
  horizontalActions?: boolean;
  brandLayout?: boolean;
  previewStageClassName?: string;
}) {
  const [preview, setPreview] = useState<string | null>(existingImageUrl ?? null);
  const [error, setError] = useState("");
  const [modalSrc, setModalSrc] = useState<string | null>(null);
  const [cropReady, setCropReady] = useState(false);
  const [cropError, setCropError] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pickerInputRef = useRef<HTMLInputElement>(null);
  const cropImageRef = useRef<HTMLImageElement>(null);
  const cropperRef = useRef<Cropper | null>(null);
  const scaleRef = useRef({ x: 1, y: 1 });

  useEffect(() => {
    const image = cropImageRef.current;
    if (!modalSrc || !image) return;

    const cropper = new Cropper(image, {
      aspectRatio,
      viewMode: 1,
      dragMode: "move",
      autoCropArea: 1,
      restore: false,
      guides: true,
      center: true,
      highlight: false,
      cropBoxMovable: true,
      cropBoxResizable: true,
      toggleDragModeOnDblclick: false,
      ready: () => setCropReady(true),
    });
    cropperRef.current = cropper;

    return () => {
      cropperRef.current = null;
      cropper.destroy();
    };
  }, [aspectRatio, modalSrc]);

  const original = useRef("");
  const currentPreview = onApply ? existingImageUrl : preview;

  function openEditor(src: string) {
    setCropReady(false);
    setCropError("");
    setError("");
    scaleRef.current = { x: 1, y: 1 };
    setModalSrc(src);
  }

  function handlePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > MAX_SELECT_BYTES) {
      setError("File size exceeds 10MB. Please upload a smaller image.");
      return;
    }
    setError("");

    const reader = new FileReader();
    reader.onload = async () => {
      const src = reader.result as string;
      if (onApply) {
        const photo = new Image();
        photo.src = src;
        try {
          await photo.decode();
          if (photo.width * photo.height > 36000000) throw Error();
        } catch {
          setError("Invalid or oversized image");
          return;
        }
      }
      openEditor(src);
    };
    reader.onerror = () => setError("Could not read the selected image.");
    reader.readAsDataURL(file);
  }

  function closeModal() {
    setModalSrc(null);
  }

  function saveCrop() {
    const cropper = cropperRef.current;
    if (!cropper || !cropReady) return;

    const outputHeight = Math.round(outputWidth / aspectRatio);
    const canvas = cropper.getCroppedCanvas({
      width: outputWidth,
      height: outputHeight,
      imageSmoothingEnabled: true,
      imageSmoothingQuality: "high",
    });

    if (!canvas) {
      setCropError("Could not crop this image. Try selecting it again.");
      return;
    }

    if (onApply) {
      original.current = modalSrc ?? "";
      onApply(canvas.toDataURL("image/webp", 0.86));
      closeModal();
      return;
    }

    canvas.toBlob(
      (blob) => {
        if (cropperRef.current !== cropper) return;
        if (!blob || !fileInputRef.current) {
          setCropError("Could not save this crop. Try selecting the image again.");
          return;
        }
        const file = new File([blob], "cropped.jpg", { type: "image/jpeg", lastModified: Date.now() });

        const dt = new DataTransfer();
        dt.items.add(file);
        fileInputRef.current.files = dt.files;

        setPreview(URL.createObjectURL(file));
        closeModal();
      },
      "image/jpeg",
      0.85,
    );
  }

  return (
    <div>
      {!brandLayout && <label className="mb-1 block text-sm font-medium text-slate-700">{label}</label>}

      <input ref={fileInputRef} type="file" name={name} accept="image/*" className="hidden" />
      <input ref={pickerInputRef} type="file" accept={onApply ? "image/png,image/jpeg,image/webp" : "image/*"} className="hidden" onChange={handlePick} />

      {brandLayout && onApply ? (
        <div className={name === "favicon" ? "flex items-center gap-3" : "relative"}>
          <button type="button" aria-label={"Change " + label} onClick={() => pickerInputRef.current?.click()}
            className={sizeClassName + " relative grid place-items-center overflow-hidden bg-gradient-to-br from-orange-100 via-orange-200 to-orange-500 shadow-md " +
              (name === "logo" ? "rounded-full border-4 border-white" : "rounded-xl")}>
            {currentPreview ? <img src={currentPreview} alt="" className="absolute inset-0 size-full object-cover" /> :
              <span className="material-symbols-outlined text-orange-900">{name === "logo" ? "person" : "image"}</span>}
          </button>
          <div className={name === "favicon" ? "grid gap-1" : name === "cover" ? "absolute right-3 top-3" : "absolute bottom-0 right-2"}>
            <button type="button" aria-label={"Edit " + label}
              onClick={() => currentPreview && name !== "favicon" ? openEditor(original.current || currentPreview) : pickerInputRef.current?.click()}
              className={"inline-flex items-center justify-center gap-2 text-xs font-bold shadow-sm " +
                (name === "cover" ? "rounded-lg bg-black/65 px-3 py-2 text-white" : name === "logo" ? "size-9 rounded-full border border-stone-200 bg-white" : "rounded-lg border border-orange-200 px-3 py-2 text-orange-700")}>
              <span className="material-symbols-outlined text-[18px]">{name === "favicon" ? "upload" : "photo_camera"}</span>
              {name === "cover" ? "Edit Cover" : name === "favicon" ? "Change Favicon" : null}
            </button>
            {name === "favicon" && <small>Recommended 32 × 32 px (PNG)</small>}
          </div>
          {currentPreview && <button type="button" aria-label={"Remove " + label} title={"Remove " + label}
            className={"grid size-6 place-items-center rounded-full bg-white text-red-700 shadow " + (name === "cover" ? "absolute bottom-3 right-3" : name === "logo" ? "absolute top-1 right-1" : "")}
            onClick={() => { original.current = ""; onApply(""); }}>×</button>}
        </div>
      ) : onApply ? (
        <div className={horizontalActions ? "flex items-center gap-4 text-xs" : "flex flex-wrap items-center gap-1.5 text-xs"}>
          {previewStageClassName ? (
            <div className={`${horizontalActions ? "w-2/5 max-w-96 shrink-0" : "w-full"} ${previewStageClassName}`}>
              {currentPreview && <img src={currentPreview} alt={label} className={sizeClassName + " object-cover " + (shape === "circle" ? "rounded-full" : "rounded-lg")} />}
            </div>
          ) : currentPreview ? (
            <div className="w-full"><img src={currentPreview} alt={label} className={sizeClassName + " object-cover " + (shape === "circle" ? "rounded-full" : "rounded-lg")} /></div>
          ) : null}
          <div className={horizontalActions ? "flex min-w-0 flex-wrap items-center gap-2" : "contents"}><button type="button" className={applyButtonClassName ?? "rounded-lg bg-violet-700 px-2 py-2 font-semibold text-white hover:bg-violet-800"} onClick={() => pickerInputRef.current?.click()}>
            {currentPreview ? "Replace image" : "Upload image"}
          </button>
          {currentPreview && <>
            <button type="button" className="rounded-lg border border-slate-300 px-2 py-2 font-semibold hover:bg-slate-50" onClick={() => openEditor(original.current || currentPreview)}>Edit</button>
            <button type="button" className="rounded-lg border border-red-200 px-2 py-2 text-red-700" onClick={() => { original.current = ""; onApply(""); }}>Remove</button>
          </>}
          </div>
        </div>
      ) : (
      <button
        type="button"
        onClick={() => pickerInputRef.current?.click()}
        className={`group relative flex items-center justify-center overflow-hidden border border-slate-200 bg-slate-50 transition-colors hover:border-primary/40 ${sizeClassName} ${
          shape === "circle" ? "rounded-full" : "rounded-lg"
        }`}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="material-symbols-outlined text-2xl text-slate-300">add_photo_alternate</span>
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-transparent transition-all group-hover:bg-black/40 group-hover:text-white">
          <span className="material-symbols-outlined text-xl">{hoverIcon}</span>
        </span>
      </button>)}
      {required && !preview && <input type="text" required className="sr-only" tabIndex={-1} />}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {!onApply && !error && <p className="mt-1 text-[10px] text-slate-400">Click to {preview ? "replace" : "upload"} — you can crop, rotate, and flip before saving.</p>}

      {modalSrc && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/50 p-4 ">
          <div className="w-full max-w-2xl my-auto overflow-hidden rounded-lg bg-white text-left shadow-xl">
            <div className="px-4 pb-4 pt-5 sm:p-6 sm:pb-4">
              <h3 className="text-lg font-medium text-slate-900">{onApply ? label : "Crop Image"}</h3>
              <div className={`mt-4 h-[min(48dvh,24rem)] w-full overflow-hidden rounded-lg bg-slate-100 ${shape === "circle" ? "[&_.cropper-view-box]:rounded-full [&_.cropper-face]:rounded-full [&_.cropper-view-box]:ring-2 [&_.cropper-view-box]:ring-white" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img ref={cropImageRef} src={modalSrc} alt="Picture to crop" className="max-w-full" onError={() => setCropError("Could not open this image. Try another file.")} />
              </div>
              {cropError && <p role="alert" className="mt-2 text-sm text-red-600">{cropError}</p>}
            </div>
            <div className="flex flex-col gap-3 bg-slate-50 px-4 py-3 sm:flex-row  sm:justify-between sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" title="Zoom In" onClick={() => cropperRef.current?.zoom(0.1)} className="rounded-full bg-slate-100 p-2 transition-colors hover:bg-slate-200">
                  <span className="material-symbols-outlined">zoom_in</span>
                </button>
                <button type="button" title="Zoom Out" onClick={() => cropperRef.current?.zoom(-0.1)} className="rounded-full bg-slate-100 p-2 transition-colors hover:bg-slate-200">
                  <span className="material-symbols-outlined">zoom_out</span>
                </button>
                <div className="mx-1 h-6 w-px bg-slate-200" />
                <button type="button" title="Rotate -90°" onClick={() => cropperRef.current?.rotate(-90)} className="rounded-full bg-slate-100 p-2 transition-colors hover:bg-slate-200">
                  <span className="material-symbols-outlined">rotate_left</span>
                </button>
                <button type="button" title="Rotate +90°" onClick={() => cropperRef.current?.rotate(90)} className="rounded-full bg-slate-100 p-2 transition-colors hover:bg-slate-200">
                  <span className="material-symbols-outlined">rotate_right</span>
                </button>
                <div className="mx-1 h-6 w-px bg-slate-200" />
                <button
                  type="button"
                  title="Flip Horizontal"
                  onClick={() => {
                    scaleRef.current.x *= -1;
                    cropperRef.current?.scale(scaleRef.current.x, scaleRef.current.y);
                  }}
                  className="rounded-full bg-slate-100 p-2 transition-colors hover:bg-slate-200"
                >
                  <span className="material-symbols-outlined">flip</span>
                </button>
                <button
                  type="button"
                  title="Flip Vertical"
                  onClick={() => {
                    scaleRef.current.y *= -1;
                    cropperRef.current?.scale(scaleRef.current.x, scaleRef.current.y);
                  }}
                  className="rounded-full bg-slate-100 p-2 transition-colors hover:bg-slate-200"
                >
                  <span className="material-symbols-outlined rotate-90">flip</span>
                </button>
                <div className="mx-1 h-6 w-px bg-slate-200" />
                <button type="button" title="Reset" onClick={() => cropperRef.current?.reset()} className="rounded-full bg-slate-100 p-2 transition-colors hover:bg-slate-200">
                  <span className="material-symbols-outlined">restart_alt</span>
                </button>
              </div>
              <div className="flex flex-shrink-0 items-center gap-3">
                <button type="button" onClick={closeModal} className="text-sm font-medium text-slate-500 hover:text-slate-700">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveCrop}
                  disabled={!cropReady}
                  className="rounded-lg border border-transparent bg-primary px-5 py-2 text-sm font-medium text-white shadow-sm hover:bg-primary/90 disabled:opacity-60"
                >
                  {onApply ? "Apply" : "Save"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
