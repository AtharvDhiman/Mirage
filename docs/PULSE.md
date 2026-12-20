# Mirage Pulse · Catch the flip

[Play Practice](https://atharvdhiman.github.io/Mirage/#/pulse) · [Project source](https://github.com/AtharvDhiman/Mirage/tree/codex/source) · [DEV draft](../submission/DEV.md)

**Practice works in the browser, including on mobile.** It uses a simulated clock, with no login, SDK, camera or key. **Live pulse** runs on your own Windows desktop with a webcam and the [Presage SmartSpectra Node SDK](https://presagetech.com/docs/smartspectra-sdk/nodejs). The hosted site cannot start the local camera.

## Play one round

Start with the [three-step walkthrough](https://atharvdhiman.github.io/Mirage/?learn=1#/pulse) or select **How to play**. Add one follower, compare the two totals and call the first blue lead. Take as long as you like. The walkthrough uses no camera or credits.

1. Choose **Practice**, set the pace from 40 to 120 ticks per minute and select **Start practice**. Try 60 for one arrival per second.
2. Each tick adds one follower to both fictional queues. Flash starts with cheap offers and pulls ahead. Once those offers run out, each new Flash fill loses 50 simulated cents while Harbor keeps gaining 20.
3. Watch for the **first** arrival where blue Harbor is strictly above Flash. Tap **Call the flip** or press Space while that button has focus. A tie is too early. Use the numerical totals if you prefer. **Motion off** keeps the game playable.
4. You have one call in 20 arrivals. The result shows the correct arrival and how early or late you were. Only an exact call scores a hit. The supply of cheap offers changes each round, from 5 to 12.

For example, with eight cheap offers, Flash still leads at arrival 11 by $2.50 to $2.20. At 12, Harbor leads by $2.40 to $2.00. Call **12**. The game uses simulated USD and places no orders.

## Run on Windows x64

Use Git, PowerShell, Node.js **22.13+ on 22.x or 24.x, x64** and npm. These commands use the two checked-in lockfiles. The native SDK downloads several platform packages, so allow a few hundred MB. You can run the entire check below without a camera or account.

```powershell
git clone --branch codex/source --single-branch https://github.com/AtharvDhiman/Mirage.git
Set-Location Mirage
npm.cmd ci
npm.cmd --prefix tools/presage ci --ignore-scripts
npm.cmd run build
npm.cmd --prefix tools/presage test
npm.cmd --prefix tools/presage run smoke
node tools/presage/server.mjs
```

Open [http://127.0.0.1:4179/#/pulse](http://127.0.0.1:4179/#/pulse) on that computer. Keep the terminal open. The server serves the production build and accepts a single camera session on the same loopback address. Without credentials it serves Practice and reports that the camera is disabled. Press Ctrl+C to stop the server.

The bridge tests use mock devices, the SDK's protobuf codec and local WebSocket clients. They check consent, origin, signal quality, failure handling, session isolation, disconnect and forced shutdown. The smoke check loads the Windows runtime and verifies version 3.5.0 without starting a session. **A real camera session and video still require a consenting adult and a working key.** The tests provide no evidence of a real pulse.

## Enable a live round

Read the [camera notice](#camera-notice) and [terms](#terms-for-live-play) first. Use only your own camera and account. An internet connection is required.

### Windows launcher

**Optional camera check before using a key.** Open `Start-Pulse.cmd`, choose **Check camera** and confirm only if you want a 30-second local mirror. Match your face and shoulders to the outline and keep everyone else out of view. The light cue uses brightness in the middle of the image. It cannot detect a face or guarantee a pulse. Aim for a steady 30 FPS. If the counter stays below 25, close other video apps and improve the lighting. These targets follow [Presage's capture guidance](https://presagetech.com/docs/smartspectra-sdk/measurement-quality). Press Esc or close the preview when done.

You can also use `Check-Camera.cmd` while the local server is idle. Close the preview before starting Live pulse. The check uses the first DirectShow camera on Windows, with Python 3.11+, Tk and OpenCV. It works without credentials, recording, network access or a SmartSpectra session. A computer with multiple cameras may use a different default for live play. If the check is unavailable, use Windows Camera to check framing and close it before live play. To run its synthetic tests without a webcam, use `python.exe -I -B tools/presage/test_preview.py` with NumPy installed.

The preview and Windows adapter spend a few seconds timing real camera reads. They try 720p first, then 720p MJPG if needed. They accept a 640 × 480 feed only if both HD modes are slow and the smaller mode reaches about 25 FPS. Otherwise they return to the better HD mode. The preview counts incoming frames independently of its own display refresh. Probe frames stay local and are discarded before any frames go to the SDK.

1. [Register with Presage](https://physiology.presagetech.com/auth/register), activate the account using the email link and [sign in](https://physiology.presagetech.com/auth/login). Follow the [official registration steps](https://presagetech.com/docs/smartspectra-sdk/android/option-1-api-key). Copy your existing SmartSpectra API key from the developer portal. Leave OAuth and key rotation alone.
2. Check that free usage is available for the session. [Presage describes a no-card trial](https://presagetech.com/smartspectra-sdk). Skip any payment or upgrade. Use Practice if the balance or billing terms are unclear. The launcher relies on your confirmation and cannot check account charges.
3. Once Mirage and the SDK are installed and built, stop any previous server on port 4179. Double-click **Start-Pulse.cmd** in the project root. Paste the key into the masked box. Check the free credits box only after checking your account. Choose **Open Pulse** and leave the terminal open. If the browser does not open, use [the local game](http://127.0.0.1:4179/#/pulse). Press Ctrl+C in the terminal to stop it.
4. The launcher opens [Live pulse](http://127.0.0.1:4179/?mode=live#/pulse) with the camera off. Read the notices and start the camera only if you agree. Keep the tab visible. Use **Stop camera** to stop early. To record a separate session later, choose **Record demo** in the launcher. The [recorder](#record-a-private-demo-on-windows) asks for separate consent.

Without **Remember**, the launcher passes the key to that local session only. With **Remember**, it saves a Windows DPAPI-encrypted copy in the ignored file `.presage.local` at the project root. A program running as the same Windows user can decrypt it. To reuse it on this PC, open the launcher again and leave the key box blank. To forget it without starting another session, delete just `.presage.local`. Clear any clipboard copy separately. Never share the key, a screenshot of the portal or a file containing credentials.

If saving fails, the launcher clears **Remember**. Choose **Open Pulse** again to use the current key for this session. The Windows launcher supplies both settings below for its own child process. The manual setup is optional. Invoking the Node server directly does not read the encrypted launcher file.

### Manual setup

1. Check your [Presage developer account](https://physiology.presagetech.com/) for **sufficient free credits** before a round. [Presage describes a free trial](https://presagetech.com/). An SDK session can consume credits. Mirage cannot query your balance or enforce provider billing limits. If free access is unavailable or uncertain, stay in Practice. No upgrade or payment is required for Practice.
2. Stop the local server. In the repository root, add these two entries to your ignored `.env.local`, preserving any other settings. Replace the placeholder privately. Only set the second line once you have checked your free access.

```dotenv
PRESAGE_API_KEY=replace_with_your_own_key
MIRAGE_PRESAGE_FREE=yes
```

3. Run `node tools/presage/server.mjs` from the root again. Shell variables with the same names override the file. Keep the key out of `VITE_` variables, frontend code, URLs, recordings, commits and chat. Remove both local entries when finished. Revoke a disclosed key in the provider portal.
4. Open the [local Pulse page](http://127.0.0.1:4179/#/pulse). Choose **Live pulse**. Check that you alone are in the frame, read the consent text and opt in for this round. **Start camera** opens the native default camera. There is no browser camera prompt because the Windows desktop process owns the camera.
5. Sit comfortably in even light. Allow time for the first stable estimate. The game starts when a usable reading arrives. Watch the two totals and call the flip. No need to change your breathing, movement or pulse. Stop at any time with **Stop camera**.

### How the clock works

[The camera adapter](../tools/presage/capture.mjs) requests only `PULSE_RATE`. It uses the newest [SmartSpectra measurement](https://presagetech.com/docs/smartspectra-sdk/data-types) from the current session. The timestamp must advance, be in Unix microseconds and be at most three seconds old. The rate must be finite and positive, marked stable, and meet Mirage's confidence threshold of 70 out of 100. The adapter suppresses readings during face, motion and lighting warnings. A chest visibility warning alone can pass because [Presage associates it with breathing and chest metrics](https://presagetech.com/docs/smartspectra-sdk/measurement-quality). All pulse checks still apply.

[The game](../apps/web/src/pulse/game.ts) uses estimated BPM to pace arrivals, bounded to 36–150 ticks per minute. At 75 BPM, an arrival takes about 0.8 seconds. Ticks follow the rate estimate and can fall between actual heartbeats. The rate changes only the timing. The simulated fills and correct answer stay the same for that round.

[The page](../apps/web/src/pulse/Pulse.tsx) pauses after three seconds without a usable update. A fresh estimate resumes the same round. Calling the flip, running out of arrivals, stopping, leaving the page, hiding the tab or losing the connection ends capture. [The local server](../tools/presage/server.mjs) starts shutdown at 89 seconds, including warm-up, and enforces a 90-second limit. Every new camera round requires fresh consent.

## Check a live session

After you opt in, the status panel shows elapsed time and the latest sensor message. Keep this tab in view. The camera input depends on the computer.

- **Windows with one camera and Python OpenCV installed.** Mirage uses DirectShow to open the camera and sends timestamped BGR frames to SmartSpectra through an in-memory pipe on the same computer. Only SmartSpectra produces pulse estimates. No frames enter the browser or a file. This [custom input](https://presagetech.com/docs/smartspectra-sdk/nodejs) does not support the SDK camera readiness probe. The worker receives no key. It stops on disconnect and has its own deadline. To check the worker offline, run `python.exe -I -B tools/presage/test_webcam.py` with Python 3.11+ and NumPy.
- **Native camera.** Without that local adapter, Mirage requests the single Windows camera by ID or the default camera. Allow up to 40 seconds for the [device check](https://presagetech.com/docs/smartspectra-sdk/device-readiness). Only a ready verdict starts measurement. An inconclusive check means the SDK could not determine readiness.

Neither path automatically retries a measurement. If the camera fails, look at the message below **No stable pulse received** for the specific stage.

**More than one face detected** ends capture immediately. The SDK can report this even if you are alone. Before trying again, check your framing in Windows Camera, move away from mirrors or pictures of faces and close Windows Camera. Stay in Practice if you cannot keep other people out of view.

The game starts only when you see **SmartSpectra · Live**, a BPM estimate, moving totals and **Call the flip**. Initial measurement has a 40-second window. The first accepted frame and the first good position can each reset that window, up to a total of 60 seconds from adapter startup. The whole camera session is limited to 90 seconds. **Session ended · No score** means no score was counted. Check the explanation on the board. The example in Practice is a separate demonstration.

Once the round ends, verify that the camera indicator turns off, the BPM disappears and the page asks for fresh consent before another live round. The loopback server keeps three flags in memory for up to two minutes after capture to verify whether a stable estimate was delivered, whether another followed and whether the session failed. These flags contain no camera image, measurement value or key.

For a separate stop check, confirm free credits again, start a new round and switch tabs. Returning should show a stopped round with no reading. A live demo video should show actual SDK gameplay with permission to publish the displayed information. Keep setup files, credentials and unrelated windows out of the recording.

## Record a private demo on Windows

This optional tool records a silent **1440 × 900 WebM of the Pulse page**. It captures anything visible on that page, including sensitive pulse values during live play. It captures no desktop, microphone, other applications or raw camera feed. It never uploads or publishes a recording. Read the [camera notice](#camera-notice) before recording. The tool disables page links during recording.

1. Complete the installation and build above. Stop any existing server on port 4179. From the project root in an interactive PowerShell terminal, install Playwright Chromium once if missing, then start the recorder.

```powershell
node_modules/.bin/playwright.cmd install chromium
node tools/presage/record.mjs
```

2. Type `RECORD` and press Enter only if you consent to saving this video locally. Press Enter with an empty line to cancel. The tool starts its own local server and opens an isolated Chromium window on Practice. **Camera use is a separate choice.** You can rehearse in Practice. For real footage, check your free credits, choose **Live pulse**, review and accept the in-game notice and start the camera yourself. The recorder never plays or accepts consent for you.
3. Finish the round or select **Stop camera**. Press Enter in the terminal or close the game page to finish recording. Recording stops automatically after 180 seconds. The camera still has its separate 90-second limit. Wait for the terminal to print the finished file path.
4. Review the WebM privately. It stays in the Git-ignored `.tmp/pulse-…/` directory until you delete it. After an interruption, check the printed directory for partial files too. To delete a video in PowerShell, replace the example path in `Remove-Item -LiteralPath '.tmp/pulse-EXAMPLE/EXAMPLE.webm'` with the exact printed path. Deleting the video has no effect on provider records or copies already shared.

**Get separate permission before sharing any visible readings.** Local recording consent covers only creation of the file. Share a reviewed video only if you agree to making its contents public.

## Camera notice

**Live pulse is for adults aged 18+ who agree to processing by Presage and Anthropic.** If you do not accept this, use Practice.

- **On your device.** The SDK processes video, facial landmarks and color data locally. Mirage requests no microphone access. The local server sends a pulse estimate and confidence to the game over a loopback WebSocket. It sends status messages and never streams camera images to the browser. Mirage keeps readings in memory during play, clears the displayed rate on pause or stop, and saves no video or pulse history. The round score stays in the page until you leave or refresh. An API key you put in `.env.local` stays on disk until you remove it.
- **At Presage.** Mirage sets `enableTelemetry: false` before startup to disable [SDK session and readiness telemetry](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy). Presage still handles authentication, model delivery and service usage. Its [SDK privacy policy](https://presagetech.com/legal/privacy-policy#b) describes app credentials, device identifiers, IP addresses and request metadata. It says camera images and video stay on the device.
- **Automatic AI Insights.** The same policy, sections 4 and 7, says the SDK automatically sends derived measurements and session metadata to Presage. Presage sends measurements to Anthropic to generate Insights. This cannot currently be disabled, even with telemetry off. Mirage adds no prompts, calls no optional AI service and does not use Insights to play or score. Presage processes data in the US.
- **Retention and deletion.** Under sections 10–11, Presage keeps Insights requests and responses, including measurements, while the developer account is active and deletes them within 60 days after account closure. Usage records and logs may last up to 365 days, security and audit records up to seven years and backups up to 90 days. Presage describes limited retention by Anthropic. Stopping ends new capture. To request access or deletion of information already sent, contact [Presage support](mailto:support@presagetech.com). Keep personal readings out of public issues.

## Terms for live play

These Mirage terms govern the game. [Presage's terms](https://presagetech.com/legal/terms-of-service) cover its SDK and services. Use this game only for entertainment and only with your own informed consent. Never use it for diagnosis, treatment, medical decisions or monitoring others. Do not reverse engineer Presage technology. To the extent permitted by law, Mirage disclaims warranties and liability on Presage's behalf for Presage technology. For questions about Mirage, contact the [project maintainer](https://github.com/AtharvDhiman) without sharing sensitive data.

## Troubleshooting

| Symptom                             | What to check                                                                                                                                                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live pulse shows setup instructions | Use the exact local address above. GitHub Pages, the standalone HTML file, `localhost` and the Vite dev server only offer Practice.                                                                                   |
| Camera disabled                     | Confirm both root settings, available free credits and any overriding shell variables. Restart the local server. Never send your key for support.                                                                     |
| No camera or no readings            | Close other webcam apps. In Windows Settings, check **Privacy & security → Camera → Let desktop apps access your camera**. Use the default camera with one well-lit face. Check internet access and the system clock. |
| Clock pauses                        | Wait for a fresh stable estimate. The game will end at the session limit if the signal never recovers. Practice remains available.                                                                                    |
| Port busy or page missing           | Stop your previous local server, rebuild from the project root and restart on port 4179.                                                                                                                              |
| SDK import fails                    | Confirm `node -p "process.platform + ' ' + process.arch"` prints `win32 x64`. Reinstall the nested package from its lockfile and repeat the smoke check.                                                              |
