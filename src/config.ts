/**
 * Firebase project for shared trips: the same project as travel-wallet.
 * These are public identifiers, not passwords: access is controlled by the
 * Firestore rules and by the random key in each share link, and all trip data
 * is end-to-end encrypted and signed (src/sync/keys.ts).
 */
export const FIREBASE = {
  projectId: 'travel-wallet-1402e',
  apiKey: 'AIzaSyA6HGABbRn6W-ClG203ZyIEPFWGSHMDUF4',
};
