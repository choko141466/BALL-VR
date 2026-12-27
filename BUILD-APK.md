# Build the BALL VR APK for Meta Quest

The APK is an installable shell that opens your hosted game straight into VR.
The game itself (and multiplayer) stays on your server, so it needs internet.
Updating the game means redeploying the server, not rebuilding the APK.

## You need
- The game online at an https:// address (see README.md, option A)
- A computer with Node.js 18+
- A Quest with Developer Mode on, plus Android Platform Tools (adb)

Replace YOUR-ADDRESS below with your host, for example ballvr.onrender.com.

## 1. Create the Android project
    npm install --global @meta-quest/bubblewrap-cli
    mkdir ballvr-apk
    cd ballvr-apk
    bubblewrap init --manifest=https://YOUR-ADDRESS/manifest.webmanifest --metaquest

Answer the questions:
- App mode: **immersive**
- Package name: for example `com.yourname.ballvr` (never change it later)
- Horizon Billing: no
- Signing key: let it create one. Keep the file and passwords safe.
- If it offers to download the JDK and Android tools, say yes.

## 2. One edit
In `app/build.gradle` set `targetSdk = 32` (add `//noinspection ExpiredTargetSdkVersion`
on the line above). If you see `jcenter()`, replace it with `mavenCentral()`.

## 3. Link the app to your site (required, or it will not launch)
    keytool -list -v -keystore android.keystore -alias android
    bubblewrap fingerprint add PASTE-THE-SHA256-VALUE

Copy the generated `assetlinks.json` into the game's `public/.well-known/` folder,
redeploy, and check that https://YOUR-ADDRESS/.well-known/assetlinks.json opens.

## 4. Build and install
    bubblewrap build
    adb install app-release-signed.apk

On the headset, open the app library and look under **Unknown Sources**.

Source: https://developers.meta.com/vr/documentation/web/pwa-packaging/
