// Where the shared universe lives. Both values are public by design (they are
// in every Firebase web page); the database rules decide what anyone can do.
//
// FL_DB_URL         Firstlight's own Realtime Database (NOT Genesis Isles'),
//                   e.g. "https://firstlight-universe.europe-west1.firebasedatabase.app"
// FIREBASE_API_KEY  the Web API key of the Firebase project (Project settings → General)
//
// Leave either empty to play alone in this browser: your world still evolves,
// but no one else shares the galaxy and it only runs while the page is open.
export const FL_DB_URL = 'https://firstlight-universe.firebaseio.com/';
export const FIREBASE_API_KEY = 'AIzaSyB_Rp6tpf868dY22wiHar4v2bs7yFqjmLU';
