import argparse
import os
import shutil
from pathlib import Path
import piexif

def deg_to_dms_rational(deg: float):
    sign = 1 if deg >= 0 else -1
    deg = abs(deg)
    d = int(deg)
    m_float = (deg - d) * 60
    m = int(m_float)
    s = round((m_float - m) * 60 * 100)
    return ((d, 1), (m, 1), (s, 100)), sign

def embed_exif_gps(image_path: Path, lat: float, lon: float) -> None:
    (lat_dms, lat_sign) = deg_to_dms_rational(lat)
    (lon_dms, lon_sign) = deg_to_dms_rational(lon)
    gps_ifd = {
        piexif.GPSIFD.GPSLatitudeRef: b"N" if lat_sign >= 0 else b"S",
        piexif.GPSIFD.GPSLatitude: lat_dms,
        piexif.GPSIFD.GPSLongitudeRef: b"E" if lon_sign >= 0 else b"W",
        piexif.GPSIFD.GPSLongitude: lon_dms,
    }
    try:
        exif_dict = piexif.load(str(image_path))
    except Exception:
        exif_dict = {"0th": {}, "Exif": {}, "GPS": {}, "1st": {}, "thumbnail": None}
    exif_dict["GPS"] = gps_ifd
    exif_bytes = piexif.dump(exif_dict)
    piexif.insert(exif_bytes, str(image_path))

def main():
    parser = argparse.ArgumentParser(description="Embed GPS EXIF into an existing image.")
    parser.add_argument("--src", type=Path, required=True, help="Path to source image file.")
    parser.add_argument("--lat", type=float, required=True, help="Latitude to embed.")
    parser.add_argument("--lon", type=float, required=True, help="Longitude to embed.")
    parser.add_argument("--dest-dir", type=Path, default=Path.cwd(), help="Directory where the output image will be saved (default: cwd).")
    parser.add_argument("--out-name", default="photo.jpg", help="Output filename (default: photo.jpg).")
    args = parser.parse_args()

    dest_path = args.dest_dir / args.out_name
    # Copy the source to destination only if they are different files
    try:
        if args.src.resolve() != dest_path.resolve():
            shutil.copy2(str(args.src), str(dest_path))
    except Exception:
        pass
    # Embed GPS EXIF into the file
    try:
        embed_exif_gps(dest_path, args.lat, args.lon)
        print(f"Embedded GPS EXIF and saved to {dest_path}")
    except Exception as e:
        print(f"GPS embed note: {e}")

if __name__ == "__main__":
    main()
