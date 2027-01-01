## 4.9.3 — 2027-01-02

No change is needed in your app, unless it asks for more than 5 people and counts on phone access: then name it, see below.

- **Rooms for more than 5 people get all their places.** A room with phone access has up to 5, so the one-line room and the form ask for a larger one without it. For phone access, say so: `<MediasfuRoom newRoom={{ supportSIP: true }} />`. For up to 5 people your account's own setting counts, as before.
- **Your microphone is free again as soon as you leave.** Leaving, or the end of the room, now releases it, like the camera, also in an app with its own screens, where the page is not loaded again. A stream your app published itself (`produce.media`) is stopped as well; publish `stream.clone()` if you go on using yours.
- **A camera that stops by itself goes off for everybody,** for example when it is unplugged. Its owner is told and can turn it on again.
- **Turning the phone or changing the window's size keeps your own screens in the call.**
- **A camera or shared screen now also appears when it arrives very early.**
- **In separate groups you hear your own group from the first moment,** also when groups begin or change quickly.
- **Changing the microphone often costs nothing:** the level of the one before is no longer measured.

## 4.9.2 — 2026-12-30

No change is needed in your app.

- **Screen sharing asks at the right moment.** It goes by what the browser can do. Safari opens its picker only directly in a tap, so there the picker comes first; the screen is sent once the room allows it.
- **Clear words when it can't start:** the message says whether the browser can't share the screen, or asks for one more tap.

## 4.9.1 — 2026-12-27

Repairs for rooms with separate groups (breakout rooms), live translation and the chat. No change is needed in your app.

- **In separate groups you hear your own group,** also when you are moved to another one or the page is redrawn.
- **When separate groups end, everybody hears everybody again.**
- **Whoever is muted when groups begin or end is heard as soon as they unmute.**
- **While groups run, you go on hearing a translated speaker of your group.**
- **When a speaker turns translation off, only their translated voice ends** and their own voice is heard again. The other translated voices go on.
- **With captions only, a translated speaker is heard in their own voice.**
- **The host is heard in the main room** when groups are started a second time after the host had visited one.
- **`getRemoteAudioStreams` now returns people who send sound without a camera.** It lists what this listener hears.
- **Chat and leave window, easier to read.** Your own messages stand out clearly, also in your own color: dark text on a bright one, white text on the others. The send button stays in view in a narrow side panel, and every choice in the leave window shows its full words.

## 4.9.0 — 2026-12-23

- **A room in one line.** `<MediasfuRoom room="p12345678" name="ava" server="/api/mediasfu" />` joins at once, shows what is happening before and after the call, and keeps your key on your server. Leave out `room` to create one, leave out `name` for the form. `preset` picks a call, meeting, webinar, broadcast or audio room.
- **A microphone that stops is noticed and taken again.** On an iPhone or iPad a microphone can stay "on" and deliver nothing, so that nobody hears the person. The SDK now sees it within seconds, lets the old microphone go completely, takes a new one in the same call, and says so. When that does not help, the person gets one clear message with a "Restart microphone" button. Silence, mute, a page in the background and a lost connection are left alone.
- **`onMicrophoneEvent` for your own screens:** `stopped`, `restarting`, `recovered`, `failed`, and `interrupted` for a phone call or another app. `useMediasfuHeadless` gives you `micProblem` and `controls.restartMic()`. Each event says why, which try it is, how long nothing came, how long the way back took, the name of the microphone, and on an iPhone or iPad the state of the page's sound.
- **On an iPhone or iPad, a stopped microphone is noticed in about 2 to 3 seconds at the moments that matter:** when the own camera goes on or off, when somebody comes, goes or changes camera or microphone, and when headphones are plugged in or out. At other times it takes about 5 seconds, as before.
- **When one person leaves, the sound of the others goes on.** Their players used to start again for a moment.
- **Turning the microphone on again takes a new one** when the old one has ended or stands still, and choosing another microphone in Safari lets the old one go first.
- **`config` for the usual changes:** your logo, two colors, the buttons to hide, light or dark, and whether the microphone and camera start on. It works on `MediasfuRoom` and on `ModernMediasfuGeneric`. Without it, nothing looks different.
- **Voices in your color.** In a room with `config`, the voice bars and the frame around the person who speaks take your accent color, names in an audio room have their own corner, and cards on a light page have a soft edge.
- **Less to download, with the same code.** A page with the ready room starts with about 298 KB instead of 362 (compressed, React included): menu, chat, recording and the other windows load when someone opens them. Your own screens on `useMediasfuHeadless` need 79 KB, and a single function like `joinRoomOnMediaSFU` 3 KB instead of 141.
- **Styles that stay in the room.** `import 'mediasfu-reactjs/room.css'` has 7 KB instead of 34 and leaves the buttons, links and headings of your page alone. `dist/main.css` stays as it is.
- **Two more doors, if you like clear imports:** `mediasfu-reactjs/headless` and `mediasfu-reactjs/methods`.
- **`useMediasfuRoom` for your own screens:** the people, their video, the controls and the error in one hook, with nothing to connect.
- **A failed join is reported as one, in every room.** When the media server refuses the person or cannot be reached, `onPreJoinError` runs once with the reason, and `onRoomEnded` does not. With `returnUI={false}` nothing starts again by itself after it, so a failed join never creates a second room.
- **Leaving the page leaves the call.** When your app takes `MediasfuRoom` or `useMediasfuRoom` off the page, the microphone, the camera and the connection stop. For `ModernMediasfuGeneric`, turn it on with `leaveOnUnmount`; without it, the call goes on until the page closes, as before.
- **The Create / Join form stays usable after a refused key.** With a missing or placeholder key the whole form stayed locked until the page was reloaded.
- **You are told why a room did not start.** The new option `onPreJoinError` says what went wrong when a room could not be created or joined. Before, an app without our form got no message at all. Without a listener, the reason goes to the console.
- **You are told when the call is over.** The new option `onRoomEnded` runs once when this person is out of the room: they left, were removed, or the room ended.
- **The end is the end.** With `returnUI={false}` and a room to create, a new room used to start as soon as the last one ended, and it was billed. Now nothing starts by itself. To start again, render the room again (with a new `key`). An app that joins a room and does not use `onRoomEnded` comes back in, as before.
- **No red message when you leave.** An app with `onRoomEnded` says goodbye itself, so "You have been disconnected from the session." now shows only when the connection is lost.
- **No placeholder key needed.** `PreJoinPage` no longer asks for credentials when you pass your own create or join function.
- **Clear hints while you build.** The console now says when the API key is missing or still a placeholder, when a room without our form was given nothing to start, and when the first page does not match the options.
- **A misspelt option is named.** In plain JavaScript, `credentails` now gets "Did you mean `credentials`?" in the console.
- **Explanations in your editor.** Every option of the rooms now has one.
- **Every create is its own room.** Two hosts with the same name who start a room in the same minute no longer land in one room. When the connection drops before the answer arrives, trying again gives you the room that was already made, not a second one. For retries of your own, `createRoomOnMediaSFU` takes an optional `idempotencyKey`: the same key returns the same room for 24 hours.
- **Nobody looks as if they were speaking when their sound no longer arrives.**
- **A call survives a longer gap in the network.** When the media connection is lost, the SDK now keeps trying to bring it back for up to ten minutes, instead of about 30 seconds. After about a minute the person sees "Connection lost. Others may not hear or see you. Reconnecting...", and "You are connected again." when it is back. Nobody has to join again.
- **A recording can be paused while the camera or microphone is off.** Resuming still asks for it.
- **A microphone, camera or screen turned on before the room is ready is no longer lost.** It is sent as soon as you are in, and shows as on only then. When it cannot be sent, you are told.
- **"Same for all" in the translation settings really ends when a person changes to "Per speaker".** Until now the other speakers could go on being translated. When it is too soon for a change, the window stays open and says how long to wait.
- **A translated voice chosen for one speaker comes back after a lost connection.** Until now the person heard the original again.
- **The microphone and camera a person chose are the ones that open,** also the first time they are turned on. Chrome used to open the usual ones. When the chosen one is gone, the usual one opens, as before.

## 4.8.0 — 2026-12-11

- **Clearer video from Android phones.** Chrome on Android now sends the camera as VP8 instead of H264. Some phones' H264 hardware encoders sent video that other browsers showed blocky or frozen. Other browsers keep H264, and a `codec` you set in the video parameters still wins.
- **No false "could not recover" alert after someone leaves.** When a participant left, the SDK could keep their media connection open because it looked in an out-of-date list. A few seconds later it showed "A remote media connection could not recover. Rejoin to restore it." about a person who had already gone. Departures now close the connection straight away, and a connection the server has already closed is cleaned up quietly.
- **Works in a new Vite 8 app with a plain install.** Vite 8 stopped with a missing export from `@mediapipe/selfie_segmentation`. The SDK now installs that package itself and loads it only when someone uses a background, so you can drop it from your own install line and remove any Vite workaround for it. Background blur works as before.
- **No more blank video when a background cannot load.** If the blur files do not arrive, the person is told and their plain camera is sent instead.
- **Choose who signs while the room runs.** `updateSignAssistSignersOnMediaSFU({ roomName, signers, apiUserName, apiKey })` changes whose signing is read; a guest can be named before joining.
- **Choose the sign language.** `signAssist.signLanguage` on create, and `getSignAssistLanguagesOnMediaSFU` for the languages MediaSFU offers now. The create answer and the status read carry `signLanguage`, `signLanguageLabel` and `readsSigning`. A language with `readsSigning: false` is avatar only. New refusal code `SIGN_LANGUAGE_NOT_SUPPORTED`.
- **Choose the language readings come out in.** `signAssist.outputLanguage` on create, and `updateSignAssistOutputLanguageOnMediaSFU` while the room runs, set the language of the captions and voice from signing (`''` is English). The create answer and the status read carry `outputLanguage`. New refusal codes `SIGN_ASSIST_LANGUAGE_UNSUPPORTED` and `SIGN_ASSIST_LANGUAGE_UNAVAILABLE`. Servers without it are unaffected.
- **Personal sign assist.** `requestPersonalSignAssistOnMediaSFU` and `getPersonalSignAssistOnMediaSFU` let a participant turn on "Sign for me" (an avatar only they see) and "Caption my signing" for themself, with their own room credential and no API key. `readSignAvatarView` reads the private avatar's frames.
- **Sign assist in the Modern UI.** The create screen gets a "Sign language assistant" switch (who signs, voice, the sign language, and the output language when you list some). The room gets a panel with its state, captions and Stop, and the signing avatar floats over the bottom-right corner: people can move, resize, dock, pop out or hide it. `signAssistOptions.personalSignAssist: true` adds "Sign for me" and "Caption my signing" for each participant.
- **No prices unless you turn them on.** `signAssistOptions.showSignAssistPricing` (default `false`) shows the amounts MediaSFU answers; `showMoney: false` hides every word about money.
- `useSignAssist`, `useSignAssistLanguages` and `useSignAssistCaptions` serve a screen of your own, and `uiOverrides` replaces any part.

## 4.7.0 — 2026-12-04

- **Sign-language assistant on new rooms.** `createRoomOnMediaSFU` accepts `signAssist`: `true` (read the host's signing) or `{ signers, avatar, voice, required }`. The create answer's `signAssist` says whether the assistant is joining, with its per-minute rate, or why it could not come. It runs on MediaSFU Cloud rooms created with the account's API key and is paid from the account's sign credit. New types: `SignAssistRequest`, `SignAssistOptions`, `SignAssistCreateResult`, `SignAssistStatus`, `SignAssistRefusalCode`.
- **Read or stop the assistant.** `getSignAssistOnMediaSFU({ roomName, apiUserName, apiKey })` returns its state, minutes and charge so far, and a caption stream (`{ url, token, expiresAt }`) for your own player. `stopSignAssistOnMediaSFU` stops it early, and billing stops with it.
- **Refused creates keep the server's reason.** A refused create returns the server's own message in `error` (`Unable to create room, <server message>`; before, only `HTTP error! Status: 402`) and now also the server's `code` (for example `SIGN_CREDITS_REQUIRED` or `region-unavailable`) and the HTTP `status`.
- **Send new server fields and read the whole reply.** Room create and join options take `extra`: fields sent as they are beside the typed ones, so a field MediaSFU adds later works without an SDK update. A typed field that is set wins, and `extra` can never set `action`, `userName`, `meetingID` or the credentials. Every create, join and sign assist result now also has `raw`, the server's whole JSON reply, on success and on refusal; `data` is unchanged. A refused join keeps the server's `code` and the HTTP `status`, as a refused create does. A refused join now also keeps the server's message (before: `HTTP error! Status: <n>`), `code` and HTTP `status`.
- **A warning before an empty call ends.** When people are in a room but nobody has shared audio or video for 15 minutes, everyone now sees "This room ends in 5:00 unless someone shares audio or video." (chat rooms included) before the server ends it. Turning on a microphone, camera or screen share keeps the room open.
- **Calls on blocked networks now connect in Firefox too.** On a network that blocks the ports media normally uses, the TURN relay offered by the media server is now in place from the start on Firefox, which cannot add it to a connection that is already running. Before, the relay was never used in Firefox and the participant only saw the blocked-network message. Direct connections are still preferred, so the relay carries media only when they fail. Chrome, Edge and Safari are unchanged.

## 4.6.0 — 2026-11-29

- **Breakout room timers.** Hosts can give breakout rooms a length when starting them (classic and modern breakout modals: "Timer" before the start; while rooms run, the time left and **+5 min**). The server owns the deadline and ends the rooms itself. Participants see the time left next to their own room in the pagination, "Returning to the main room in 60 seconds" one minute before the end, and "Breakout rooms have ended: time is up" when the timer ends them. The client clock is corrected with the server's clock. New exports: `BreakoutTimerControls`, `BreakoutCountdown`, `useBreakoutCountdown`, and the timer helpers (`getBreakoutTimer`, `subscribeBreakoutTimer`, `breakoutRemainingMs`, `formatBreakoutRemaining`, `setBreakoutTimer`, `clearBreakoutTimer`, `BREAKOUT_DURATION_CHOICES`).
- **Participants open their own breakout room.** When rooms start, or a participant is moved while they run, their view goes to their room's page instead of staying on the main room. When rooms end, it returns to the first page. A reconnecting host gets their current room back.
- **The display type survives breakouts.** The meeting's display type is kept when rooms start and restored when they end, including for the host whose own start used to overwrite it.
- **Room plans are checked with the server's reasons**, for example "ann is in both Room 1 and Room 2" or "Room 1 has more than 2 participants" (`validateBreakoutRooms`). An edit of running rooms may leave a room empty.
- **Modern UI: modal focus and motion.** Modern modals move focus in when they open, keep Tab inside, close on Esc (the top one only) and return focus when they close. They have a short entrance and exit and a soft edge light. Buttons show keyboard focus rings, press feedback, and a loading state that keeps their width; toasts get a countdown bar. Motion uses transforms and opacity only, pauses when the tab is hidden and is reduced under "reduce motion".
- **Video quality tiers in any case.** Room parameters match `targetResolution` tiers in any case, so "qnhd" gets the QnHD frame rate, capture size and bitrate. New `normalizeVideoQuality`, `withServerVideoQualities`, `videoQualityRank` and `VIDEO_QUALITY_ORDER` give the spelling the server accepts ("QnHD", "sd", "hd", "fhd", "qhd").
- **Named share and copy buttons.** The menu's Share Meeting buttons, the Meeting ID and Admin Passcode copy and show buttons, the menu close button and the Share Event buttons now have accessible names (for example "Copy meeting link", "Copy ID", "Copy Passcode", "Show passcode"), so screen readers and test tools can find them. Classic share buttons can be reached with the keyboard (Enter or Space). Custom `shareButtons` accept an optional `label`; without one, the button's `tooltip` is used.

## 4.5.2 — 2026-10-30

- **Background blur and virtual backgrounds on phones.** On phones held upright (Android Chrome, iOS Safari) the processed camera was sized from the track settings, which report landscape, so viewers saw the person stretched sideways. The processed video now follows the frames the camera actually delivers, including when the phone is turned. The segmentation model follows the frame shape.
- **Softer edges around the person.** The mask is smoothed and lightly feathered, and the blurred background is drawn in place rather than as an enlarged copy, which removes the hard outline around head and hands. Browsers without canvas `filter` support (some iOS Safari versions) now get a real blur instead of an unblurred background.

## 4.5.1 — 2026-10-27

- **Camera bitrates are set by MediaSFU.** The `videoBitrateProfile` option added in 4.5.0 is removed; camera bitrates follow the room's quality tier. Apps that still pass it are unaffected: the value is ignored.

## 4.5.0 — 2026-10-27

- **Leaner camera bitrates.** Rooms now use camera bitrates sized for webcam content at each tier's frame rate (HD 2.25×, FHD 3× the SD ladder instead of 4× and 8×). This lowers bandwidth and cost and holds up better on weak links.
- **Smarter language pickers.** The translation settings modal groups listener languages by measured quality (natural voice, captions with a basic voice, captions only) and marks speaker languages as supported, beta or not offered. Ratings follow the room's preset, or a custom `{ stt, llm, tts }` stack passed as `languageCapabilityStack`. Apps that build their own pickers get the same helpers from `mediasfu-shared` 1.4.0.
- **HLS playback failover.** `getHlsPlaybackCandidates(broadcast)` lists a broadcast's URLs in order (CDN, edges, then the origin). `attachPlayback` accepts `fallbackSources`, `onSourceChange` and `onPlaybackError`. A network failure moves to the next URL; a refused token (401/403) is final.
- Leaving a room no longer throws when the socket disconnect handler mutes a stream that is already gone.

## 4.4.6 — 2026-10-19

- Avoid a redundant ICE restart when the media connection recovers during retry backoff.
- Use the newly captured microphone track when an earlier audio track has ended, while preserving live muted tracks and camera capture.
- Allow an explicit microphone retry after a failed send transport instead of trying to resume a producer that has already closed. Recovery does not automatically unmute or request microphone access.

## 4.4.5 — 2026-10-18

- **Readable names on camera-off tiles.** Grid tiles for members with no camera or microphone (mini cards) now show the member's `displayName`, like video and audio cards already do, falling back to the member name. A room creator who set a display name no longer appears to others as their user name.

## 4.4.4 — 2026-10-17

- Add Fish, Sarvam and xAI provider metadata and room-aware server voice discovery.
- Preserve neutral and legacy string voices; return explicit empty/unavailable catalogues instead of unrelated or fabricated voice IDs.
- Support existing explicit per-speaker voice preferences, with provider/model/language validation owned by the server. No client credential/provider bypass.
- Clear stale selections and ignore late responses; ensure Apply reads the current selected voice and provider.

# Changelog

## 4.4.3 — 2026-10-14

- **Unmute in audio-only rooms.** The microphone could not be turned on in rooms created with `mediaType: "audio"` (it showed a camera message). Audio-only rooms now only block cameras.
- **Readable names.** Video and audio cards, participant lists and the join notice show a member's `displayName` when the room has one, falling back to the member name.
- **Waiting rooms for API rooms.** When a room uses a waiting room, a guest joining through the SDK now waits until the host lets them in and then joins by itself; a declined guest or an ended room gets a clear message. No integrator work; progress is published for custom screens (window event `mediasfu:waiting-room`, cancel with `mediasfu:waiting-room-cancel`).
- New room-create options: `region` (`asia`, `europe`, `us`, `general`), `regionStrict` (refuse instead of placing the room in another region) and `waitRoom`. Servers that do not support them ignore them.

## 4.4.2 — 2026-10-13

- Fix screen sharing with React 19 when the default screen-audio choice dialog opens. Both ESM and CommonJS builds now use the application's `react-dom/client` renderer instead of bundling a React 18 compatibility wrapper.

## 4.4.1 — 2026-10-10

- **Rejoin after a reload, one connection per participant.** The SDK remembers the room credential for a room and name and proves it when registering again. When another tab or device takes over, a dialog says "You joined from another tab or device." and offers **Use this one**; the SDK never rejoins on its own. New exports: `sessionReplaced`, `wasSessionReplaced`, `rememberRejoinCredential`, `readRejoinCredential`, `forgetRejoinCredential`. Needs media servers with participant-rejoin support; older servers behave as before.
- **One send transport per connection.** Concurrent callers reuse the transport being created, and simultaneous produces of the same kind share one producer. Fixes devices that sent silence after a quick rejoin or device switch.
- **No reconnect loop after a permanent refusal.** A media server refusing a reconnect for good (credentials replaced, room ended, no meeting minutes) closes the socket instead of retrying indefinitely.

## 4.4.0 — 2026-10-09

- **Screen-share audio.** Sharing a tab or screen in a Chromium desktop browser now offers **Screen + audio** or **Screen only**. The audio is published as its own track, pauses and stops with the share, and never marks the sharer as speaking. Listeners hear it with a "*name* · Screen audio" card they can mute for themselves. Configure with `updateScreenAudioMode` (`ask`, `always`, `never`) and `updateScreenAudioEnabled`; new exports include `ScreenAudioPrompt`, `ScreenAudioPlayer`, `connectSendTransportScreenAudio`, `toggleScreenAudio` and `setScreenAudioVolume`. Media servers without screen-audio support keep video-only sharing.
- **Consumer backup preference.** When a busy consuming node has a connected backup, new streams are taken from the backup when it announces them within 1.5 seconds; otherwise from the busy node as before.
- **Clear connection errors.** Join pages explain why a room could not be joined (credentials refused, no meeting minutes, offline, server unreachable) instead of a generic message. `connectSocket` rejects with `MediaSocketConnectError` (`phase`, `elapsedMs`, `online`, `reason`, `stage`, `retryable`), and `describeMediaSocketError` returns a user-facing sentence. A refused credential is not retried in a loop, and network failures no longer count toward the join attempt limit.
- **No more silent microphones from a send-transport race.** When the microphone and camera start together (or a toggle overlaps a rejoin), only one send transport is created per connection; later requests wait for it and send their media on it. Previously the second request replaced the first on the media server and that participant's audio could be lost. Two produces of the same kind at the same moment now share one producer.
- **Rejoin after a reload, one connection per participant.** A reload or a second tab rejoins as the same participant: the SDK remembers the room credential for this tab and proves it when registering again, and reuses it if the server still refuses the name. When another tab or device takes over, this one shows "You joined from another tab or device." with **Use this one** instead of a generic disconnect, and never rejoins on its own. Apps can show their own UI by cancelling the `mediasfu:session-replaced` window event. New exports: `sessionReplaced`, `wasSessionReplaced`, `rememberRejoinCredential`, `readRejoinCredential`, `forgetRejoinCredential`. Needs media servers with participant-rejoin support; older servers behave as before.
- **A refused reconnect is final.** When a media server refuses a reconnect for good (the room ended, the credentials were replaced, no meeting minutes), the SDK closes that socket instead of letting Socket.IO retry it for as long as the page stays open. Temporary refusals still retry.

## 4.3.8 — 2026-09-30

- Disable camera simulcast automatically for chat and capacity-two rooms, with an explicit `simulcastOff` opt-out for larger rooms and an optional `roomCapacity` hint.
- Preserve full-resolution encoder limits in single-encoding mode and restore the original preset for later room updates.
- Remove the recording-only 20% camera bitrate and initial-bitrate uplift; screen-sharing and audio presets are unchanged.


## 4.3.7 — 2026-09-23

- Keep virtual-background processing active in background tabs at a 200 ms scheduling interval (up to 5 frames per second, subject to browser throttling and processing time).

## 4.3.5 — 2026-09-21

- Added person-aware background blur to the classic and modern background modals.
- Added `applyBackgroundBlur` for fully custom/headless interfaces. Blur uses the existing virtual-background stream, producer replacement, restoration, and cleanup lifecycle.
- Fixed consume-socket lifecycle cleanup across modern and legacy rooms: failed joins are disposed, dead endpoint entries no longer block reconnects, and handshake failures cannot leave auto-reconnecting orphan sockets.

## 4.3.4 — 2026-09-16

- **Recording settings in light mode.** The Standard and Advanced recording panels now follow the room theme. In light mode their labels and selected values were previously close to invisible.
- **Live recording indicator.** In the control bar, the recording indicator now responds only to its Pause/Resume and Stop buttons. Tapping elsewhere on the indicator no longer opens recording settings during a recording.
- **Easier recording controls.** Pause/Resume and Stop have larger touch targets and accessible labels.
- **Recording layout from the start.** The room layout is reported to the recording service as soon as a recording starts, instead of waiting for the next participant or screen change.
