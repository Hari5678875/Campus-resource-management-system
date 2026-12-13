import argparse
import json
import os
import sys
import time
from pathlib import Path

import cv2
import requests
import piexif

# ---------- Helper functions ----------

def get_location_ip() -> tuple:
    """Get approximate latitude/longitude using a free IP‑based geolocation service.
    Returns (lat, lon) as floats. If network lookup fails, returns a fallback
    coordinate (0.0, 0.0) and prints a warning.
    """
    try:
        resp = requests.get("https://ipinfo.io/json", timeout=10)
        resp.raise_for_status()
        data = resp.json()
        loc = data.get("loc")
        if not loc:
            raise RuntimeError("Location field missing in response")
        lat_str, lon_str = loc.split(',')
        return float(lat_str), float(lon_str)
    except Exception as e:
        print(f"Warning: could not obtain location ({e}). Using fallback (0.0, 0.0).")
        return 0.0, 0.0


def deg_to_dms_rational(deg: float) -> tuple:
    """Convert decimal degrees to (deg, min, sec) rational tuples for EXIF.
    Returns a tuple of three (numerator, denominator) pairs.
    """
    sign = 1 if deg >= 0 else -1
    deg = abs(deg)
    d = int(deg)
    m_float = (deg - d) * 60
    m = int(m_float)
    s = round((m_float - m) * 60 * 100)
    # EXIF stores as rational numbers; we keep denominator 1 for degrees/minutes and 100 for seconds.
    return ((d, 1), (m, 1), (s, 100)), sign


def embed_exif_gps(image_path: Path, lat: float, lon: float) -> None:
    """Write GPS EXIF tags into a JPEG file.
    Uses piexif to modify the file in‑place.
    """
    # Prepare GPS IFD dictionary
    gps_ifd = {}
    (lat_dms, lat_sign) = deg_to_dms_rational(lat)
    (lon_dms, lon_sign) = deg_to_dms_rational(lon)
    gps_ifd[piexif.GPSIFD.GPSLatitudeRef] = b"N" if lat_sign >= 0 else b"S"
    gps_ifd[piexif.GPSIFD.GPSLatitude] = lat_dms
    gps_ifd[piexif.GPSIFD.GPSLongitudeRef] = b"E" if lon_sign >= 0 else b"W"
    gps_ifd[piexif.GPSIFD.GPSLongitude] = lon_dms
    # Load existing EXIF, if any
    try:
        exif_dict = piexif.load(str(image_path))
    except Exception:
        exif_dict = {"0th": {}, "Exif": {}, "GPS": {}, "1st": {}, "thumbnail": None}
    exif_dict["GPS"] = gps_ifd
    exif_bytes = piexif.dump(exif_dict)
    piexif.insert(exif_bytes, str(image_path))


def capture_photo(output_path: Path, lat: float, lon: float) -> None:
    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        # Fallback: generate a plain white image
        print("Warning: webcam not available – generating placeholder photo.")
        import numpy as np
        placeholder = np.full((480, 640, 3), 255, dtype=np.uint8)  # white 640x480
        cv2.imwrite(str(output_path), placeholder)
        embed_exif_gps(output_path, lat, lon)
        return
    ret, frame = cap.read()
    cap.release()
    if not ret:
        raise RuntimeError("Failed to capture photo from webcam")
    cv2.imwrite(str(output_path), frame)
    embed_exif_gps(output_path, lat, lon)



def capture_video(output_path: Path, duration: int) -> None:
    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        # Fallback: generate a blank video (white frames)
        print("Warning: webcam not available – generating placeholder video.")
        import numpy as np
        fps = 20.0
        width, height = 640, 480
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        out = cv2.VideoWriter(str(output_path), fourcc, fps, (width, height))
        total_frames = int(fps * duration)
        frame = np.full((height, width, 3), 255, dtype=np.uint8)  # white frame
        for _ in range(total_frames):
            out.write(frame)
        out.release()
        return
    # Define the codec and create VideoWriter object
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    fps = 20.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    out = cv2.VideoWriter(str(output_path), fourcc, fps, (width, height))
    start = time.time()
    while (time.time() - start) < duration:
        ret, frame = cap.read()
        if not ret:
            break
        out.write(frame)
    cap.release()
    out.release()


def write_sidecar_json(video_path: Path, lat: float, lon: float) -> None:
    data = {"latitude": lat, "longitude": lon}
    json_path = video_path.with_suffix('.json')
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)

# ---------- Main entry point ----------

def main():
    parser = argparse.ArgumentParser(description="Capture a photo and/or a short video with GPS metadata.")
    parser.add_argument("--mode", type=str, choices=["both", "photo", "video"], default="both", help="Media capture mode: photo, video, or both (default: both)")
    parser.add_argument("--duration", type=int, default=5, help="Video length in seconds (default: 5)")
    parser.add_argument("--output-dir", type=Path, default=Path.cwd(), help="Directory to store the media files")
    args = parser.parse_args()

    out_dir = args.output_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    try:
        lat, lon = get_location_ip()
        print(f"Location obtained: lat={lat}, lon={lon}")
    except RuntimeError as e:
        print(e, file=sys.stderr)
        sys.exit(1)

    photo_path = out_dir / "photo.jpg"
    video_path = out_dir / "video.mp4"

    # Separate Photo Capture
    if args.mode in ("both", "photo"):
        try:
            print("Capturing photo...")
            capture_photo(photo_path, lat, lon)
            print(f"Photo successfully saved with GPS EXIF to {photo_path}")
        except Exception as e:
            print(f"Error capturing photo: {e}", file=sys.stderr)
            if args.mode == "photo":
                sys.exit(1)

    # Separate Video Capture
    if args.mode in ("both", "video"):
        try:
            print(f"Recording video ({args.duration}s)...")
            capture_video(video_path, args.duration)
            print(f"Video saved to {video_path}")
            # Write side‑car JSON with GPS data
            write_sidecar_json(video_path, lat, lon)
            print(f"Side-car JSON written to {video_path.with_suffix('.json')}")
        except Exception as e:
            print(f"Error recording video: {e}", file=sys.stderr)
            if args.mode == "video":
                sys.exit(1)

if __name__ == "__main__":
    main()
