/* ──────────────────────────────────────────────────────────────
   Firebase Configuration — Like Counter + Game High Scores
   ──────────────────────────────────────────────────────────────
   Realtime Database rules are maintained in database.rules.json.
   Merge any other live rules before publishing changes to the database.
────────────────────────────────────────────────────────────── */

const _firebaseConfig = {
  apiKey:            "AIzaSyC9Url5iivEx3Q7aijP3cVeiVIvz3K0D1I",
  authDomain:        "portfolio-ihsan.firebaseapp.com",
  databaseURL:       "https://portfolio-ihsan-default-rtdb.firebaseio.com",
  projectId:         "portfolio-ihsan",
  storageBucket:     "portfolio-ihsan.firebasestorage.app",
  messagingSenderId: "600674672867",
  appId:             "1:600674672867:web:5a7733b61f0e30c6aee5d6"
};

window.initializePortfolioFirebase = function () {
  if (window._firebaseDB) return true;
  if (
    typeof firebase === 'undefined' ||
    typeof firebase.database !== 'function' ||
    _firebaseConfig.apiKey === 'YOUR_API_KEY' ||
    _firebaseConfig.databaseURL.indexOf('YOUR_PROJECT') !== -1
  ) return false;
  if (!firebase.apps || !firebase.apps.some(app => app.name === '[DEFAULT]')) {
    firebase.initializeApp(_firebaseConfig);
  }
  window._firebaseDB = firebase.database();
  console.log('[Firebase] Like counter connected ✓');
  return true;
};
window.initializePortfolioFirebase();
