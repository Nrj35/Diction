// =============================================================================
// DICTION — MANUAL FIREBASE CONFIGURATION (SPACE LEFT FOR YOUR OWN PROJECT)
// =============================================================================
//
// STEP 1: Create a free Firebase project (Spark Plan — no credit card required)
//         at https://console.firebase.google.com/
//
// STEP 2: Register a Web App (</>) in Project Settings -> General -> Your apps
//         and paste the 6 values from firebaseConfig into FIREBASE_CONFIG below.
//
// STEP 3: Enable Email/Password Auth ONLY:
//         - Firebase Console -> Authentication -> Sign-in method -> Email/Password (Enable)
//         - Authentication -> Users -> Add user (create your single owner account)
//         - Authentication -> Settings -> User actions -> UNCHECK "Enable create (sign-up)"
//           (so nobody can create accounts via the public API)
//
// STEP 4: Create Cloud Firestore database (Free Spark Plan) and paste the rules
//         from ./firestore.rules into Firestore -> Rules (replacing YOUR_FIREBASE_UID
//         with your UID from Authentication -> Users).
//
// STEP 5: Restrict your Web API key in Google Cloud Console -> APIs & Services -> Credentials:
//         - Application restriction (HTTP referrers): https://<user>.github.io/<repo>/*
//         - API restrictions: Identity Toolkit API, Token Service API, Cloud Firestore API ONLY
//
// NOTE: While placeholders remain below, Diction automatically runs in Local /
//       Offline Practice Mode so you can practice immediately without errors.
// =============================================================================

export const FIREBASE_SDK_VERSION = '10.14.1'; // Exact pinned version (never @latest)

export const FIREBASE_CONFIG = {
  // Replace each placeholder string below with your Firebase Web App config:
  apiKey: 'PASTE_YOUR_API_KEY_HERE',
  authDomain: 'PASTE_YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'PASTE_YOUR_PROJECT_ID',
  storageBucket: 'PASTE_YOUR_PROJECT_ID.firebasestorage.app',
  messagingSenderId: 'PASTE_YOUR_MESSAGING_SENDER_ID',
  appId: 'PASTE_YOUR_APP_ID',
};

/**
 * Returns true only when the user has replaced the manual Firebase placeholders.
 */
export function isFirebaseConfigured() {
  const requiredKeys = ['apiKey', 'authDomain', 'projectId', 'appId'];
  return requiredKeys.every((key) => {
    const val = FIREBASE_CONFIG[key];
    return (
      typeof val === 'string' &&
      val.trim().length > 0 &&
      !val.includes('PASTE_YOUR_')
    );
  });
}
