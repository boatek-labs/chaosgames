# Connecting the games to the website

Three small HTTP calls let a game check for updates, verify a download and send crash reports. Every endpoint is plain JSON over HTTPS. Replace `https://chaos-games-two.vercel.app` with your `SITE_URL`.

## 1. Update check (on the title screen)

The installed game asks the website; the website never needs to know the game is running. Call this once at startup (and, if you like, every few hours while the game stays open).

```
GET /api/latest/<slug>?platform=<windows|android|linux|macos|ios>&current=<version>[&share=1]
```

`<slug>` is the game identifier (for example `ride-or-riot`). Add `share=1` only when the player has agreed to share anonymous usage counts; the site then adds one to a daily per-version counter (no IP, no device ID).

Response:
```json
{
  "game": "ride-or-riot", "platform": "windows", "current": "1.0.0",
  "latest": "1.0.1", "minSupported": "1.0.0",
  "status": "optional", "mandatory": false, "updateAvailable": true,
  "title": "Update available", "message": "Version 1.0.1 of Ride or Riot is available.",
  "notes": ["..."], "maintenance": { "on": false, "message": "" },
  "downloadPage": "https://chaos-games-two.vercel.app/games/ride-or-riot?platform=windows#get",
  "download": null
}
```

`status` tells the game what to do:

| status | Game behaviour |
| --- | --- |
| `ok` | Play normally. |
| `optional` | Show title, message and notes with "Update Now" (open `downloadPage`) and "Play Anyway". |
| `required` | Blocking screen with title, message and an update button (open `downloadPage`). No way to play. |
| `maintenance` | Blocking screen showing `maintenance.message`. |

Rules for the game: if the request fails or times out (about 4 seconds), or the status is unknown, play normally. Open `downloadPage`, not `download`: it handles paid builds and sign-in. `download` is only set for free builds. An installed version the site cannot parse is treated as `ok`. Versions are compared numerically (`1.10.0` > `1.9.2`).

The minimum supported version is set per game (or per platform) in Admin → Releases → Update policy, independently of the latest version, so old builds follow new rules without being rebuilt.

## 2. Checksums

```
GET /api/checksums/<slug>      → plain text, one "sha256  filename" line per build (SHA256SUMS format)
```

## 3. Crash and bug reports

```
POST /api/tickets
Content-Type: application/json
x-cg: 1
```
```json
{
  "kind": "crash",
  "game": "skyline-rush",
  "platform": "android",
  "version": "1.1.0",
  "device": "Tecno Spark 10, Android 13",
  "title": "NullPointerException in PauseMenu",
  "description": "Automatic crash report",
  "log": "java.lang.NullPointerException at PauseMenu.open(…)",
  "email": ""
}
```

- The `x-cg: 1` header is required (it's part of the site's CSRF protection; browsers can't add it cross-site).
- `kind` is `bug` or `crash`.
- `log` holds up to about 20 KB of text. Send the last part of the log, not the whole file.
- Optional screenshot: `"attachment": { "name": "shot.png", "mime": "image/png", "data": "<base64>" }`. PNG, JPG or WebP up to 3 MB.
- The response is `{ "ticket": "CG-1A2B3C" }`. Show the ID to the player: they can track it under **Report → Track a ticket** on the site.
- Ask the player's permission before sending crash reports, and send them in the background. The endpoint is rate limited per IP.

### Godot 4 example (GDScript)
```gdscript
func send_crash(log_text: String) -> void:
    var http := HTTPRequest.new(); add_child(http)
    var body := JSON.stringify({ "kind": "crash", "game": "skyline-rush", "platform": OS.get_name().to_lower(),
        "version": ProjectSettings.get_setting("application/config/version"), "device": OS.get_model_name(),
        "title": "Crash report", "description": "Automatic crash report", "log": log_text.right(20000) })
    http.request("https://chaos-games-two.vercel.app/api/tickets", ["Content-Type: application/json", "x-cg: 1"], HTTPClient.METHOD_POST, body)
```

### Unity example (C#)
```csharp
IEnumerator SendCrash(string log) {
    var json = JsonUtility.ToJson(new Report { kind = "crash", game = "skyline-rush", platform = Application.platform.ToString().ToLower(),
        version = Application.version, device = SystemInfo.deviceModel, title = "Crash report", description = "Automatic crash report",
        log = log.Length > 20000 ? log.Substring(log.Length - 20000) : log });
    using var req = new UnityWebRequest("https://chaos-games-two.vercel.app/api/tickets", "POST");
    req.uploadHandler = new UploadHandlerRaw(System.Text.Encoding.UTF8.GetBytes(json));
    req.downloadHandler = new DownloadHandlerBuffer();
    req.SetRequestHeader("Content-Type", "application/json"); req.SetRequestHeader("x-cg", "1");
    yield return req.SendWebRequest();
}
[System.Serializable] class Report { public string kind, game, platform, version, device, title, description, log; }
```


## 4. Leaderboards (signed scores)

Scores are accepted only if the game signs them with the game's secret key, so nobody can post fake scores with a browser or script.

1. In the dashboard open **Leaderboards**, pick the game and press **Turn on leaderboards**. Copy the key.
2. Put the key in the game. (Anyone who unpacks the game can find it, so it stops casual cheating, not a determined one. Also set `maxScore` in the game's content if you know the highest possible score: impossible scores are hidden automatically for review. Rotate the key in the dashboard if it leaks.)
3. After each run, send `POST /api/scores` with this JSON body:

```json
{ "game": "skyline-rush", "board": "main", "name": "Kofi", "score": 1200,
  "nonce": "random-unique-string", "ts": 1765000000, "sig": "<hex>", "platform": "android", "version": "1.1.0" }
```

`sig` is the lowercase hex HMAC-SHA256, keyed with the game secret, of this exact text (fields joined by `|`):

```
game|board|name|score|nonce|ts
```

`ts` is the current Unix time in seconds and must be within 10 minutes of the server clock. `nonce` must be new every time (a second submit with the same nonce is rejected). The reply contains `weeklyRank`. Always send the header `x-cg: 1`. Native game requests send no browser Origin, which is fine.

### Godot 4 (GDScript)
```gdscript
func submit_score(player: String, score: int) -> void:
    var nonce := str(Time.get_ticks_usec()) + str(randi())
    var ts := int(Time.get_unix_time_from_system())
    var msg := "skyline-rush|main|%s|%d|%s|%d" % [player, score, nonce, ts]
    var crypto := Crypto.new()
    var sig := crypto.hmac_digest(HashingContext.HASH_SHA256, SECRET.to_utf8_buffer(), msg.to_utf8_buffer()).hex_encode()
    var body := JSON.stringify({game="skyline-rush", board="main", name=player, score=score, nonce=nonce, ts=ts, sig=sig, platform=OS.get_name().to_lower(), version="1.1.0"})
    $HTTPRequest.request("https://YOUR-SITE/api/scores", ["Content-Type: application/json", "x-cg: 1"], HTTPClient.METHOD_POST, body)
```

### Unity (C#)
```csharp
IEnumerator SubmitScore(string player, long score) {
    string nonce = System.Guid.NewGuid().ToString("N");
    long ts = System.DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    string msg = $"skyline-rush|main|{player}|{score}|{nonce}|{ts}";
    using var h = new System.Security.Cryptography.HMACSHA256(System.Text.Encoding.UTF8.GetBytes(SECRET));
    string sig = System.BitConverter.ToString(h.ComputeHash(System.Text.Encoding.UTF8.GetBytes(msg))).Replace("-", "").ToLower();
    string json = JsonUtility.ToJson(new Payload { game = "skyline-rush", board = "main", name = player, score = score, nonce = nonce, ts = ts, sig = sig, platform = "android", version = Application.version });
    var req = new UnityWebRequest("https://YOUR-SITE/api/scores", "POST");
    req.uploadHandler = new UploadHandlerRaw(System.Text.Encoding.UTF8.GetBytes(json));
    req.downloadHandler = new DownloadHandlerBuffer();
    req.SetRequestHeader("Content-Type", "application/json"); req.SetRequestHeader("x-cg", "1");
    yield return req.SendWebRequest();
}
```
(`Payload` is a `[Serializable]` class with the same fields.)

Read the board with `GET /api/leaderboard/skyline-rush?period=daily|weekly|all&board=main&limit=25`.


## Event scores and in-game names (events)

When the Events module is enabled, event registration asks each player for the in-game name they use in the selected game. Event standings match the score submission's `name` to that registered name without regard to letter case, and only scores submitted inside the relevant round's time window count. Players should register the same spelling they use in-game.

This name match is attribution, not strong identity verification: another player could submit a score using the same name. Studio administrators should review winners before granting rewards. A future stronger integration can bind submissions to a signed-in player identity rather than relying on a display name alone.

## 5. 3D characters

Each entry in a game's `characters` list can have a `"model": "/assets/hoops.glb"` link. If set, that glTF model is shown (its first animation plays). Without it the site draws the built-in Hoops, Rocky and Ace figures.
