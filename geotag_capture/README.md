# Geotag Capture

This small Python utility captures a photo and a short video from your webcam, obtains your approximate location via an IP‑based geolocation service, and stores the location information with the media.

- **Photo** – saved as a JPEG with GPS EXIF data embedded.
- **Video** – saved as an MP4. Because video containers have limited native GPS support, a side‑car JSON file (`<video_name>.json`) is created that contains the latitude and longitude.

## Prerequisites

- Python 3.8+ installed on Windows.
- A webcam accessible to OpenCV.
- The required Python packages (see `requirements.txt`).
- **Optional**: [FFmpeg](https://ffmpeg.org/download.html) if you want to embed GPS metadata directly into the video file. The script works without FFmpeg by creating the JSON side‑car.

## Setup

```powershell
# Create a virtual environment (optional but recommended)
python -m venv venv
.\venv\Scripts\Activate.ps1

# Install dependencies
pip install -r requirements.txt
```

## Usage

```powershell
python capture.py [--duration SECONDS] [--output-dir PATH]
```

- `--duration` – Length of the video in seconds (default: 5).
- `--output-dir` – Directory where the media files will be saved (default: current directory).

The script will:
1. Retrieve your approximate location via a free IP‑based service.
2. Capture a single photo (`photo.jpg`).
3. Embed the GPS coordinates into the photo’s EXIF metadata.
4. Record a video (`video.mp4`).
5. Write a side‑car JSON file (`video.json`) containing the same coordinates.

## Example output

```
photo.jpg            # JPEG with GPS EXIF
video.mp4            # MP4 video (no GPS metadata inside)
video.json           # {"latitude": <lat>, "longitude": <lon>}
```

## License

This script is provided under the MIT License. Feel free to adapt it for your own projects.
