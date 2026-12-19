<p align="center"><strong>English</strong> · <a href="README.de.md">Deutsch</a></p>

<h1 align="center"><img src="docs/replens.svg" width="275" alt="RepLens"></h1>

<p align="center"><strong>Count reps and time holds in your browser.</strong><br>
Train with a webcam or IP camera, review your sets and export a CSV or send your workout to openGym.</p>

<p align="center">
  <a href="LICENSE"><img alt="AGPL-3.0-only" src="https://img.shields.io/badge/license-AGPL--3.0-ff8259"></a>
  <a href="#quick-start-with-docker-compose"><img alt="Docker Compose" src="https://img.shields.io/badge/Docker-Compose-2675ba?logo=docker&amp;logoColor=white"></a>
  <a href="docs/TRANSLATING.md"><img alt="English &amp; Deutsch" src="https://img.shields.io/badge/UI-EN%20%7C%20DE-78e6c6"></a>
</p>

![Training screen with an illustrated goblet squat, three reps, 8 kg and a live knee angle of 104°](docs/screenshots/en/training.png)
<p align="center"><em>Simulated camera and movement. RepLens draws the joint overlay and calculates the live values.</em></p>

## Quick start with Docker Compose

You'll need Git and Docker with Compose. Run these commands on the machine that will host RepLens. [Moving from the local version?](docs/SELF_HOSTING.md#upgrading-from-the-local-version)

```bash
git clone https://github.com/maginator/RepLens.git
cd RepLens
docker compose up -d --build
docker compose logs replens | grep "Setup code"
```

Open [localhost:4318](http://localhost:4318) on the same machine. Enter the setup code from the log and choose a password with at least 10 characters. If the code hasn't appeared yet, repeat the last command.

1. Open **Plan** and choose your first exercise from the built-in routine.
2. Select **Webcam** and allow camera access. The **?** button shows where to place the camera for that exercise.
3. Choose **Start set**. Hold your starting position briefly after the countdown. Press **Space** to finish the set.

The default port is also reachable on your network. For a webcam on another device, [set up HTTPS](docs/SELF_HOSTING.md#https). For RTSP or RTSPS, [add an IP camera](docs/SELF_HOSTING.md#cameras) in Settings.

## From plan to review

### Choose the next exercise

Use the built-in plan or [connect your openGym server](docs/SELF_HOSTING.md#opengym) and select **Plan → Plan from openGym**. Check each suggested movement profile. Choose **Edit** to change an automatic match or pick a profile for an unfamiliar exercise. The camera stays connected while you browse the plan between sets.

![Plan showing both sets of squats completed and dumbbell bench press up next](docs/screenshots/en/plan.png)

### Check what you recorded

In **Review**, correct reps, time and weight. **All sets as CSV** works without openGym. **Connect openGym** opens Settings and keeps your sets. Only **Send to openGym** transfers the selected sets. Confirm the destination again if you change the connection.

<p align="center"><img src="docs/screenshots/en/review.png" width="680" alt="Review two recorded sets and choose which ones to send"></p>

**Save a CSV first if you need a copy.** Sending successfully removes the whole draft, including unchecked sets. **Discard** deletes a draft without sending anything.

## What the camera measures

You choose the exercise or import it. RepLens matches plan entries by ID or name. It uses MediaPipe in the browser to track joints, measure angles and count movement phases for the chosen profile. It does not identify the exercise or read the weight from the video.

To personalise the movement thresholds, open **Movement profile → Calibrate**. Demonstrate three repetitions or hold the target position for three seconds. **Apply** saves the calibration for that exercise and side.

For an estimate in centimetres, save your height in [Settings → Account](docs/screenshots/en/settings.png) and calibrate under **Training → Live options**. RepLens estimates the vertical movement of a body point such as the wrist or hip. The dumbbell itself isn't tracked. Recalibrate after moving the camera or changing zoom.

### 20 movement profiles

| Group | Exercises |
| --- | --- |
| Legs and hips | Squats, goblet squat with dumbbell, deadlift, Romanian deadlift with dumbbells |
| Pressing | Push-ups, dips, bench press, dumbbell bench press, shoulder press, seated dumbbell shoulder press |
| Pulling and arms | Pull-ups, rows, one-arm bent-over dumbbell row, biceps curls, dumbbell hammer curl |
| Shoulders and core | Lateral raise, floor crunch |
| Timed holds | Plank, incline side plank, lateral raise hold |

## Returning to a workout

RepLens saves an encrypted draft after each finished set and valid correction. Wait for **Draft saved** before reloading. If saving fails, keep the tab open and select **Save again**.

- **Continue** restores the plan, exercise, side, weight, finished sets and analysis. Reconnect the camera. A crash can lose an unfinished rep.
- If another tab saved a newer version, export your local sets as CSV before reloading.
- Change language between sets in **Settings → Account**. Opening Settings ends a running set and disconnects the camera. Your plan and finished sets stay available.
- Before sign-in, RepLens uses the last language saved in this browser, then your browser preferences, then English. The account language applies after sign-in. Imported names and saved set labels keep their original wording.

## Privacy and hosting

RepLens runs on your own server with one account. It serves the pose model locally, without an external CDN or telemetry. Webcam analysis runs in the browser. For an IP camera, the server connects to the configured stream and relays the preview to the browser.

RepLens contacts your configured [openGym](https://github.com/DuarteSantos8/openGym) server to check access, fetch plans and send workouts on request. Only workout results such as exercise names, sets, reps, times and weights go into a workout submission. Video and joint data stay local.

The database stores hashes of your password and session tokens. Camera links, openGym tokens and drafts are encrypted. Protect the setup code in the server log and [keep backups secure](docs/SELF_HOSTING.md#backup).

[Hosting guide](docs/SELF_HOSTING.md) · [Backup and restore](docs/SELF_HOSTING.md#backup) · [Reset password](docs/SELF_HOSTING.md#forgot-your-password) · [Run without Docker](docs/SELF_HOSTING.md#running-without-docker)

[Development](docs/SELF_HOSTING.md#development) · [Translations](docs/TRANSLATING.md) · [Tracking ideas (German)](docs/FUTURE_FEATURES.md) · [AGPL-3.0-only](LICENSE) · [Third-party licenses](docs/SELF_HOSTING.md#license)
