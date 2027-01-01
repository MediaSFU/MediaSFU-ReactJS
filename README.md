# MediaSFU ReactJS SDK · [mediasfu-reactjs on npm](https://www.npmjs.com/package/mediasfu-reactjs)

**mediasfu-reactjs** is the React 18/19 WebRTC SDK for video conferencing, webinars, live streaming, broadcast, screen sharing, whiteboard, chat, recording, live subtitles, translation, and AI agent rooms — powered by MediaSFU Cloud or your self-hosted MediaSFU Open server. Install with `npm install mediasfu-reactjs`.

---

<p align="center">
  <img src="https://www.mediasfu.com/logo192.png" width="100" alt="MediaSFU Logo">
</p>

<p align="center">
  <a href="https://twitter.com/media_sfu">
    <img src="https://img.shields.io/badge/Twitter-1DA1F2?style=for-the-badge&logo=twitter&logoColor=white" alt="Twitter" />
  </a>
  <a href="https://www.mediasfu.com/forums">
    <img src="https://img.shields.io/badge/Community-Forum-blue?style=for-the-badge&logo=discourse&logoColor=white" alt="Community Forum" />
  </a>
  <a href="https://github.com/MediaSFU">
    <img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="Github" />
  </a>
  <a href="https://www.mediasfu.com/">
    <img src="https://img.shields.io/badge/Website-4285F4?style=for-the-badge&logo=google-chrome&logoColor=white" alt="Website" />
  </a>
</p>

<p align="center">
  <a href="https://opensource.org/licenses/MIT">
    <img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" />
  </a>
  <a href="https://www.npmjs.com/package/mediasfu-reactjs">
    <img src="https://img.shields.io/npm/v/mediasfu-reactjs.svg?style=flat-square" alt="npm version" />
  </a>
  <a href="https://reactjs.org">
    <img src="https://img.shields.io/badge/React-18%20%7C%2019-61DAFB?style=flat-square&logo=react&logoColor=white" alt="React 18 | 19" />
  </a>
  <a href="https://www.typescriptlang.org">
    <img src="https://img.shields.io/badge/TypeScript-Ready-007ACC?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  </a>
</p>

---

## What people get in your app

One room for people who otherwise couldn't talk to each other. Turn on what you need:

- **[Sign language](https://mediasfu.com/sign-language).** A 3D avatar signs what people say, in American or British Sign Language. Signing in ASL becomes captions and a voice (beta).
- **[Live translation](https://mediasfu.com/live-translation-api).** Everyone speaks their own language and hears the others in theirs, with live captions, in 50+ languages.
- **[AI agents by web and phone](https://mediasfu.com/ai-agents).** They hold a real conversation. You read along live, and a person can take over mid-call.
- **[Widgets](https://mediasfu.com/widgets/).** Calls and AI agents to embed in your website.

**Already meeting in Zoom, Teams or Google Meet?** [Meeting Assist](https://mediasfu.com/meeting-assist) adds live translation, captions and AI notes to the call you are in, with the Chrome extension or the MediaSFU app on Windows, Mac, Linux, iPhone and Android. Nobody else in the call installs anything. It's a separate MediaSFU product.

**New here?** [React guide](https://mediasfu.com/docs/sdks/reactjs/) · [All SDKs](https://mediasfu.com/docs/sdks/) · [Recipes to copy](https://mediasfu.com/docs/usage/copy-paste-recipes/)

<p align="center">
  Start with a prebuilt room, customize individual surfaces, or own the complete React interface with headless mode.
</p>

## 📖 Table of Contents

- [What people get in your app](#what-people-get-in-your-app)
- [Sign language](#sign-language-in-every-conversation)
- [Start Here](#start-here)
- [The options you need first](#the-options-you-need-first)
- [Backend Requirement](#backend-requirement)
- [Common questions](#common-questions)
- [Troubleshooting](#troubleshooting)
- [Choose a starter project](#choose-a-starter-project)
- [Quick Start](#-quick-start)
- [Installation](#-installation)
- [Component Storybook](#-component-storybook)
- [Prebuilt Event Rooms](#-prebuilt-event-rooms)
- [Modern UI Components](#-modern-ui-components)
- [Usage Examples](#-usage-examples)
- [Key Components](#-key-components)
- [Customization](#-customization)
- [API Reference](#-api-reference)
- [Self-Hosting / Community Edition](#-self-hosting--community-edition)
- [Advanced Features](#-advanced-features) *(Panelists, Permissions, Translation)*
- [sourceParameters - The Power API](#-sourceparameters---the-power-api)
- [AudioGrid - Display All Audio Participants](#-audiogrid---display-all-audio-participants)
- [Using Modals Standalone](#-using-modals-standalone)
- [Building Your Own UI](#-building-your-own-ui)
- [Host leave and rejoin](#host-leave-and-rejoin)
- [SDKs across frameworks](#sdks-across-frameworks)
- [Detailed Documentation](#-detailed-documentation)

## Sign language in every conversation

<a href="https://mediasfu.com/sign-language"><img align="right" width="220" src="https://mediasfu.com/images/usecases/sign-assist-signer-560.webp" alt="A woman signs hello to her camera"></a>

Deaf and hearing people meet in the same room, each in their own language.

- **Speech becomes signing.** A 3D avatar signs what people say, in American (ASL) or British Sign Language (BSL).
- **Signing becomes captions and a voice (beta).** Someone signs ASL to an ordinary camera, one sign at a time for now. Everyone reads it, and can hear it, in English or over 90 other languages.
- **One field on your server.** Your app doesn't change: the room it already shows has the avatar and the captions.

```ts
// On your server, with your account's API key: npm install mediasfu-shared
import {
  createRoomOnMediaSFU,
  getSignAssistOnMediaSFU,
  stopSignAssistOnMediaSFU,
} from 'mediasfu-shared/methods';

const account = {
  apiUserName: process.env.MEDIASFU_API_USERNAME!,
  apiKey: process.env.MEDIASFU_API_KEY!,
};

const created = await createRoomOnMediaSFU({
  payload: {
    action: 'create', userName: 'dana', duration: 60, capacity: 10, supportSIP: false, eventType: 'conference',
    signAssist: {
      signers: ['dana'],
      avatar: true,
      voice: true, // also speak what is signed
      outputLanguage: 'es', // captions and voice from signing; English when left out
    },
  },
  ...account,
});

if (!created.success || !created.data || !('roomName' in created.data)) {
  throw new Error(JSON.stringify(created.data)); // for example SIGN_ASSIST_NOT_ENABLED
}
const { roomName } = created.data;

// While the room runs: state, minutes and charge so far. Or stop it early.
await getSignAssistOnMediaSFU({ roomName, ...account });
await stopSignAssistOnMediaSFU({ roomName, ...account });
```

A room that people can also join by phone has at most 5 places. That is why examples for more people send `supportSIP: false`.

`signers` are the user names whose signing is read. For BSL, use `signLanguage: 'bfi'` with `signers: []`: the avatar signs
what is said.

In meetings from $0.06 a minute for the avatar alone. This example, with one person signing, the avatar and the voice, is
$0.25 a minute. On any paid plan, and we turn it on for your account when you ask. [All prices](https://mediasfu.com/docs/usage/sign-assist-pricing/)

**[See it](https://mediasfu.com/sign-language)** · **[API](https://mediasfu.com/sign-language-api)** · **[Guide](https://mediasfu.com/docs/usage/sign-assist/)** · **[Request access](https://mediasfu.com/support)**

## Build real-time communication into React

`mediasfu-reactjs` combines a React 18/19 WebRTC client, prebuilt room experiences, and lower-level customization APIs for products that need video meetings, voice and video calls, webinars, interactive broadcasts, chat, screen sharing, recording, whiteboards, live captions, translation, or AI-assisted communication.

Choose the integration depth that matches your product:

- **Prebuilt rooms:** render `MediasfuGeneric`, `MediasfuConference`, `MediasfuWebinar`, `MediasfuBroadcast`, or `MediasfuChat`.
- **Modern room UI:** use `ModernMediasfuGeneric` for the newer theme-aware meeting shell.
- **Progressive customization:** keep the room runtime while replacing cards, modals, controls, and layouts through `uiOverrides` and custom components.
- **Headless React integration:** set `returnUI={false}` and use MediaSFU's room, media, and participant helpers inside your own interface.

### Common React product shapes

| You are building | Start with | Extend with |
| --- | --- | --- |
| Team meetings or embedded video calls | `MediasfuGeneric` or `MediasfuConference` | branding, waiting rooms, screen sharing, annotation, recording |
| A webinar or virtual event | `MediasfuWebinar` | panelists, permissions, audience controls, polls |
| An interactive livestream or host-led broadcast | `MediasfuBroadcast` | custom host controls, layouts, recording |
| A support, community, or chat-first room | `MediasfuChat` | audio/video escalation, moderation, custom messages |
| A fully branded collaboration workspace | `ModernMediasfuGeneric` or headless mode | `uiOverrides`, custom cards, `sourceParameters` |

## Choose a starter project

**Want a working application to build on? Start with a GitHub project below.**
Choose the product closest to yours, run its React client and backend, then
customize the interface. Each repository documents its own setup and supported
platforms; a multi-SDK repository does not imply identical features on every SDK.

| Build this | GitHub starter | Useful patterns to reuse |
| --- | --- | --- |
| An interactive classroom | [Interactive Classroom](https://github.com/MediaSFU/mediasfu-interactive-classroom) | React teacher/learner views; headless, hybrid, and standard UI; backgrounds, polls, whiteboard, and breakouts |
| One-to-one voice and video calls | [Familiar Calls](https://github.com/MediaSFU/mediasfu-familiar-calls) | Call screens, participant lifecycle, media controls |
| Live shopping or auctions | [Live Auction](https://github.com/MediaSFU/mediasfu-live-auction) | Host and bidder views, timed lots, live media |
| A watch party or broadcast with conversation | [Watch Together](https://github.com/MediaSFU/mediasfu-watch-together) | Program video versus participant cameras, WHIP input, HLS audience |
| Voice, vision, or chat agents | [Agents](https://github.com/MediaSFU/Agents) | Headless room UI, agent playback, voice and chat starter screens |
| Browser calling and SIP/PSTN workflows | [VOIP](https://github.com/MediaSFU/VOIP) | Dialing, call state, telephony controls, backend integration |
| Social audio/video spaces | [SpacesTek Final](https://github.com/MediaSFU/SpacesTekFinal) / [Advanced](https://github.com/MediaSFU/SpacesTekAdvanced) | Secure room proxies; headless layouts, roles, admission, and moderation |
| Embeddable widgets | [MediaSFU widgets](https://github.com/MediaSFU/mediasfu-widgets) | Six web components, React composition, customizable controls |
| Recording your own room layout | [Custom UI Recording](https://github.com/MediaSFU/mediasfu-custom-ui-recording) | App-defined recording scenes and recording controls |
| A small SDK integration baseline | [QuickStart Apps](https://github.com/MediaSFU/MediaSFU-QuickStart-Apps) | Framework-specific setup and room examples |

For a classroom, [try the Interactive Classroom showcase](https://mediasfu.com/showcases/interactive-classroom).
The canonical docs cover [React virtual backgrounds](https://mediasfu.com/docs/usage/virtual-backgrounds/),
[Save-before-Start breakouts](https://mediasfu.com/docs/usage/breakout-rooms/),
[server-side room audio denoising](https://mediasfu.com/docs/usage/server-audio-denoising/),
and [remote audio playback and recovery](https://mediasfu.com/docs/usage/media-lifecycle/).
Keep your authentication, room authorization, and reusable credentials on your
backend when adapting any starter.

## Start Here

```bash
npm install mediasfu-reactjs
```

```tsx
import { MediasfuRoom } from "mediasfu-reactjs";
import "mediasfu-reactjs/room.css";

export default function App() {
  return (
    <MediasfuRoom credentials={{ apiUserName: "your-api-username", apiKey: "your-api-key" }} />
  );
}
```

That is a complete room: the Create / Join form, video, chat, screen sharing and leave.

**In your app, the key stays on your server.** Give the address of your two routes in place of `credentials`. With a
name, the person goes straight in:

```tsx
<MediasfuRoom
  preset="call"              // call, meeting, webinar, broadcast or audio
  room="p12345678"           // leave it out to create a room
  name="ava"                 // leave it out to show the form
  server="/api/mediasfu"     // your routes, see Backend Requirement
  config={{
    logo: "/logo.svg",
    colors: { accent: "#0f766e", background: "#06121a" },
    hide: ["record", "polls"],
    start: { microphone: true, camera: true },
  }}
  onError={(error) => console.warn(error.message)}
  onEnded={() => navigate("/thank-you")}
/>
```

Everything is optional, and your editor offers every value. `MediasfuRoom` also takes all options of
`ModernMediasfuGeneric`, the room underneath it, such as `uiOverrides`. Rooms you already have keep working as they are.

> **Credentials are for your own computer only.** Anyone who opens the page can read them. Never ship an API key in a
> browser bundle: see [Backend Requirement](#backend-requirement).

In a new Vite app, replace everything in `src/index.css` with `body { margin: 0; }`. The template's own page styles
would push the room to one side.

Prefer the classic interface? `MediasfuGeneric` takes the same options, plus the page that creates or joins a room:

```tsx
import { MediasfuGeneric, PreJoinPage } from "mediasfu-reactjs";

<MediasfuGeneric
  PrejoinPage={PreJoinPage}
  credentials={{ apiUserName: "your-api-username", apiKey: "your-api-key" }}
  connectMediaSFU={true}
/>;
```

Without `PrejoinPage`, the classic rooms open a page that asks for an existing room's token.

## The options you need first

| You want to | `MediasfuRoom` | `ModernMediasfuGeneric` |
| --- | --- | --- |
| Try it on your own computer | `credentials` | `credentials` |
| Keep the key on your server | `server` | `createMediaSFURoom` and `joinMediaSFURoom`, both |
| Skip the form: name and room come from your app | `name` and `room` | [example](#skip-the-join-form) |
| Show your logo, your colors, a light room | `config` | `config` |
| Leave out buttons | `config.hide`, or a `preset` | `config.hide` |
| Start with the microphone or camera on | `config.start` | `config.start` |
| Know why a room did not start | `onError` | `onPreJoinError` |
| Know when the call is over | `onEnded` | `onRoomEnded`, with `reloadOnExit={false}` |
| Know when the microphone has stopped, and restart it | shown by itself, and `onMicrophoneEvent` | `onMicrophoneEvent` |
| Leave the call when your app shows another page | it does so by itself | `leaveOnUnmount` |
| Replace a button, a card or a window | `uiOverrides` | `uiOverrides` |
| Use your own MediaSFU Open server | `localLink` | `localLink` |
| Put the room into a part of your page | `containerWidthFraction`, `containerHeightFraction` | the same |
| Build every screen yourself | [`useMediasfuRoom()`](#your-own-screens) | `useMediasfuHeadless()` |

Every option is explained in your editor when you point at it. A misspelt one is named in the browser console.

### Your own screens

The people, their video, the controls and the error in one hook. `engine` is the connection and everybody's sound; put it
anywhere, it shows nothing:

```tsx
import { useMediasfuRoom } from "mediasfu-reactjs";

export function Call() {
  const room = useMediasfuRoom({ room: "p12345678", name: "ava", server: "/api/mediasfu" });
  return (
    <>
      {room.engine}
      {room.people.map((person) => <Tile key={person.name} person={person} />)}
      <button onClick={room.controls.toggleMic}>{room.micOn ? "Mute" : "Unmute"}</button>
      {room.error && <p>{room.error.message}</p>}
    </>
  );
}
```

`Tile` is yours: `person.video` is a stream for a `<video>`, or `null` while the camera is off.

### Skip the join form

`<MediasfuRoom room={roomName} name={userName} server="/api/mediasfu" />` does it. With `ModernMediasfuGeneric`:

```tsx
import {
  ModernMediasfuGeneric,
  ModernMediasfuGenericHead,
  useMediasfuHeadless,
} from "mediasfu-reactjs";
import { createRoom, joinRoom } from "./room-gateway"; // your two functions, see Backend Requirement

export function Call({ roomName, userName }: { roomName: string; userName: string }) {
  const room = useMediasfuHeadless();
  return (
    <>
      <ModernMediasfuGeneric
        createMediaSFURoom={createRoom}
        joinMediaSFURoom={joinRoom}
        returnUI={false}
        renderUIExternally
        noUIPreJoinOptions={{ action: "join", meetingID: roomName, userName }}
        onPreJoinError={(error) => alert(error.message)}
        sourceParameters={room.sourceParameters}
        updateSourceParameters={room.updateSourceParameters}
        onMediaChanged={room.onMediaChanged}
      />
      <ModernMediasfuGenericHead parameters={room} />
    </>
  );
}
```

To create the room instead, pass
`{ action: "create", userName, duration: 60, capacity: 10, supportSIP: false, eventType: "conference" }`. A `userName` has 2 to 10 letters
or digits and starts with a letter.

### Hide a button

```tsx
<MediasfuRoom server="/api/mediasfu" config={{ hide: ["screenShare", "record"] }} />
```

The parts are `microphone`, `camera`, `screenShare`, `leave`, `people`, `chat`, `menu`, `record`, `polls`, `whiteboard`,
`breakoutRooms`, `translation`, `signAssist`, `invite`, `devices`, `display`, `theme`, `eventSettings`, `requests`,
`waiting`, `coHost`, `permissions` and `panelists`. Hiding a button does not take the right away: set that when your
server creates the room, or as the host.

### Know when the room ended

```tsx
<ModernMediasfuGeneric
  reloadOnExit={false}
  onRoomEnded={() => navigate("/thank-you")}
/>
```

`onRoomEnded` runs once when this person is out of the room: they left, were removed, or the room ended. By default the
page reloads after a call. `reloadOnExit={false}` keeps your app where it is. `navigate` stands for your router.

### Render the standard UI from the same headless room

Use `ModernMediasfuGenericHead` when you want one headless room engine but also
want to place MediaSFU's complete modern interface inside your own layout. The
Head component owns no room state or socket; it reads the current publication
from the engine and renders the same component tree as
`ModernMediasfuGeneric`.

```tsx
import {
  ModernMediasfuGeneric,
  ModernMediasfuGenericHead,
  useMediasfuHeadless,
} from "mediasfu-reactjs";

function RoomLayout({ connectionOptions }) {
  const room = useMediasfuHeadless();

  return (
    <>
      <ModernMediasfuGeneric
        {...connectionOptions}
        returnUI={false}
        renderUIExternally
        sourceParameters={room.sourceParameters}
        updateSourceParameters={room.updateSourceParameters}
        onMediaChanged={room.onMediaChanged}
      />
      <ModernMediasfuGenericHead parameters={room} />
    </>
  );
}
```

This is useful for progressive customization: start with the complete UI,
replace individual panels or controls with your own components, and keep all
remaining modals, sidebars, media surfaces, and lifecycle behavior attached to
the same room engine. See [HEADLESS_GUIDE.md](./HEADLESS_GUIDE.md) for the full
contract and modal-visibility guidance.

## Backend Requirement

This SDK needs a MediaSFU-compatible backend for room lifecycle, signaling, and media routing.

| Option | Use it when | What to pass |
|---|---|---|
| MediaSFU Cloud | You want managed infrastructure | `server`, the address of your two routes (`MediasfuRoom`), or your own `createMediaSFURoom` and `joinMediaSFURoom` |
| MediaSFU Open / CE | You want to self-host | `localLink="http://your-server:3000"` and your own server config |

`server="/api/mediasfu"` sends `POST /api/mediasfu/create-room` and `POST /api/mediasfu/join-room` with the room request as
JSON. Your routes add your key, pass the request to MediaSFU, and answer `{ success: true, data }` with MediaSFU's answer in
`data`, or `{ success: false, error }`. A create carries an `Idempotency-Key`; pass it on to MediaSFU, and every press gets a room of its own, never two. The [guide](https://mediasfu.com/docs/usage/secure-backend-proxy/) has the complete
server to copy. What people may do in the room, and sign language, are decided there too: they are fields of the create
request. Send your own sign-in along with `server={{ url: "/api/mediasfu", headers: () => ({ Authorization: token }) }}`.

Cloud room helpers target `https://mediasfu.com/v1/rooms/`. Put the real API
credentials behind a secure proxy for production. MediaSFU Open is the media
server that **you run and operate locally or in your infrastructure**; point
`localLink` at that server.

Get Cloud API access at [mediasfu.com](https://mediasfu.com/), explore GET/POST
requests in the [API Sandbox](https://mediasfu.com/sandbox), and follow the
[secure backend proxy guide](https://mediasfu.com/docs/usage/secure-backend-proxy/).

## Common questions

### Is MediaSFU ReactJS only a component library?

No. The package includes prebuilt React room UI and the browser-side WebRTC/session runtime. A MediaSFU-compatible backend still handles signaling, room lifecycle, and SFU media routing.

### Can I use MediaSFU with my own React design system?

Yes. Start by replacing individual surfaces through `uiOverrides` and custom cards. Use `returnUI={false}` when your application should own the entire visual shell.

### Can I self-host the backend?

Yes. Point `localLink` at a MediaSFU Open deployment. The same React components can also connect to managed MediaSFU Cloud rooms.

### Does the SDK support more than basic video calls?

Yes. The room runtime includes meeting, webinar, broadcast, and chat experiences with screen sharing and annotation, recording, whiteboards, polls, breakout rooms, live captions, translation, and extensible AI-agent workflows.

## Troubleshooting

| What you see | Likely cause | What to do |
|---|---|---|
| "Unable to connect. Check your credentials and try again." | The room service rejected the credentials, or your create/join backend returned an error. | Check the API username and key on your server, and make sure your create/join adapters pass the room service's response through. For MediaSFU Open, confirm that `localLink` points to a server the browser can reach. |
| My own screen stays empty and nothing happens | The room could not start, and without our form nobody is told. | Pass `onPreJoinError`, or read the browser console. `returnUI={false}` also needs `noUIPreJoinOptions`. |
| A form asks for an event token | A classic room (`MediasfuGeneric`, `MediasfuConference` and so on) without `PrejoinPage`. | Pass `PrejoinPage={PreJoinPage}`, or use `ModernMediasfuGeneric`. |
| The camera or microphone never starts | The page is not a secure context, or the browser permission was denied. | Serve the app over HTTPS (or `localhost` during development) and allow camera and microphone access for the site. |
| "You must turn on your video before you can start recording" | The recording is set to capture video while your camera is off. | Turn the camera on first, or switch the recording to audio only. The same applies to audio recordings and the microphone. |
| "You can only re-configure recording after pausing it" | Recording settings are locked while a recording is running. | Pause the recording, change the settings, then resume. |
| "You cannot turn off your camera while recording video…" | Turning the camera off would interrupt the recording. | Pause or stop the recording first. |
| A message ending in "Access denied by host." | The host has restricted that action for participants. | Ask the host to change the participant's permissions. |
| "Screen share is not allowed when whiteboard is active" | Screen sharing and the whiteboard cannot run at the same time. | Close the whiteboard, then start screen sharing. |
| "The room did not accept these credentials…" | The media server refused the room credentials (`connection-rejected`, reason `invalid-credentials`). A second join with the same name issues a new secret, so an older one stops working. | Join again through your backend to get fresh credentials. The SDK does not retry this automatically. |
| "…has no meeting minutes left" | The room's account has no meeting minutes available (`meeting-minutes-unavailable`). | Top up the account in the MediaSFU dashboard. |
| "Could not reach the media server…" or "You appear to be offline…" | The connection never opened: no network, DNS, firewall or proxy. | Check the device's connection and that WebSocket traffic to `*.mediasfu.com` is allowed. The error's `phase`, `elapsedMs` and `online` fields (see `MediaSocketConnectError`) tell these cases apart. |
| Screen sharing has no sound | The browser can't capture display audio (Firefox, Safari, mobile), "Screen only" was chosen, or the browser's own "Share audio" box was unticked. | Use a Chromium desktop browser, choose **Screen + audio**, and share a tab with its audio option ticked. |

## Integration Paths

- Keep the bundled room UI for the fastest route to production.
- Use `ModernMediasfuGeneric` when you want the premium themed shell as your default entry point.
- Replace targeted surfaces with `uiOverrides`, custom cards, and custom shells.
- Use `customComponent` or `returnUI={false}` when your app should own the entire shell.

### Embed a room without viewport overflow

Pass the fraction of the browser viewport occupied by the host container. Both
values default to `1`, so existing full-page rooms are unchanged.

```tsx
<div style={{ width: 1294, height: 760 }}>
  <ModernMediasfuGeneric
    containerWidthFraction={1294 / window.innerWidth}
    containerHeightFraction={760 / window.innerHeight}
  />
</div>
```

When either fraction is below `1`, the SDK root fills that parent with `100%`
dimensions. The same boundary is forwarded to `MainContainer`, `MainAspect`,
`MainScreen`, and UI overrides, including after resize.

## Package Links

- Docs portal: [https://mediasfu.com/documentation](https://mediasfu.com/documentation)
- User guide: [https://mediasfu.com/user-guide](https://mediasfu.com/user-guide)
- Storybook: [https://mediasfu.com/storybook](https://mediasfu.com/storybook)
- Detailed guide: [README_DETAILED.md](README_DETAILED.md)
- Changelog: [CHANGELOG.md](CHANGELOG.md)

---

## 🚀 Quick Start

Three steps. Under 5 minutes. First video call live.

**1. Install**

```bash
npm install mediasfu-reactjs
```

**2. Import & Render**

```tsx
import { ModernMediasfuGeneric } from 'mediasfu-reactjs';

function App() {
  return (
    <ModernMediasfuGeneric
      credentials={{ apiUserName: "yourUsername", apiKey: "yourAPIKey" }}
    />
  );
}
```

> Use browser-side credentials only for a private local prototype. Before you
> share or deploy the app, move them behind your backend as described in
> [Backend Requirement](#backend-requirement).

**3. Run**

```bash
npm run dev
```

That's it. You have a fully-featured video conferencing room with screen sharing, chat, recording, and more.

> ℹ️ Critical component styles are automatically injected at runtime. For additional styling options, see [Optional CSS Import](#optional-css-import).

> **Want to try without a server?** Use demo mode:
> ```tsx
> <ModernMediasfuGeneric
>   useLocalUIMode={true}
>   useSeed={true}
>   seedData={{ member: "DemoUser", eventType: "conference" }}
> />
> ```

---

## 📦 Installation

```bash
# npm
npm install mediasfu-reactjs

# yarn
yarn add mediasfu-reactjs

# pnpm
pnpm add mediasfu-reactjs
```

### Peer Dependencies

npm 7 and newer installs these by itself:

```json
{
  "react": "^18.2.0 || ^19.0.0",
  "react-dom": "^18.2.0 || ^19.0.0",
  "@fortawesome/fontawesome-svg-core": "^6.0.0 || ^7.0.0",
  "@fortawesome/free-brands-svg-icons": "^6.0.0 || ^7.0.0",
  "@fortawesome/free-solid-svg-icons": "^6.0.0 || ^7.0.0",
  "@fortawesome/react-fontawesome": "^0.2.0",
  "bootstrap": "^5.0.0",
  "mediasoup-client": "^3.20.0",
  "socket.io-client": "^4.0.0",
  "universal-cookie": "^7.0.0"
}
```

### Virtual backgrounds

Blur and image backgrounds need no extra install: the package they use comes with the SDK and loads only when someone
uses a background.

### Styles

```tsx
import 'mediasfu-reactjs/room.css';
```

These styles count inside the room only, so your page keeps its own buttons, links and headings (7 KB compressed).
`mediasfu-reactjs/dist/main.css` is the older, complete file with all of Bootstrap. It still works; take one of the two.

### Less to download

Your build tool takes only what you use: the windows of the ready room load when someone opens them, your own screens need
no code of ours for screens, and a single function costs 3 KB. If you like it explicit, import from
`mediasfu-reactjs/headless` or `mediasfu-reactjs/methods`.

---

## 📚 Component Storybook

This package includes the React Storybook used to preview MediaSFU components, seeded room shells, and customization surfaces. It complements the main docs portal and gives teams a fast way to inspect UI behavior before wiring a live backend.

Run it from the `MediaSFUReactJS` package directory:

```bash
npm run storybook
```

Build the static Storybook output for deployment:

```bash
npm run build-storybook
```

After building, you can preview the deployment output from `storybook-static` with any static file server:

```bash
python3 -m http.server 6006 -d storybook-static
```

Story coverage is split between generated baseline stories for runtime-light components and curated stories for richer meeting surfaces. Generated baseline stories refresh automatically before both Storybook commands run. To refresh them directly:

```bash
npm run generate-storybook-stories
```

Story organization:

- `src/stories/Guides` covers onboarding, build-style choices, and override guidance.
- `src/stories/MediaSFUComponents` houses the curated `ModernMediasfuGeneric` room-shell preview.
- `src/stories/DisplayComponents`, `src/stories/InternalComponents`, and `src/stories/WhiteboardComponents` cover stateful visual surfaces that benefit from hand-tuned fixtures.
- `src/stories/generated` contains safely stubbed baseline stories for runtime-light modern components.

Curated stories cover flagship meeting shells, video and audio cards, control surfaces, pagination, whiteboard flows, and other stateful experiences that are better represented with explicit fixtures than auto-generated examples.

If you want the public docs site to expose Storybook in navigation, deploy the generated `storybook-static` output separately and point the docs portal at it with `MEDIASFU_STORYBOOK_URL`.

---

## 🏛️ Prebuilt Event Rooms

Choose the room type that fits your use case — or use `MediasfuGeneric` for maximum flexibility:

| Component | Use Case | Description |
|-----------|----------|-------------|
| `MediasfuGeneric` | **Universal** | Supports all event types dynamically |
| `ModernMediasfuGeneric` | **Universal (Premium)** | Theme-aware, glassmorphism UI |
| `MediasfuConference` | **Meetings** | Multi-party video conferencing |
| `MediasfuWebinar` | **Webinars** | Presenters + audience model |
| `MediasfuBroadcast` | **Broadcasting** | One-to-many live streaming |
| `MediasfuChat` | **Chat Rooms** | Text-based with optional media |

All prebuilt components share the same props interface:

```tsx
interface MediasfuProps {
  // Authentication
  credentials?: { apiUserName: string; apiKey: string };
  
  // Connection
  localLink?: string;           // Self-hosted server URL
  connectMediaSFU?: boolean;    // Toggle auto-connection
  
  // Customization
  PrejoinPage?: (options) => ReactNode;
  customVideoCard?: CustomVideoCardType;
  customAudioCard?: CustomAudioCardType;
  customMiniCard?: CustomMiniCardType;
  uiOverrides?: MediasfuUICustomOverrides;
  
  // Advanced
  returnUI?: boolean;           // Set false for headless mode
  useLocalUIMode?: boolean;     // Demo/local mode
  seedData?: SeedData;          // Pre-populate for demos
}
```

---

## 💡 Usage Examples

### Basic Conference Room

```tsx
import { MediasfuConference } from 'mediasfu-reactjs';

function ConferenceApp() {
  return (
    <MediasfuConference
      credentials={{
        apiUserName: "yourUsername",
        apiKey: "yourAPIKey"
      }}
    />
  );
}
```

### Webinar with Custom Branding

```tsx
import { MediasfuWebinar, PreJoinPage } from 'mediasfu-reactjs';

function WebinarApp() {
  return (
    <MediasfuWebinar
      credentials={{ apiUserName: "user", apiKey: "key" }}
      PrejoinPage={(options) => (
        <PreJoinPage
          {...options}
          imgSrc="/your-logo.png"
        />
      )}
      containerStyle={{
        background: "linear-gradient(135deg, #1a1a2e, #16213e)"
      }}
    />
  );
}
```

### Demo/Preview Mode (No Server)

```tsx
import { 
  MediasfuGeneric, 
  generateRandomParticipants,
  generateRandomMessages 
} from 'mediasfu-reactjs';

function DemoApp() {
  return (
    <MediasfuGeneric
      useLocalUIMode={true}
      useSeed={true}
      seedData={{
        member: "DemoUser",
        participants: generateRandomParticipants({ count: 5 }),
        messages: generateRandomMessages({ count: 10 }),
        eventType: "conference"
      }}
    />
  );
}
```

### Custom Video Cards

```tsx
import { MediasfuGeneric, VideoCard, CustomVideoCardType } from 'mediasfu-reactjs';

const customVideoCard: CustomVideoCardType = (props) => (
  <VideoCard
    {...props}
    customStyle={{
      border: "3px solid #4c1d95",
      borderRadius: 20,
      boxShadow: "0 10px 40px rgba(76, 29, 149, 0.4)"
    }}
  />
);

function App() {
  return (
    <MediasfuGeneric
      credentials={{ apiUserName: "user", apiKey: "key" }}
      customVideoCard={customVideoCard}
    />
  );
}
```

### Headless Mode (Custom UI)

```tsx
import { ModernMediasfuGeneric, useMediasfuHeadless } from 'mediasfu-reactjs';

function CustomApp() {
  const room = useMediasfuHeadless();
  
  return (
    <>
      <ModernMediasfuGeneric
        createMediaSFURoom={createRoomViaBackend}
        joinMediaSFURoom={joinRoomViaBackend}
        returnUI={false}
        noUIPreJoinOptions={{
          action: 'create',
          capacity: 10,
          supportSIP: false,
          duration: 30,
          eventType: 'conference',
          userName: 'Host',
        }}
        sourceParameters={room.sourceParameters}
        updateSourceParameters={room.updateSourceParameters}
        onMediaChanged={room.onMediaChanged}
      />
      
      <MyRoomUI room={room} />
    </>
  );
}
```

`createRoomViaBackend` and `joinRoomViaBackend` ask your server, which holds the key. With both, no `credentials` are
needed here. There is no form that could show a problem, so pass `onPreJoinError={(error) => ...}` and show
`error.message` in your own screen. Without it, the reason is in the browser console.

### UI Overrides

```tsx
import { 
  MediasfuGeneric, 
  MainContainerComponent,
  MediasfuUICustomOverrides 
} from 'mediasfu-reactjs';

const overrides: MediasfuUICustomOverrides = {
  // Override component rendering
  mainContainer: {
    render: (props) => (
      <div style={{ border: "4px dashed purple", padding: 16 }}>
        <MainContainerComponent {...props} />
      </div>
    )
  },
  
  // Wrap function behavior
  consumerResume: {
    wrap: (originalFn) => async (params) => {
      console.log("Consumer resuming:", params);
      return await originalFn(params);
    }
  }
};

function App() {
  return (
    <MediasfuGeneric
      credentials={{ apiUserName: "user", apiKey: "key" }}
      uiOverrides={overrides}
    />
  );
}
```

---

## 🧩 Key Components

### Display Components

| Component | Purpose |
|-----------|---------|
| `MainContainerComponent` | Root container for meeting UI |
| `MainGridComponent` | Grid layout for video tiles |
| `FlexibleGrid` | Dynamic responsive grid |
| `VideoCard` | Individual video participant |
| `AudioCard` | Audio-only participant with waveform |
| `MiniCard` | Thumbnail participant card |
| `Pagination` | Navigate participant pages |

### Modal Components

| Component | Purpose |
|-----------|---------|
| `LoadingModal` | Loading overlay |
| `AlertComponent` | Toast notifications |
| `ParticipantsModal` | Participant list/management |
| `MessagesModal` | Chat interface |
| `RecordingModal` | Recording controls |
| `PollModal` | Create/vote on polls |
| `BackgroundModal` | Virtual backgrounds |
| `BreakoutRoomsModal` | Breakout room management |
| `ConfigureWhiteboardModal` | Whiteboard settings |
| `MediaSettingsModal` | Audio/video device selection |

### Control Methods

```tsx
import { 
  clickVideo,      // Toggle video
  clickAudio,      // Toggle audio
  clickScreenShare, // Toggle screen share
  startRecording,   // Start recording
  stopRecording,    // Stop recording
  launchPoll,       // Open poll modal
  launchMessages,   // Open chat modal
} from 'mediasfu-reactjs';
```

### Socket Events

```tsx
import { 
  connectSocket,
  disconnectSocket,
  joinRoomClient,
  // Event handlers
  personJoined,
  meetingEnded,
  receiveMessage,
} from 'mediasfu-reactjs';
```

---

## 🎨 Customization

### Colors and logo

`config={{ logo, colors: { accent, background }, theme: "light" }}` sets your logo, mixes the room's palette from your two
colors, and picks the look people start with. They count for every room on the page. To change how a single part looks, replace that part with `uiOverrides`, or draw people with `customVideoCard`,
`customAudioCard` and `customMiniCard`.

### Custom Cards

```tsx
// Custom video card with overlay
const customVideoCard: CustomVideoCardType = (props) => (
  <div style={{ position: 'relative' }}>
    <VideoCard {...props} />
    <div className="custom-overlay">
      <span>{props.name}</span>
      <button onClick={() => props.onMute?.()}>Mute</button>
    </div>
  </div>
);
```

### Complete UI Override

```tsx
const overrides: MediasfuUICustomOverrides = {
  // Layout components
  mainContainer: { render: CustomMainContainer },
  mainGrid: { render: CustomGrid },
  
  // Modal components
  menuModal: { component: CustomMenuModal },
  participantsModal: { component: CustomParticipantsModal },
  messagesModal: { component: CustomMessagesModal },
  
  // Functions
  consumerResume: { wrap: loggingWrapper },
  addVideosGrid: { implementation: customGridLogic },
};
```

---

## 📚 API Reference

### Types

```tsx
import type {
  // Core types
  Participant,
  Stream,
  Message,
  CoHostResponsibility,
  Poll,
  
  // Event types
  EventType,              // 'conference' | 'webinar' | 'chat' | 'broadcast'
  CreateMediaSFURoomOptions,
  JoinMediaSFURoomOptions,
  ResponseJoinRoom,
  
  // UI types
  MediasfuUICustomOverrides,
  CustomVideoCardType,
  CustomAudioCardType,
  CustomMiniCardType,
  
  // Socket types
  ConnectSocketType,
  ConnectLocalSocketType,
} from 'mediasfu-reactjs';
```

### Utilities

For optional server-side room audio denoising, pass `backendAudioDenoise: { enabled: true }` in a create-room payload (or `{ enabled: false }` to opt out). The only supported profile is `arnndn`; omit the field to use the account's room preset. MediaSFU's backend validates availability and entitlement. The SDK forwards this room policy; it does not denoise audio locally.

```tsx
import {
  // Room management
  joinRoomOnMediaSFU,
  createRoomOnMediaSFU,
  checkLimitsAndMakeRequest,
  
  // Demo utilities
  generateRandomParticipants,
  generateRandomMessages,
  generateRandomPolls,
  
  // State
  initialValuesState,
  
  // Helpers
  formatNumber,
  sleep,
  checkPermission,
} from 'mediasfu-reactjs';
```

---

## 🏠 Self-Hosting / Community Edition

For self-hosted MediaSFU servers:

```tsx
<MediasfuGeneric
  localLink="https://your-mediasfu-server.com"
  connectMediaSFU={false}  // Don't connect to cloud
/>
```

### Hybrid Mode (Local + Cloud)

```tsx
<MediasfuGeneric
  localLink="https://your-server.com"
  connectMediaSFU={true}   // Also connect to MediaSFU cloud
  credentials={{ apiUserName: "user", apiKey: "key" }}
/>
```

---

## 📖 Detailed Documentation

For comprehensive documentation including:

- Advanced customization patterns
- Full API reference
- All component props
- Socket event handling
- Recording configuration
- Breakout rooms
- Whiteboard integration
- And much more...

**📄 See [README_DETAILED.md](./README_DETAILED.md)**

---

## 🎨 Modern UI Components

`ModernMediasfuGeneric` is the most advanced, themed variant featuring:

- **Premium glass-morphism design** with backdrop blur effects
- **Smooth animations** and micro-interactions
- **Dark/Light theme** support built-in
- **Accessibility-first** components
- **Responsive layouts** for all screen sizes

```tsx
import { ModernMediasfuGeneric } from 'mediasfu-reactjs';

function App() {
  return (
    <ModernMediasfuGeneric
      credentials={{ apiUserName: "user", apiKey: "key" }}
      containerStyle={{
        background: "linear-gradient(135deg, #0f172a, #1e3a8a)",
        minHeight: "100vh"
      }}
    />
  );
}
```

### Modern Components Available

| Modern Component | Classic Equivalent | Features |
|-----------------|-------------------|----------|
| `ModernVideoCard` | `VideoCard` | Glass effect, animated borders |
| `ModernAudioCard` | `AudioCard` | Gradient waveforms, glow effects |
| `ModernMiniCard` | `MiniCard` | Sleek thumbnails with status |
| `ModernMenuModal` | `MenuModal` | Slide animations, blur backdrop |
| `ModernMessagesModal` | `MessagesModal` | Chat bubbles, typing indicators |
| `ModernRecordingModal` | `RecordingModal` | Status animations, progress rings |
| `ModernParticipantsModal` | `ParticipantsModal` | Search, filters, role badges |
| `ModernBackgroundModal` | `BackgroundModal` | Image gallery, blur previews |
| `ModernPollModal` | `PollModal` | Real-time voting, animations |
| `ModernBreakoutRoomsModal` | `BreakoutRoomsModal` | Drag-and-drop, room previews |
| `ModernPanelistsModal` | `PanelistsModal` | Panelist management for webinars |
| `ModernPermissionsModal` | `PermissionsModal` | Per-participant permission control |
| `TranslationSettingsModal` | — | Real-time translation configuration |

---

## 🌐 Advanced Features

### Panelists Mode (Webinars)

In webinar mode, designate specific participants as **panelists** who can speak, while others remain audience members.

```tsx
// Panelists are managed via sourceParameters
const { panelists, updatePanelists } = sourceParameters;

// Listen for panelist changes
// Events: panelistsUpdated, addedAsPanelist, removedFromPanelists, panelistFocusChanged
```

### Individual Permissions

Control each participant's capabilities individually:

The room's own permissions window opens from the menu. The levels are:

```tsx
// "0" - Standard participant
// "1" - Elevated (co-host level)
// "2" - Host (full control)

// Configure per-participant capabilities:
// - Video on/off
// - Audio on/off
// - Screen sharing
// - Chat access
```

### Screen-share audio

When someone shares a tab or screen in a Chromium desktop browser (Chrome, Edge, Opera, Brave), MediaSFU asks
**Share audio too?** with **Screen + audio** and **Screen only**. The audio is published as its own track: everyone
hears it, listeners see a "*name* · Screen audio" card they can mute for themselves, and the sharer is never shown as
speaking because of it. It pauses and stops with the screen share, and recordings include it. Firefox, Safari and
mobile browsers share video only, and older media servers keep video-only screen sharing.

No setup is needed. To change the behaviour, use the room's `sourceParameters`:

```tsx
sourceParameters.updateScreenAudioMode('always'); // 'ask' (default) | 'always' | 'never'
sourceParameters.updateScreenAudioEnabled(false);  // never request screen audio

import { toggleScreenAudio, setScreenAudioVolume } from 'mediasfu-reactjs';
toggleScreenAudio({ parameters: sourceParameters }); // sharer: mute/unmute screen audio, keep sharing
setScreenAudioVolume(0.5);                           // listener: screen-audio volume, 0..1
```

### Connection errors

`connectSocket` rejects with a `MediaSocketConnectError` that says where the connection stopped (`phase`:
`before-open`, `after-open`, `rejected` or `timeout`), how long it took (`elapsedMs`), the browser's `online` state and,
when the media server refused it, the `reason` and `stage`. The prebuilt join pages already show a clear message;
in your own UI use `describeMediaSocketError(error)`, and don't retry when `error.retryable` is `false`.

### Rejoining after a reload, and a second tab

A reload or a brief network drop rejoins as the same participant: same name, same role, and the host stays host. The
SDK remembers the room credential for each tab and proves it when the user joins again. If the same person opens the
room in another tab or device, the newest connection takes over and the older one shows "You joined from another tab or
device." with a **Use this one** button. To show your own UI, listen for the `mediasfu:session-replaced` window event
and call `preventDefault()`; its `detail` carries `message` and `useThisOne()`.

If your backend registers participants itself (`POST /v1/rooms` with `action: "join"`), keep the `secret` returned for
each room and user, and send it back as `rejoinSecret` when that user joins again. A refusal with
`code: "name-in-use-live"` means the person is still connected elsewhere and no matching credential was sent.

### Real-time Translation 🌍

Enable participants to **speak in their native language** and **listen in any language** with live AI translation.

`ModernMediasfuGeneric` has the translation screen and the subtitles built in. The menu shows **Translation** when the
room was created with `supportTranslation: true`:

```tsx
noUIPreJoinOptions={{
  action: 'create', userName: 'Host', duration: 60, capacity: 10, supportSIP: false, eventType: 'conference',
  supportTranslation: true,
}}

// Translation events available:
// - translation:roomConfig
// - translation:languageSet
// - translation:subscribed
// - translation:transcript
```

Features include:
- **Set your spoken language** — The system knows what language you're speaking
- **Choose listening language** — Hear others translated to your preferred language
- **Real-time transcription** — See live transcripts
- **Multiple language support** — 50+ languages available

---

## 🔧 sourceParameters - The Power API

For a custom UI, use `useMediasfuHeadless()`. It keeps the SDK seed stable,
accepts every publication, exposes pure current state and actions, and wires the
explicit media-change signal. Pass **all three** bridge props to the room:

| Prop | Purpose |
|------|---------|
| `sourceParameters` | Stable seed object from the hook |
| `updateSourceParameters` | Receives every complete parameter publication |
| `onMediaChanged` | Reports coalesced video, audio, screen, and consumer transitions |

The callbacks deliver the room state, methods, and streams needed by a custom
interface. A published parameter bag is a snapshot: do not retain it outside
the hook and do not deep-deduplicate publications.

```tsx
import {
  AudioGrid,
  ModernMediasfuGeneric,
  useMediasfuHeadless,
} from 'mediasfu-reactjs';
import { createRoom, joinRoom } from './roomProxy';

function CustomUI() {
  const room = useMediasfuHeadless();
  const primary = room.screenShare.stream
    ?? room.remoteVideos[0]?.stream
    ?? room.localVideo;

  return (
    <>
      <ModernMediasfuGeneric
        createMediaSFURoom={createRoom}
        joinMediaSFURoom={joinRoom}
        returnUI={false}
        noUIPreJoinOptions={{
          action: 'create',
          capacity: 10,
          supportSIP: false,
          duration: 30,
          eventType: 'conference',
          userName: 'Host',
        }}
        sourceParameters={room.sourceParameters}
        updateSourceParameters={room.updateSourceParameters}
        onMediaChanged={room.onMediaChanged}
      />

      {primary && <MyVideo stream={primary} />}
      <button disabled={!room.ready} onClick={room.controls.toggleMic}>
        {room.micOn ? 'Mute' : 'Unmute'}
      </button>

      {/* Mount every audio component, even when the audio surface is hidden. */}
      <div style={{ position: 'fixed', width: 1, height: 1, opacity: 0 }}>
        <AudioGrid componentsToRender={room.audioComponents} />
      </div>
    </>
  );
}
```

The inert credential object only satisfies the SDK prop shape because **both**
room callbacks have been replaced. `createRoom` and `joinRoom` must call your
backend, where real MediaSFU credentials remain server-side. See the
[secure backend proxy guide](https://mediasfu.com/docs/usage/secure-backend-proxy/).

Use `room.parameters.getCurrentParams()` when you need an unprojected pure read.
Never call `getUpdatedAllParams()` from render, polling, pagination, or a
selector: it republishes the shared parameter bag and can create an update loop.

### Key sourceParameters Properties

#### Media Streams

```tsx
const {
  allVideoStreams,    // All video MediaStream objects
  allAudioStreams,    // All audio MediaStream objects
  localStream,        // Your local camera stream
  localStreamAudio,   // Your local microphone stream
  localStreamScreen,  // Your screen share stream (if active)
  remoteScreenStream, // Remote screen share stream
} = sourceParameters;
```

#### Participant Data

```tsx
const {
  participants,           // Full participant list
  participantsCounter,    // Current count
  filteredParticipants,   // Filtered by search
  waitingRoomList,        // Users in waiting room
  coHost,                 // Current co-host name
  member,                 // Your username
  islevel,                // Your permission level ('0', '1', '2')
  youAreHost,             // Boolean
  youAreCoHost,           // Boolean
} = sourceParameters;
```

#### Room State

```tsx
const {
  roomName,           // Current room name
  eventType,          // 'conference' | 'webinar' | 'broadcast' | 'chat'
  recordStarted,      // Is recording active
  recordPaused,       // Is recording paused
  shareScreenStarted, // Is screen sharing active
  validated,          // Is room validated/connected
  messages,           // Chat messages array
  polls,              // Active polls
} = sourceParameters;
```

### Helper Methods

#### `getParticipantMedia` - Get Individual Streams

```tsx
const { getParticipantMedia } = sourceParameters;

// Get video stream by participant name
const videoStream = await getParticipantMedia({
  name: "Alice",
  kind: "video"
});

// Get audio stream by producer ID
const audioStream = await getParticipantMedia({
  id: "producer-id-123",
  kind: "audio"
});

// Use in a video element
if (videoStream) {
  videoRef.current.srcObject = videoStream;
}
```

#### Media Control Methods

```tsx
const {
  clickVideo,         // Toggle local video
  clickAudio,         // Toggle local audio
  clickScreenShare,   // Toggle screen share
  switchVideoAlt,     // Switch camera device
  switchUserAudio,    // Switch audio input device
} = sourceParameters;

// Toggle video with parameters
await clickVideo({ parameters: sourceParameters });
```

#### Modal Toggles

```tsx
const {
  updateIsMenuModalVisible,
  updateIsRecordingModalVisible,
  updateIsParticipantsModalVisible,
  updateIsMessagesModalVisible,
  updateIsPollModalVisible,
  updateIsBackgroundModalVisible,
  updateIsBreakoutRoomsModalVisible,
  updateIsMediaSettingsModalVisible,
} = sourceParameters;

// Open the chat modal
updateIsMessagesModalVisible(true);
```

---

## 🎵 AudioGrid - Display All Audio Participants

Use `AudioGrid` with audio streams from `sourceParameters`:

```tsx
import { AudioGrid, AudioCard } from 'mediasfu-reactjs';

function AudioParticipantsView({ sourceParameters }) {
  const { allAudioStreams, participants } = sourceParameters;

  // Build audio components from streams
  const audioComponents = allAudioStreams.map((streamObj, index) => {
    const participant = participants.find(p => p.audioID === streamObj.producerId);
    
    return (
      <AudioCard
        key={streamObj.producerId || index}
        name={participant?.name || 'Unknown'}
        audioStream={streamObj.stream}
        showWaveform={true}
        barColor="#22c55e"
        customStyle={{
          background: "rgba(34, 197, 94, 0.1)",
          borderRadius: 16,
          padding: 12
        }}
      />
    );
  });

  return (
    <AudioGrid
      componentsToRender={audioComponents}
      containerProps={{
        style: {
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
          gap: 16,
          padding: 20
        }
      }}
    />
  );
}
```

---

## 🎬 Using Modals Standalone

Keep the room engine mounted with `returnUI={false}`, then place its exported
components inside your layout. Accept every `updateSourceParameters`
publication and pass the latest room parameters back to the component.

The room owns visibility as well as media state. Use its matching updater to
open and close a modal; do not create a second `useState` visibility flag.
This is especially important for virtual-background restoration and recording
confirmation. A visible settings panel does not mean media has been published
or recording has started.

### Virtual Background Modal

`sourceParameters` below is the latest published room bag, not the initial seed.

```tsx
import type { ComponentProps } from 'react';
import { getCurrentParams, ModernBackgroundModal } from 'mediasfu-reactjs';

type BackgroundRoom = ComponentProps<typeof ModernBackgroundModal>['parameters'];

function BackgroundSelector({ sourceParameters }: { sourceParameters: BackgroundRoom }) {
  const room = getCurrentParams({ parameters: sourceParameters });
  return (
    <>
      <button onClick={() => room.updateIsBackgroundModalVisible(true)}>
        Change background
      </button>
      <ModernBackgroundModal
        isVisible={room.isBackgroundModalVisible === true}
        onClose={() => room.updateIsBackgroundModalVisible(false)}
        parameters={room as BackgroundRoom}
        renderMode="inline"
        contentProps={{ className: 'my-background-panel' }}
      />
    </>
  );
}
```

Keep `ModernBackgroundModal` mounted for the lifetime of the room; let
`isVisible` control its lifecycle. Choose `renderMode="modal"` for an overlay
or `"inline"` for a panel. Its title, content, preview and button props let you
restyle the UI without replacing camera processing. Display local media through
the headless media resolver so the preview follows the published processed track.
The built-in **Blur** tile applies person-aware background blur through the same
preview, save, publishing, restoration, and camera-off lifecycle as image
backgrounds. Set the modal's optional `blurPixels` prop to tune its strength.
Fully custom UIs can call `applyBackgroundBlur({ parameters,
blurPixels: 16, publish: true })` and clear it with `clearVirtualBackground`.
Image and blur backgrounds target up to 5 processed frames per second when the
browser tab is hidden (a 200 ms delay after each completed frame). This is
best-effort: browser power-saving policies can
still throttle camera capture and timers. Set
`keepProcessingWhenHidden={false}` on either background modal, or pass
`keepProcessingWhenHidden: false` to the headless background helper, to use
the browser's normal hidden-tab behavior.

### Recording Modal

```tsx
import type { ComponentProps } from 'react';
import { getCurrentParams, ModernRecordingModal } from 'mediasfu-reactjs';

type RecordingRoom = ComponentProps<typeof ModernRecordingModal>['parameters'];

function RecordingSettings({ sourceParameters }: { sourceParameters: RecordingRoom }) {
  const room = getCurrentParams({ parameters: sourceParameters });
  return (
    <>
      <button onClick={() => room.updateIsRecordingModalVisible(true)}>
        Recording settings
      </button>
      <ModernRecordingModal
        isRecordingModalVisible={room.isRecordingModalVisible === true}
        onClose={() => room.updateIsRecordingModalVisible(false)}
        confirmRecording={room.confirmRecording}
        startRecording={room.startRecording}
        parameters={room as RecordingRoom}
      />
    </>
  );
}
```

The component retains the SDK's confirmation and start workflow. Opening it
does not bypass recording permissions or start recording automatically.

### Device settings and other components

Match the exact props used by the room engine; modal prop names are not uniform:

| Component | Visibility prop | Close callback |
| --- | --- | --- |
| `ModernBackgroundModal` | `isVisible` | `onClose` → `updateIsBackgroundModalVisible(false)` |
| `ModernRecordingModal` | `isRecordingModalVisible` | `onClose` → `updateIsRecordingModalVisible(false)` |
| `ModernMediaSettingsModal` | `isMediaSettingsModalVisible` | `onMediaSettingsClose` → `updateIsMediaSettingsModalVisible(false)` |

Each component receives the same current room parameters. Do not route a
headless action into an invisible built-in sidebar. If you build your own
sidebar, the exported `SidebarPanel` supplies the shell; you supply its content
and navigation. Keep the underlying modal visibility connected to the room.

See the [headless guide](HEADLESS_GUIDE.md) for parameter publication and media rendering.

---

## 🏗️ Building Your Own UI

For a complete application, choose a [GitHub starter](#choose-a-starter-project)
first. The following custom-room component shows the essential wiring: one
mounted engine, live parameter publications, resolved video, one remote-audio
playback path, and a background modal controlled by the room.

Pass stable `noUIPreJoinOptions` and authenticated backend adapters as props.
The adapter types are the SDK's own contracts; see the
[backend proxy guide](https://mediasfu.com/docs/usage/secure-backend-proxy/).
Your key stays on your server: the example passes no `credentials`.

<!-- checked-example: custom-meeting -->

```tsx
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  AudioGrid,
  ModernBackgroundModal,
  ModernMediasfuGeneric,
  getCurrentParams,
  useMediasfuHeadless,
} from 'mediasfu-reactjs';

type EngineProps = ComponentProps<typeof ModernMediasfuGeneric>;
type CallProps = Required<Pick<EngineProps,
  'noUIPreJoinOptions' | 'createMediaSFURoom' | 'joinMediaSFURoom'
>> & { onLeft: () => void };
type BackgroundRoom = ComponentProps<typeof ModernBackgroundModal>['parameters'];

function VideoSurface({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [needsPlay, setNeedsPlay] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let disposed = false;
    video.srcObject = stream;
    void video.play().then(
      () => { if (!disposed) setNeedsPlay(false); },
      () => { if (!disposed) setNeedsPlay(true); },
    );
    return () => { disposed = true; video.srcObject = null; };
  }, [stream]);
  return (
    <>
      {/* AudioGrid owns remote sound; never play it again from these videos. */}
      <video ref={ref} autoPlay playsInline muted style={{ width: '100%' }} />
      {needsPlay && <button onClick={() => {
        void ref.current?.play().then(() => setNeedsPlay(false)).catch(() => {});
      }}>Play video</button>}
    </>
  );
}

export function CustomMeetingApp({ onLeft, ...connection }: CallProps) {
  const room = useMediasfuHeadless();
  const [leaving, setLeaving] = useState(false);
  const [notice, setNotice] = useState('');
  const live = getCurrentParams({ parameters: room.parameters });

  const leave = async () => {
    if (leaving) return;
    setLeaving(true);
    const result = await room.controls.leave(false, false);
    if (result.ok) onLeft(); // Parent unmounts this entire room component.
    else { setNotice(result.error); setLeaving(false); }
  };

  return (
    <main>
      {/* Never replace or unmount this engine when the room becomes ready. */}
      <ModernMediasfuGeneric
        {...connection}
        returnUI={false}
        sourceParameters={room.sourceParameters}
        updateSourceParameters={room.updateSourceParameters}
        onMediaChanged={room.onMediaChanged}
      />
      <h1>{live.roomName || 'Connecting to your room'}</h1>
      {!room.ready && <p role="status">{room.readiness.reason}</p>}
      {notice && <p role="status">{notice}</p>}
      {live.alertVisible && <p role="status">{live.alertMessage}</p>}

      {room.screenShare.stream && <VideoSurface stream={room.screenShare.stream} />}
      {room.cameraOn && room.localVideo && <VideoSurface stream={room.localVideo} />}
      {room.remoteVideos.map(({ producerId, stream }) => (
        <VideoSurface key={producerId || stream.id} stream={stream} />
      ))}
      <AudioGrid componentsToRender={room.audioComponents} />

      <button disabled={!room.ready} onClick={room.controls.toggleMic}>
        {room.micOn ? 'Mute' : 'Unmute'}
      </button>
      <button disabled={!room.ready} onClick={room.controls.toggleCamera}>
        {room.cameraOn ? 'Camera off' : 'Camera on'}
      </button>
      <button disabled={!room.ready} onClick={() => live.updateIsBackgroundModalVisible(true)}>
        Background
      </button>
      <button disabled={leaving} onClick={leave}>Leave room</button>

      {/* Mount when parameters are ready; keep mounted while hidden. */}
      {live.getUpdatedAllParams && <ModernBackgroundModal
        isVisible={live.isBackgroundModalVisible === true}
        onClose={() => live.updateIsBackgroundModalVisible(false)}
        parameters={live as BackgroundRoom}
      />}
    </main>
  );
}
```

This is a room UI, not an authentication backend. Mount it after your user has
chosen to create or join; unmount it after leaving. Host **End for everyone**
is a separate action (`room.controls.leave(false, true)`).

- **Hybrid UI:** reuse the [SDK modal components](#-using-modals-standalone)
  with the exact room parameters and visibility updaters; style their containers.
- **Fully custom backgrounds:** use `applyVirtualBackground` and
  `clearVirtualBackground`; render `room.localVideo`, not raw `localStreamVideo`.
  Follow the [background recipe](HEADLESS_GUIDE.md#virtual-backgrounds-headless-and-hybrid).
- **Breakout classrooms:** follow the [assignment, Save/Start, and media-page recipe](HEADLESS_GUIDE.md#breakout-rooms-in-a-custom-classroom).
  Filtering participant cards alone does not change breakout membership or resume media.
- **Visible feedback:** headless mode does not mount the SDK alert UI. Render
  its alert state or supply a custom `showAlert` surface; keep Save and Start reachable.

---

## SDKs across frameworks

MediaSFU is available across web, mobile, and native platforms. The integration model and feature evidence vary by SDK, so use each package's documentation when choosing a target:

| Framework | Package |
|-----------|---------|
| **React** | [mediasfu-reactjs](https://www.npmjs.com/package/mediasfu-reactjs) (you are here) |
| **React Native** | [mediasfu-reactnative](https://www.npmjs.com/package/mediasfu-reactnative) |
| **Expo** | [mediasfu-reactnative-expo](https://www.npmjs.com/package/mediasfu-reactnative-expo) |
| **Flutter** | [mediasfu_sdk](https://pub.dev/packages/mediasfu_sdk) |
| **Angular** | [mediasfu-angular](https://www.npmjs.com/package/mediasfu-angular) |
| **Vue** | [mediasfu-vue](https://www.npmjs.com/package/mediasfu-vue) |
| **Framework-agnostic runtime** | [mediasfu-shared](https://www.npmjs.com/package/mediasfu-shared) |
| **Android (Kotlin)** | MediaSFU Android |

---

## Useful links

- **Website**: [mediasfu.com](https://www.mediasfu.com)
- **Documentation**: [mediasfu.com/reactjs](https://www.mediasfu.com/reactjs/)
- **API Documentation**: [mediasfu.com/developers](https://mediasfu.com/developers)
- **MediaSFU Open**: [github.com/MediaSFU/MediaSFUOpen](https://github.com/MediaSFU/MediaSFUOpen)
- **Sandbox**: [mediasfu.com/sandbox](https://www.mediasfu.com/sandbox)
- **Community Forum**: [mediasfu.com/forums](https://www.mediasfu.com/forums)
- **GitHub**: [github.com/MediaSFU](https://github.com/MediaSFU)

---

## Sign-language assistant (MediaSFU Cloud)

Ask for MediaSFU's sign-language assistant when you create a room. It turns the listed signers' signing into captions
(and into speech with `voice: true`), and its avatar can sign what is spoken. It is paid per started minute from the
account's sign credit, so create these rooms from your server with the account API key.

```ts
import {
  createRoomOnMediaSFU,
  getSignAssistOnMediaSFU,
  stopSignAssistOnMediaSFU,
} from 'mediasfu-reactjs';

const created = await createRoomOnMediaSFU({
  payload: {
    action: 'create',
    userName: 'host01',
    duration: 60,
    capacity: 10,
    supportSIP: false,
    signAssist: { signers: ['host01'], avatar: true, required: false }, // or simply: signAssist: true
  },
  apiUserName,
  apiKey,
});

const data = created.data;
if (data && 'error' in data) {
  console.error(data.code, data.error); // for example 'SIGN_CREDITS_REQUIRED' (HTTP 402)
} else if (data) {
  console.log(data.signAssist?.state); // 'joining' or 'joined'; 'refused' with a reason when required is false
}

// Later: state, minutes and charge so far, and a caption stream for your own player; or stop it early.
const status = await getSignAssistOnMediaSFU({ roomName: 'your-room-name', apiUserName, apiKey });
await stopSignAssistOnMediaSFU({ roomName: 'your-room-name', apiUserName, apiKey });
```

- `signers`: up to 4 participant names (2-10 letters or digits) whose signing is read. Default: the creating `userName`.
  An empty list with the avatar on is avatar-only.
- `required` (default `true`) refuses the whole create when the assistant cannot come (`SIGN_CREDITS_REQUIRED`,
  `SIGN_ASSIST_NOT_ENABLED`, `SIGN_ASSIST_UNAVAILABLE`, ...). With `false` the room opens without it.
- A refused create keeps `error` as before and adds the server's `code` and the HTTP `status`.

### Choose the sign language

`signAssist.signLanguage` picks the language the avatar signs in, as an ISO 639-3 code. American Sign Language (`'ase'`) is the default. `getSignAssistLanguagesOnMediaSFU({ apiUserName, apiKey })` lists the languages MediaSFU offers now, so your screens offer only those.

A language with `readsSigning: false`, such as British Sign Language (`'bfi'`), is avatar only: the avatar signs what is said, and nobody's signing is read. Send it with no signers and no voice. The create answer and the status read carry `signLanguage`, `signLanguageLabel` and `readsSigning`. A code MediaSFU does not list is refused with `SIGN_LANGUAGE_NOT_SUPPORTED`.

```ts
import { createRoomOnMediaSFU, getSignAssistLanguagesOnMediaSFU } from 'mediasfu-reactjs';

const langs = await getSignAssistLanguagesOnMediaSFU({ apiUserName, apiKey });
const bsl = langs.success ? langs.data.find((l) => l.code === 'bfi') : undefined;
const created = await createRoomOnMediaSFU({
  payload: {
    action: 'create', duration: 60, capacity: 10, supportSIP: false, userName: 'hostUser',
    signAssist: bsl ? { avatar: true, signers: [], signLanguage: bsl.code } : true,
  },
  apiUserName,
  apiKey,
});
```

The Modern create switch offers a language choice only when MediaSFU lists more than one. For an avatar-only language, the room panel hides "Who signs" and the captions from signing.

### Choose the language readings come out in

`outputLanguage` sets the language of what is read from signing: the captions, the spoken voice and the caption stream. It
does not change the sign language the avatar signs in, or the price. Leave it out, or send `''`, for English.

```ts
import { createRoomOnMediaSFU, updateSignAssistOutputLanguageOnMediaSFU } from 'mediasfu-reactjs';

await createRoomOnMediaSFU({
  payload: { action: 'create', userName: 'host01', duration: 60, capacity: 10, supportSIP: false, signAssist: { signers: ['host01'], outputLanguage: 'fr' } },
  apiUserName,
  apiKey,
});

// While the room runs:
const changed = await updateSignAssistOutputLanguageOnMediaSFU({ roomName: 'your-room-name', outputLanguage: 'es', apiUserName, apiKey });
if (changed.success) console.log(changed.data.outputLanguage); // 'es'; '' is English
```

The create answer and the status read carry `outputLanguage`. An unsupported code is refused with
`SIGN_ASSIST_LANGUAGE_UNSUPPORTED`. An older MediaSFU sends no `outputLanguage`, and readings stay in English.

In the Modern UI, `signAssistOptions.outputLanguage` sets what the create screen asks for, and `outputLanguages` lets people
pick, on the create switch and in the room panel:

```tsx
signAssistOptions={{ outputLanguages: [{ code: 'fr', label: 'French' }, { code: 'es', label: 'Spanish' }] }}
```

Without a list, no choice is shown, and the room panel names the language only when it is not English. Hide either part with
`'outputLanguage'` or `'outputLanguageChoice'` in `hiddenFields`. In a screen of your own, use
`useSignAssist(...).updateOutputLanguage(code)`.

### Send fields this SDK does not type yet, and read the whole reply

When MediaSFU adds a room field, you can use it the day it ships, with no SDK update: put it in `extra`, and read new
reply fields from `raw`. The server still checks every field, so `extra` is no way around a rule.

```ts
import { createRoomOnMediaSFU, joinRoomOnMediaSFU } from 'mediasfu-reactjs';

const created = await createRoomOnMediaSFU({
  payload: {
    action: 'create',
    userName: 'host01',
    duration: 60,
    capacity: 10,
    supportSIP: false,
    signAssist: { signers: ['host01'], avatar: true },
    extra: { someNewField: true }, // sent as is beside the typed fields
  },
  apiUserName,
  apiKey,
});

if (!created.success) {
  const error = created.data as { error: string; code?: string; status?: number } | null;
  console.error(error?.code, error?.status, created.raw); // the server's code, the HTTP status, its whole reply
} else {
  console.log(created.raw?.someNewReplyField); // any reply field, typed or not
}

const joined = await joinRoomOnMediaSFU({
  payload: { action: 'join', meetingID: 'your-room-name', userName: 'guest1', extra: { someNewField: 1 } },
  apiUserName,
  apiKey,
});
console.log(joined.raw); // also on a refusal, beside data.code and data.status
```

- `extra` on create and join options (and the body of `stopSignAssistOnMediaSFU`): each field is sent unless a typed
  field already sets it. `action`, `userName`, `meetingID` and the credentials can never be set from `extra`.
- `raw` on every create, join and sign assist result: the server's JSON reply as received, on success and on refusal.
  `data` is unchanged. `raw` is absent when the request never reached MediaSFU or the reply was not JSON.
- Prices and quality are not SDK options, in `extra` or anywhere else: MediaSFU sets them on the server.

### Customizing the sign assist screens (Modern UI)

`ModernMediasfuGeneric` (and the Limited build) shows the sign language assistant in three places: the switch on the create screen, a refusal message with a buy link when the create is refused, and a room panel with the state, minutes, charge, captions and Stop. You decide what people see in each.

**Display only.** None of these options changes what MediaSFU charges you. The rate, the per-minute billing and your sign credit balance are set on the server. If you charge your own customers a different price, `formatMoney` shows your price; MediaSFU still bills you its own.

**Start happens at create.** The assistant is asked for with the create-screen switch, when the room is made. In the room you can read its state and stop it; there is no in-room start.

**Prices are off by default.** Without `showSignAssistPricing: true`, the screens show no amounts: no rate per minute, no charge so far, no voice surcharge, and no new price after a signers change. The controls and the plain wording stay ("Paid from sign credit, per started minute", the credit cover in minutes, refusals). Turn prices on where your users pay for the assistant themselves:

```tsx
signAssistOptions={{ showSignAssistPricing: true }}
```

**Hide fields.** `hiddenFields` hides single rows. `showMoney: false` also hides the billing wording: the credit cover and the billing notes.

```tsx
<ModernMediasfuGeneric
  credentials={credentials}
  enableSignAssist
  signAssistOptions={{ showMoney: false, hiddenFields: ['assistant', 'readingSignsOf'] }} // no prices, no billing wording
/>
```

Field keys: `assistant`, `rate`, `minutes`, `charged`, `creditCovers`, `readingSignsOf`, `avatarVoice`, `stopReason`, `billingNote`.

**Show your own price.** With prices on, `formatMoney(amountUsd, kind)` gets MediaSFU's USD amount and `kind` (`'rate'` or `'charged'`), and returns the text to show.

```tsx
signAssistOptions={{
  showSignAssistPricing: true,
  formatMoney: (usd, kind) => `€${(usd * 2).toFixed(2)}${kind === 'rate' ? ' / min' : ''}`,
}}
```

**Change the words and add your own rows.** `labels` replaces any text (use it for translation too); `labels.refusals[code]` replaces a refusal's title or message. `extraRows` adds rows under the SDK's rows.

```tsx
signAssistOptions={{
  labels: {
    panelTitle: 'Signing assistant',
    charged: 'Billed to client',
    stop: 'Stop signing',
    refusals: { SIGN_CREDITS_REQUIRED: { title: 'Signing minutes used up' } },
  },
  extraRows: (assist) => [{ key: 'plan', label: 'Plan', value: 'Signing Pro' }],
}}
```

**Restyle.** `theme` sets the tokens (`accent`, `success`, `danger`, `text`, `mutedText`, `surface`, `border`, `radius`, `fontFamily`). `classNames` and `styles` reach each part: `panel`, `card`, `row`, `stopButton`, `pill`, `captions`, `switch`, `notice`.

```tsx
signAssistOptions={{
  theme: { accent: '#ea580c', success: '#ea580c', radius: 20, fontFamily: 'Georgia, serif' },
  classNames: { panel: 'my-sign-panel', stopButton: 'my-danger-button' },
  styles: { card: { boxShadow: '0 8px 24px rgba(0,0,0,0.08)' } },
}}
```

**Replace whole parts.** Sign assist parts are part of `uiOverrides`: `signAssistPanel`, `signAssistStatusPill`, `signAssistCaptions`, `signAssistSwitch`, `signAssistNotice`. Each one takes `{ component }` or `{ render }`, as other overrides do. A panel, pill or captions replacement gets `assist` (the live state plus `refresh()` and `stop()`), `options` and `captions`. A switch replacement gets `checked`, `onChange`, `avatar` and `onAvatarChange`. A notice replacement gets `code`, `serverMessage`, `purchaseUrl` and `onTurnOff`. To hide a part, return `null`.

```tsx
import type { SignAssistPanelViewProps } from 'mediasfu-reactjs';

const MyPanel = ({ assist }: SignAssistPanelViewProps) => (
  <div>
    <p>{assist.state === 'joined' ? 'The signing assistant is with you' : 'The signing assistant is on the way'}</p>
    <p>Included in your plan.</p>
    {assist.state === 'joined' && <button onClick={() => assist.stop()}>Stop signing</button>}
  </div>
);

<ModernMediasfuGeneric
  credentials={credentials}
  enableSignAssist
  uiOverrides={{
    signAssistPanel: { component: MyPanel },
    signAssistCaptions: { render: () => null }, // hide the captions list
  }}
/>
```

**Headless.** `useSignAssist` gives you the state and the actions with no UI; `useSignAssistCaptions` collects the assistant's captions from the room socket.

```tsx
import { useSignAssist, useSignAssistCaptions } from 'mediasfu-reactjs';

function MySigningBar({ roomName, apiUserName, apiKey, socket }) {
  const assist = useSignAssist({ roomName, apiUserName, apiKey, refreshSeconds: 10 });
  const captions = useSignAssistCaptions(socket);
  if (assist.state === 'refused' || !assist.status) return null;
  return (
    <div>
      {assist.status.minutes} min · {captions.at(-1)?.text}
      <button disabled={assist.busy} onClick={() => assist.stop()}>Stop</button>
    </div>
  );
}
```

`assist.state` is `starting`, `joining`, `joined`, `ended` or `refused`. `assist.status` holds MediaSFU's numbers (`minutes`, `chargedUsd`, `ratePerMinuteUsd`, `maxMinutes`, `signers`, `avatar`, `voice`, `stopReason`).

**Speak signing aloud, and who signs.** With the switch on, the create screen offers "Speak signing aloud" (`voice`: what the signers sign is spoken into the room, for people who do not sign) and "Who signs". The host is the signer by default. A guest is added by the exact name they will join with: 2 to 10 letters or digits, starting with a letter, at most 4, never `capsign`. Names are checked as they are typed. Voice needs at least one signer, so a create with voice on and nobody signing is refused before it is sent. With prices on, the voice option shows its extra price when you pass one in `priceHints` (the SDK has no price list), and the room panel shows the rate MediaSFU answers. With prices off, the voice option says only that it costs extra per minute.

```tsx
signAssistOptions={{ showSignAssistPricing: true, priceHints: { voicePerMinuteUsd: yourVoicePriceUsd } }} // display only
```

Creating from your own code takes the same fields:

```ts
await createRoomOnMediaSFU({
  payload: { action: 'create', userName: 'host01', duration: 60, capacity: 10, supportSIP: false,
    signAssist: { signers: ['host01', 'guest7'], avatar: true, voice: true } },
  apiUserName, apiKey,
});
```

**Change who signs while the room runs.** The room panel's "Who signs" lists the people in the room as tick boxes and takes free entry for guests who have not arrived. Saving calls `updateSignAssistSignersOnMediaSFU` (`POST /v1/rooms/:roomName/sign-assist/signers`), and the panel then shows the change; with prices on, it shows the new price from the next minute (more signers cost more a minute). Refusals keep their code: 400 `SIGN_ASSIST_INVALID` for a bad name or an empty list while voice is on, 402 `SIGN_CREDITS_REQUIRED`, 404 `SIGN_ASSIST_NOT_FOUND` or `SIGN_ASSIST_ENDED`, and 409 `SIGN_ASSIST_STARTING` or `SIGN_ASSIST_CHANGE_CONFLICT`. **This needs the MediaSFU server release that adds the route (December 2026).** Until then the change is refused and the panel keeps the current signers.

```ts
import { updateSignAssistSignersOnMediaSFU } from 'mediasfu-reactjs';

const changed = await updateSignAssistSignersOnMediaSFU({ roomName, signers: ['host01', 'guest7'], apiUserName, apiKey });
if (changed.success) console.log(changed.data.signers, changed.data.ratePerMinuteUsd);
```

You can replace the call with the `updateSignAssistSigners` prop, or the picker with `uiOverrides.signAssistSignersPicker`. To hide the picker, add `'signersPicker'` to `hiddenFields`. In a screen of your own, use `useSignAssist(...).updateSigners(names)`.

**The signing avatar floats over the room.** As soon as the avatar sends video, it floats in the bottom-right corner of the page, on every layout: the grid, a screen share, other pages.
- It keeps clear of the control bar, the touch buttons, the side panel and anything you mark with `data-sign-avatar-avoid`: it moves up or sideways, or to another corner. On a phone it takes about half the width and shows only captions, pop out and hide.
- Drag its title bar, and it snaps to the nearest corner. Drag the grip to resize it. From the keyboard, the arrow keys move it between corners, and Shift with the arrows resizes it. Its sign captions go with it, and the CC button turns them off.
- **Hide** (✕) puts it back in the grid for that room. A small "Show signing avatar" button in the corner, and Undock on the avatar's tile, bring it back.
- **Pop out** opens an always-on-top window, using Document Picture-in-Picture where the browser has it, and plain video picture-in-picture of the avatar otherwise.

Each person chooses for themselves. Hiding it is remembered for that room, in `localStorage` under `mediasfu.signAvatarDismissed.v1`. The corner, size and captions setting are kept for every room, under `mediasfu.signAvatarDock.v1`.

```tsx
signAssistOptions={{
  avatarDock: 'floating',    // where it starts: 'floating' (default), 'grid' (docked like a participant) or 'pip'
  allowUndock: true,         // false keeps it in the grid, with no undock, pop-out or hide controls
  avatarCaptions: true,      // captions under the floating avatar until the person turns them off
  avatarRestoreButton: true, // the "Show signing avatar" button after someone hides it
}}
uiOverrides={{ signAssistAvatarFrame: { component: MyAvatarBox } }} // gets stream, captions, dock actions and placement
```

Browsers open a picture-in-picture window only after a click, so `avatarDock: 'pip'` starts the avatar floating, with the pop-out button ready. `useSignAvatarDock()` gives your own UI the same state and actions: `undock`, `dock`, `dismiss`, `restore`, `popOut`, `moveTo`, `resizeBy` and `toggleCaptions`. `placeSignAvatar(...)` is the placement rule on its own.

## Host leave and rejoin

Hosts get two explicit choices: **Leave room** disconnects only the host and keeps the room available for rejoin, while **End for everyone** preserves the historical room-ending behavior. Existing integrations remain backward compatible because `endRoomOnHostExit` defaults to `true`.

```ts
await actions.leave(false, false); // ban=false, endRoomOnHostExit=false
```

![Host leave and end choices](https://raw.githubusercontent.com/MediaSFU/MediaSFU-ReactJS/main/public/readme/host-leave-without-ending.png)

---

## 📄 License

MIT © [MediaSFU](https://www.mediasfu.com)

---

<p align="center">
  <strong>Built with ❤️ by MediaSFU</strong><br/>
  Voice · Video · AI · Translation · Cloud or self-hosted
</p>

## Camera simulcast and recording bitrate

Camera simulcast is disabled automatically for `chat` rooms and rooms with a configured capacity of exactly two. This uses the room's configured capacity, not the number of participants currently connected. Larger rooms retain simulcast unless `simulcastOff: true` is supplied.

Single-encoding mode uses the full-resolution camera layer and preserves its bitrate and frame-rate limits. Screen-sharing and audio encodings are unchanged. Enabling recording no longer adds a 20% camera bitrate or initial-bitrate uplift.

The server's join-response `capacity` takes precedence. For servers that omit it, supply `roomCapacity: 2` as a client-side hint. Programmatic room creation also uses `noUIPreJoinOptions.capacity` as the hint. This option does not change server-side capacity or authorization.

```tsx
<ModernMediasfuGeneric simulcastOff={true} roomCapacity={2} />
```
