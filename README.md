# MSOO project page

Source of **https://tue09.github.io/MSOO.github.io/** — the project page for
*Multi-Surrogate-Objective Optimization for Neural Topic Models* (Findings of EMNLP 2025).

- Paper: https://aclanthology.org/2025.findings-emnlp.9/
- Code: https://github.com/tue09/MSOO

## Layout

```
index.html                 single static page (no build step)
static/css/style.css       "midnight & saffron" theme
static/js/main.js          loss balancer, λ lab, tables, animated background
static/images/             paper figures (cropped from the PDF), poster, favicon, social card
static/videos/msoo_demo.mp4  91 s demo video with soundtrack
tools/demo-video/          video source: demo.html (animation), render.mjs, make_audio.py
```

All numbers on the page come from the paper: loss sizes from Fig. 1, the λ sweep from Table 3,
results from Tables 1–8, and the toy example from Fig. 3. The 2-D gradient arrows in the video are illustrative.

## Preview locally

```bash
python3 -m http.server 8000    # then open http://localhost:8000
```

## Re-render the demo video

```bash
cd tools && npm install                     # puppeteer-core, uses your installed Google Chrome
python3 demo-video/make_audio.py demo-video/msoo_audio.wav
node demo-video/render.mjs --audio demo-video/msoo_audio.wav     # -> static/videos/msoo_demo.mp4
node demo-video/render.mjs --stills 5,39,54                       # preview frames only
```

`demo.html` can also be opened directly in a browser: `?t=42` jumps to second 42, `?play=1` plays in real time.
Requires `ffmpeg` on the PATH.
