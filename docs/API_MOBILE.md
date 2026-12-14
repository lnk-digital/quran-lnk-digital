# Mobile Video App API Contract (Flutter)

This document defines the exact HTTP API contract, authentication headers, R2 media streaming & offline download flow, dynamic watermark payload, and client-side security requirements for the **Quran Memorization Platform** Flutter Video App.

**Base URL:** Configured per environment (e.g. `https://api.<domain>` or `http://127.0.0.1:8787` locally).

---

## 1. Authentication & Single-Device Lock

Students are strictly bound to a single physical device (`device_id`). On first login, the backend stores `users.device_id`. Subsequent logins and every authenticated API request must send the matching device identifier.

### Required Headers (All Authenticated Requests)

| Header | Required | Description |
| :--- | :--- | :--- |
| `Authorization` | Yes | `Bearer <jwt_token>` |
| `x-device-id` | Yes (Students) | Stable hardware/app-scoped device identifier (also accepts `device_id` or `device-id`) |
| `Content-Type` | For JSON bodies | `application/json` |

If `x-device-id` is missing or does not match the student's bound `device_id` in D1, the API returns `403 Forbidden`:

```json
{
  "error": "DEVICE_LOCK_MISMATCH",
  "message": "Device verification failed. This account is locked to another device or has been reset."
}
```

### Login Endpoint

`POST /api/auth/login`

**Request Body:**

```json
{
  "email": "student@example.com",
  "password": "********",
  "device_id": "android-9f8e7d6c-5b4a-3210"
}
```

**Response (`200 OK`):**

```json
{
  "ok": true,
  "token": "<jwt_token>",
  "expires_in": 604800,
  "user": {
    "id": "b1a7c2d0-...",
    "name": "أحمد محمد",
    "email": "student@example.com",
    "phone": "+201001234567",
    "whatsapp": "+201001234567",
    "role": "student",
    "gender": "male",
    "age_group": "adult",
    "status": "active",
    "device_id": "android-9f8e7d6c-5b4a-3210"
  }
}
```

**Error Codes on Login:**
- `400 DEVICE_ID_REQUIRED` — `device_id` omitted for a student account.
- `401 INVALID_CREDENTIALS` — Wrong email or password.
- `403 ACCOUNT_INACTIVE` — Account is `pending` or `suspended`.
- `403 DEVICE_LOCKED` — Student already bound to a different `device_id` (requires Supervisor/Admin device unbind via `POST /api/admin/users/:id/reset-device`).

### Session Verification & Watermark Refresh

`GET /api/auth/me`

Returns the current `user` object (`id`, `name`, `phone`, `role`, `status`, `device_id`). Call on app startup to validate the JWT and device lock before playing cached offline videos.

---

## 2. Enrolled Groups & Due Lectures

### Fetch Student's Enrolled Groups

`GET /api/enrollments/me`

**Response (`200 OK`):**

```json
{
  "enrollments": [
    {
      "id": "enr-uuid",
      "group_id": "grp-uuid",
      "group_name": "حلقة سورة البقرة - رجال",
      "surah": "البقرة",
      "start_date": "2026-12-01T00:00:00.000Z",
      "end_date": null,
      "status": "active",
      "whatsapp_link_viewed": false,
      "progress_percentage": 45
    }
  ]
}
```

> Only display groups where `status == "active"`.

### Fetch Due Lectures for an Enrolled Group

`GET /api/groups/:groupId/lectures`

Automatically enforces:
1. Active enrollment in `:groupId` (`403 FORBIDDEN` otherwise).
2. Single-device lock via `requireAuth`.
3. Only `status == "published"` lectures where `scheduled_at` is `null` or `<= now` (UTC).

**Response (`200 OK`):**

```json
{
  "lectures": [
    {
      "id": "lec-uuid",
      "group_id": "grp-uuid",
      "title": "الدرس الأول: أحكام المدود",
      "has_video": true,
      "has_pdf": true,
      "scheduled_at": "2026-12-10T16:00:00.000Z",
      "status": "published"
    }
  ]
}
```

---

## 3. Time-Limited Signed R2 URLs (MP4 Streaming & Encrypted Offline Download)

`GET /api/lectures/:lectureId/media-url`

Enforces active enrollment, single-device lock, and lecture publish/schedule eligibility.

**Response (`200 OK`):**

```json
{
  "lecture": {
    "id": "lec-uuid",
    "group_id": "grp-uuid",
    "title": "الدرس الأول: أحكام المدود",
    "scheduled_at": "2026-12-10T16:00:00.000Z",
    "status": "published"
  },
  "video": {
    "url": "https://<account>.r2.cloudflarestorage.com/...",
    "key": "lectures/video/grp-uuid/file.mp4",
    "method": "GET",
    "expiresInSeconds": 900,
    "expiresAt": "2026-12-14T02:26:00.000Z"
  },
  "pdf": {
    "url": "https://<account>.r2.cloudflarestorage.com/...",
    "key": "lectures/pdf/grp-uuid/file.pdf",
    "method": "GET",
    "expiresInSeconds": 900,
    "expiresAt": "2026-12-14T02:26:00.000Z"
  }
}
```

### MP4 Byte-Range Streaming
- Pass `video.url` directly to the Flutter video player (`video_player` / `media_kit` / `better_player`).
- Cloudflare R2 presigned `GET` URLs natively support HTTP `Range: bytes=start-end` requests (`206 Partial Content`) for instant seeking and adaptive buffering.
- Because URLs expire after `expiresInSeconds` (default `900s` / 15 minutes), re-fetch `/api/lectures/:lectureId/media-url` if playback resumes after expiry.

### Encrypted Offline Download
1. Request a fresh `video.url` from `GET /api/lectures/:lectureId/media-url`.
2. Download the MP4 stream using `Dio` / `http` into **app-private storage** (`getApplicationSupportDirectory()`, never public Downloads/Gallery).
3. Encrypt the file at rest using **AES-256-GCM** (or ChaCha20-Poly1305) with a per-device key stored in **Android Keystore / iOS Keychain** (`flutter_secure_storage`).
4. On offline playback, decrypt chunks via a local loopback HTTP proxy (`127.0.0.1`) or encrypted file stream bound to the verified `user.id` and `device_id`.
5. Delete offline encrypted files immediately on logout or `DEVICE_LOCK_MISMATCH`.

---

## 4. Dynamic Moving Watermark Overlay Payload

To deter external camera recording, render a semi-transparent moving watermark overlay on top of the video player surface at all times (both online streaming and offline playback).

**Source Payload (from `/api/auth/login` and `/api/auth/me`):**

```json
{
  "student_id": "b1a7c2d0-...",
  "phone": "+201001234567",
  "name": "أحمد محمد"
}
```

**Recommended Watermark Format & Behavior:**
- **Text:** `${user.phone} • ${user.id.substring(0, 8)}` (optionally + current timestamp `HH:mm`).
- **Styling:** Opacity `0.25–0.35`, contrasting shadow, non-interactive (`IgnorePointer`).
- **Animation:** Reposition smoothly to a new random safe coordinate inside the video viewport every **8–12 seconds** so it cannot be cropped out.

---

## 5. Client-Side Security Checklist

- **Android (`FLAG_SECURE`):**
  - Set `WindowManager.LayoutParams.FLAG_SECURE` on the `MainActivity` window (via `flutter_windowmanager` or native Kotlin in `MainActivity.kt`) to block screenshots, screen recording, and recent-apps preview thumbnails.
- **iOS (Screen Recording & Capture Prevention):**
  - Observe `UIScreen.isCaptured` and `UIScreen.capturedDidChangeNotification` via a `MethodChannel` / plugin.
  - When `isCaptured == true`, immediately pause video playback and cover the video player with a solid privacy overlay (`"لا يمكن تشغيل الفيديو أثناء تسجيل الشاشة"`).
  - Hide video content when the app enters background (`UIApplication.willResignActiveNotification`) to prevent app-switcher snapshots.
- **Device ID Integrity:**
  - Generate/read a persistent device identifier (`android_id` / `identifierForVendor` + secure storage fallback) and send it in both `/api/auth/login` body and `x-device-id` header on every request.
- **No Unencrypted Media Caching:**
  - Disable unencrypted HTTP disk caching for `video.url` and `pdf.url`.
  - Revoke local offline keys and purge encrypted files if `/api/auth/me` returns `401` or `403 DEVICE_LOCK_MISMATCH`.
