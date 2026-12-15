"""Read barcodes and QR codes from the webcam or from a photo, using OpenCV (and pyzbar if installed)."""
from __future__ import annotations


def _decoders():
    import cv2  # noqa: F401  (raises ImportError with a clear message upstream)
    try:
        from pyzbar import pyzbar
    except Exception:  # pyzbar needs the zbar system library; OpenCV alone works too
        pyzbar = None
    return pyzbar


def decode_frame(frame) -> list[str]:
    import cv2
    pyzbar = _decoders()
    found: list[str] = []
    if pyzbar is not None:
        found += [c.data.decode("utf-8", "replace") for c in pyzbar.decode(frame)]
    if not found:
        try:
            ok, infos, _, _ = cv2.barcode.BarcodeDetector().detectAndDecodeMulti(frame)
            if ok:
                found += [i for i in infos if i]
        except (AttributeError, cv2.error):
            pass
        text, _, _ = cv2.QRCodeDetector().detectAndDecode(frame)
        if text:
            found.append(text)
    return found


def scan_image(path: str) -> list[str]:
    import cv2
    img = cv2.imread(path)
    if img is None:
        raise FileNotFoundError(f"Could not open image: {path}")
    return decode_frame(img)


def scan_webcam(camera: int = 0, timeout_s: float = 60) -> str | None:
    """Open the camera window and return the first code seen. Press q or Esc to cancel."""
    import time
    import cv2
    cap = cv2.VideoCapture(camera)
    if not cap.isOpened():
        raise RuntimeError("No camera found. Use a photo or type the barcode instead.")
    start = time.time()
    try:
        while time.time() - start < timeout_s:
            ok, frame = cap.read()
            if not ok:
                continue
            codes = decode_frame(frame)
            cv2.putText(frame, "Point at a barcode or QR code  (q to cancel)", (16, 32),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
            cv2.imshow("Allergy Scanner", frame)
            if codes:
                return codes[0]
            if cv2.waitKey(1) & 0xFF in (ord("q"), 27):
                return None
    finally:
        cap.release()
        cv2.destroyAllWindows()
    return None
