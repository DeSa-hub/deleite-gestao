export const firebaseConfig = {
  apiKey: "AIzaSyDd7JuwnID3Nu9aL9FAKqDRiMgQ9uFEmdI",
  authDomain: "deleite-doces.firebaseapp.com",
  projectId: "deleite-doces",
  storageBucket: "deleite-doces.firebasestorage.app",
  messagingSenderId: "194758089963",
  appId: "1:194758089963:web:27e7777597e0c3cc9932ae",
  measurementId: "G-HZFH5NYNF0"
};

export const isFirebaseConfigured = () => {
  return firebaseConfig.apiKey && !firebaseConfig.apiKey.includes("COLE_SUA");
};