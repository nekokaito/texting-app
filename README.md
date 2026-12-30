<p align="center">
  <img src="assets/images/icon.png" width="148" alt="Texting logo">
</p>

<h1 align="center">Texting</h1>

<p align="center"><strong>WhatsApp-style messaging meets Google Classroom-style organization.</strong></p>

<p align="center">A lightweight chat app for classes, study groups, clubs, and small teams. Talk in real time, share files, post notices, and turn in assignments from the same conversation.</p>

<p align="center">
  <a href="https://github.com/nekokaito/texting-app-client/releases"><strong>Download for Android</strong></a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="https://github.com/villaincause/texting-app-server">Backend repository</a>
</p>

## Get started

1. **Install Texting on Android.** Open [GitHub Releases](https://github.com/nekokaito/texting-app-client/releases), find v2.0.0, and download `Texting-v2.0.0.apk` from the release assets when it is available. Open the APK on your phone and follow Android's installation prompts.
2. **Sign in with your phone number.** Create an account or sign in, then enter the SMS verification code requested by the app.
3. **Start a chat or create a group.** Use **Contacts** to find someone on Texting, invite a contact, or create a group for your class, club, or project.
4. **Keep up with your group.** Open **Announcements** for notices, new assignments, and deadline reminders. Select an item to open the associated post.

## Screenshots

The v2 gallery uses sample conversations and accounts to show the Android experience.

<table>
  <tr>
    <th>Chats</th>
    <th>Direct chat</th>
    <th>Group chat</th>
  </tr>
  <tr>
    <td><img src="assets/images/screenshots/chats.png" width="230" alt="Chat list with All, Unread, and Groups filters"></td>
    <td><img src="assets/images/screenshots/direct-chat.png" width="230" alt="Direct chat showing messages, delivery indicators, and the composer"></td>
    <td><img src="assets/images/screenshots/group-chat.png" width="230" alt="Group timeline with pinned notices, an assignment, and replies"></td>
  </tr>
  <tr>
    <th>Announcements</th>
    <th>Contacts</th>
    <th>Settings</th>
  </tr>
  <tr>
    <td><img src="assets/images/screenshots/announcements.png" width="230" alt="Announcements inbox with an assignment reminder, notice, and assignment"></td>
    <td><img src="assets/images/screenshots/contacts.png" width="230" alt="Contacts screen with group creation and invitations"></td>
    <td><img src="assets/images/screenshots/settings.png" width="230" alt="Settings screen with linked devices, privacy, notifications, and theme"></td>
  </tr>
</table>

## What you can do

### Chat and share

- Send direct and group messages in real time. See typing indicators, presence, and delivery and read status where applicable.
- Reply to a specific message, mention group members, forward messages, edit eligible messages, and star important items for later.
- Share images, videos, documents, and voice notes. Browse previously shared files from the conversation's shared resources screen.
- View documents in Expo Go on SDK 58 with no Dev Client rebuild: PDFs preview inline on iOS (`react-native-webview` loading a locally cached `.pdf` with the auth header) and in the web client (authenticated `Blob` in an `<iframe>` with an "Open in New Tab" fallback), while PDFs and Office files (`.doc/.docx/.xls/.xlsx/.ppt/.pptx`) open externally on Android via `expo-intent-launcher` with an `expo-sharing` fallback.
- Search your chat list and contacts, filter conversations by unread or group, and personalize a chat with a wallpaper.

### Run a class, club, or study group

Create a group, add members, and use roles to organize who receives a notice or assignment. Group roles are `ADMIN` or `MEMBER` only (the legacy `OWNER` role is gone), and the last admin cannot leave or be demoted. One member can hold several custom roles, and a group can restrict messaging so only roles allowed to send can post. Study groups use Assignment/Assignments while work groups use Task/Tasks. Post a workshop update or attach a handout directly to the group timeline; group events can post a silent system message when the toggle is off. Members can continue the discussion in the same thread of conversation.

Assignments can include instructions, files, and a due date, and the full-screen manage screen controls submission requirements (submitter ID, section, department, note) and visibility (`CREATOR_ONLY`, selected roles, or the group-role default). Members submit work from the assignment screen with the required fields. Authorized reviewers use the full-screen review page (`assignments/submissions/[assignmentId]`) to review or reject submissions with `PRIVATE` or `GROUP` rejection modes; a reviewer blocked by the submitter gets a `USER_BLOCKED` message instead of an error. The Announcements tab brings notices, assignments, and reminders into one inbox. Forwarded academic posts can show their source group, with source navigation subject to membership.

### Manage your account and notifications

- Edit your profile and profile picture, manage phone number visibility and supported privacy settings, or change your number through OTP verification.
- Review linked sessions and revoke access for a device from **Linked Devices**.
- Mute individual chats or notifications across the account. Choose whether to show in-app notification banners.
- Switch between light, dark, and system themes. Adjust chat haptics and preloading in Settings.

## Lightweight by design

Texting keeps messaging and classroom workflows in a single, focused interface. Chat history loads in pages, recent conversations can be cached and preloaded, and media previews load separately from full files. A pending message appears in the conversation immediately while the app waits for the server to confirm it, and failed sends can be retried.

Document viewing works in Expo Go on SDK 58 with no Dev Client rebuild. The server's `GET /api/media/file` endpoint supports `?inline=1` for inline PDF preview and `?download=1` or an attachment fallback for downloads and Office files, with CRLF-safe filename sanitization. On iOS, `PdfViewerModal` renders PDFs inline through a `WKWebView` (`react-native-webview`) over a locally cached file with the authorization header. On Android, PDFs and Office files open externally through `expo-intent-launcher` (`VIEW` intent with content URI and `flags: 1`), falling back to `expo-sharing`. On web, `PdfViewerModal.web.js` fetches the authenticated PDF with `Authorization: Bearer` into a `Blob` (`URL.createObjectURL`, revoked on close/unmount) for an `<iframe>` preview plus an "Open in New Tab" fallback.

## Security and privacy

Texting uses phone verification, bcrypt password hashing, and authenticated sessions. The backend encrypts new chat message text at rest with AES-256-GCM and decrypts it to serve authorized clients. This is server-side encryption at rest. Uploaded media is handled separately through Cloudinary. Native sessions are stored in Expo SecureStore, while the web client uses browser local storage.

Use an HTTPS backend for deployed builds. Keep database credentials, JWT secrets, the server encryption key, provider credentials, and Android signing material out of the client and source control.

## How it works

| Layer | Technology | Responsibility |
| --- | --- | --- |
| App | React Native, Expo, Expo Router, React Native Paper | Screens, navigation, media capture, settings, and native notifications |
| API | Node.js HTTP server | Authentication, permissions, history, messages, membership, assignments, and uploads |
| Realtime | Socket.IO | New messages, edits, deletion updates, typing, presence, and receipts |
| Database | Oracle Database | Users, memberships, chats, messages, assignments, submissions, and notifications |
| External services | Cloudinary, BulkSMSBD, Expo Push | File hosting, production SMS verification, and native push delivery |

When you send a message, the app creates a pending entry and uploads any new attachments. The app then submits the message over HTTP. The backend checks access, stores the message in Oracle, and emits a Socket.IO event to recipients. The sender reconciles the pending entry with the saved message, and delivery and read updates travel back through the socket.

### Repository layout

| Path | What lives there |
| --- | --- |
| [`app/`](app/) | Expo Router screens for onboarding, authentication, chats, announcements, contacts, profiles, settings, and group creation |
| [`components/`](components/) | Shared UI, chat composer and bubbles, and group and assignment controls |
| [`hooks/`](hooks/) | Chat session, message actions, history, attachments, and voice recording |
| [`services/`](services/) | HTTP calls, Socket.IO connection, caching, notifications, uploads, and linked devices |
| [`utils/`](utils/) | Session storage, message reconciliation, media helpers, and local preferences |
| [`constants/`](constants/) and [`styles/`](styles/) | API configuration, colors, project links, and shared styles |
| [`assets/`](assets/) | Icons, screenshots, and bundled data |

The [backend repository](https://github.com/villaincause/texting-app-server) starts from `src/app.js`. Its `src/routes/` and `src/controllers/` handle HTTP requests, `src/services/` runs shared operations and assignment reminders, and `src/socket/` handles live events. The Oracle schema and migrations live in `schema.sql` and `migrations/`.

## Run the project locally

Clone the frontend and install its dependencies.

```bash
git clone https://github.com/nekokaito/texting-app-client.git
cd texting-app-client
npm install
```

This repository contains a `bun.lock`, so on Windows setups without Bun, `npx expo install` may try to invoke `bun` and fail; use `npm install` directly instead.

Set the client API URL in your local `.env`. For a physical device, use a backend address the device can reach.

```dotenv
EXPO_PUBLIC_API_URL=http://YOUR_SERVER_IP:5000
```

Start Expo, run the web client, or launch a native Android build.

```bash
npm start
npm run web
npm run android
```

To run your own API, follow the [backend setup](https://github.com/villaincause/texting-app-server#environment-variables). Configure Oracle, Cloudinary, JWT and encryption settings, and SMS credentials as needed. For a fresh Oracle schema, run `schema.sql`; for an existing database, apply the migrations in `migrations/` in chronological filename order before connecting the app.

## Android builds and release

The Android application ID is `com.ius.texting` and the app version is **2.0.0**. The direct Android release filename is **`Texting-v2.0.0.apk`**.

The current EAS `preview` profile produces an APK with the development server option enabled. The `production` profile produces an Android App Bundle for Google Play. The profile names below describe build settings.

```bash
eas build --platform android --profile preview
eas build --platform android --profile production
```

For a directly distributed release APK, use release settings with `android.buildType` set to `apk` and the deployed HTTPS API configured. See [`eas.json`](eas.json) for the current profiles and [GitHub Releases](https://github.com/nekokaito/texting-app-client/releases) for published downloads.

## Release history

- **v2.0.0** adds group and classroom workflows, notices, role-based audiences, assignment submissions and reminders, broader media support, and linked-device management alongside everyday chat.
- **v1.0.0-dev** introduced phone authentication, direct messaging, delivery and read status, image sharing, notifications, profiles, and dark mode.

## Contributors

<a href="https://github.com/nekokaito/texting-app-client/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=nekokaito/texting-app-client" alt="Texting contributors">
</a>
